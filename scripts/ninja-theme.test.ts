import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { parseTheme } from "../apps/viewer/src/pixel/parse-theme";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

const themePath = path.join(repoRoot, "themes", "ninja", "theme.json");
const blueIdlePath = path.join(repoRoot, "themes", "ninja", "blue-idle.png");

const DIRECTIONS = ["up", "down", "left", "right"] as const;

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

describe("ninja character theme (REQ-17)", () => {
  it("accepts the theme and declares idle and walk in four directions", () => {
    const document: unknown = JSON.parse(fs.readFileSync(themePath, "utf8"));
    const result = parseTheme(document);

    expect(result.ok).toBe(true);
    if (!result.ok || result.theme.type !== "character") {
      throw new Error("expected a character theme");
    }

    expect(result.theme.type).toBe("character");
    expect(result.theme).not.toHaveProperty("tileSize");

    for (const name of ["idle", "walk"] as const) {
      const clip = result.theme.animations[name];
      for (const direction of DIRECTIONS) {
        expect(Object.prototype.hasOwnProperty.call(clip, direction)).toBe(
          true,
        );
        const row = clip[direction];
        expect(Number.isInteger(row)).toBe(true);
        expect(row).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("ships blue-idle.png with a 128×128 IHDR", () => {
    const buffer = fs.readFileSync(blueIdlePath);
    const { width, height } = readPngDimensions(buffer);
    expect(width).toBe(128);
    expect(height).toBe(128);
  });
});
