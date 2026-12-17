// OhMyGame v3 entries for Y3 Dev Helper.
// Manages the persistent TCP helper daemon (`node`) and Y3 game process (`y3-game`)
// via `host.process`, and talks to the daemon over loopback HTTP via `host.fetch`.

import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  normalizePathKey, readConfig, readGameLogs, readJson, resolveTarget, searchObjects, writeHelperPort,
} from "./native/y3.mjs";

const DAEMON_FILE = fileURLToPath(new URL("./native/helper-daemon.mjs", import.meta.url));
const HELPER_ID = "helper";
const GAME_ID = "game";
const GAME_CONFIG_CMD = 'omg plugin program y3-dev-helper y3-game "<Y3Editor>/Engine/Binaries/Win64/Game_x64h.exe"';

const luaArgsSchema = {
  type: "object",
  properties: {
    luaArgs: {
      type: "object",
      description: 'Extra Lua launch arguments passed as key@value, e.g. {"lua_multi_mode":"true"}',
      additionalProperties: { type: "string" },
    },
  },
};

function daemonStateFile(host) {
  const digest = createHash("sha256").update(normalizePathKey(host.project)).digest("hex").slice(0, 12);
  return path.join(host.data, `helper-${digest}.json`);
}

async function readDaemonState(host) {
  const s = await readJson(daemonStateFile(host));
  return s && Number.isInteger(s.helperPort) && Number.isInteger(s.controlPort) && typeof s.token === "string" && s.token
    ? s
    : null;
}

