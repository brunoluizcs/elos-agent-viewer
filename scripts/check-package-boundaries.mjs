import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** @type {Record<string, string[]>} */
const FORBIDDEN_BY_PREFIX = {
  "packages/domain": ["react", "react-dom", "@agent-viewer/adapter-cursor"],
  "packages/renderer-port": [
    "react",
    "react-dom",
    "@agent-viewer/adapter-cursor",
  ],
  "packages/state-engine": ["@agent-viewer/adapter-cursor"],
  "apps/viewer": ["@agent-viewer/adapter-cursor"],
};

const SOURCE_EXTENSIONS = new Set([".ts", ".tsx", ".mts", ".cts"]);

/**
 * @param {string} relativePath POSIX-style path relative to repo root
 * @returns {string[] | null}
 */
export function forbiddenImportsForPath(relativePath) {
  const normalized = relativePath.split(path.sep).join("/");
  let matchedPrefix = null;
  let matchedForbidden = null;

  for (const [prefix, forbidden] of Object.entries(FORBIDDEN_BY_PREFIX)) {
    if (
      normalized === prefix ||
      normalized.startsWith(`${prefix}/`)
    ) {
      if (!matchedPrefix || prefix.length > matchedPrefix.length) {
        matchedPrefix = prefix;
        matchedForbidden = forbidden;
      }
    }
  }

  return matchedForbidden;
}

/**
 * @param {string} specifier
 * @param {string[]} forbidden
 * @returns {string | null} matched forbidden module id
 */
export function matchForbiddenSpecifier(specifier, forbidden) {
  for (const moduleId of forbidden) {
    if (specifier === moduleId || specifier.startsWith(`${moduleId}/`)) {
      return moduleId;
    }
  }
  return null;
}

/**
 * @param {string} content
 * @returns {string[]}
 */
export function extractImportSpecifiers(content) {
  /** @type {string[]} */
  const specifiers = [];
  const patterns = [
    /(?:import|export)\s+(?:type\s+)?(?:[\w*{}\s,$]+\s+from\s+)?['"]([^'"]+)['"]/g,
    /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];

  for (const pattern of patterns) {
    let match = pattern.exec(content);
    while (match !== null) {
      specifiers.push(match[1]);
      match = pattern.exec(content);
    }
  }

  return specifiers;
}

/**
 * @param {string} relativePath
 * @param {string} content
 * @param {string[] | null} [forbiddenOverride]
 * @returns {{ file: string, specifier: string, rule: string }[]}
 */
export function findViolationsInFile(
  relativePath,
  content,
  forbiddenOverride = null,
) {
  const forbidden =
    forbiddenOverride ?? forbiddenImportsForPath(relativePath);
  if (!forbidden || forbidden.length === 0) {
    return [];
  }

  const normalizedPath = relativePath.split(path.sep).join("/");
  /** @type {{ file: string, specifier: string, rule: string }[]} */
  const violations = [];

  for (const specifier of extractImportSpecifiers(content)) {
    const rule = matchForbiddenSpecifier(specifier, forbidden);
    if (rule !== null) {
      violations.push({
        file: normalizedPath,
        specifier,
        rule,
      });
    }
  }

  return violations;
}

/**
 * @param {{ relativePath: string, content: string }[]} entries
 * @returns {{ ok: boolean, violations: { file: string, specifier: string, rule: string }[] }}
 */
export function checkSources(entries) {
  /** @type {{ file: string, specifier: string, rule: string }[]} */
  const violations = [];

  for (const { relativePath, content } of entries) {
    violations.push(...findViolationsInFile(relativePath, content));
  }

  return { ok: violations.length === 0, violations };
}

/**
 * @param {string} dir
 * @param {string[]} files
 * @returns {string[]}
 */
function walkSourceFiles(dir, files = []) {
  if (!fs.existsSync(dir)) {
    return files;
  }

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist") {
      continue;
    }

    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkSourceFiles(fullPath, files);
      continue;
    }

    const ext = path.extname(entry.name);
    if (SOURCE_EXTENSIONS.has(ext)) {
      files.push(fullPath);
    }
  }

  return files;
}

/**
 * @param {string} rootDir
 * @returns {{ ok: boolean, violations: { file: string, specifier: string, rule: string }[] }}
 */
export function checkPackageBoundaries(rootDir) {
  const root = path.resolve(rootDir);
  /** @type {{ file: string, specifier: string, rule: string }[]} */
  const violations = [];

  for (const prefix of Object.keys(FORBIDDEN_BY_PREFIX)) {
    const scanRoot = path.join(root, prefix);
    const files = walkSourceFiles(scanRoot);

    for (const absolutePath of files) {
      const relativePath = path.relative(root, absolutePath);
      const content = fs.readFileSync(absolutePath, "utf8");
      violations.push(...findViolationsInFile(relativePath, content));
    }
  }

  return { ok: violations.length === 0, violations };
}

function runCli() {
  const result = checkPackageBoundaries(process.cwd());

  if (!result.ok) {
    for (const violation of result.violations) {
      console.error(
        `${violation.file}: forbidden import "${violation.specifier}" (${violation.rule})`,
      );
    }
    process.exitCode = 1;
    return;
  }

  process.exitCode = 0;
}

const executedDirectly =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) ===
    path.resolve(fileURLToPath(import.meta.url));

if (executedDirectly) {
  runCli();
}