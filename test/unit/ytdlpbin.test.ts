// F-YTDLP-OWN: Saseo runs its own yt-dlp (kept up to date with uv in the data folder) once it has one; until then, or
// without uv, the one on the PATH; LIBRARIAN_YTDLP names another.
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

process.env.LIBRARIAN_DATA = mkdtempSync(path.join(tmpdir(), "ytdlp-"));
process.env.LIBRARIAN_NO_YTDLP_UPDATE = "1";
const { ytdlpCommand } = await import("../../server/ytdlpbin.ts");

test("the PATH's until Saseo has its own; then its own; LIBRARIAN_YTDLP over both", () => {
  assert.equal(ytdlpCommand(), "yt-dlp");
  const own = path.join(process.env.LIBRARIAN_DATA!, "tools", "bin", "yt-dlp");
  mkdirSync(path.dirname(own), { recursive: true });
  writeFileSync(own, "#!/bin/sh\n");
  chmodSync(own, 0o755);
  assert.equal(ytdlpCommand(), own);
  process.env.LIBRARIAN_YTDLP = "/opt/yt-dlp";
  assert.equal(ytdlpCommand(), "/opt/yt-dlp");
  delete process.env.LIBRARIAN_YTDLP;
});
