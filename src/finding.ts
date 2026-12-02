// Whether the canvas's find bar is open: then every closed section is built, so its words can be found.
import { useSyncExternalStore } from "react";

let open = false;
const listeners = new Set<() => void>();

export function setFinding(on: boolean) {
  if (on === open) return;
  open = on;
  for (const l of listeners) l();
}

export function useFinding(): boolean {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => open,
  );
}
