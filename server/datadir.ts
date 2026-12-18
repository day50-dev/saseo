// Where Saseo keeps what it holds: canvases, assets, accounts, settings, caches. LIBRARIAN_DATA when set;
// otherwise the XDG place for an application's data, $XDG_DATA_HOME/saseo, which is ~/.local/share/saseo.
import os from "node:os";
import path from "node:path";

export function dataDir(): string {
  if (process.env.LIBRARIAN_DATA) return path.resolve(process.env.LIBRARIAN_DATA);
  const xdg = process.env.XDG_DATA_HOME;
  return path.join(xdg && path.isAbsolute(xdg) ? xdg : path.join(os.homedir(), ".local", "share"), "saseo");
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) console.log(dataDir());
