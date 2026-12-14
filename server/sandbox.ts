// Running Python and Julia on the server, for notebooks and for
// the model to compute or check something. Each session is its own container (sandbox/Dockerfile):
// no network, a read-only system, 768 MB of memory, one CPU, a few processes, and nothing of the
// host's. Python's runner also has the kernel refuse it starting any program at all (no shell to be had). Cells go in on stdin and answers come back on stdout, one JSON line each, so variables a
// cell defines stay for the next, as in a notebook. A session idle for ten minutes is stopped, and
// only a few run at once (the oldest idle one gives way).
import { type ChildProcessWithoutNullStreams, execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type Language = "python" | "julia";
export const LANGUAGES: Language[] = ["python", "julia"];

export interface RunOutput {
  stdout: string;
  stderr: string;
  /** The last line's value, as the language shows it. */
  result?: string | null;
  /** Plots, as PNG data (Python's matplotlib). */
  images: string[];
  error?: boolean;
}

const IMAGE = process.env.SANDBOX_IMAGE ?? "saseo-sandbox";
/** Tests run the same runners as plain processes, where there's no Docker: never in production. */
const LOCAL = process.env.SANDBOX_LOCAL === "1";
const HERE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "sandbox");
const IDLE_MS = 10 * 60_000;
const MAX_SESSIONS = 6;
/** Julia compiles as it goes, so its first cells are slow. */
const RUN_MS: Record<Language, number> = { python: 60_000, julia: 120_000 };

const COMMAND: Record<Language, string[]> = {
  python: ["python3", "-I", "/sandbox/runner.py"],
  julia: ["julia", "--startup-file=no", "--history-file=no", "/sandbox/runner.jl"],
};

class Session {
  readonly name = `saseo-sb-${randomBytes(5).toString("hex")}`;
  private child: ChildProcessWithoutNullStreams;
  private buf = "";
  private waiting: ((line: string | null) => void) | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  dead = false;
  used = Date.now();
  busy = false;

  constructor(readonly language: Language) {
    const [cmd, ...args] = COMMAND[language];
    this.child = LOCAL ? spawn(cmd, args.map((a) => a.replace("/sandbox", HERE))) : spawn("docker", [
      "run", "-i", "--rm", "--name", this.name,
      "--network", "none",
      // Julia compiles code into /tmp and runs it; Python has no need to run anything from there.
      "--read-only", "--tmpfs", `/tmp:rw,${language === "julia" ? "exec" : "noexec"},nosuid,size=256m`,
      "--memory", "768m", "--memory-swap", "768m", "--cpus", "1", "--pids-limit", "128",
      "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
      "--user", "65534:65534",
      IMAGE, ...COMMAND[language],
    ]);
    this.child.stdout.setEncoding("utf8");
    this.child.stdout.on("data", (d: string) => {
      this.buf += d;
      let nl: number;
      while ((nl = this.buf.indexOf("\n")) >= 0) {
        const line = this.buf.slice(0, nl);
        this.buf = this.buf.slice(nl + 1);
        const w = this.waiting;
        this.waiting = null;
        w?.(line);
      }
    });
    // Julia's and Docker's own complaints; a cell's stderr comes back in its answer.
    this.child.stderr.on("data", () => {});
    this.child.on("exit", () => {
      this.dead = true;
      const w = this.waiting;
      this.waiting = null;
      w?.(null);
    });
  }