async function daemonFetch(host, state, route, { method = "GET", body } = {}) {
  const response = await host.fetch(`http://127.0.0.1:${state.controlPort}${route}`, {
    method,
    headers: { "x-y3-token": state.token, ...(body !== undefined ? { "content-type": "application/json" } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  let parsed;
  try { parsed = JSON.parse(await response.text()); }
  catch { throw new Error(`Invalid response from Y3 helper daemon (${response.status}).`); }
  if (!response.ok) throw new Error(parsed?.error || `Y3 helper daemon error (${response.status}).`);
  return parsed;
}

async function getHelperRef(host) {
  const proc = await host.process.get(HELPER_ID).catch(() => null);
  if (proc?.status !== "running") return null;
  const state = await readDaemonState(host);
  return state && (!proc.pid || !state.pid || proc.pid === state.pid) ? { proc, state } : null;
}

async function ensureHelper(host, preferredPort = 0) {
  const existing = await getHelperRef(host);
  if (existing) return existing;
  host.progress("Starting Y3 helper daemon...");
  const proc = await host.process.start(HELPER_ID, "node", [DAEMON_FILE, daemonStateFile(host), String(preferredPort)], {
    replace: true,
    ready: { pattern: "Y3_HELPER_READY", timeoutMs: 15_000 },
  });
  const state = await readDaemonState(host);
  if (!state) throw new Error("Y3 helper daemon started but state file is unreadable.");
  return { proc, state };
}

async function resolveGameProgram(host) {
  const found = await host.which("y3-game");
  if (found) return { found: true, path: found, error: "" };
  return {
    found: false,
    path: "",
    suggestedCommand: GAME_CONFIG_CMD,
    error: `Game_x64h.exe not found. Configure it with: ${GAME_CONFIG_CMD} (or in Settings › Plugins › Y3 Dev Helper).`,
  };
}

async function inspectProject(host, pollRoute) {
  const config = await readConfig(host.data);
  const [target, gameBinary, gameProc, helperRef] = await Promise.all([
    resolveTarget(host.project, config),
    resolveGameProgram(host),
    host.process.get(GAME_ID).catch(() => null),
    getHelperRef(host),
  ]);
  const polled = helperRef ? await daemonFetch(host, helperRef.state, pollRoute).catch(() => null) : null;
  const h = polled?.status;
  const gameRunning = gameProc?.status === "running";
  const status = {
    project: target.projectDir ? { folder: target.projectDir, name: target.projectName, maps: target.maps ?? [] } : null,
    map: target.mapDir ? { name: target.mapName, dir: target.mapDir, id: target.mapId } : null,
    targetError: target.error ?? "",
    gameBinary,
    helper: h
      ? { port: h.helperPort, listening: h.listening === true, pid: h.pid, clients: h.clients ?? [], bufferedLines: h.bufferedLines ?? 0 }
      : { port: 0, listening: false, pid: null, clients: [], bufferedLines: 0 },
    game: {
      running: gameRunning,
      processes: gameRunning ? [{ pid: gameProc.pid ?? null, startedAt: gameProc.startedAt, program: gameProc.program }] : [],
      ...(gameProc && !gameRunning && gameProc.exitedAt
        ? { lastExit: { exitedAt: gameProc.exitedAt, exitCode: gameProc.exitCode ?? null, signal: gameProc.signal ?? null } }
        : {}),
    },
    config,
    cloudScript: Boolean(target.projectDir && existsSync(path.join(target.projectDir, "cloud_script"))),
    logCursor: polled?.cursor ?? 0,
  };
  return { status, lines: Array.isArray(polled?.lines) ? polled.lines : [], cursor: polled?.cursor ?? 0 };
}

function formatStatusText(status) {
  const lines = [
    status.project ? `Project: ${status.project.name} (${status.project.folder})` : "Project: not detected",
    status.map
      ? `Map: ${status.map.name}${status.map.id ? ` (#${status.map.id})` : ""} — ${status.map.dir}`
      : `Map: not detected${status.targetError ? ` (${status.targetError})` : ""}`,
    status.gameBinary.found ? `Game binary: ${status.gameBinary.path}` : `Game binary: missing — ${status.gameBinary.error}`,
    status.game.running
      ? `Game process: running (PID ${status.game.processes.map((p) => p.pid ?? "?").join(", ")})`
      : "Game process: stopped",
    status.helper.listening
      ? `Helper TCP daemon: listening on 127.0.0.1:${status.helper.port} (${status.helper.clients.length} client${status.helper.clients.length === 1 ? "" : "s"}, ${status.helper.bufferedLines} log lines)`
      : "Helper TCP daemon: stopped (starts automatically on launch)",
  ];
  if (status.helper.clients.length) {
    lines.push(`Connected clients: ${status.helper.clients.map((c) => `${c.name} [${c.playerId ?? "?"}]`).join(", ")}`);
  }
  return lines.join("\n");
}

async function runLaunch(host, input = {}, { restart = false } = {}) {
  let stopped = 0;
  if (restart) {
    host.progress("Stopping existing Y3 game process...");
    const res = await host.process.stop(GAME_ID);
    if (res.stopped) {
      stopped = 1;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  const config = await readConfig(host.data);
  const target = await resolveTarget(host.project, config);
  if (target.error) throw new Error(target.error);
  if (!target.mapDir || !target.mapId) throw new Error("No launchable Y3 map found (missing header.map or level id).");
  const gameBinary = await resolveGameProgram(host);
  if (!gameBinary.found) throw new Error(gameBinary.error);

  const { state } = await ensureHelper(host, config.helperPort);
  const port = state.helperPort;
  await writeHelperPort(target, port, host.project);

  const projectForLaunch = target.projectDir || target.mapDir;
  const pythonArgs = [
    "type@editor_game", "subtype@editor_game", `editor_map_path@${projectForLaunch}`,
    `level_id@${target.mapId}`, "release@true", "lua_dummy@sp ce",
    ...Object.entries(input?.luaArgs ?? {}).map(([k, v]) => `${k}@${v}`),
  ];
  const args = ["--dx11", "--start=Python", `--python-args=${pythonArgs.join(",")}`, "--plugin-config=Plugins-PyQt", "--console", "--luaconsole"];

  host.progress(`Launching Y3 game: ${target.projectName}/${target.mapName}...`);
  const proc = await host.process.start(GAME_ID, "y3-game", args, { replace: true });
  const data = {
    launched: true, pid: proc.pid ?? null, port, project: projectForLaunch,
    map: { name: target.mapName, dir: target.mapDir, id: target.mapId }, gameBinary: gameBinary.path,
    ...(restart ? { stopped } : {}),
  };
  return {
    text: `${restart ? "Restarted" : "Launched"} Y3 map ${data.map.name} (#${data.map.id}) — PID ${data.pid ?? "?"}, helper TCP port ${port}.`,
    data,
  };
}

export default [
  {
    name: "status",
    summary: "Report Y3 map target, Game_x64h.exe, running game process, and TCP helper daemon status",
    description: "Inspects the Y3 map project in this folder: project/map path and level id, y3-game binary availability, managed game process, persistent TCP helper daemon port, and connected game clients.",
    risk: "read",
    scope: "project",
    input: { type: "object", properties: {} },
    async run(_input, host) {
      const { status } = await inspectProject(host, "/poll?tail=0");
      return { text: formatStatusText(status), data: status };
    },
  },
  {
    name: "poll",
    summary: "Read Y3 status and incremental helper log lines for the project panel",
    risk: "read",
    scope: "project",
    agents: false,
    input: {
      type: "object",
      properties: { since: { type: "integer", minimum: 0, default: 0, description: "Return helper log lines strictly newer than this sequence number" } },
    },
    async run(input, host) {
      const data = await inspectProject(host, `/poll?since=${input.since ?? 0}&limit=300`);
      return { text: `Cursor ${data.cursor}, ${data.lines.length} new line(s).`, data };
    },
  },
  {
    name: "launch",
    summary: "Start the Y3 helper daemon, write helper_port.lua, and launch the Y3 game",
    description: "Ensures the persistent local TCP helper daemon is listening, writes `<map>/script/log/helper_port.lua`, and launches `Game_x64h.exe`.",
    risk: "write",
    scope: "project",
    input: luaArgsSchema,
    examples: [{ input: {}, about: "Launch the current Y3 map project" }],
    run: (input, host) => runLaunch(host, input),
  },
  {
    name: "stop",
    summary: "Stop the running Y3 game process started by this plugin",
    description: "Terminates the managed Y3 game process tree cleanly. Pass `--include-helper` to also stop the background TCP helper daemon.",
    risk: "write",
    scope: "project",
    input: {
      type: "object",
      properties: { includeHelper: { type: "boolean", default: false, description: "Also stop the persistent TCP helper daemon" } },
    },
    examples: [{ input: {}, about: "Stop the running Y3 game" }],
    async run(input, host) {
      const gameStop = await host.process.stop(GAME_ID);
      const helperStopped = input.includeHelper === true ? (await host.process.stop(HELPER_ID)).stopped : false;
      const text = gameStop.stopped
        ? `Stopped Y3 game process.${helperStopped ? " Also stopped helper daemon." : ""}`
        : helperStopped
          ? "No Y3 game was running; stopped helper daemon."
          : "No Y3 game process started by this plugin is currently running.";
      return { text, data: { stopped: gameStop.stopped ? 1 : 0, helperStopped } };
    },
  },
  {
    name: "restart",
    summary: "Stop the running Y3 game and relaunch it to pick up map/script edits",
    description: "Stops any running Y3 game started by this plugin, waits briefly for cleanup, updates helper_port.lua, and launches the game again.",
    risk: "write",
    scope: "project",
    input: luaArgsSchema,
    examples: [{ input: {}, about: "Restart the Y3 game after editing object tables or Lua scripts" }],
    run: (input, host) => runLaunch(host, input, { restart: true }),
  },
  {
    name: "logs",
    summary: "Read live helper logs or game script logs (<map>/script/.log)",
    description: "Reads recent log lines from `helper` (live game prints received by the TCP helper daemon) or `game` (newest files in `<map>/script/.log`).",
    risk: "read",
    scope: "project",
    input: {
      type: "object",
      properties: {
        source: { type: "string", enum: ["helper", "game"], default: "helper", description: "Log source: helper (live TCP daemon) or game (<map>/script/.log)" },
        lines: { type: "integer", minimum: 1, maximum: 2000, default: 120, description: "Maximum number of lines to return (1-2000, default 120)" },
      },
    },
    async run(input, host) {
      const source = input.source ?? "helper";
      const lines = input.lines ?? 120;
      if (source === "helper") {
        const helper = await getHelperRef(host);
        if (!helper) {
          const note = "Helper daemon is not running. Run `omg y3-dev-helper launch` first.";
          return { text: note, data: { source, lines: 0, text: "", note } };
        }
        const polled = await daemonFetch(host, helper.state, `/poll?tail=${lines}`);
        const text = (polled.lines ?? []).map((line) => `${line.at} ${line.text}`).join("\n");
        return { text: text || "(helper log is empty)", data: { source, lines: polled.lines?.length ?? 0, text } };
      }
      const target = await resolveTarget(host.project, await readConfig(host.data));
      const data = await readGameLogs(target, lines);
      return { text: data.text || data.note || "(log is empty)", data };
    },
  },
  {
    name: "exec",
    summary: "Execute a Lua console command in the connected Y3 game",
    description: "Sends a Lua console command (such as `1+2`, `print(y3.game)`, or `.rd`) to the running Y3 game through the TCP helper daemon and waits for acknowledgement.",
    risk: "write",
    scope: "project",
    positional: ["code"],
    input: {
      type: "object",
      properties: { code: { type: "string", minLength: 1, maxLength: 8000, description: "Lua command to run in the game's debug console, e.g. `1+2` or `print(y3.game)`" } },
      required: ["code"],
    },
    examples: [{ input: { code: "print(1 + 2)" }, about: "Run a Lua expression in the connected Y3 game" }],
    async run(input, host) {
      const code = String(input.code ?? "").trim();
      if (!code) throw new Error("code must not be empty.");
      const helper = await getHelperRef(host);
      if (!helper) throw new Error("Helper daemon is not running. Run `omg y3-dev-helper launch` first.");
      const response = await daemonFetch(host, helper.state, "/exec", { method: "POST", body: { code, timeoutMs: 8000 } });
      if (!response.sent) throw new Error(response.error || "Game is not connected or command failed.");
      const data = { sent: true, result: response.result ?? null, player: response.player ?? "", code };
      return {
        text: `Executed Lua command in ${data.player || "Y3 game"}: ${code}${data.result !== null ? `\nResult: ${JSON.stringify(data.result)}` : ""}`,
        data,
      };
    },
  },
  {
    name: "search",
    summary: "Search all 12 Y3 object table categories by name, key, or field path",
    description: "Searches `<map>/editor_table/*/*.json` across all 12 Y3 object types with `<map>/zhlanguage.json` Chinese name lookup. Supports `#关羽`, `#关羽.attack_phy`, numeric keys, and English field paths.",
    risk: "read",
    scope: "project",
    positional: ["query"],
    input: {
      type: "object",
      properties: {
        query: { type: "string", minLength: 1, maxLength: 200, description: "Search query: `#关羽`, `#关羽.attack_phy`, numeric key, or field path (separator `.` or `/`)" },
        limit: { type: "integer", minimum: 1, maximum: 100, default: 15, description: "Maximum matches to return (1-100, default 15)" },
      },
      required: ["query"],
    },
    async run(input, host) {
      const target = await resolveTarget(host.project, await readConfig(host.data));
      const data = await searchObjects(target, input);
      const lines = data.results.length
        ? data.results.map((r) => `[${r.typeLabel}/${r.type}] ${r.name} (key ${r.key}) — ${r.file}${r.field ? ` :: ${r.field} = ${r.value}` : ""}`)
        : [`No matching Y3 objects for "${data.query}" (scanned ${data.scanned} files in ${data.map}).`];
      if (data.truncated) lines.push("(results truncated; narrow your query)");
      return { text: lines.join("\n"), data };
    },
  },
];
