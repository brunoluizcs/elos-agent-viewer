import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const PIXEL_DIR = path.dirname(fileURLToPath(import.meta.url));
const EXEMPT = new Set(["camera-frame.ts", "phaser-world.ts"]);
const STATION_NAMES = [
  "read",
  "edit",
  "command",
  "think",
  "web",
  "spawn",
  "exit",
] as const;

describe("station coordinate literals", () => {
  it("NFR-2: pixel modules other than the camera and Phaser adapter have no station coordinates", () => {
    const hits: string[] = [];
    for (const file of pixelSources()) {
      const source = fs.readFileSync(file, "utf8");
      for (const name of stationCoordinateProperties(source)) {
        hits.push(`${path.basename(file)} ${name}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it("flags a station property whose value is a numeric coordinate object", () => {
    const source = ["think", ": { x: 4, y: 1 }"].join("");
    expect(stationCoordinateProperties(source)).toEqual(["think"]);
  });

  it("flags a multiline coordinate object", () => {
    const source = ["exit", ": {\n  x: 8,\n  y: 0,\n}"].join("");
    expect(stationCoordinateProperties(source)).toEqual(["exit"]);
  });

  it("ignores station names that are strings or point records", () => {
    const named = '{ name: "read", tile: { x: 1, y: 2 } }';
    const icon = '{ read: "book" }';
    expect(stationCoordinateProperties(named)).toEqual([]);
    expect(stationCoordinateProperties(icon)).toEqual([]);
  });
});

function pixelSources(): string[] {
  return fs
    .readdirSync(PIXEL_DIR)
    .filter((name) => name.endsWith(".ts") || name.endsWith(".tsx"))
    .filter((name) => !EXEMPT.has(name))
    .map((name) => path.join(PIXEL_DIR, name));
}

function stationCoordinateProperties(source: string): string[] {
  const hits: string[] = [];
  const pattern =
    /(?:^|[^\w$])(["']?)(read|edit|command|think|web|spawn|exit)\1\s*:\s*\{/g;
  for (const match of source.matchAll(pattern)) {
    const name = match[2];
    if (name === undefined || !isStationName(name)) {
      continue;
    }
    const braceAt = (match.index ?? 0) + match[0].length - 1;
    const body = objectBody(source, braceAt);
    if (body !== null && isNumericCoordinate(body)) {
      hits.push(name);
    }
  }
  return hits;
}

function isStationName(name: string): name is (typeof STATION_NAMES)[number] {
  return STATION_NAMES.some((station) => station === name);
}

function objectBody(source: string, openBrace: number): string | null {
  if (source[openBrace] !== "{") {
    return null;
  }
  let depth = 0;
  for (let index = openBrace; index < source.length; index += 1) {
    const char = source[index];
    if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        return source.slice(openBrace + 1, index);
      }
    }
  }
  return null;
}

function isNumericCoordinate(body: string): boolean {
  const props = topLevelProperties(body);
  const x = props.get("x");
  const y = props.get("y");
  if (x === undefined || y === undefined) {
    return false;
  }
  return isNumericLiteral(x) && isNumericLiteral(y);
}

function isNumericLiteral(value: string): boolean {
  return /^-?\d+(?:\.\d+)?$/.test(value.trim());
}

function topLevelProperties(body: string): Map<string, string> {
  const props = new Map<string, string>();
  let depth = 0;
  let token = "";
  for (const char of body) {
    if (char === "{" || char === "(" || char === "[") {
      depth += 1;
      token += char;
      continue;
    }
    if (char === "}" || char === ")" || char === "]") {
      depth = Math.max(0, depth - 1);
      token += char;
      continue;
    }
    if (char === "," && depth === 0) {
      recordProperty(props, token);
      token = "";
      continue;
    }
    token += char;
  }
  recordProperty(props, token);
  return props;
}

function recordProperty(props: Map<string, string>, token: string): void {
  const separator = token.indexOf(":");
  if (separator < 0) {
    return;
  }
  const rawName = token
    .slice(0, separator)
    .trim()
    .replace(/^["']|["']$/g, "");
  const rawValue = token.slice(separator + 1).trim();
  if (rawName.length === 0 || rawValue.length === 0) {
    return;
  }
  props.set(rawName, rawValue);
}
