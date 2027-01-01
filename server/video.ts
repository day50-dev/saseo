// Video lectures (docs/BRAINSTORM.md, "Video lectures"): a YouTube video on the canvas, and the
// moments where it lost you. A moment is the frame at that instant, cut from the stream itself
// (sharp enough to read a board), plus what was said around it, from the captions.
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { CopyProgress } from "../shared/canvas.ts";
import { DATA_DIR } from "./canvas.ts";
import { ytdlpCommand } from "./ytdlpbin.ts";

const run = promisify(execFile);
const DIR = path.join(DATA_DIR, "videos");
// YouTube needs a JavaScript runtime to hand out streams; node is the one we have.
const BASE = ["--js-runtimes", "node", "--no-warnings", "--no-playlist"];

/**
 * YouTube sometimes refuses a server as a bot ("Sign in to confirm you're not a bot"). Cookies from
 * a browser signed in to YouTube get it through: a Netscape-format cookies file at
 * youtube-cookies.txt in the data folder (server/datadir.ts), or wherever LIBRARIAN_YTDLP_COOKIES points.
 */
export const COOKIES = process.env.LIBRARIAN_YTDLP_COOKIES ?? path.join(DATA_DIR, "youtube-cookies.txt");
let YTDLP = BASE;
const useCookies = async () => {
  const has = await stat(COOKIES).then((s) => s.isFile() && s.size > 0, () => false);
  YTDLP = has ? [...BASE, "--cookies", COOKIES] : BASE;
};
void useCookies();
// Picked up when the file appears or changes, without a restart.
setInterval(() => void useCookies(), 60_000).unref();

/** Says plainly when YouTube has refused the server, and what fixes it. */
function explain(err: unknown): Error {
  const msg = err instanceof Error ? `${err.message} ${(err as { stderr?: string }).stderr ?? ""}` : String(err);
  if (/not a bot|Sign in to confirm/i.test(msg)) {
    return new Error(
      YTDLP.includes("--cookies")
        ? "YouTube is refusing this server even with its cookies; they may have expired. Export fresh ones from a signed-in browser to youtube-cookies.txt in Saseo's data folder."
        : "YouTube is refusing this server as a bot. It needs cookies from a browser signed in to YouTube, saved as youtube-cookies.txt in Saseo's data folder on the server.",
    );
  }
  return err instanceof Error ? err : new Error(msg);
}

/**
 * Saseo's own videos (its tutorials): an id shaped like YouTube's, "saseo-" and five more, so every
 * path a video takes works for them, kept with their title, captions and poster beside our copies
 * of YouTube videos. YouTube is never asked about them.
 */
export const isOwnVideo = (id: string) => /^saseo-[A-Za-z0-9_-]{5}$/.test(id);

/** Saseo's own videos, in order: their id, title and length. */
export async function ownVideos(): Promise<{ videoId: string; title: string; duration: number }[]> {
  await mkdir(DIR, { recursive: true });
  const ids = (await readdir(DIR)).map((f) => /^(saseo-[A-Za-z0-9_-]{5})\.json$/.exec(f)?.[1]).filter((x): x is string => Boolean(x)).sort();
  const out: { videoId: string; title: string; duration: number }[] = [];
  for (const id of ids) {
    if (!(await haveCopy(id))) continue;
    const info = JSON.parse(await readFile(path.join(DIR, `${id}.json`), "utf8")) as VideoInfo;
    out.push({ videoId: id, title: info.title, duration: info.duration });
  }
  return out;
}

/** Where an own video's poster is kept. */
export const ownPoster = (id: string) => path.join(DIR, `${id}.jpg`);

export const YOUTUBE_ID = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/;

export function youtubeId(input: string): string | null {
  return input.match(YOUTUBE_ID)?.[1] ?? null;
}

/**
 * A video posted elsewhere (a LinkedIn post's, a Vimeo): played from our own copy, fetched with yt-dlp from the page it
 * was posted on. Its id is shaped like YouTube's (eleven characters) so every path a video takes works for it.
 */
export const isWebVideo = (id: string) => /^web-[A-Za-z0-9_-]{7}$/.test(id);
const webId = (url: string) => `web-${createHash("sha1").update(url.trim()).digest("base64url").slice(0, 7)}`;

