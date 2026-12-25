import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CLI = join(import.meta.dir, "cli.ts");

const PI_A = "11111111-2222-3333-4444-555555555555";
const PI_B = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const CLAUDE_ID = "99999999-8888-7777-6666-555555555555";

let tmp = "";
let piRoot = "";
let claudeRoot = "";
let ccxDir = "";

function runCcx(args: string[], extraEnv: Record<string, string> = {}) {
  const proc = Bun.spawnSync([process.execPath, CLI, ...args], {
    env: {
      PATH: process.env.PATH ?? "",
      HOME: join(tmp, "empty-home"),
      CCX_DIR: ccxDir,
      CCX_CLAUDE_DIRS: claudeRoot,
      CCX_PI_DIRS: piRoot,
      NO_COLOR: "1",
      ...extraEnv,
    },
    stdout: "pipe",
    stderr: "pipe",
  });
  return {
    code: proc.exitCode,
    out: proc.stdout.toString(),
    err: proc.stderr.toString(),
  };
}

function jsonl(entries: any[]): string {
  return entries.map((e) => JSON.stringify(e)).join("\n") + "\n";
}

beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), "ccx-pi-test-"));
  mkdirSync(join(tmp, "empty-home"), { recursive: true });
  ccxDir = join(tmp, "ccx");
  piRoot = join(tmp, "pi-sessions");
  claudeRoot = join(tmp, "claude");

  const piProj = join(piRoot, "--Users-alice-projects-lofiwave--");
  mkdirSync(piProj, { recursive: true });

  // Session A: full pi Gemini 4 Neon session with /name, thinking, toolCall, toolResult, bashExecution, system prompt
  writeFileSync(
    join(piProj, `2026-12-25T02-06-02-832Z_${PI_A}.jsonl`),
    jsonl([
      {
        type: "session",
        version: 3,
        id: PI_A,
        timestamp: "2026-12-25T02:06:02.832Z",
        cwd: "/Users/alice/projects/lofiwave",
      },
      {
        type: "model_change",
        id: "1111aaaa",
        parentId: null,
        timestamp: "2026-12-25T02:06:02.894Z",
        provider: "google-vertex",
        modelId: "gemini-4-neon",
      },
      {
        type: "message",
        id: "2222bbbb",
        parentId: "1111aaaa",
        timestamp: "2026-12-25T02:06:03.000Z",
        message: { role: "system", content: "SYSTEM_PROMPT_NOISE_XYZ" },
      },
      {
        type: "message",
        id: "3333cccc",
        parentId: "2222bbbb",
        timestamp: "2026-12-25T02:06:03.051Z",
        message: {
          role: "user",
          content: [{ type: "text", text: "Add neon vertex streaming to lofiwave" }],
          timestamp: 1798164363051,
        },
      },
      {
        type: "message",
        id: "4444dddd",
        parentId: "3333cccc",
        timestamp: "2026-12-25T02:06:10.926Z",
        message: {
          role: "assistant",
          model: "gemini-4-neon",
          content: [
            { type: "thinking", thinking: "Check vertex endpoint configuration" },
            { type: "thinking", thinking: "SECRET_REDACTED", redacted: true },
            { type: "text", text: "Inspecting the Vertex AI streaming setup now." },
            {
              type: "toolCall",
              id: "call_1",
              name: "bash",
              arguments: { command: "rg vertex src/" },
            },
          ],
        },
      },
      {
        type: "message",
        id: "5555eeee",
        parentId: "4444dddd",
        timestamp: "2026-12-25T02:06:11.000Z",
        message: {
          role: "toolResult",
          toolCallId: "call_1",
          toolName: "bash",
          content: [{ type: "text", text: "src/vertex.ts:12: const model = 'gemini-4-neon';" }],
        },
      },
      {
        type: "message",
        id: "6666ffff",
        parentId: "5555eeee",
        timestamp: "2026-12-25T02:06:15.000Z",
        message: {
          role: "bashExecution",
          command: "bun test",
          output: "12 pass, 0 fail",
          exitCode: 0,
        },
      },
      {
        type: "session_info",
        id: "7777aaaa",
        parentId: "6666ffff",
        timestamp: "2026-12-25T02:06:20.000Z",
        name: "Vertex Neon Streaming",
      },
    ]),
  );

  // Session B: deliberately reuses the SAME 8-char entry id "3333cccc" as Session A to verify no key collision
  writeFileSync(
    join(piProj, `2026-12-25T03-00-00-000Z_${PI_B}.jsonl`),
    jsonl([
      {
        type: "session",
        version: 3,
        id: PI_B,
        timestamp: "2026-12-25T03:00:00.000Z",
        cwd: "/Users/alice/projects/lofiwave",
      },
      {
        type: "message",
        id: "3333cccc",
        parentId: null,
        timestamp: "2026-12-25T03:00:01.000Z",
        message: {
          role: "user",
          content: [{ type: "text", text: "Unique second pi prompt quuxbaz" }],
        },
      },
      {
        type: "branch_summary",
        id: "8888bbbb",
        parentId: "3333cccc",
        timestamp: "2026-12-25T03:00:05.000Z",
        summary: "Explored fallback branch for quuxbaz",
      },
    ]),
  );

  // One Claude session alongside pi to make sure both coexist cleanly
  const claudeProj = join(claudeRoot, "projects", "-Users-alice-projects-lofiwave");
  mkdirSync(claudeProj, { recursive: true });
  writeFileSync(
    join(claudeProj, `${CLAUDE_ID}.jsonl`),
    jsonl([
      {
        type: "user",
        uuid: "u-claude-1",
        timestamp: "2026-12-25T01:00:00.000Z",
        cwd: "/Users/alice/projects/lofiwave",
        message: { role: "user", content: "Compare Claude and pi neon search" },
      },
      {
        type: "assistant",
        uuid: "a-claude-1",
        timestamp: "2026-12-25T01:00:05.000Z",
        message: {
          role: "assistant",
          model: "claude-opus-5-6",
          content: [{ type: "tool_use", id: "tu-1", name: "Bash", input: { command: "rg vertex src/" } }],
        },
      },
    ]),
  );
});

