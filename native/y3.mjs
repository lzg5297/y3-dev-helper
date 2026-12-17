// Pure Node filesystem helpers for Y3 map projects (strictly within host.project & host.data).
// Zero child_process imports and zero filesystem access outside host.project / host.data.

import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

export const OBJECT_TYPES = [
  ["unit", "editorunit", "单位"],
  ["ability", "abilityall", "技能"],
  ["item", "editoritem", "物品"],
  ["modifier", "modifierall", "魔法效果"],
  ["destructible", "editordestructible", "可破坏物"],
  ["projectile", "projectileall", "投射物"],
  ["tech", "technologyall", "科技"],
  ["decoration", "editordecoration", "装饰物"],
  ["sound", "soundall", "声音"],
  ["state", "stateall", "状态"],
  ["store", "storeall", "商店"],
  ["physics", "editorphysicsobject", "物理对象"],
];

const objectCache = new Map();
const namesCache = new Map();

export function normalizePathKey(value, platform = process.platform) {
  if (!value) return "";
  const resolved = path.resolve(value);
  return platform === "win32" ? resolved.replaceAll("\\", "/").toLowerCase() : resolved;
}

export function isWithinDir(root, candidate) {
  const rel = path.relative(path.resolve(root), path.resolve(candidate));
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
}

export const readText = (file) => readFile(file, "utf8").catch(() => "");

export async function readJson(file) {
  const text = await readText(file);
  try { return text.trim() ? JSON.parse(text) : null; } catch { return null; }
}

// ------------------------------------------------------------ store.json (RO)

export async function readConfig(dataDir) {
  const raw = dataDir ? await readJson(path.join(dataDir, "store.json")) : null;
  const store = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const mapPath = typeof store.mapPath === "string" ? store.mapPath.trim() : "";
  const port = Number.parseInt(String(store.helperPort ?? "0"), 10);
  return { mapPath, helperPort: Number.isInteger(port) && port >= 0 && port <= 65535 ? port : 0 };
}

// ------------------------------------------------------- project / map lookup

function findProjectDir(startDir, boundaryRoot) {
  let dir = path.resolve(startDir);
  const limit = path.resolve(boundaryRoot);
  for (let i = 0; i < 20 && isWithinDir(limit, dir); i += 1) {
    if (existsSync(path.join(dir, "header.project"))) return dir;
    if (dir === limit) break;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return "";
}

async function readMapId(mapDir) {
  return (await readText(path.join(mapDir, "header.map"))).match(/"id"\s*:\s*"?(\d+)/)?.[1] ?? "";
}

async function listProjectMaps(projectDir) {
  const dir = path.join(projectDir, "maps");
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const maps = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const mapDir = path.join(dir, entry.name);
    if (existsSync(path.join(mapDir, "header.map"))) {
      maps.push({ name: entry.name, dir: mapDir, id: await readMapId(mapDir) });
    }
  }
  return maps;
}

async function targetFromDir(dir, boundaryRoot) {
  if (!dir || !isWithinDir(boundaryRoot, dir) || !existsSync(dir)) return null;
  if (existsSync(path.join(dir, "header.map"))) {
    const projectDir = findProjectDir(path.dirname(dir), boundaryRoot);
    return {
      mapDir: dir, mapName: path.basename(dir), mapId: await readMapId(dir),
      projectDir, projectName: projectDir ? path.basename(projectDir) : path.basename(path.dirname(dir)), maps: [],
    };
  }
  if (existsSync(path.join(dir, "header.project"))) {
    const maps = await listProjectMaps(dir);
    const entryId = (await readText(path.join(dir, "header.project"))).match(/"entry_map"\s*:\s*\{[\s\S]{0,600}?"id"\s*:\s*"?(\d+)/)?.[1] ?? "";
    const map = maps.find((item) => item.id === entryId) ?? maps[0] ?? null;
    return {
      projectDir: dir, projectName: path.basename(dir),
      mapDir: map?.dir ?? "", mapName: map?.name ?? "", mapId: map?.id ?? "",
      maps: maps.map(({ name, id }) => ({ name, id })),
    };
  }
  return null;
}

export async function resolveTarget(projectRoot, config = {}) {
  const root = path.resolve(projectRoot);
  const override = String(config.mapPath ?? "").trim();
  if (override) {
    const dir = path.isAbsolute(override) ? path.resolve(override) : path.resolve(root, override);
    if (!isWithinDir(root, dir)) return { error: `mapPath must stay inside the project folder: ${override}`, projectDir: "", mapDir: "" };
    return (await targetFromDir(dir, root)) ?? { error: `Invalid map folder (missing header.map or header.project): ${dir}`, projectDir: "", mapDir: "" };
  }
  const direct = await targetFromDir(root, root);
  if (direct) return direct;
  const maps = await listProjectMaps(root);
  if (maps.length > 0) {
    return {
      projectDir: "", projectName: path.basename(root),
      mapDir: maps[0].dir, mapName: maps[0].name, mapId: maps[0].id,
      maps: maps.map(({ name, id }) => ({ name, id })),
    };
  }
  return { error: "No Y3 map found (expected header.project with maps/ or header.map).", projectDir: "", mapDir: "" };
}

export async function writeHelperPort(target, port, projectRoot) {
  if (!target?.mapDir) return [];
  const files = [path.join(target.mapDir, "script", "log", "helper_port.lua")];
  if (target.projectDir && isWithinDir(projectRoot, target.projectDir)) {
    const globalScript = path.join(target.projectDir, "global_script");
    if (existsSync(globalScript)) files.push(path.join(globalScript, "log", "helper_port.lua"));
  }
  for (const file of files) {
    if (!isWithinDir(projectRoot, file)) throw new Error(`Refusing to write outside project directory: ${file}`);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, `return ${port}`, "utf8");
  }
  return files;
}

// ----------------------------------------------------------------------- logs

async function tailFile(file, lineCount) {
  const text = await readText(file);
  if (!text) return [];
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  return lines.slice(Math.max(0, lines.length - lineCount));
}

export async function readGameLogs(target, count) {
  if (target.error || !target.mapDir) throw new Error(target.error ?? "No Y3 map detected.");
  const dir = path.join(target.mapDir, "script", ".log");
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const files = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".log")) continue;
    const file = path.join(dir, entry.name);
    const info = await stat(file).catch(() => null);
    if (info) files.push({ name: entry.name, file, at: info.mtimeMs });
  }
  const newest = files.sort((a, b) => b.at - a.at).slice(0, 2);
  if (!newest.length) return { source: "game", lines: 0, files: [], text: "", note: "No game script logs yet (<map>/script/.log)." };
  const chunks = [];
  for (const item of newest.slice().reverse()) chunks.push(`=== ${item.name} ===`, ...(await tailFile(item.file, count)));
  return { source: "game", lines: chunks.length, files: newest.map((item) => item.file), text: chunks.join("\n") };
}

