// Y3 Dev Helper project panel (OhMyGame v3).
// Uses window.omg (omg.call, omg.store, omg.subscribe, omg.state, omg.copy) and <omg-*> components.

const zh = String(document.documentElement.lang || "").toLowerCase().startsWith("zh");

const T = zh
  ? {
      launch: "启动游戏", restart: "重启", stop: "停止",
      tabLogs: "日志与终端", tabSearch: "物编搜索", tabMap: "地图与配置",
      srcLabel: "日志来源", sources: { helper: "助手实时日志", game: "游戏脚本 (script/.log)" },
      refreshLogs: "刷新", clearLog: "清空", logEmpty: "还没有日志。启动游戏后，这里的输出会实时出现。",
      codeLabel: "Lua 命令", codePlaceholder: "Lua 命令，如 1+2 或 print(y3.game)", exec: "执行",
      execHintDefault: "回车执行；输出会出现在助手实时日志里。", execSending: "已发送，等待游戏回执…", execDone: "已执行，输出会出现在助手日志里。",
      queryLabel: "物编搜索", queryPlaceholder: "#关羽 或 #关羽.attack_phy", search: "搜索", searching: "搜索中…",
      noMatch: (n) => `没有匹配的物编。已扫描 ${n} 个文件。`, truncated: "结果较多，已截断；把搜索词写得更具体一些。",
      copyFile: "复制文件路径", copyKey: "复制 key", copied: "已复制",
      mapSection: "地图与运行状态", cfgSection: "项目配置",
      lblProject: "项目", lblMap: "地图", lblMapPath: "地图目录", lblGameExe: "游戏程序",
      lblGame: "游戏进程", lblPort: "助手端口", lblClients: "已连接", lblCloud: "云脚本", copyMapPath: "复制地图路径",
      cfgMapLabel: "地图目录（项目内相对路径，留空自动检测）", cfgMapPlaceholder: "例如 maps/EntryMap",
      cfgPortLabel: "固定助手端口（0 表示自动选空闲端口）", cfgPortInvalid: "端口需为 0 到 65535 的整数。",
      saveCfg: "保存配置", cfgSaved: "已保存", notFound: "未识别", cloudOn: "已启用（cloud_script）", cloudOff: "无 cloud_script",
      gameRunning: (pids) => `运行中 · PID ${pids}`, gameStopped: "未运行",
      statusRunning: (n) => (n > 0 ? `运行中 · ${n} 已连接` : "游戏运行中"),
      statusListening: (p) => `等待连接 · :${p}`, statusIdle: "待机",
      portIdle: "未启动（启动游戏时自动监听）", noClient: "未连接",
      runHintIdle: "启动后游戏会自动连上助手，日志和 Lua 控制台随即可用。",
      runHintRunning: "改完物编或脚本后点“重启”即可验证；日志和 Lua 命令直接对应运行中的游戏。",
      noticeMissingExe: "未配置 Game_x64h.exe", noticePollError: "读取状态失败", copyCmd: "复制配置命令",
      reading: "读取中…", emptyText: "（空）",
      launchedMsg: (pid, port) => `已启动（PID ${pid ?? "?"}，端口 ${port}），等待游戏连接…`,
      stoppedMsg: (n) => (n ? "已停止游戏进程。" : "没有运行中的游戏进程。"),
      failedMsg: (label, err) => `${label}失败：${err || "未知错误"}`,
      detailLines: (r) => [`类型：${r.typeLabel}（${r.type}）`, `名称：${r.name}`, `key：${r.key}  ·  文件名：${r.id}`, `文件：${r.file}`, ...(r.field ? [`字段：${r.field} = ${r.value}`] : [])],
    }
  : {
      launch: "Launch", restart: "Restart", stop: "Stop",
      tabLogs: "Logs & Console", tabSearch: "Object Search", tabMap: "Map & Settings",
      srcLabel: "Log source", sources: { helper: "Helper live log", game: "Game script (script/.log)" },
      refreshLogs: "Refresh", clearLog: "Clear", logEmpty: "No logs yet. Launch the game to stream live helper output here.",
      codeLabel: "Lua command", codePlaceholder: "Lua command, e.g. 1+2 or print(y3.game)", exec: "Run",
      execHintDefault: "Press Enter to run; output appears in the helper log.", execSending: "Sending command to game…", execDone: "Executed; check the helper log for output.",
      queryLabel: "Object search", queryPlaceholder: "#关羽 or #关羽.attack_phy", search: "Search", searching: "Searching…",
      noMatch: (n) => `No matching objects found (scanned ${n} files).`, truncated: "Results truncated; narrow your query.",
      copyFile: "Copy file path", copyKey: "Copy key", copied: "Copied",
      mapSection: "Map & Runtime Status", cfgSection: "Project Settings",
      lblProject: "Project", lblMap: "Map", lblMapPath: "Map folder", lblGameExe: "Game binary",
      lblGame: "Game process", lblPort: "Helper port", lblClients: "Clients", lblCloud: "Cloud script", copyMapPath: "Copy map path",
      cfgMapLabel: "Map folder (project-relative, blank = auto-detect)", cfgMapPlaceholder: "e.g. maps/EntryMap",
      cfgPortLabel: "Preferred helper TCP port (0 = auto)", cfgPortInvalid: "Port must be an integer between 0 and 65535.",
      saveCfg: "Save", cfgSaved: "Saved", notFound: "Not detected", cloudOn: "Enabled (cloud_script)", cloudOff: "None",
      gameRunning: (pids) => `Running · PID ${pids}`, gameStopped: "Stopped",
      statusRunning: (n) => (n > 0 ? `Running · ${n} connected` : "Game running"),
      statusListening: (p) => `Listening :${p}`, statusIdle: "Idle",
      portIdle: "Not started (auto-starts on launch)", noClient: "None",
      runHintIdle: "Launch the game to auto-connect the helper daemon, live logs, and Lua console.",
      runHintRunning: "Click Restart after editing object tables or Lua scripts to verify changes.",
      noticeMissingExe: "Game_x64h.exe not configured", noticePollError: "Failed to read status", copyCmd: "Copy config command",
      reading: "Loading…", emptyText: "(empty)",
      launchedMsg: (pid, port) => `Launched (PID ${pid ?? "?"}, port ${port}), waiting for game connection…`,
      stoppedMsg: (n) => (n ? "Stopped game process." : "No running game process."),
      failedMsg: (label, err) => `${label} failed: ${err || "Unknown error"}`,
      detailLines: (r) => [`Type: ${r.typeLabel} (${r.type})`, `Name: ${r.name}`, `Key: ${r.key}  ·  File id: ${r.id}`, `File: ${r.file}`, ...(r.field ? [`Field: ${r.field} = ${r.value}`] : [])],
    };

