import { readFileSync } from "node:fs";
import { chromium } from "/home/chris/code/librarian/node_modules/playwright-core/index.mjs";
const dir = new URL(".", import.meta.url).pathname;
const items = JSON.parse(readFileSync(dir + "items.json", "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const p = await (await b.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
await p.goto("file://" + dir + "card.html");
for (const [n, title] of items) {
  // The logo and the title, nothing more: it's on screen while the title is said.
  await p.evaluate((t) => { window.show(0, 0, t); document.querySelector(".n").remove(); }, title);
  await p.screenshot({ path: `${dir}plain-${n}.png` });
}
await b.close();
