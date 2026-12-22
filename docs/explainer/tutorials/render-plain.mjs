// The title card each tutorial opens on: the logo over its title (its first line). Writes cards/plain-NN.png.
import { readFileSync, mkdirSync } from "node:fs";
import { chromium } from "/home/chris/code/librarian/node_modules/playwright-core/index.mjs";
const dir = new URL(".", import.meta.url).pathname;
const lines = JSON.parse(readFileSync(dir + "lines.json", "utf8"));
mkdirSync(dir + "cards", { recursive: true });
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const p = await (await b.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
await p.goto("file://" + dir + "card.html");
for (const l of lines.filter((l) => l.id.endsWith("_01"))) {
  await p.evaluate((t) => (document.getElementById("t").textContent = t), l.text.replace(/\.$/, ""));
  await p.screenshot({ path: `${dir}cards/plain-${l.id.slice(1, 3)}.png` });
}
await b.close();