/** Pages that are a video post themselves, not an article that happens to hold one. */
const VIDEO_POSTS = /^https?:\/\/(?:[\w-]+\.)?(?:linkedin\.com\/(?:feed\/update|posts)\/|vimeo\.com\/\d|(?:x|twitter)\.com\/\w+\/status\/|tiktok\.com\/@[\w.-]+\/video\/)/i;

/** Where yt-dlp fetches a video from: YouTube, or the page a video posted elsewhere came from. */
async function sourceOf(id: string): Promise<string> {
  if (!isWebVideo(id)) return ytUrl(id);
  const info = JSON.parse(await readFile(path.join(DIR, `${id}.json`), "utf8")) as VideoInfo;
  if (!info.url) throw new Error("Couldn't find where this video came from");
  return info.url;
}

/** A link straight to a sound file (a podcast's mp3). */
const AUDIO_FILE = /\.(?:mp3|m4a|aac|ogg|oga|opus|wav|flac)(?:$|[?#])/i;

/**
 * Whether a link may be a podcast episode: a sound file itself, or a page that plays one (an <audio> on it). Only
 * then is yt-dlp asked, so an ordinary page isn't held up by it.
 */
async function mayBeEpisode(url: string): Promise<boolean> {
  if (AUDIO_FILE.test(new URL(url).pathname)) return true;
  try {
    const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(10_000), redirect: "follow" });
    if (!r.ok) return false;
    if ((r.headers.get("content-type") ?? "").startsWith("audio/")) return void r.body?.cancel().catch(() => {}), true;
    if (!(r.headers.get("content-type") ?? "").includes("html")) return void r.body?.cancel().catch(() => {}), false;
    return /<audio\b/i.test((await r.text()).slice(0, 2_000_000));
  } catch {
    return false;
  }
}

/**
 * The video of a post (a LinkedIn post with a video), when the link is one and yt-dlp finds a video there; or a podcast
 * episode (an mp3, or a page playing one), kept as a video whose picture is its cover art (the user, 2027-01-01: "Just
 * the audio", "As a video"); else null.
 */
