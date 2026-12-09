import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { resolveThemeFile } from "../vite.config";
import { isThemePath } from "./theme-request";

const viewerRoot = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(viewerRoot, "../..");
const themesRoot = path.resolve(repoRoot, "themes");

describe("isThemePath", () => {
  it("REQ-35: /themes-foo is not a theme path", () => {
    expect(isThemePath("/themes-foo")).toBe(false);
  });

  it("REQ-35: /themes/escritorio/theme.json is a theme path", () => {
    expect(isThemePath("/themes/escritorio/theme.json")).toBe(true);
  });

  it("accepts /themes exactly", () => {
    expect(isThemePath("/themes")).toBe(true);
  });
});

describe("resolveThemeFile", () => {
  it("REQ-35: /themes/../package.json escapes themes and returns null", () => {
    expect(resolveThemeFile(themesRoot, "/themes/../package.json")).toBeNull();
  });
});