const $ = (id) => document.getElementById(id);
const setText = (id, value) => { $(id).textContent = value || "—"; };

const logEl = $("log");
const logSourceEl = $("logSource");
const codeEl = $("code");
const queryEl = $("query");
const resultsEl = $("results");
const noticeEl = $("notice");
const copyCmdBtn = $("copyCmd");
const headerStatusEl = $("headerStatus");
const runHintEl = $("runHint");
const execHintEl = $("execHint");
const cfgMapPathEl = $("cfgMapPath");
const cfgPortEl = $("cfgPort");
const cfgHintEl = $("cfgHint");

for (const id of [
  "launch", "restart", "stop", "refreshLogs", "clearLog", "exec", "search",
  "copyFile", "copyKey", "copyMapPath", "saveCfg",
  "lblProject", "lblMap", "lblMapPath", "lblGameExe", "lblGame", "lblPort", "lblClients", "lblCloud",
]) $(id).textContent = T[id];

for (const [id, attr, key] of [
  ["tabLogs", "heading", "tabLogs"], ["tabSearch", "heading", "tabSearch"], ["tabMap", "heading", "tabMap"],
  ["mapSection", "heading", "mapSection"], ["cfgSection", "heading", "cfgSection"],
  ["logSource", "aria-label", "srcLabel"], ["log", "empty", "logEmpty"],
  ["code", "aria-label", "codeLabel"], ["code", "placeholder", "codePlaceholder"],
  ["query", "aria-label", "queryLabel"], ["query", "placeholder", "queryPlaceholder"],
  ["cfgMapPath", "label", "cfgMapLabel"], ["cfgMapPath", "placeholder", "cfgMapPlaceholder"],
  ["cfgPort", "label", "cfgPortLabel"],
]) $(id).setAttribute(attr, T[key]);