export async function webVideo(url: string): Promise<VideoInfo | null> {
  const post = VIDEO_POSTS.test(url.trim());
  if (!post && !(await mayBeEpisode(url.trim()).catch(() => false))) return null;
  await mkdir(DIR, { recursive: true });
  const id = webId(url);
  const file = path.join(DIR, `${id}.json`);
  try {
    return JSON.parse(await readFile(file, "utf8")) as VideoInfo;
  } catch {}
  const j = (await ytdlp(["--skip-download", "--dump-json", url.trim()], 60_000).then((o) => JSON.parse(o) as Record<string, unknown>, () => null));
  const audio = Boolean(j) && j!.vcodec === "none" && Boolean(j!.acodec) && j!.acodec !== "none";
  if (!j || (j.vcodec === "none" && !(audio && !post)) || (!(j.formats as unknown[] | undefined)?.length && !audio)) return null;
  const info: VideoInfo = {
    videoId: id,
    title: String(j.title ?? "").replace(/ \(\d+\)$/, "").replace(/ \| [^|]+$/, "") || url,
    channel: String(j.channel ?? j.uploader ?? ""),
    duration: Number(j.duration ?? 0),
    description: String(j.description ?? "").slice(0, 3000),
    thumbnail: String(j.thumbnail ?? ""),
    embeddable: false,
    url: url.trim(),
    site: String(j.extractor_key ?? j.extractor ?? ""),
    ...(audio ? { audio: true as const } : {}),
  };
  // A sound file seldom says how long it is to yt-dlp; ffprobe reads it from the file.
  if (audio && !info.duration && typeof j.url === "string")
    info.duration = Math.round(Number((await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", j.url], { timeout: 30_000 }).catch(() => ({ stdout: "" }))).stdout) || 0);
  await writeFile(file, JSON.stringify(info));
  return info;
}

/** A video posted elsewhere that's already been fetched from this page, by its id; else null. */
export async function knownWebVideo(url: string): Promise<string | null> {
  const id = webId(url);
  return stat(path.join(DIR, `${id}.json`)).then(() => id, () => null);
}

export interface VideoInfo {
  videoId: string;
  title: string;
  channel: string;
  duration: number;
  description: string;
  /** The thumbnail, for where a still picture stands in for the video. */
  thumbnail: string;
  /** Whether the uploader allows playing it on other sites. */
  embeddable: boolean;
  /** A video posted elsewhere than YouTube: the page it came from, and the site's name. */
  url?: string;
  site?: string;
  /** Sound only (a podcast episode): its copy is its cover art held still over the sound. */
  audio?: true;
}

export interface Caption {
  /** Seconds from the start. */
  t: number;
  text: string;
}

export const ytUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;

async function ytdlp(args: string[], timeout = 120_000): Promise<string> {
  try {
    const { stdout } = await run(ytdlpCommand(), [...YTDLP, ...args], { timeout, maxBuffer: 64 * 1024 * 1024 });
    return stdout;
  } catch (err) {
    throw explain(err);
  }
}

/** Title, channel, length and description, fetched once per video. */
export async function videoInfo(id: string): Promise<VideoInfo> {
  await mkdir(DIR, { recursive: true });
  const file = path.join(DIR, `${id}.json`);
  try {
    return JSON.parse(await readFile(file, "utf8")) as VideoInfo;
  } catch {}
  if (isOwnVideo(id)) throw new Error("No such video of Saseo's");
  if (isWebVideo(id)) throw new Error("No such video");
  const j = JSON.parse(await ytdlp(["--skip-download", "--dump-json", ytUrl(id)])) as Record<string, unknown>;
  const info: VideoInfo = {
    videoId: id,
    title: String(j.title ?? ""),
    channel: String(j.channel ?? j.uploader ?? ""),
    duration: Number(j.duration ?? 0),
    description: String(j.description ?? "").slice(0, 3000),
    thumbnail: String(j.thumbnail ?? `https://i.ytimg.com/vi/${id}/hqdefault.jpg`),
    embeddable: j.playable_in_embed !== false,
  };
  await writeFile(file, JSON.stringify(info));
  return info;
}

/**
 * What's said in a video, a paragraph a minute or so, each starting with its time: the text of its map card.
 * Empty when it has no captions, written or heard.
 */
export async function spokenText(id: string): Promise<string> {
  let caps = await captions(id).catch(() => [] as Caption[]);
  if (!caps.length) caps = await heardCaptions(id);
  if (!caps.length) return "";
  const paras: string[] = [];
  let cur: string[] = [];
  let from = caps[0].t;
  for (const cap of caps) {
    if (cap.t - from >= 60 && cur.length) {
      paras.push(`[${clock(from)}] ${cur.join(" ")}`);
      cur = [];
      from = cap.t;
    }
    cur.push(cap.text);
  }
  if (cur.length) paras.push(`[${clock(from)}] ${cur.join(" ")}`);
  return paras.join("\n\n");
}

/** The video's captions with times, human-written if there are any, else YouTube's automatic ones. */
export async function captions(id: string): Promise<Caption[]> {
  await mkdir(DIR, { recursive: true });
  const parsed = path.join(DIR, `${id}.captions.json`);
  try {
    return JSON.parse(await readFile(parsed, "utf8")) as Caption[];
  } catch {}
  if (isOwnVideo(id)) return [];
  // Exact English tracks only: patterns like "en.*" also match machine translations, which get refused.
  // YouTube's come as json3; a video posted elsewhere's usually as WebVTT.
  const web = isWebVideo(id);
  await ytdlp(
    ["--skip-download", "--write-subs", "--write-auto-subs", "--sub-langs", "en,en-US,en-GB,en-orig", "--sub-format", web ? "json3/vtt" : "json3", "-o", path.join(DIR, web ? `${id}.%(ext)s` : "%(id)s.%(ext)s"), await sourceOf(id)],
  ).catch(() => "");
  const vtt = (await readdir(DIR)).find((f) => f.startsWith(`${id}.`) && f.endsWith(".vtt"));
  if (vtt) {
    const out = fromVtt(await readFile(path.join(DIR, vtt), "utf8"));
    await writeFile(parsed, JSON.stringify(out));
    return out;
  }
  const files = (await readdir(DIR)).filter((f) => f.startsWith(`${id}.`) && f.endsWith(".json3"));
  // Prefer a human track (plain "en") over the automatic original ("en-orig").
  files.sort((a, b) => Number(a.includes("orig")) - Number(b.includes("orig")));
  let out: Caption[] = [];
  for (const f of files) {
    try {
      const d = JSON.parse(await readFile(path.join(DIR, f), "utf8")) as { events?: { tStartMs?: number; segs?: { utf8?: string }[] }[] };
      out = (d.events ?? [])
        .filter((e) => e.segs?.length)
        .map((e) => ({ t: (e.tStartMs ?? 0) / 1000, text: e.segs!.map((s) => s.utf8 ?? "").join("").replace(/\s+/g, " ").trim() }))
        .filter((c) => c.text);
      if (out.length) break;
    } catch {}
  }
  await writeFile(parsed, JSON.stringify(out));
  return out;
}

/** What was said from `before` seconds before the moment to `after` seconds after it, with times. */
/** WebVTT cues as captions: each cue's start and its words. */
export function fromVtt(text: string): Caption[] {
  const out: Caption[] = [];
  for (const block of text.replace(/\r/g, "").split(/\n\n+/)) {
    const lines = block.split("\n");
    const at = lines.findIndex((l) => l.includes("-->"));
    if (at < 0) continue;
    const m = /(?:(\d+):)?(\d+):(\d+)[.,](\d+)/.exec(lines[at]);
    if (!m) continue;
    const t = Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(`0.${m[4]}`);
    const words = lines.slice(at + 1).join(" ").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    if (words) out.push({ t, text: words });
  }
  return out;
}

export function around(caps: Caption[], t: number, before = 60, after = 15): string {
  return caps
    .filter((c) => c.t >= t - before && c.t <= t + after)
    .map((c) => `[${clock(c.t)}]${c.t > t ? " (after)" : ""} ${c.text}`)
    .join("\n");
}

// ---- Heard transcripts: our own, for videos YouTube gives no captions for ----

const heardPath = (id: string) => path.join(DIR, `${id}.heard.json`);
interface Heard {
  /** Seconds heard so far, from the start; the whole video once `done`. */
  upTo: number;
  done: boolean;
  caps: Caption[];
}
const PIECE = 30; // seconds heard at a time: each piece is one timed line

/** What has been heard of a video so far (a cache, kept for good and shared by every canvas). */
export async function heardCaptions(id: string): Promise<Caption[]> {
  try {
    return (JSON.parse(await readFile(heardPath(id), "utf8")) as Heard).caps;
  } catch {
    return [];
  }
}

/**
 * What a video says, as far as it's known: YouTube's captions, else what we heard of it (each heard
 * line covers PIECE seconds from its time). Never fetches anything: it's what's been kept.
 */
export async function knownTranscript(id: string): Promise<{ caps: Caption[]; piece?: number; upTo?: number; done?: boolean }> {
  try {
    const caps = JSON.parse(await readFile(path.join(DIR, `${id}.captions.json`), "utf8")) as Caption[];
    if (caps.length) return { caps };
  } catch {}
  try {
    const h = JSON.parse(await readFile(heardPath(id), "utf8")) as Heard;
    return { caps: h.caps, piece: PIECE, upTo: h.upTo, done: h.done };
  } catch {}
  return { caps: [] };
}

// One video heard at a time: the recogniser is shared with calls and stopped moments.
let hearingQueue: Promise<unknown> = Promise.resolve();
const hearing = new Map<string, Promise<void>>();

/**
 * Hears a whole video from our copy, thirty seconds at a time, saving as it goes (a restart
 * carries on where it stopped). Done once per video.
 */
export function hearWhole(id: string, hear: (wav: ArrayBuffer) => Promise<string>): Promise<void> {
  let p = hearing.get(id);
  if (p) return p;
  p = (hearingQueue = hearingQueue.then(async () => {
    if (!(await haveCopy(id))) return;
    let h: Heard = { upTo: 0, done: false, caps: [] };
    try {
      h = JSON.parse(await readFile(heardPath(id), "utf8")) as Heard;
    } catch {}
    if (h.done) return;
    const length = Number((await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", copyPath(id)])).stdout) || 0;
    while (h.upTo < length) {
      const from = h.upTo;
      const { stdout } = await run(
        "ffmpeg",
        ["-loglevel", "error", "-ss", String(from), "-t", String(PIECE), "-i", copyPath(id), "-vn", "-ac", "1", "-ar", "16000", "-f", "wav", "pipe:1"],
        { timeout: 60_000, encoding: "buffer", maxBuffer: 16 * 1024 * 1024 },
      );
      // The recogniser not answering (down, or busy) isn't silence: stop here, and carry on from
      // this piece the next time the video is stopped or added.
      let text = "";
      try {
        text = stdout.length ? (await hear(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.byteLength) as ArrayBuffer)).trim() : "";
      } catch (err) {
        console.warn(`hearing ${id} stopped at ${clock(from)}: ${err instanceof Error ? err.message : String(err)}`);
        break;
      }
      if (text) h.caps.push({ t: from, text });
      h.upTo = from + PIECE;
      h.done = h.upTo >= length;
      await writeFile(heardPath(id), JSON.stringify(h));
    }
  }).catch(() => {}).finally(() => hearing.delete(id)));
  hearing.set(id, p);
  return p;
}

/**
 * What was said around a moment, heard from our own copy of the video: for when YouTube gives no
 * captions (it often refuses servers now). The stretch from `before` seconds before to `after`
 * seconds after is cut out as audio and handed to `hear` (the speech recogniser). Empty without a
 * copy, or when nothing is heard.
 */
export async function heardAround(id: string, t: number, hear: (wav: ArrayBuffer) => Promise<string>, before = 45, after = 10): Promise<string> {
  if (!(await haveCopy(id))) return "";
  const from = Math.max(0, t - before);
  const { stdout } = await run(
    "ffmpeg",
    ["-loglevel", "error", "-ss", String(from), "-t", String(t - from + after), "-i", copyPath(id), "-vn", "-ac", "1", "-ar", "16000", "-f", "wav", "pipe:1"],
    { timeout: 60_000, encoding: "buffer", maxBuffer: 64 * 1024 * 1024 },
  );
  if (!stdout.length) return "";
  const text = (await hear(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.byteLength) as ArrayBuffer)).trim();
  return text ? `[${clock(from)}–${clock(t + after)}] ${text}` : "";
}

export function clock(t: number): string {
  const s = Math.max(0, Math.floor(t));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

// Stream URLs last a few hours; keep one for a while so each moment is a single seek.
interface Stream {
  url: string;
  w: number;
  h: number;
  /** Headers the stream must be fetched with (YouTube refuses some URLs without its client's). */
  headers: Record<string, string>;
  at: number;
}
const streams = new Map<string, Stream>();

async function stream(id: string): Promise<Stream> {
  const hit = streams.get(id);
  if (hit && Date.now() - hit.at < 60 * 60 * 1000) return hit;
  // Video only is enough for a frame; 1080p keeps writing on a board readable.
  // H.264 first: every ffmpeg decodes it, unlike the AV1 YouTube often prefers.
  const out = await ytdlp(["-f", "bestvideo[height<=1080][vcodec^=avc1]/bestvideo[height<=1080][ext=mp4]/bestvideo[height<=1080]/best[height<=1080]/best", "--print", "%(width)s %(height)s %(url)s", "--print", "%(http_headers)j", await sourceOf(id)]);
  const lines = out.trim().split("\n");
  const [w, h, url] = (lines.find((l) => /^\S+ \S+ https?:/.test(l)) ?? "").split(" ");
  if (!url?.startsWith("http")) throw new Error("YouTube didn't give a stream for this video");
  let headers: Record<string, string> = {};
  try {
    headers = JSON.parse(lines.find((l) => l.startsWith("{")) ?? "{}");
  } catch {}
  const s = { url, w: Number(w) || 1920, h: Number(h) || 1080, headers, at: Date.now() };
  streams.set(id, s);
  return s;
}

// ---- Our own copy, for videos that can't be embedded ----
// Watching a lecture and stopping to study a frame of it is the textbook case of fair use:
// non-commercial, for study and commentary, a frame at a time.

export const copyPath = (id: string) => path.join(DIR, `${id}.mp4`);

const fetching = new Map<string, Promise<void>>();

const progress = new Map<string, CopyProgress>();

export function copyProgress(id: string): CopyProgress | undefined {
  return progress.get(id);
}

const num = (s: string | undefined) => (s && s !== "NA" && Number.isFinite(Number(s)) ? Number(s) : undefined);

/** Runs yt-dlp for the download, reading its progress lines as they come. */
function download(id: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(ytdlpCommand(), [
      ...YTDLP,
      "--newline",
      "--progress-template",
      "download:PROGRESS %(progress.downloaded_bytes)s %(progress.total_bytes)s %(progress.total_bytes_estimate)s %(progress.speed)s %(progress.eta)s %(info.vcodec)s",
      ...args,
    ]);
    let tail = "";
    const timer = setTimeout(() => child.kill(), 60 * 60 * 1000);
    const read = (chunk: Buffer) => {
      for (const line of chunk.toString().split("\n")) {
        const m = /^PROGRESS (\S+) (\S+) (\S+) (\S+) (\S+) (\S+)/.exec(line.trim());
        if (m) {
          const bytes = num(m[1]);
          const total = num(m[2]) ?? num(m[3]);
          progress.set(id, {
            phase: m[6] === "none" ? "sound" : "video",
            bytes,
            total,
            percent: bytes !== undefined && total ? Math.min(100, (bytes / total) * 100) : undefined,
            speed: num(m[4]),
            eta: num(m[5]),
          });
        } else if (/\[Merger\]|\[VideoConvertor\]|\[FixupM3u8\]/.test(line)) {
          progress.set(id, { phase: "joining" });
        } else if (line.trim()) {
          tail = line.trim();
        }
      }
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(explain(new Error(tail.replace(/^ERROR:\s*/, "") || `yt-dlp exited with ${code}`)));
    });
  });
}

/**
 * Fetches the video to play here, one download per video however many ask. 720p at most: enough
 * to read a board, and a lecture stays a few hundred megabytes.
 */
export function fetchCopy(id: string): Promise<void> {
  let p = fetching.get(id);
  if (!p) {
    p = (async () => {
      await mkdir(DIR, { recursive: true });
      try {
        await stat(copyPath(id));
        progress.set(id, { phase: "ready" });
        return; // already here
      } catch {}
      progress.set(id, { phase: "starting" });
      try {
        if (await isAudio(id)) return void (await episodeCopy(id), progress.set(id, { phase: "ready" }));
        await download(id, [
          "-f",
          "bv*[height<=720][vcodec^=avc1]+ba[ext=m4a]/bv*[height<=720]+ba/b[height<=720]/b",
          "--merge-output-format",
          "mp4",
          "-o",
          path.join(DIR, `${id}.part.%(ext)s`),
          await sourceOf(id),
        ]);
        await rename(path.join(DIR, `${id}.part.mp4`), copyPath(id));
        progress.set(id, { phase: "ready" });
      } catch (err) {
        progress.set(id, { phase: "failed", error: err instanceof Error ? err.message : String(err) });
        throw err;
      }
    })().finally(() => fetching.delete(id));
    fetching.set(id, p);
  }
  return p;
}

/** Whether a video is sound only (a podcast episode). */
async function isAudio(id: string): Promise<boolean> {
  if (!isWebVideo(id)) return false;
  return readFile(path.join(DIR, `${id}.json`), "utf8").then((t) => Boolean((JSON.parse(t) as VideoInfo).audio), () => false);
}

/**
 * A podcast episode's copy: its sound, under its cover art held still (a dark frame when it has none), so it plays,
 * stops and is heard as any video is. A frame a second: the picture never changes.
 */
async function episodeCopy(id: string): Promise<void> {
  const info = JSON.parse(await readFile(path.join(DIR, `${id}.json`), "utf8")) as VideoInfo;
  await download(id, ["-f", "ba/b", "-o", path.join(DIR, `${id}.sound.%(ext)s`), await sourceOf(id)]);
  const sound = (await readdir(DIR)).find((f) => f.startsWith(`${id}.sound.`) && !f.endsWith(".part"));
  if (!sound) throw new Error("The episode's sound didn't download");
  let art = "";
  if (info.thumbnail) {
    try {
      const r = await fetch(info.thumbnail, { signal: AbortSignal.timeout(15_000) });
      if (r.ok) await writeFile((art = path.join(DIR, `${id}.art`)), Buffer.from(await r.arrayBuffer()));
    } catch {
      art = "";
    }
  }
  progress.set(id, { phase: "joining" });
  // The picture runs as long as the sound, no longer: -shortest alone lets a generated frame run on.
  const length = Number((await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path.join(DIR, sound)]).catch(() => ({ stdout: "" }))).stdout);
  const picture = art ? ["-loop", "1", "-framerate", "1", "-i", art] : ["-f", "lavfi", "-i", "color=c=0x1e1e1e:s=1280x720:r=1"];
  await run(
    "ffmpeg",
    ["-loglevel", "error", "-y", ...picture, "-i", path.join(DIR, sound), "-map", "0:v", "-map", "1:a", "-vf", "scale=trunc(min(1280\\,iw)/2)*2:-2,format=yuv420p", "-c:v", "libx264", "-tune", "stillimage", "-r", "1", "-c:a", "aac", "-b:a", "96k", "-shortest", ...(length > 0 ? ["-t", String(length)] : []), "-movflags", "+faststart", path.join(DIR, `${id}.part.mp4`)],
    { timeout: 30 * 60_000 },
  );
  await rename(path.join(DIR, `${id}.part.mp4`), copyPath(id));
  // Its length, when the link didn't say (a server that doesn't give the file's size): the sound's.
  if (!info.duration) {
    if (length > 0) await writeFile(path.join(DIR, `${id}.json`), JSON.stringify({ ...info, duration: Math.round(length) }));
  }
  await Promise.all([unlink(path.join(DIR, sound)).catch(() => {}), art ? unlink(art).catch(() => {}) : undefined]);
}

