import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** @typedef {{ maps: string[], characters: string[] }} ThemeIndex */

const EMPTY_INDEX = /** @type {ThemeIndex} */ ({ maps: [], characters: [] });

/**
 * @param {string} themeJsonPath
 * @returns {{ type: "map" | "character", id: string | null } | null}
 */
function readThemeMeta(themeJsonPath) {
  try {
    const text = fs.readFileSync(themeJsonPath, "utf8");
    const doc = JSON.parse(text);
    if (typeof doc !== "object" || doc === null || Array.isArray(doc)) {
      return null;
    }
    const type = doc.type;
    if (type !== "map" && type !== "character") {
      return null;
    }
    const id = typeof doc.id === "string" ? doc.id : null;
    return { type, id };
  } catch {
    return null;
  }
}

/**
 * @param {string} parentDir
 * @param {{ exclude?: string[] }} [options]
 * @returns {ThemeIndex}
 */
function collectThemes(parentDir, options = {}) {
  const exclude = new Set(options.exclude ?? []);
  /** @type {string[]} */
  const maps = [];
  /** @type {string[]} */
  const characters = [];

  if (!fs.existsSync(parentDir)) {
    return { maps, characters };
  }

  for (const entry of fs.readdirSync(parentDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || exclude.has(entry.name)) {
      continue;
    }

    const themeJsonPath = path.join(parentDir, entry.name, "theme.json");
    if (!fs.existsSync(themeJsonPath)) {
      continue;
    }

    const meta = readThemeMeta(themeJsonPath);
    if (meta === null) {
      continue;
    }

    const id = meta.id ?? entry.name;
    if (meta.type === "map") {
      maps.push(id);
    } else {
      characters.push(id);
    }
  }

  maps.sort();
  characters.sort();
  return { maps, characters };
}

/**
 * @param {string} filePath
 * @param {ThemeIndex} data
 */
function writeJsonIndex(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

/**
 * @param {string} root
 * @returns {{
 *   builtinPath: string,
 *   builtin: ThemeIndex,
 *   local: ThemeIndex,
 *   wroteLocalIndex: boolean,
 *   localPath: string | null,
 * }}
 */
export function writeThemeIndex(root) {
  const resolvedRoot = path.resolve(root);
  const themesDir = path.join(resolvedRoot, "themes");
  const builtin = collectThemes(themesDir, { exclude: ["local"] });
  const builtinPath = path.join(themesDir, "index.json");
  writeJsonIndex(builtinPath, builtin);

  const localDir = path.join(themesDir, "local");
  let local = EMPTY_INDEX;
  let wroteLocalIndex = false;
  let localPath = null;

  if (fs.existsSync(localDir) && fs.statSync(localDir).isDirectory()) {
    local = collectThemes(localDir);
    localPath = path.join(localDir, "index.json");
    writeJsonIndex(localPath, local);
    wroteLocalIndex = true;
  }

  return {
    builtinPath,
    builtin,
    local,
    wroteLocalIndex,
    localPath,
  };
}

/**
 * @param {string[]} argv
 * @returns {string | null}
 */
function parseRootArg(argv) {
  for (let index = 2; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === "--root") {
      const next = argv[index + 1];
      if (next === undefined) {
        throw new Error("Missing value for --root");
      }
      return next;
    }
  }
  return null;
}

function runCli() {
  const repoRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "..",
  );
  const root = parseRootArg(process.argv) ?? repoRoot;
  writeThemeIndex(root);
}

const executedDirectly =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (executedDirectly) {
  runCli();
}
