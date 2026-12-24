// The site's own events, for every page (server: /api/events): the build being served, said on connecting, and how fast
// the model is streaming, said when it changes. One connection per tab, shared by whatever listens.
type Handler = (data: unknown) => void;
const handlers = new Map<string, Set<Handler>>();
let es: EventSource | null = null;

export function onSite(event: string, fn: Handler): () => void {
  let set = handlers.get(event);
  if (!set) handlers.set(event, (set = new Set()));
  set.add(fn);
  if (!es && typeof EventSource !== "undefined") {
    es = new EventSource("/api/events");
    for (const ev of ["version", "rate"])
      es.addEventListener(ev, (e) => {
        const data = JSON.parse((e as MessageEvent).data || "null");
        for (const h of handlers.get(ev) ?? []) h(data);
      });
  }
  return () => void set.delete(fn);
}
