// Saseo's own yt-dlp, kept up to date with uv in the data folder, so it never depends on how (or whether) the machine
// installed one: apt's copy refuses to update itself, and YouTube's changes need a recent one (the user, 2026-12-29:
// "this is supposed to be easy to install and use software, not something that relies on whatever snowflake
// configuration this specific server machine has"). Without uv, the yt-dlp on the PATH is used as before.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { DATA_DIR } from "./canvas.ts";

const run = promisify(execFile);
const TOOLS = path.join(DATA_DIR, "tools");
const OWN = path.join(TOOLS, "bin", process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp");
/** Checked for a newer yt-dlp this often. */
const EVERY_MS = 24 * 60 * 60 * 1000;

/** uv, wherever its installer puts it, or on the PATH. */
function uvPath(): string | null {
  if (process.env.LIBRARIAN_UV) return process.env.LIBRARIAN_UV;
  const home = homedir();
  for (const p of [path.join(home, ".local", "bin", "uv"), path.join(home, ".cargo", "bin", "uv")]) if (existsSync(p)) return p;
  for (const dir of (process.env.PATH ?? "").split(path.delimiter)) if (dir && existsSync(path.join(dir, "uv"))) return path.join(dir, "uv");
  return null;
}

/** The yt-dlp to run: LIBRARIAN_YTDLP if set, else Saseo's own once installed, else the one on the PATH. */
export function ytdlpCommand(): string {
  if (process.env.LIBRARIAN_YTDLP) return process.env.LIBRARIAN_YTDLP;
  return existsSync(OWN) ? OWN : "yt-dlp";
}

let updating: Promise<void> | null = null;
/** Installs or upgrades Saseo's own yt-dlp (with its YouTube extras) through uv. */
export function updateYtdlp(): Promise<void> {
  if (updating) return updating;
  const uv = uvPath();
  if (process.env.LIBRARIAN_YTDLP || !uv) {
    if (!uv && !process.env.LIBRARIAN_YTDLP) console.log("yt-dlp: uv isn't installed, so the yt-dlp on the PATH is used; install uv (https://docs.astral.sh/uv/) to have Saseo keep its own up to date");
    return Promise.resolve();
  }
  updating = run(uv, ["tool", "install", "--upgrade", "yt-dlp[default]"], {
    timeout: 5 * 60_000,
    env: { ...process.env, UV_TOOL_DIR: path.join(TOOLS, "uv"), UV_TOOL_BIN_DIR: path.join(TOOLS, "bin") },
  })
    .then(
      async () => {
        const { stdout } = await run(OWN, ["--version"], { timeout: 30_000 });
        console.log(`yt-dlp: Saseo's own, ${stdout.trim()}`);
      },
      (err) => console.log(`yt-dlp: couldn't install or update through uv (${(err as Error).message.split("\n")[0]}); using ${ytdlpCommand()}`),
    )
    .finally(() => (updating = null));
  return updating;
}

if (!process.env.LIBRARIAN_NO_YTDLP_UPDATE) {
  void updateYtdlp();
  setInterval(() => void updateYtdlp(), EVERY_MS).unref();
}