async function haveCopy(id: string): Promise<boolean> {
  try {
    return (await stat(copyPath(id))).size > 0;
  } catch {
    return false;
  }
}

/** The frame at `t` seconds from our own copy. */
/**
 * One frame of `input` at `t` seconds, as a JPEG. Stopped at the very end (or past it, by a rounding), there's no frame
 * at that time: the last second's is taken instead.
 */
async function cutFrame(input: string, t: number, headers = ""): Promise<Buffer> {
  const at = async (seek: string[]) =>
    (
      await run("ffmpeg", ["-loglevel", "error", ...(headers ? ["-headers", headers] : []), ...seek, "-i", input, "-frames:v", "1", "-q:v", "2", "-f", "image2", "-c:v", "mjpeg", "pipe:1"], {
        timeout: 60_000,
        encoding: "buffer",
        maxBuffer: 32 * 1024 * 1024,
      })
    ).stdout;
  const jpeg = await at(["-ss", String(Math.max(0, t))]);
  if (jpeg.length) return jpeg;
  const last = await at(["-sseof", "-1"]);
  if (!last.length) throw new Error("no frame");
  return last;
}

async function frameFromCopy(id: string, t: number): Promise<{ jpeg: Buffer; w: number; h: number }> {
  const stdout = await cutFrame(copyPath(id), t);
  const size = await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", copyPath(id)]);
  const [w, h] = size.stdout.trim().split(",").map(Number);
  return { jpeg: stdout, w: w || 1280, h: h || 720 };
}