// -------------------------------------------------------------- object search

function cleanText(value) {
  return String(value ?? "")
    .replace(/<br\s*\/?>|<\/(p|div)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&amp;/gi, "&")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

async function loadNames(mapDir) {
  const file = path.join(mapDir, "zhlanguage.json");
  const info = await stat(file).catch(() => null);
  if (!info) return {};
  const cached = namesCache.get(mapDir);
  if (cached?.mtimeMs === info.mtimeMs) return cached.names;
  const names = (await readJson(file)) ?? {};
  namesCache.set(mapDir, { mtimeMs: info.mtimeMs, names });
  return names;
}

async function loadObject(file) {
  const info = await stat(file).catch(() => null);
  if (!info) return null;
  const cached = objectCache.get(file);
  if (cached?.mtimeMs === info.mtimeMs && cached.size === info.size) return cached.data;
  const data = await readJson(file);
  if (!data || typeof data !== "object") return null;
  objectCache.set(file, { mtimeMs: info.mtimeMs, size: info.size, data });
  return data;
}

function objectName(object, names) {
  const raw = object?.name ?? object?.editor_name ?? object?.display_name;
  if (typeof raw === "number") return cleanText(names[String(raw)] ?? "");
  if (typeof raw === "string") return /^-?\d+$/.test(raw.trim()) ? cleanText(names[raw.trim()] ?? "") : cleanText(raw);
  return "";
}

function resolveField(object, fieldPath) {
  const segments = String(fieldPath).split(/[./]/).filter(Boolean);
  if (!segments.length) return null;
  let node = object;
  const used = [];
  for (const segment of segments) {
    if (!node || typeof node !== "object") return null;
    let key = segment;
    if (!(key in node)) {
      const normalized = segment.replace(/_/g, "").toLowerCase();
      key = Object.keys(node).find((c) => c.replace(/_/g, "").toLowerCase() === normalized);
      if (!key) return null;
    }
    node = node[key];
    used.push(key);
  }
  return { path: used.join("."), value: node };
}

function formatValue(value) {
  if (typeof value === "string") return value;
  if (value === null || typeof value !== "object") return String(value);
  const text = JSON.stringify(value);
  return text.length > 240 ? `${text.slice(0, 240)}…` : text;
}

export async function searchObjects(target, input = {}) {
  const rawQuery = String(input.query ?? "").trim();
  const limit = input.limit ?? 15;
  if (!rawQuery) throw new Error("Query must not be empty (e.g. #关羽 or #关羽.attack_phy).");
  if (target.error || !target.mapDir) throw new Error(target.error ?? "No Y3 map detected.");

  const query = rawQuery.startsWith("#") ? rawQuery.slice(1) : rawQuery;
  const names = await loadNames(target.mapDir);
  const attempts = [];
  for (let i = query.length - 1; i > 0; i -= 1) {
    if (query[i] === "." || query[i] === "/") attempts.push({ name: query.slice(0, i).trim(), field: query.slice(i + 1) });
  }
  if (!attempts.length) attempts.push({ name: query.trim(), field: "" });

  const results = [];
  let scanned = 0;
  let truncated = false;

  outer: for (const [typeId, dirName, typeLabel] of OBJECT_TYPES) {
    const dir = path.join(target.mapDir, "editor_table", dirName);
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => null);
    if (!entries) continue;
    const files = entries
      .filter((e) => e.isFile() && e.name.endsWith(".json"))
      .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
    for (const entry of files) {
      if (++scanned > 6000) { truncated = true; break outer; }
      const file = path.join(dir, entry.name);
      const object = await loadObject(file);
      if (!object) continue;
      const id = entry.name.replace(/\.json$/i, "");
      const key = String(object.key ?? object._ref_ ?? object.uid ?? id);
      const name = objectName(object, names);
      const haystack = `${name}\n${id}\n${key}`.toLowerCase();
      for (const attempt of attempts) {
        if (attempt.name && !haystack.includes(attempt.name.toLowerCase())) continue;
        const field = attempt.field ? resolveField(object, attempt.field) : null;
        if (attempt.field && !field) continue;
        results.push({
          type: typeId, typeLabel, id, key, name: name || "(unnamed)",
          ...(field ? { field: field.path, value: formatValue(field.value) } : {}),
          file: path.relative(target.mapDir, file).replace(/\\/g, "/"),
        });
        break;
      }
      if (results.length >= limit) { truncated = true; break outer; }
    }
  }
  return { query: rawQuery, map: target.mapName, scanned, truncated, count: results.length, results };
}
