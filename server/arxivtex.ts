// An arXiv paper's own LaTeX commands (\relufn, \R, \CPWL…), from its source: its HTML version keeps
// them as written, and KaTeX can't draw a command it was never told about. The definitions are
// read from the paper's .tex and .sty files, once per paper, and handed to KaTeX as macros.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { DATA_DIR } from "./canvas.ts";
import { texMacros } from "./pages.ts";

const DIR = path.join(DATA_DIR, "arxiv");
/** Sources with their figures can be large; the definitions are in the small text files. */
const MAX_BYTES = 40_000_000;
const UA = "Saseo/1.0 (study canvas)";

/** An arXiv id as the site writes it: 2610.28587, 2610.28587v2, or math/0601001. */
export const ARXIV_ID = /^(?:\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})(?:v\d+)?$/;

/** The text files in a tar archive (.tex, .sty, .def), joined. */
export function tarTexts(tar: Buffer): string {
  const out: string[] = [];
  for (let at = 0; at + 512 <= tar.length; ) {
    const head = tar.subarray(at, at + 512);
    if (head.every((b) => b === 0)) break;
    const name = head.subarray(0, 100).toString("latin1").replace(/\0.*$/s, "");
    const size = parseInt(head.subarray(124, 136).toString("latin1").replace(/\0.*$/s, "").trim() || "0", 8);
    const type = String.fromCharCode(head[156] || 48);
    const body = at + 512;
    if ((type === "0" || type === "\0") && /\.(tex|sty|def)$/i.test(name)) out.push(tar.subarray(body, body + size).toString("utf8"));
    at = body + Math.ceil(size / 512) * 512;
  }
  return out.join("\n");
}

/** Every \def\name{…} with no arguments: older papers define their shorthand this way. */
function plainDefs(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of text.matchAll(/\\def\s*\\([A-Za-z]+)\s*\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}/g)) out.set(m[1], m[2]);
  return out;
}

/** A paper's commands as KaTeX takes them: "\\relufn" → "\\operatorname{ReLU}". Nothing for a paper with no LaTeX source. */
export function katexMacros(source: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, body] of plainDefs(source)) out[`\\${name}`] = body;
  for (const [name, m] of texMacros(source)) out[`\\${name}`] = m.body;
  // A command that names itself would loop; a huge one is layout, not notation.
  for (const [k, v] of Object.entries(out)) if (v.length > 400 || new RegExp(`${k.replace(/\\/g, "\\\\")}(?![A-Za-z])`).test(v)) delete out[k];
  return out;
}

const fileOf = (id: string) => path.join(DIR, `macros-${id.replace(/[^A-Za-z0-9.-]/g, "_")}.json`);

/** The paper's commands, read from its source once and kept. */
export async function arxivMacros(id: string): Promise<Record<string, string>> {
  if (!ARXIV_ID.test(id)) return {};
  try {
    return JSON.parse(await readFile(fileOf(id), "utf8")) as Record<string, string>;
  } catch {}
  let macros: Record<string, string> = {};
  const res = await fetch(`https://arxiv.org/e-print/${id}`, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`arXiv said ${res.status}`);
  if (Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) throw new Error("source too large");
  const raw = Buffer.from(await res.arrayBuffer());
  // A gzipped tar of the source, or one gzipped .tex file; a PDF-only submission has no source.
  if (raw[0] === 0x1f && raw[1] === 0x8b) {
    const data = gunzipSync(raw, { maxOutputLength: 200_000_000 });
    const isTar = data.length > 262 && data.subarray(257, 262).toString("latin1") === "ustar";
    macros = katexMacros(isTar ? tarTexts(data) : data.toString("utf8"));
  }
  await mkdir(DIR, { recursive: true });
  await writeFile(`${fileOf(id)}.tmp`, JSON.stringify(macros));
  await rename(`${fileOf(id)}.tmp`, fileOf(id));
  return macros;
}
