import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

const iconsDir = path.join(repoRoot, "themes", "default-icons");
const iconsJsonPath = path.join(iconsDir, "icons.json");
const iconsPngPath = path.join(iconsDir, "icons.png");

const REQUIRED_KEYS = ["read", "edit", "command", "think", "web", "?"] as const;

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

describe("default icon atlas (REQ-11)", () => {
  it("maps known scene icons and unknown id to frame indexes 0..5", () => {
    const parsed: unknown = JSON.parse(fs.readFileSync(iconsJsonPath, "utf8"));
    expect(isRecord(parsed)).toBe(true);
    if (!isRecord(parsed)) {
      return;
    }

    for (const key of REQUIRED_KEYS) {
      expect(Object.prototype.hasOwnProperty.call(parsed, key)).toBe(true);
      const frame = parsed[key];
      expect(typeof frame).toBe("number");
      expect(frame).toBeGreaterThanOrEqual(0);
      expect(frame).toBeLessThanOrEqual(5);
    }
  });

  it("ships a PNG whose IHDR width and height are multiples of 16", () => {
    const buffer = fs.readFileSync(iconsPngPath);
    const { width, height } = readPngDimensions(buffer);
    expect(width % 16).toBe(0);
    expect(height % 16).toBe(0);
  });
});
