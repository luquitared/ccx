import { writeSync } from "node:fs";
import { homedir } from "node:os";
import { join, basename } from "node:path";

/**
 * Every Claude Code config root we can find, so sessions are indexed no matter
 * which directory (or config dir) they were started from. Extra roots can be
 * added with CCX_CLAUDE_DIRS (colon-separated).
 */
export function claudeDirs(): string[] {
  const candidates = [
    ...(process.env.CCX_CLAUDE_DIRS?.split(":") ?? []),
    process.env.CLAUDE_CONFIG_DIR,
    join(homedir(), ".claude"),
    join(homedir(), ".config", "claude"),
  ];
  const seen = new Set<string>();
  return candidates.filter((d): d is string => {
    if (!d || seen.has(d)) return false;
    seen.add(d);
    return true;
  });
}

/**
 * Every pi coding agent (https://pi.dev) sessions root we can find. Extra roots
 * can be added with CCX_PI_DIRS (colon-separated).
 */
export function piSessionDirs(): string[] {
  const agentDir = process.env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent");
  const candidates = [
    ...(process.env.CCX_PI_DIRS?.split(":") ?? []),
    process.env.PI_CODING_AGENT_SESSION_DIR,
    join(agentDir, "sessions"),
  ];
  const seen = new Set<string>();
  return candidates.filter((d): d is string => {
    if (!d || seen.has(d)) return false;
    seen.add(d);
    return true;
  });
}

export const ccxDir = () => process.env.CCX_DIR ?? join(homedir(), ".ccx");

export const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Extract the session UUID from a pi session filename stem (`<timestamp>_<uuid>`), or null. */
export function piSessionIdFromStem(stem: string): string | null {
  const i = stem.lastIndexOf("_");
  if (i === -1) return null;
  const id = stem.slice(i + 1);
  return UUID_RE.test(id) ? id : null;
}

/** Whether a transcript file is a pi session (`<timestamp>_<uuid>.jsonl`). */
export function isPiSessionFile(file: string): boolean {
  return piSessionIdFromStem(basename(file, ".jsonl")) !== null;
}

/** Shell command to resume a Claude Code or pi session. */
export function resumeCommand(s: { session_id: string; cwd: string | null; file: string }): string {
  const cd = s.cwd ? `cd ${s.cwd} && ` : "";
  return isPiSessionFile(s.file)
    ? `${cd}pi --session ${s.session_id}`
    : `${cd}claude -r ${s.session_id}`;
}

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const ansi = (code: string) => (s: string) =>
  useColor ? `\x1b[${code}m${s}\x1b[0m` : s;

export const bold = ansi("1");
export const dim = ansi("2");
export const cyan = ansi("36");
export const green = ansi("32");
export const yellow = ansi("33");
export const magenta = ansi("35");
export const red = ansi("31");

/** "2w" | "3d" | "12h" | "1m" (months) | ISO date -> ISO timestamp string */
export function parseWhen(s: string): string {
  const m = s.match(/^(\d+)([hdwm])$/);
  if (m) {
    const n = Number(m[1]);
    const unitMs: Record<string, number> = {
      h: 3600_000,
      d: 86400_000,
      w: 7 * 86400_000,
      m: 30 * 86400_000,
    };
    return new Date(Date.now() - n * unitMs[m[2]!]!).toISOString();
  }
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) {
    throw new Error(`Cannot parse time "${s}" (use e.g. 12h, 3d, 2w, 1m, or a date)`);
  }
  return d.toISOString();
}

export function fmtDate(ts: string | null | undefined): string {
  if (!ts) return "?";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "?";
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

/** Human-friendly project label: prefer cwd basename, else tail of the slug. */
export function projectLabel(slug: string, cwd?: string | null): string {
  if (cwd) return basename(cwd);
  const clean = slug.replace(/^--|--$/g, "");
  return clean.replace(/^-?Users-[^-]+-?/, "") || clean || slug;
}

export function truncate(s: string, n: number): string {
  if (s.length <= n) return s;
  return s.slice(0, n) + dim(` … (+${s.length - n} chars)`);
}

export function oneLine(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

/**
 * Print to stdout synchronously. console.log on a pipe can lose everything past the
 * first 64 KiB when the process exits, which silently corrupts `--json` for any
 * consumer reading through a pipe, so anything large goes through here.
 */
export function printOut(text: string): void {
  const buf = Buffer.from(text.endsWith("\n") ? text : text + "\n");
  let at = 0;
  while (at < buf.length) {
    try {
      at += writeSync(1, buf, at);
    } catch (e: any) {
      if (e?.code !== "EAGAIN") throw e;
      Bun.sleepSync(1);
    }
  }
}
