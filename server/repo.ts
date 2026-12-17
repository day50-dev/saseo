// A code repository, read the way a person browses one: its files, and any file in it. GitHub's public API and raw
// files, no key: enough for the handful of looks a reading takes.
const TIMEOUT = 15_000;
/** The most of one file read: a long file is read from its start. */
const FILE_CHARS = 60_000;
/** Paths that are never what someone means to read: dependencies, builds, caches. */
const SKIP = /(^|\/)(node_modules|vendor|dist|build|\.git|__pycache__|\.venv|venv|site-packages|\.next|target)(\/|$)/;

export interface Repo {
  owner: string;
  name: string;
  /** A branch or path the link named, if any. */
  ref?: string;
  path?: string;
}

/** The repository a link points into (a GitHub repository's page, or a folder or file in it); null for anything else. */
export function repoOf(link: string): Repo | null {
  const m = /^https?:\/\/(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/(?:tree|blob)\/([^/?#]+)(?:\/([^?#]*))?)?\/?(?:[?#].*)?$/i.exec(link.trim());
  if (!m || ["orgs", "users", "topics", "search", "marketplace", "settings"].includes(m[1].toLowerCase())) return null;
  return { owner: m[1], name: m[2], ...(m[3] ? { ref: m[3] } : {}), ...(m[4] ? { path: decodeURIComponent(m[4]) } : {}) };
}

const get = (url: string, accept = "application/vnd.github+json") =>
  fetch(url, { headers: { accept, "user-agent": "saseo" }, redirect: "follow", signal: AbortSignal.timeout(TIMEOUT) });

const branches = new Map<string, string>();
/** The branch read: the one the link named, else the repository's default. */
async function branchOf(r: Repo): Promise<string> {
  if (r.ref) return r.ref;
  const key = `${r.owner}/${r.name}`;
  const known = branches.get(key);
  if (known) return known;
  const res = await get(`https://api.github.com/repos/${r.owner}/${r.name}`);
  if (!res.ok) throw new Error(`GitHub said ${res.status} for ${key}`);
  const branch = String(((await res.json()) as { default_branch?: string }).default_branch ?? "main");
  branches.set(key, branch);
  return branch;
}

/** Every file in the repository, with its size, as a listing: what's there to read. */
export async function repoTree(r: Repo): Promise<string> {
  const branch = await branchOf(r);
  const res = await get(`https://api.github.com/repos/${r.owner}/${r.name}/git/trees/${encodeURIComponent(branch)}?recursive=1`);
  if (!res.ok) throw new Error(`GitHub said ${res.status} listing ${r.owner}/${r.name}`);
  const tree = ((await res.json()) as { tree?: { path: string; type: string; size?: number }[]; truncated?: boolean });
  const files = (tree.tree ?? []).filter((t) => t.type === "blob" && !SKIP.test(t.path));
  const shown = files.slice(0, 800).map((f) => `${f.path}${f.size !== undefined ? ` (${f.size < 1024 ? `${f.size} B` : `${Math.round(f.size / 1024)} KB`})` : ""}`);
  return [`${r.owner}/${r.name}, branch ${branch}: ${files.length} files`, ...shown, files.length > 800 || tree.truncated ? "…and more" : ""].filter(Boolean).join("\n");
}

/** One file's text, from its start; refused when it's not text (a picture, a binary). */
export async function repoFile(r: Repo, path: string): Promise<{ path: string; url: string; text: string }> {
  const clean = path.replace(/^\/+/, "");
  if (!clean || clean.includes("..")) throw new Error("Give a file's path in the repository.");
  const branch = await branchOf(r);
  const raw = `https://raw.githubusercontent.com/${r.owner}/${r.name}/${encodeURIComponent(branch)}/${clean.split("/").map(encodeURIComponent).join("/")}`;
  const res = await get(raw, "*/*");
  if (!res.ok) throw new Error(`No file ${clean} (GitHub said ${res.status})`);
  const text = await res.text();
  if (text.slice(0, 4000).includes("\u0000")) throw new Error(`${clean} isn't text`);
  return { path: clean, url: `https://github.com/${r.owner}/${r.name}/blob/${branch}/${clean}`, text: text.length > FILE_CHARS ? `${text.slice(0, FILE_CHARS)}\n…(the rest of the file isn't read)` : text };
}
