import { chromium } from "/home/chris/code/librarian/node_modules/playwright-core/index.mjs";
const dir = new URL(".", import.meta.url).pathname;
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const p = await (await b.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
await p.goto("file://" + dir + "card.html");
// The product first: the logo large, and what the film is.
await p.evaluate(() => {
  window.show(0, 0, null);
  document.querySelector(".n").textContent = "How to use Saseo in about 5 minutes";
  document.querySelector(".n").style.cssText = "font-size:64px;font-weight:700;color:#1d1d1b";
});
await p.screenshot({ path: dir + "open.png" });
await b.close();
