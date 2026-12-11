import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { parseTheme } from "../apps/viewer/src/pixel/parse-theme";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

const themeDir = path.join(repoRoot, "themes", "escritorio");

const REQUIRED_STATIONS = [
  "read",
  "read_2",
  "edit",
  "edit_2",
  "command",
  "command_2",
  "think",
  "think_2",
  "web",
  "web_2",
  "spawn",
  "spawn_2",
  "exit",
  "exit_2",
] as const;

const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

function readPngDimensions(buffer: Buffer): { width: number; height: number } {
  if (!buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error("Not a PNG file");
  }
  const chunkType = buffer.subarray(12, 16).toString("ascii");
  if (chunkType !== "IHDR") {
    throw new Error("PNG missing IHDR chunk");
  }
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stationNames(document: unknown): string[] {
  if (!isRecord(document) || !Array.isArray(document.layers)) {
    throw new Error("office map is missing layers");
  }
  const layer = document.layers.find(
    (entry) =>
      isRecord(entry) &&
      entry.type === "objectgroup" &&
      entry.name === "stations",
  );
  if (!isRecord(layer) || !Array.isArray(layer.objects)) {
    throw new Error("stations object layer is missing");
  }
  return layer.objects.map((object) => {
    if (!isRecord(object) || typeof object.name !== "string") {
      throw new Error("station object is missing a name");
    }
    return object.name;
  });
}

describe("office theme (REQ-15, NFR-1)", () => {
  it("accepts the escritorio theme and keeps a 16 pixel tile", () => {
    const document: unknown = JSON.parse(
      fs.readFileSync(path.join(themeDir, "theme.json"), "utf8"),
    );
    const result = parseTheme(document);

    expect(result).toMatchObject({
      ok: true,
      theme: { id: "escritorio", type: "map", tileSize: 16 },
    });
    if (result.ok && result.theme.type === "map") {
      expect(result.theme).toEqual(document);
      expect(result.theme.tileSize).toBe(16);
    }
  });

  it("ships a tileset whose IHDR is 448 by 288", () => {
    const buffer = fs.readFileSync(path.join(themeDir, "indoor.png"));
    const { width, height } = readPngDimensions(buffer);
    expect(width).toBe(448);
    expect(height).toBe(288);
  });

  it("lists every station name, including the second slot", () => {
    const document: unknown = JSON.parse(
      fs.readFileSync(path.join(themeDir, "office.tmj"), "utf8"),
    );
    expect([...stationNames(document)].sort()).toEqual(
      [...REQUIRED_STATIONS].sort(),
    );
  });
});
