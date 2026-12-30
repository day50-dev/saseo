// The pages a card found, checked in the background once: a HEAD, or a GET where a site won't answer HEAD. Only what
// surely doesn't work is struck through (a 404, a 410, a site that doesn't exist); a site that turns robots away (403,
// a timeout) is left as it is (the user, 2026-12-29: a found page was a 404 when clicked).
import type { CanvasStore } from "./canvas.ts";
import type { CardItem, FoundSource } from "../shared/canvas.ts";

const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

/** Why a page surely doesn't work, or null when it works or can't be told. */
export async function deadLink(url: string, fetcher: typeof fetch = fetch): Promise<string | null> {
  const ask = async (method: "HEAD" | "GET") => {
    const r = await fetcher(url, { method, redirect: "follow", signal: AbortSignal.timeout(10_000), headers: { "user-agent": UA, accept: "text/html,*/*" } });
    await r.body?.cancel().catch(() => {});
    return r.status;
  };
  const said = (status: number) => (status === 404 ? "it returns 404, not found" : status === 410 ? "it returns 410, gone" : null);
  let status: number;
  try {
    status = await ask("HEAD");
  } catch (e) {
    if (gone(e)) return "the site doesn't exist";
    status = 0;
  }
  // Some sites answer HEAD wrongly (405, 403, even 404): what a reader's click gets is the GET.
  if (status >= 400 || status === 0) {
    try {
      status = await ask("GET");
    } catch (e) {
      return gone(e) ? "the site doesn't exist" : null;
    }
  }
  return said(status);
}

/** No such host: the name doesn't resolve. */
const gone = (e: unknown) => /ENOTFOUND|EAI_NONAME/.test(String((e as { cause?: { code?: string } })?.cause?.code ?? (e as Error)?.message ?? ""));

const running = new Set<string>();

/** Checks a card's found pages not yet checked, a few at once, and keeps what was found on the card. */
export async function checkSources(store: CanvasStore, cardId: string, fetcher: typeof fetch = fetch) {
  // The tests' pages are made up: never asked of the web.
  if (running.has(cardId) || (process.env.LIBRARIAN_NO_LINKCHECK && fetcher === fetch)) return;
  running.add(cardId);
  try {
    const card = (await store.findItem(cardId)) as CardItem | undefined;
    const todo = (card?.sources ?? []).filter((s) => !s.checked && !s.broken);
    if (!todo.length) return;
    const found = new Map<string, string | null>();
    const queue = [...todo];
    await Promise.all(
      Array.from({ length: Math.min(6, queue.length) }, async () => {
        for (let s = queue.shift(); s; s = queue.shift()) found.set(s.url, await deadLink(s.url, fetcher).catch(() => null));
      }),
    );
    // Read again: the card may have changed while its pages were being checked.
    const now = (await store.findItem(cardId)) as CardItem | undefined;
    if (!now?.sources) return;
    const at = new Date().toISOString();
    const sources: FoundSource[] = now.sources.map((s) => {
      if (!found.has(s.url) || s.checked || s.broken) return s;
      const why = found.get(s.url);
      return { ...s, checked: at, ...(why ? { broken: why } : {}) };
    });
    await store.update(cardId, { sources });
  } finally {
    running.delete(cardId);
  }
}
