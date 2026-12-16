// Every open copy of a canvas hears about changes as they happen (server-sent events), so the
// canvas on your desktop shows the photo you just snapped on your phone. A camera on the canvas
// also shares a still about once a second while another copy is open: the other devices show it,
// can snap it, and a call there can look at it. Stills are kept in memory only, the newest one per
// camera, and dropped after a minute.

export interface Listener {
  /** Which open copy of the canvas (one per browser tab). */
  client: string;
  send: (event: string, data: unknown) => void;
}

const listeners = new Map<string, Set<Listener>>();

const viewersOf = (cid: string) => new Set([...(listeners.get(cid) ?? [])].map((l) => l.client)).size;
const tell = (cid: string, event: string, data: unknown, except?: string) => {
  for (const l of listeners.get(cid) ?? []) if (l.client !== except) l.send(event, data);
};

/** Starts telling a copy of the canvas what happens; returns how to stop. */
export function listen(cid: string, l: Listener): () => void {
  let set = listeners.get(cid);
  if (!set) listeners.set(cid, (set = new Set()));
  set.add(l);
  tell(cid, "viewers", { n: viewersOf(cid) });
  return () => {
    set.delete(l);
    if (!set.size) listeners.delete(cid);
    tell(cid, "viewers", { n: viewersOf(cid) });
    // Its pointer, if it was showing one, goes with it.
    tell(cid, "pointer", { client: l.client, user: "", gone: true });
  };
}

/** Something was recorded on the canvas: every open copy fetches it. */
export function changed(cid: string, seq: number) {
  tell(cid, "changed", { seq });
}

interface Frame {
  jpeg: Buffer;
  at: number;
  client: string;
}
const frames = new Map<string, Frame>();
const KEEP = 60_000;

/** A camera's newest still, from the copy of the canvas whose camera it is. */
export function putFrame(cid: string, id: string, client: string, jpeg: Buffer) {
  const at = Date.now();
  frames.set(`${cid}/${id}`, { jpeg, at, client });
  tell(cid, "frame", { id, at, client }, client);
  for (const [k, f] of frames) if (at - f.at > KEEP) frames.delete(k);
}

/** A camera's newest still, or (with no id) the newest of any camera on the canvas, if recent enough. */
export function latestFrame(cid: string, id?: string, maxAge = 15_000): Frame | undefined {
  const now = Date.now();
  let best: Frame | undefined;
  for (const [k, f] of frames) {
    if (id ? k !== `${cid}/${id}` : !k.startsWith(`${cid}/`)) continue;
    if (now - f.at <= maxAge && (!best || f.at > best.at)) best = f;
  }
  return best;
}

/** Where someone's pointer is on the canvas (in its own units), for the other open copies to draw; or that it left. */
export function pointer(cid: string, client: string, data: { user: string; name?: string; x?: number; y?: number; gone?: boolean }) {
  tell(cid, "pointer", { client, ...data }, client);
}