logSourceEl.append(...Object.entries(T.sources).map(([v, label]) => new Option(label, v, v === "helper", v === "helper")));
execHintEl.textContent = T.execHintDefault;
runHintEl.textContent = T.runHintIdle;

let cursor = 0;
let helperPid = null;
let helperText = "";
let source = "helper";
let pollTimer;
let refreshPromise = null;
let refreshQueued = false;
let searchToken = 0;
let hintUntil = 0;
let lastStatus = null;
let selectedResult = null;
let suggestedCmd = "";

const renderLog = () => { logEl.textContent = helperText.trimEnd(); };

function appendHelperLine(text) {
  helperText += `${text}\n`;
  const lines = helperText.split("\n");
  if (lines.length > 600) helperText = lines.slice(-500).join("\n");
}

function bindCopy(btn, getText, resetLabel) {
  btn.addEventListener("click", async () => {
    const text = getText();
    if (!text) return;
    await omg.copy(text).catch(() => {});
    btn.textContent = T.copied;
    setTimeout(() => { btn.textContent = resetLabel; }, 1500);
  });
}

function publishPanelState() {
  const mapLabel = lastStatus?.map ? `${lastStatus.map.name}${lastStatus.map.id ? ` (#${lastStatus.map.id})` : ""}` : "no Y3 map";
  const runLabel = lastStatus?.game?.running
    ? `game running (${lastStatus.helper?.clients?.length ?? 0} helper client(s))`
    : lastStatus?.helper?.listening ? `helper listening on :${lastStatus.helper.port}` : "idle";
  const sel = selectedResult ? `; selected ${selectedResult.typeLabel} "${selectedResult.name}" (${selectedResult.file})` : "";
  omg.state(`Y3 Dev Helper: ${mapLabel}, ${runLabel}${sel}`, {
    map: lastStatus?.map ?? null, gameRunning: Boolean(lastStatus?.game?.running),
    helperPort: lastStatus?.helper?.port ?? 0, clients: lastStatus?.helper?.clients ?? [],
    logSource: source, selectedObject: selectedResult ?? null,
  });
}

function showNotice(show, heading = "", message = "", command = "") {
  noticeEl.hidden = !show;
  suggestedCmd = command || "";
  if (!show) return;
  noticeEl.setAttribute("heading", heading);
  $("noticeBody").textContent = message;
  copyCmdBtn.textContent = T.copyCmd;
  copyCmdBtn.hidden = !suggestedCmd;
}

function renderStatus(status) {
  if (!status) return;
  lastStatus = status;
  setText("projectName", status.project ? status.project.name : T.notFound);
  setText("mapName", status.map ? `${status.map.name}${status.map.id ? ` (#${status.map.id})` : ""}` : T.notFound);
  setText("mapPath", status.map?.dir ?? "");
  $("copyMapPath").disabled = !status.map?.dir;
  setText("gameBinaryState", status.gameBinary.found ? status.gameBinary.path : status.gameBinary.error);
  setText("cloudState", status.cloudScript ? T.cloudOn : T.cloudOff);
  setText("gameState", status.game.running ? T.gameRunning(status.game.processes.map((p) => p.pid ?? "?").join(", ")) : T.gameStopped);
  setText("portState", status.helper.listening ? `127.0.0.1:${status.helper.port}` : T.portIdle);
  const clients = status.helper.clients ?? [];
  setText("clientState", clients.length ? clients.map((c) => `${c.name} [${c.playerId ?? "?"}]`).join(", ") : T.noClient);

  const [tone, label] = status.game.running
    ? [clients.length > 0 ? "good" : "busy", T.statusRunning(clients.length)]
    : status.helper.listening ? ["neutral", T.statusListening(status.helper.port)] : ["neutral", T.statusIdle];
  headerStatusEl.setAttribute("tone", tone);
  headerStatusEl.textContent = label;

  if (!status.gameBinary.found) showNotice(true, T.noticeMissingExe, status.gameBinary.error, status.gameBinary.suggestedCommand ?? "");
  else showNotice(false);

  if (status.targetError) runHintEl.textContent = status.targetError;
  else if (Date.now() >= hintUntil) runHintEl.textContent = status.game.running ? T.runHintRunning : T.runHintIdle;
  publishPanelState();
}

function schedulePoll() {
  clearTimeout(pollTimer);
  pollTimer = undefined;
  if (!document.hidden && (lastStatus?.game?.running || lastStatus?.helper?.listening)) {
    pollTimer = setTimeout(() => void refresh(), 2000);
  }
}

async function runRefresh() {
  clearTimeout(pollTimer);
  pollTimer = undefined;
  try {
    const requestedCursor = cursor;
    let payload = (await omg.call("y3_dev_helper_poll", { since: requestedCursor }))?.data;
    if (!payload) return;

    const nextPid = payload.status?.helper?.pid ?? null;
    const restarted = nextPid !== null && ((helperPid !== null && nextPid !== helperPid) || (payload.cursor ?? 0) < cursor);
    if (restarted) {
      cursor = 0;
      helperPid = nextPid;
      if (requestedCursor > 0) {
        payload = (await omg.call("y3_dev_helper_poll", { since: 0 }))?.data;
        if (!payload) return;
      }
    }

    const finalPid = payload.status?.helper?.pid ?? null;
    helperPid = finalPid;
    if (finalPid === null) cursor = 0;

    if (Array.isArray(payload.lines) && payload.lines.length > 0) {
      let added = false;
      for (const line of payload.lines) {
        if (typeof line?.seq === "number" && line.seq <= cursor) continue;
        appendHelperLine(`${line.at} ${line.text}`);
        if (typeof line?.seq === "number") cursor = line.seq;
        added = true;
      }
      if (added && source === "helper") renderLog();
    }
    if (finalPid !== null && typeof payload.cursor === "number" && payload.cursor > cursor) cursor = payload.cursor;
    renderStatus(payload.status);
  } catch (error) {
    showNotice(true, T.noticePollError, error?.message ?? String(error));
  } finally {
    schedulePoll();
  }
}

function refresh() {
  if (refreshPromise) { refreshQueued = true; return refreshPromise; }
  refreshPromise = (async () => {
    do { refreshQueued = false; await runRefresh(); } while (refreshQueued);
  })().finally(() => { refreshPromise = null; });
  return refreshPromise;
}

async function loadConfig() {
  try {
    const values = (await omg.store.get()) ?? {};
    cfgMapPathEl.value = typeof values.mapPath === "string" ? values.mapPath : "";
    const port = Number.parseInt(String(values.helperPort ?? "0"), 10);
    cfgPortEl.value = String(Number.isInteger(port) && port >= 0 && port <= 65535 ? port : 0);
  } catch {}
}

async function saveSettings() {
  const mapPath = String(cfgMapPathEl.value ?? "").trim();
  const rawPort = String(cfgPortEl.value ?? "").trim();
  const helperPort = rawPort === "" ? 0 : Number.parseInt(rawPort, 10);
  if (!Number.isInteger(helperPort) || helperPort < 0 || helperPort > 65535) {
    cfgHintEl.textContent = T.cfgPortInvalid;
    return;
  }
  cfgPortEl.value = String(helperPort);
  cfgHintEl.textContent = "";
  try {
    if (mapPath) await omg.store.set("mapPath", mapPath);
    else await omg.store.remove("mapPath");
    if (helperPort > 0) await omg.store.set("helperPort", helperPort);
    else await omg.store.remove("helperPort");
    cfgHintEl.textContent = T.cfgSaved;
    void refresh();
  } catch (error) {
    cfgHintEl.textContent = String(error?.message ?? error);
  }
}

async function loadLogSource(next) {
  source = next;
  publishPanelState();
  if (next === "helper") return renderLog();
  logEl.textContent = T.reading;
  try {
    const res = await omg.call("y3_dev_helper_logs", { source: next, lines: 200 });
    logEl.textContent = res?.data?.text?.trim() || res?.data?.note || res?.text || T.emptyText;
  } catch (error) {
    logEl.textContent = String(error?.message ?? error);
  }
}

async function execute() {
  const code = (codeEl.value ?? "").trim();
  if (!code) return;
  execHintEl.textContent = T.execSending;
  codeEl.setAttribute("disabled", "");
  try {
    await omg.call("y3_dev_helper_exec", { code });
    appendHelperLine(`${new Date().toTimeString().slice(0, 8)} > ${code}`);
    if (source === "helper") renderLog();
    execHintEl.textContent = T.execDone;
    codeEl.value = "";
    void refresh();
  } catch (error) {
    execHintEl.textContent = String(error?.message ?? error);
  } finally {
    codeEl.removeAttribute("disabled");
  }
}

function appendEmptyRow(text) {
  const row = document.createElement("div");
  row.className = "emptyRow";
  row.textContent = text;
  resultsEl.append(row);
}

function renderResults(data) {
  resultsEl.replaceChildren();
  if (!data?.results?.length) return appendEmptyRow(T.noMatch(data?.scanned ?? 0));
  const list = document.createElement("omg-list");
  for (const result of data.results) {
    const item = document.createElement("omg-list-item");
    item.className = "resultRow";
    item.setAttribute("heading", result.name);
    const parts = [`${result.typeLabel} · key ${result.key}`, ...(result.field ? [`${result.field} = ${result.value}`] : [])];
    item.setAttribute("description", parts.join(" · "));
    item.addEventListener("click", () => {
      selectedResult = result;
      $("objectDetail").textContent = T.detailLines(result).join("\n");
      $("detailBox").hidden = false;
      publishPanelState();
    });
    list.append(item);
  }
  resultsEl.append(list);
  if (data.truncated) appendEmptyRow(T.truncated);
}

async function search() {
  const query = (queryEl.value ?? "").trim();
  if (!query) return;
  const token = ++searchToken;
  selectedResult = null;
  $("detailBox").hidden = true;
  resultsEl.replaceChildren();
  appendEmptyRow(T.searching);
  try {
    const res = await omg.call("y3_dev_helper_search", { query, limit: 15 });
    if (token === searchToken) renderResults(res?.data);
  } catch (error) {
    if (token !== searchToken) return;
    resultsEl.replaceChildren();
    appendEmptyRow(String(error?.message ?? error));
  }
}

const onEnter = (el, fn) => el.addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); void fn(); }
});

