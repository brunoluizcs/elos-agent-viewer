import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  checkPackageBoundaries,
  checkSources,
  matchForbiddenSpecifier,
} from "./check-package-boundaries.mjs";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

describe("check-package-boundaries", () => {
  it("passes on the real monorepo workspace tree", () => {
    const result = checkPackageBoundaries(repoRoot);
    expect(result.violations).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it("exits 0 when run via pnpm check:boundaries on a clean tree", () => {
    const run = spawnSync("pnpm", ["check:boundaries"], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: "pipe",
    });

    expect(run.status).toBe(0);
    expect(run.stderr).toBe("");
  });

  it("detects adapter-cursor imports outside the adapter package", () => {
    const result = checkSources([
      {
        relativePath: "packages/domain/src/evil.ts",
        content:
          'import { parseCursorLine } from "@agent-viewer/adapter-cursor";\n',
      },
      {
        relativePath: "apps/viewer/src/App.tsx",
        content: 'import "@agent-viewer/adapter-cursor";\n',
      },
    ]);

    expect(result.ok).toBe(false);
    expect(result.violations).toHaveLength(2);
    expect(result.violations.map((v) => v.file).sort()).toEqual([
      "apps/viewer/src/App.tsx",
      "packages/domain/src/evil.ts",
    ]);
  });

  it("detects react imports in domain and renderer-port", () => {
    const result = checkSources([
      {
        relativePath: "packages/domain/src/ui-leak.ts",
        content: 'import type { FC } from "react";\n',
      },
      {
        relativePath: "packages/renderer-port/src/dom.ts",
        content: 'import { createRoot } from "react-dom/client";\n',
      },
    ]);

    expect(result.ok).toBe(false);
    expect(result.violations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          file: "packages/domain/src/ui-leak.ts",
          rule: "react",
        }),
        expect.objectContaining({
          file: "packages/renderer-port/src/dom.ts",
          rule: "react-dom",
        }),
      ]),
    );
  });

  it("allows adapter-cursor to depend on domain only among workspace edges", () => {
    const adapterOnly = checkSources([
      {
        relativePath: "packages/adapter-cursor/src/parse.ts",
        content: 'import type { DomainEvent } from "@agent-viewer/domain";\n',
      },
    ]);

    expect(adapterOnly.ok).toBe(true);

    expect(
      matchForbiddenSpecifier(
        "@agent-viewer/adapter-cursor",
        ["@agent-viewer/adapter-cursor"],
      ),
    ).toBe("@agent-viewer/adapter-cursor");
  });
});