afterAll(() => {
  rmSync(tmp, { recursive: true, force: true });
});

test("indexes pi and Claude sessions together, skipping pi system prompt noise", () => {
  const idx = runCcx(["index"]);
  expect(idx.code).toBe(0);
  expect(idx.out).toContain("Indexed 3 changed file(s)");

  // System prompt noise and redacted thinking must not be indexed
  const sys = JSON.parse(runCcx(["search", "SYSTEM_PROMPT_NOISE_XYZ", "--json"]).out);
  expect(sys.results).toEqual([]);
  const red = JSON.parse(runCcx(["search", "SECRET_REDACTED", "--json"]).out);
  expect(red.results).toEqual([]);

  // Same 8-char entry id in two pi sessions does not collide
  const b = JSON.parse(runCcx(["search", "quuxbaz", "--json"]).out);
  expect(b.results.map((r: any) => [r.session, r.kind])).toEqual(
    expect.arrayContaining([
      [PI_B, "user"],
      [PI_B, "summary"],
    ]),
  );
});

test("search finds pi entries across kinds and case-insensitive tool filter matches both Claude and pi", () => {
  const hit = JSON.parse(runCcx(["search", "Vertex AI streaming", "--json"]).out);
  expect(hit.results).toHaveLength(1);
  expect(hit.results[0]).toMatchObject({
    session: PI_A,
    project: "lofiwave",
    title: "Vertex Neon Streaming",
    kind: "assistant",
    show: `ccx show ${PI_A.slice(0, 8)} --line 5`,
  });

  // -t Bash matches both Claude's "Bash" and pi's "bash"
  const tools = JSON.parse(runCcx(["search", "vertex", "-t", "Bash", "--json"]).out);
  expect(tools.results.map((r: any) => r.session).sort()).toEqual([PI_A, CLAUDE_ID].sort());
});

test("sessions lists pi sessions with model, title, cwd, and first prompt", () => {
  const res = JSON.parse(runCcx(["sessions", "-p", "lofiwave", "--json"]).out);
  const byId = new Map(res.sessions.map((s: any) => [s.session, s]));
  expect(byId.get(PI_A)).toMatchObject({
    project: "lofiwave",
    cwd: "/Users/alice/projects/lofiwave",
    model: "gemini-4-neon",
    title: "Vertex Neon Streaming",
    first_prompt: "Add neon vertex streaming to lofiwave",
  });
  expect(byId.get(PI_B)).toMatchObject({
    project: "lofiwave",
    first_prompt: "Unique second pi prompt quuxbaz",
  });
  expect(byId.get(CLAUDE_ID)).toMatchObject({ model: "claude-opus-5-6" });
});

test("show, resume, and share work for pi sessions", () => {
  const shown = runCcx(["show", PI_A.slice(0, 8), "--line", "5", "-C", "2"]);
  expect(shown.code).toBe(0);
  expect(shown.out).toContain("Vertex Neon Streaming");
  expect(shown.out).toContain(`pi --session ${PI_A}`);
  expect(shown.out).toContain("Inspecting the Vertex AI streaming setup now.");

  const shownJson = JSON.parse(runCcx(["show", PI_A.slice(0, 8), "--json"]).out);
  expect(shownJson.blocks.map((b: any) => b.kind)).toEqual([
    "user",
    "thinking",
    "assistant",
    "tool_use",
    "tool_result",
    "system",
    "title",
  ]);

  expect(runCcx(["resume", PI_A.slice(0, 8)]).out.trim()).toBe(
    `cd /Users/alice/projects/lofiwave && pi --session ${PI_A}`,
  );
  expect(runCcx(["resume", CLAUDE_ID.slice(0, 8)]).out.trim()).toBe(
    `cd /Users/alice/projects/lofiwave && claude -r ${CLAUDE_ID}`,
  );

  expect(runCcx(["share", PI_A.slice(0, 8)]).code).toBe(0);
  expect(JSON.parse(runCcx(["shared", "--json"]).out).sessions).toEqual([PI_A]);
});

test("indexes cleanly when only pi sessions exist (no Claude dir)", () => {
  const onlyPiCcx = join(tmp, "ccx-only-pi");
  const idx = runCcx(["index"], {
    CCX_DIR: onlyPiCcx,
    CCX_CLAUDE_DIRS: join(tmp, "nonexistent-claude"),
  });
  expect(idx.code).toBe(0);
  expect(idx.out).toContain("Indexed 2 changed file(s)");
});