logSourceEl.addEventListener("change", () => void loadLogSource(logSourceEl.value || "helper"));
$("refreshLogs").addEventListener("click", () => void (source === "helper" ? refresh() : loadLogSource(source)));
$("clearLog").addEventListener("click", () => {
  if (source === "helper") { helperText = ""; renderLog(); }
  else logEl.textContent = "";
});
$("exec").addEventListener("click", () => void execute());
onEnter(codeEl, execute);
$("search").addEventListener("click", () => void search());
onEnter(queryEl, search);
$("saveCfg").addEventListener("click", () => void saveSettings());

bindCopy(copyCmdBtn, () => suggestedCmd, T.copyCmd);
bindCopy($("copyMapPath"), () => lastStatus?.map?.dir, T.copyMapPath);
bindCopy($("copyFile"), () => selectedResult?.file, T.copyFile);
bindCopy($("copyKey"), () => (selectedResult?.key ? String(selectedResult.key) : ""), T.copyKey);

for (const id of ["launch", "restart", "stop"]) {
  const button = $(id);
  button.addEventListener("omg-command-result", (event) => {
    const data = event.detail?.result?.data;
    hintUntil = Date.now() + 8000;
    runHintEl.textContent = id === "stop" ? T.stoppedMsg(data?.stopped ?? 0) : T.launchedMsg(data?.pid, data?.port);
    void refresh();
  });
  button.addEventListener("omg-command-error", (event) => {
    hintUntil = Date.now() + 8000;
    runHintEl.textContent = T.failedMsg(T[id], event.detail?.error?.message ?? event.detail?.error);
  });
}

omg.subscribe(["process.changed"], () => void refresh());
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { clearTimeout(pollTimer); pollTimer = undefined; }
  else void refresh();
});

renderLog();
void loadConfig();
void refresh();
