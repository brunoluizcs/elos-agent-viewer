import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import type { Connect, Plugin } from "vite";
import { defineConfig } from "vitest/config";

import { isThemePath } from "./src/theme-request";

const viewerRoot = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(viewerRoot, "../..");
const themesRoot = path.resolve(repoRoot, "themes");

function contentType(filePath: string): string {
  switch (path.extname(filePath)) {
    case ".json":
    case ".tmj":
      return "application/json; charset=utf-8";
    case ".png":
      return "image/png";
    case ".txt":
    case ".md":
      return "text/plain; charset=utf-8";
    default:
      return "application/octet-stream";
  }
}

/** Resolve a `/themes/...` URL to a file under `themes/`, or null when it escapes. */
export function resolveThemeFile(
  root: string,
  requestPath: string,
): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(requestPath);
  } catch {
    return null;
  }
  if (decoded.includes("\0")) {
    return null;
  }

  const prefix = "/themes";
  if (decoded !== prefix && !decoded.startsWith(`${prefix}/`)) {
    return null;
  }

  const segments = decoded
    .slice(prefix.length)
    .split("/")
    .filter((segment) => segment.length > 0);
  if (segments.some((segment) => segment === "..")) {
    return null;
  }

  const target = path.resolve(root, ...segments);
  const relative = path.relative(root, target);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    return null;
  }
  return target;
}

function themesPlugin(): Plugin {
  const serve: Connect.NextHandleFunction = (req, res, next) => {
    const pathname = requestPathname(req.url);
    if (pathname === null || !isThemePath(pathname)) {
      next();
      return;
    }

    const target = resolveThemeFile(themesRoot, pathname);
    if (target === null) {
      res.statusCode = 400;
      res.end("Invalid theme path");
      return;
    }

    let stat: fs.Stats;
    try {
      stat = fs.statSync(target);
    } catch {
      res.statusCode = 404;
      res.end("Not found");
      return;
    }

    if (!stat.isFile()) {
      res.statusCode = 404;
      res.end("Not found");
      return;
    }

    res.statusCode = 200;
    res.setHeader("Content-Type", contentType(target));
    fs.createReadStream(target).pipe(res);
  };

  return {
    name: "agent-viewer-themes",
    configureServer(server) {
      server.middlewares.use(serve);
    },
    closeBundle() {
      const destination = path.resolve(viewerRoot, "dist", "themes");
      fs.cpSync(themesRoot, destination, { recursive: true, force: true });
    },
  };
}

function requestPathname(url: string | undefined): string | null {
  if (url === undefined || !url.startsWith("/")) {
    return null;
  }
  const query = url.indexOf("?");
  return query === -1 ? url : url.slice(0, query);
}

export default defineConfig({
  plugins: [react(), themesPlugin()],
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.tsx"],
  },
});