  /** Runs one cell (after any before it); a cell that runs too long stops the whole session. */
  run(code: string, ms = RUN_MS[this.language]): Promise<RunOutput> {
    const go = async (): Promise<RunOutput> => {
      if (this.dead) return { stdout: "", stderr: "The session had stopped; run it again to start a fresh one.", images: [], error: true };
      this.busy = true;
      this.used = Date.now();
      try {
        const line = await new Promise<string | null | "timeout">((resolve) => {
          const t = setTimeout(() => {
            this.waiting = null;
            resolve("timeout");
          }, ms);
          this.waiting = (l) => {
            clearTimeout(t);
            resolve(l);
          };
          this.child.stdin.write(`${JSON.stringify({ code })}\n`);
        });
        if (line === "timeout") {
          this.stop();
          return { stdout: "", stderr: `Stopped after ${Math.round(ms / 1000)} seconds; everything it had defined is gone.`, images: [], error: true };
        }
        if (line === null) return { stdout: "", stderr: "It stopped (it ran out of memory, or crashed); everything it had defined is gone.", images: [], error: true };
        try {
          const o = JSON.parse(line) as RunOutput;
          return { stdout: String(o.stdout ?? ""), stderr: String(o.stderr ?? ""), result: o.result ?? null, images: Array.isArray(o.images) ? o.images : [], error: Boolean(o.error) };
        } catch {
          return { stdout: line.slice(0, 2000), stderr: "", images: [], error: false };
        }
      } finally {
        this.busy = false;
        this.used = Date.now();
      }
    };
    const p = this.queue.then(go, go);
    this.queue = p.catch(() => {});
    return p;
  }

  stop() {
    if (this.dead) return;
    this.dead = true;
    this.child.stdin.end();
    if (LOCAL) this.child.kill("SIGKILL");
    else execFile("docker", ["kill", this.name], () => {});
  }
}

const sessions = new Map<string, Session>();

function reap() {
  for (const [k, s] of sessions) if (s.dead || (!s.busy && Date.now() - s.used > IDLE_MS)) (s.stop(), sessions.delete(k));
}
setInterval(reap, 60_000).unref();
// Sessions from before a restart of the server have no one to answer to.
if (!LOCAL) execFile("sh", ["-c", "docker ps -aq --filter name=saseo-sb- | xargs -r docker rm -f"], () => {});

function room() {
  reap();
  while (sessions.size >= MAX_SESSIONS) {
    const idle = [...sessions].filter(([, s]) => !s.busy).sort((a, b) => a[1].used - b[1].used)[0];
    if (!idle) return false;
    idle[1].stop();
    sessions.delete(idle[0]);
  }
  return true;
}

const BUSY: RunOutput = { stdout: "", stderr: "Too much is running right now; try again in a minute.", images: [], error: true };

/** Runs a cell in the session `key` (a notebook's card), keeping what earlier cells defined. */
export async function runInSession(key: string, language: Language, code: string): Promise<RunOutput> {
  const k = `${key}:${language}`;
  let s = sessions.get(k);
  if (!s || s.dead) {
    if (!room()) return BUSY;
    s = new Session(language);
    sessions.set(k, s);
  }
  return s.run(code);
}

/** Starts the session `key` over, with nothing defined. */
export function restartSession(key: string, language: Language) {
  const k = `${key}:${language}`;
  sessions.get(k)?.stop();
  sessions.delete(k);
}

/** Runs code once, in a session of its own that's stopped after. */
export async function runOnce(language: Language, code: string, ms?: number): Promise<RunOutput> {
  if (!room()) return BUSY;
  const s = new Session(language);
  sessions.set(s.name, s);
  try {
    return await s.run(code, ms);
  } finally {
    s.stop();
    sessions.delete(s.name);
  }
}

/** What a run gave, as text for a model: printed output, the value, the error (plots are only counted). */
export function outputText(o: RunOutput): string {
  const parts = [
    o.stdout.trim() && `Printed:\n${o.stdout.trim().slice(-4000)}`,
    o.result && `Value: ${o.result.slice(0, 2000)}`,
    o.stderr.trim() && `${o.error ? "Error" : "Warnings"}:\n${o.stderr.trim().slice(-2000)}`,
    o.images.length ? `(It drew ${o.images.length} plot${o.images.length > 1 ? "s" : ""}.)` : "",
  ].filter(Boolean);
  return parts.join("\n") || "(It ran and printed nothing.)";
}

export const languageOf = (v: unknown): Language | null => {
  const l = String(v ?? "").toLowerCase().trim();
  return l === "python" || l === "python3" || l === "py" ? "python" : l === "julia" || l === "jl" ? "julia" : null;
};