/**
 * The frame at `t` seconds, as a JPEG, with its size. Cut from YouTube's 1080p stream when it
 * gives one (one frame, sharper than our copy); otherwise from our own copy.
 */
export async function frameAt(id: string, t: number): Promise<{ jpeg: Buffer; w: number; h: number }> {
  if (isOwnVideo(id)) return frameFromCopy(id, t);
  // An episode's picture is its cover art, in our copy; its source has none.
  if (await isAudio(id)) return fetchCopy(id).then(() => frameFromCopy(id, t));
  const grab = async () => {
    const s = await stream(id);
    const headers = Object.entries(s.headers)
      .map(([k, v]) => `${k}: ${v}\r\n`)
      .join("");
    return { jpeg: await cutFrame(s.url, t, headers), w: s.w, h: s.h };
  };
  try {
    return await grab();
  } catch (err) {
    if (await haveCopy(id)) return frameFromCopy(id, t);
    streams.delete(id); // the stream may have expired; get a fresh one and try once more
    try {
      return await grab();
    } catch {
      throw err;
    }
  }
}

/** A playlist's or channel's videos, in order (titles and links only, nothing downloaded); at most 200. */
export async function playlistEntries(url: string): Promise<{ title: string; url: string }[]> {
  const out = JSON.parse(await ytdlp(["--flat-playlist", "--playlist-end", "200", "-J", url], 90_000)) as { entries?: { title?: string; url?: string; id?: string }[] };
  return (out.entries ?? []).map((e) => ({ title: e.title ?? "", url: e.url ?? (e.id ? ytUrl(e.id) : "") })).filter((e) => e.title && e.url);
}
