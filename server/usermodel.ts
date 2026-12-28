// A person's own models, set in their profile, each used in place of the system's for the work they ask
// for (whoever asks on a shared canvas, their models do it): the language model (OpenAI- or
// Anthropic-compatible), the embeddings (Ollama-style POST /api/embeddings) and the decisions (System
// One, POST /systemone). Each is overridden on its own. Kept beside config.json, readable only by the
// server's user.
// The key never goes back to the browser: only that one is set, and its last four characters.
import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { PROTOCOLS, type Protocol } from "../shared/providers.ts";
import { checkUrl } from "./pages.ts";
import { dataDir } from "./datadir.ts";

export interface UserModel {
  protocol: Protocol;
  baseUrl: string;
  model: string;
  apiKey: string;
}

/** What the browser is shown of it. */
export interface PublicUserModel {
  protocol: Protocol;
  baseUrl: string;
  model: string;
  keySet: boolean;
  keyEnd?: string;
}

/** Which of a person's models: the language model, embeddings, or decisions. */
export const KINDS = ["llm", "embed", "decision"] as const;
export type Kind = (typeof KINDS)[number];
export const kindOf = (v: unknown): Kind => KINDS.find((k) => k === v) ?? "llm";

/**
 * How hard the language model thinks for the work a person asks for: off is fastest, and the default. Whatever their
 * model, Saseo's or their own. Cross-checks think at medium at least, high when this is high (server/crosscheck.ts).
 */
export const THINKING = ["off", "low", "medium", "high"] as const;
export type Thinking = (typeof THINKING)[number];
export const thinkingOf = (v: unknown): Thinking | undefined => THINKING.find((t) => t === v);

type Owned = Partial<Record<Kind, UserModel>> & { thinking?: Thinking };

/** Tests only: their stand-in model runs on this machine, which a real person's never may. */
const ANY_HOST = process.env.LIBRARIAN_OWN_MODEL_ANY_HOST === "1";

const file = () => path.join(path.dirname(process.env.SEMSHAPES_CONFIG ?? path.join(dataDir(), "config.json")), "user-models.json");
let cache: Record<string, Owned> | null = null;

async function all(): Promise<Record<string, Owned>> {
  if (cache) return cache;
  let raw: Record<string, Owned | UserModel> = {};
  try {
    raw = JSON.parse(await readFile(file(), "utf8")) as typeof raw;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
  // Kept before there were three: one language model, stored on its own.
  cache = Object.fromEntries(Object.entries(raw).map(([id, v]) => [id, "baseUrl" in v ? { llm: v as UserModel } : (v as Owned)]));
  return cache;
}

async function save(models: Record<string, Owned>): Promise<void> {
  const f = file();
  await mkdir(path.dirname(f), { recursive: true });
  const tmp = `${f}.tmp`;
  await writeFile(tmp, `${JSON.stringify(models, null, 2)}\n`, { mode: 0o600 });
  await chmod(tmp, 0o600);
  await rename(tmp, f);
  cache = models;
}

export const anyHost = () => ANY_HOST;

export async function userModel(userId: string | undefined, kind: Kind = "llm"): Promise<UserModel | undefined> {
  if (!userId) return undefined;
  const m = (await all())[userId]?.[kind];
  return m?.baseUrl && m.model ? m : undefined;
}

export const toPublicModel = (m: UserModel): PublicUserModel => ({
  protocol: m.protocol,
  baseUrl: m.baseUrl,
  model: m.model,
  keySet: Boolean(m.apiKey),
  ...(m.apiKey ? { keyEnd: m.apiKey.slice(-4) } : {}),
});

/**
 * The model as it would be after this change, checked: a known protocol, a model named (any name:
 * it's passed on as written), and a base URL on the public internet, http or https on any port, but
 * never this server's own network. The key is optional: `apiKey` undefined keeps the one set; "" takes it off.
 */
export async function proposed(
  userId: string,
  body: { protocol?: unknown; baseUrl?: unknown; model?: unknown; apiKey?: unknown },
  needModel = true,
  kind: Kind = "llm",
): Promise<UserModel> {
  const now = (await all())[userId]?.[kind];
  // Only the language model has a choice of protocol; the others have one each.
  const protocol = kind === "llm" ? (PROTOCOLS.find((p) => p === body.protocol) ?? "openai") : "openai";
  const baseUrl = String(body.baseUrl ?? "").trim().replace(/\/+$/, "");
  const model = String(body.model ?? "").trim();
  if (!model && needModel) throw new Error("Name the model to use.");
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new Error("The base URL isn't a web address.");
  }
  if (!ANY_HOST) {
    // Any public server on any port, http or https: proxies and gateways come in every shape.
    try {
      await checkUrl(url, true);
    } catch (e) {
      throw new Error(`That base URL can't be used: ${(e as Error).message}`);
    }
  }
  const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : (now?.apiKey ?? "");
  return { protocol, baseUrl, model, apiKey };
}

export async function userThinking(userId: string | undefined): Promise<Thinking> {
  return (userId && (await all())[userId]?.thinking) || "off";
}

export async function setUserThinking(userId: string, t: Thinking): Promise<void> {
  const models = { ...(await all()) };
  const own: Owned = { ...models[userId] };
  if (t === "off") delete own.thinking;
  else own.thinking = t;
  if (Object.keys(own).length) models[userId] = own;
  else delete models[userId];
  await save(models);
}

/** Sets or clears one of a person's models; with no kind, clears them all (how hard it thinks is kept). */
export async function setUserModel(userId: string, m: UserModel | null, kind?: Kind): Promise<void> {
  const models = { ...(await all()) };
  const own: Owned = kind ? { ...models[userId] } : models[userId]?.thinking ? { thinking: models[userId]!.thinking } : {};
  if (kind && m) own[kind] = m;
  else if (kind) delete own[kind];
  if (Object.keys(own).length) models[userId] = own;
  else delete models[userId];
  await save(models);
}
