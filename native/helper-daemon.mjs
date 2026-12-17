// Persistent Y3-Helper TCP daemon + loopback HTTP control API (`GET /poll`, `POST /exec`).
// Spawned via `host.process.start("helper", "node", [daemonFile, stateFile, preferredPort])`
// so the TCP listener outlives v3's 60s plugin idle timeout and stops automatically on project close.

import { randomBytes } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import net from "node:net";
import path from "node:path";

const LOCAL_HOST = "127.0.0.1";
const MAX_HELPER_LINES = 3000;
const MAX_FRAME_BYTES = 8 * 1024 * 1024;
const MAX_HTTP_BODY = 1024 * 1024;
const NOOP_METHODS = new Set([
  "prepareForRestart", "command", "showInputBox", "inputBoxValidate", "createTreeView",
  "removeTreeView", "refreshTreeNode", "changeTreeNodeVisible", "clickTreeNode",
  "changeTreeNodeExpanded", "changeTreeNodeCheckBox", "createTracy",
]);

const stateFile = process.argv[2];
if (!stateFile) {
  console.error("Usage: helper-daemon.mjs <state-file> [preferred-port]");
  process.exit(2);
}
const clampInt = (raw, fallback, min, max) => {
  const n = Number.parseInt(String(raw ?? ""), 10);
  return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : fallback;
};
const preferredPort = clampInt(process.argv[3], 0, 0, 65535);

const token = randomBytes(16).toString("hex");
const connections = new Set();
const pendingRequests = new Map();
const helperLines = [];
let lineSeq = 0;
let nextRequestId = 1;
let helperServer = null;
let controlServer = null;
let helperPort = 0;
let controlPort = 0;
let shuttingDown = false;

function addLine(text) {
  const at = new Date().toTimeString().slice(0, 8);
  for (const part of String(text ?? "").replace(/\r\n/g, "\n").split("\n")) {
    helperLines.push({ seq: ++lineSeq, at, text: part });
  }
  if (helperLines.length > MAX_HELPER_LINES) helperLines.splice(0, helperLines.length - MAX_HELPER_LINES);
}

function frame(payload) {
  const body = Buffer.from(JSON.stringify(payload), "utf8");
  const head = Buffer.alloc(4);
  head.writeUInt32BE(body.length, 0);
  return Buffer.concat([head, body]);
}

function reply(connection, id, result, error) {
  if (id === undefined || id === null) return;
  try { connection.socket.write(frame({ id, result, error })); } catch {}
}

function handleGameMessage(connection, message) {
  if (message && typeof message.method === "string") {
    const params = message.params ?? {};
    if (message.method === "print") {
      addLine(params.message ?? "");
      reply(connection, message.id, null);
    } else if (message.method === "updatePlayer") {
      connection.name = String(params.name ?? "Game");
      connection.playerId = params.id ?? null;
      connection.multiMode = params.multiMode === true;
      addLine(`Connected: ${connection.name} [${connection.playerId ?? "?"}]${connection.multiMode ? " (multi)" : ""}`);
      reply(connection, message.id, null);
    } else if (NOOP_METHODS.has(message.method)) {
      reply(connection, message.id, null);
    } else {
      reply(connection, message.id, null, `Unsupported helper method: ${message.method}`);
    }
    return;
  }
  const waiting = message?.id !== undefined ? pendingRequests.get(message.id) : null;
  if (waiting) {
    pendingRequests.delete(message.id);
    waiting.resolve({ result: message.result, error: message.error });
  }
}

function onSocketData(connection, chunk) {
  connection.buffer = Buffer.concat([connection.buffer, chunk]);
  while (connection.buffer.length >= 4) {
    const length = connection.buffer.readUInt32BE(0);
    if (length > MAX_FRAME_BYTES) {
      connection.buffer = Buffer.alloc(0);
      addLine("Dropped oversized TCP frame from game connection.");
      return;
    }
    if (connection.buffer.length < 4 + length) return;
    const body = connection.buffer.subarray(4, 4 + length).toString("utf8");
    connection.buffer = connection.buffer.subarray(4 + length);
    try { handleGameMessage(connection, JSON.parse(body)); } catch {}
  }
}

function rejectPendingFor(connection, reason) {
  for (const [id, waiting] of pendingRequests) {
    if (waiting.connection !== connection) continue;
    pendingRequests.delete(id);
    waiting.resolve({ error: reason });
  }
}

function listen(server, port) {
  return new Promise((resolve, reject) => {
    const onError = (err) => { server.off("listening", onReady); reject(err); };
    const onReady = () => { server.off("error", onError); resolve(server); };
    server.once("error", onError);
    server.once("listening", onReady);
    server.listen(port, LOCAL_HOST);
  });
}

