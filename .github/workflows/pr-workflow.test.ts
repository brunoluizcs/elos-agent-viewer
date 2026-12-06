import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

const workflowPath = path.join(repoRoot, ".github/workflows/pr.yml");
const promptPath = path.join(repoRoot, ".github/pr-review-prompt.md");

/**
 * Pinned cursor-agent invocation. The official installer
 * (https://cursor.com/install) links this binary at ~/.local/bin.
 */
const CURSOR_AGENT_INVOCATION =
  '"$HOME/.local/bin/cursor-agent" -p --output-format json --force --trust';

const INSTALL_COMMAND = "curl https://cursor.com/install -fsS | bash";

function jobBlock(workflow: string, jobName: string): string {
  const marker = `\n  ${jobName}:\n`;
  const start = workflow.indexOf(marker);
  if (start < 0) {
    throw new Error(`missing job ${jobName}`);
  }
  const after = start + marker.length;
  const nextJob = workflow.slice(after).search(/\n {2}[A-Za-z0-9_-]+:\n/);
  if (nextJob === -1) {
    return workflow.slice(start);
  }
  return workflow.slice(start, after + nextJob);
}

describe("PR workflow LLM review", () => {
  it("starts llm-review only after quality and references the Actions secret", () => {
    const workflow = readFileSync(workflowPath, "utf8");
    const llmReview = jobBlock(workflow, "llm-review");

    expect(llmReview).toContain("needs: quality");
    expect(llmReview).toContain("contents: read");
    expect(llmReview).toContain("pull-requests: write");
    expect(llmReview).toContain("actions: read");
    expect(llmReview).toMatch(
      /CURSOR_API_KEY:\s*\$\{\{\s*secrets\.CURSOR_API_KEY\s*\}\}/,
    );
    expect(llmReview).toContain("name: quality-summary");
    expect(llmReview).toContain("quality-summary/summary.md");
    expect(llmReview).toContain(".github/pr-review-prompt.md");
    expect(llmReview).toContain(INSTALL_COMMAND);
    expect(llmReview.split(CURSOR_AGENT_INVOCATION)).toHaveLength(2);
    expect(llmReview).not.toContain("pnpm lint");
    expect(llmReview).not.toContain("pnpm format:check");
    expect(llmReview).not.toContain("pnpm typecheck");
    expect(llmReview).not.toContain("pnpm test");
    expect(llmReview).not.toContain("pnpm check:boundaries");
    expect(llmReview).not.toContain("pnpm check:fixture-redaction");
  });

  it("keeps the deterministic quality job in front of review", () => {
    const workflow = readFileSync(workflowPath, "utf8");
    const quality = jobBlock(workflow, "quality");

    expect(quality).toContain("pnpm lint");
    expect(quality).toContain("pnpm format:check");
    expect(quality).toContain("pnpm typecheck");
    expect(quality).toContain("pnpm test");
    expect(quality).toContain("pnpm check:boundaries");
    expect(quality).toContain("pnpm check:fixture-redaction");
    expect(quality).toContain('check_outcome "check:fixture-redaction"');
    expect(quality).toContain("::error::Quality checks failed:");
    expect(quality).toContain('check_outcome "format:check"');
    expect(quality).not.toContain("needs:");
    expect(quality).not.toContain(CURSOR_AGENT_INVOCATION);
  });

  it("forbids re-running job-1 checks and defines approve vs request changes", () => {
    const prompt = readFileSync(promptPath, "utf8");

    expect(prompt).toContain("Do not re-run");
    expect(prompt).toContain("pnpm lint");
    expect(prompt).toContain("pnpm format:check");
    expect(prompt).toContain("pnpm test");
    expect(prompt).toContain("tsc --noEmit");
    expect(prompt).toContain("quality summary");
    expect(prompt).toContain("inline comment");
    expect(prompt).toContain("final summary");
    expect(prompt).toContain("Nits do not block");
    expect(prompt).toContain("Approve when there are zero severe findings");
    expect(prompt).toContain(
      "Request changes when there is at least one severe finding",
    );
    expect(prompt).toContain("bug/regression");
    expect(prompt).toContain("UI→Cursor JSON");
    expect(prompt).toContain("domain→React");
    expect(prompt).toContain("leaked secret");
    expect(prompt).toContain("lying test/CI");
  });

  it("finds no hardcoded API key assignment in tracked files", () => {
    const assignment = "CURSOR_API_KEY" + "=";
    const tracked = execFileSync("git", ["ls-files", "-z"], {
      cwd: repoRoot,
      encoding: "utf8",
    })
      .split("\0")
      .filter((file) => file.length > 0);

    const files = new Set<string>(tracked);
    files.add(".github/workflows/pr.yml");
    files.add(".github/pr-review-prompt.md");
    files.add(".github/workflows/pr-workflow.test.ts");

    const offenders: string[] = [];
    for (const relativePath of files) {
      const bytes = readFileSync(path.join(repoRoot, relativePath));
      if (bytes.includes(0)) {
        continue;
      }
      if (bytes.toString("utf8").includes(assignment)) {
        offenders.push(relativePath);
      }
    }

    expect(offenders).toEqual([]);
  });
});