function createHelperServer(port) {
  const server = net.createServer((socket) => {
    const connection = { socket, buffer: Buffer.alloc(0), name: "Game", playerId: null, multiMode: false };
    connections.add(connection);
    addLine("Game connected to helper.");
    socket.on("data", (chunk) => onSocketData(connection, chunk));
    socket.on("close", () => {
      if (connections.delete(connection)) addLine(`Disconnected: ${connection.name}`);
      rejectPendingFor(connection, "Game disconnected.");
    });
    socket.on("error", () => {
      connections.delete(connection);
      rejectPendingFor(connection, "Game connection error.");
    });
  });
  return listen(server, port).then((bound) => {
    bound.on("error", (err) => addLine(`Helper server error: ${err.message}`));
    return bound;
  });
}

function connectedGame() {
  for (const c of connections) if (c.playerId !== null || c.name !== "Game") return c;
  return connections.values().next().value ?? null;
}

function requestGame(method, params, timeoutMs = 8000) {
  const connection = connectedGame();
  if (!connection) return Promise.resolve({ error: "No connected game. Launch the game first.", player: "" });
  const id = nextRequestId++;
  const ms = clampInt(timeoutMs, 8000, 500, 30_000);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingRequests.delete(id);
      resolve({ error: "Game did not reply before timeout.", player: connection.name });
    }, ms);
    pendingRequests.set(id, {
      connection,
      resolve: (value) => { clearTimeout(timer); resolve({ ...value, player: connection.name }); },
    });
    try {
      connection.socket.write(frame({ method, id, params }));
    } catch (error) {
      clearTimeout(timer);
      pendingRequests.delete(id);
      resolve({ error: String(error?.message ?? error), player: connection.name });
    }
  });
}

const statusPayload = () => ({
  pid: process.pid,
  helperPort,
  controlPort,
  listening: Boolean(helperServer),
  clients: [...connections].map(({ name, playerId, multiMode }) => ({ name, playerId, multiMode })),
  bufferedLines: helperLines.length,
  cursor: lineSeq,
});

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_HTTP_BODY) { req.destroy(); reject(new Error("Request body too large")); return; }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
      catch { reject(new Error("Invalid JSON body")); }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload), "utf8");
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "content-length": String(body.length) });
  res.end(body);
}

function createControlServer() {
  const server = http.createServer(async (req, res) => {
    if (req.headers["x-y3-token"] !== token) return sendJson(res, 403, { ok: false, error: "Forbidden" });
    const url = new URL(req.url || "/", `http://${LOCAL_HOST}`);
    try {
      if (req.method === "GET" && url.pathname === "/poll") {
        let lines;
        if (url.searchParams.has("tail")) {
          const tail = clampInt(url.searchParams.get("tail"), 120, 0, 2000);
          lines = tail === 0 ? [] : helperLines.slice(-tail);
        } else {
          const since = clampInt(url.searchParams.get("since"), 0, 0, Number.MAX_SAFE_INTEGER);
          const limit = clampInt(url.searchParams.get("limit"), 300, 1, 2000);
          lines = helperLines.filter((line) => line.seq > since).slice(-limit);
        }
        return sendJson(res, 200, { ok: true, status: statusPayload(), lines, cursor: lineSeq });
      }
      if (req.method === "POST" && url.pathname === "/exec") {
        const body = await readJsonBody(req);
        const code = String(body?.code ?? "").trim();
        if (!code) return sendJson(res, 400, { ok: false, sent: false, error: "code must not be empty." });
        const r = await requestGame("command", { data: code }, body?.timeoutMs ?? 8000);
        return sendJson(res, 200, {
          ok: !r.error, sent: !r.error, error: r.error ?? "", result: r.result ?? null, player: r.player ?? "",
        });
      }
      sendJson(res, 404, { ok: false, error: "Not found" });
    } catch (error) {
      sendJson(res, 500, { ok: false, error: String(error?.message ?? error) });
    }
  });
  return listen(server, 0);
}

async function writeStateFile() {
  await mkdir(path.dirname(stateFile), { recursive: true });
  const tmp = `${stateFile}.${process.pid}.tmp`;
  await writeFile(
    tmp,
    JSON.stringify({ helperPort, controlPort, token, pid: process.pid, startedAt: new Date().toISOString() }),
    "utf8",
  );
  await rename(tmp, stateFile);
}

async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const c of connections) { try { c.socket.destroy(); } catch {} }
  connections.clear();
  for (const waiting of pendingRequests.values()) waiting.resolve({ error: "Helper daemon is stopping." });
  pendingRequests.clear();
  await Promise.all([
    new Promise((resolve) => (helperServer ? helperServer.close(resolve) : resolve())),
    new Promise((resolve) => (controlServer ? controlServer.close(resolve) : resolve())),
  ]);
  await rm(stateFile, { force: true }).catch(() => {});
  process.exit(0);
}

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());

try {
  helperServer = await createHelperServer(preferredPort).catch((err) => {
    if (preferredPort === 0) throw err;
    return createHelperServer(0);
  });
  helperPort = helperServer.address().port;
  addLine(`Helper listening on ${LOCAL_HOST}:${helperPort}; waiting for game connection.`);
  controlServer = await createControlServer();
  controlPort = controlServer.address().port;
  await writeStateFile();
  process.stdout.write(`Y3_HELPER_READY ${helperPort} ${controlPort}\n`);
} catch (error) {
  console.error(`Y3 helper daemon failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
