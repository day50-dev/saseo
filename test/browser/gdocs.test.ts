// F-GDOC in the page: a Google Doc link from + Add becomes a card with the doc's bar (who edited it,
// what changed), and writing into the doc shows the words first and sends them only on "Add to the doc".
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { chromium, type Browser } from "playwright-core";
import { fakeGoogle } from "../helpers/fakeGoogle.ts";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { CanvasState, CardItem } from "../../shared/canvas.ts";

const CHROME = process.env.CHROME ?? "/usr/bin/google-chrome";
const SHOTS = process.env.GDOC_SHOTS; // a folder, to look at it
const llm = await fakeLlm();
const google = await fakeGoogle();
const env = testEnv(llm.url, google.env);
const ID = "1PlanPlanPlanPlanPlanPlan0";
let s: TestServer;
let browser: Browser;
before(async () => {
  seed(env.LIBRARIAN_DATA, [{ id: "gdocb001", name: "Plans", items: [] }]);
  google.account(env.LIBRARIAN_DATA);
  google.add(ID, "Q1 plan", [{ text: "Methods", style: "HEADING_1" }, { text: "We compare proxies." }, { text: "Owners", style: "HEADING_1" }, { text: "Olive: ice cores" }], { by: "Olive" });
  google.edit(ID, "Ana", (p) => p.push({ text: "Ana: leaf stomata" }));
  s = await startServer(env);
  browser = await chromium.launch({ executablePath: CHROME });
});
after(async () => {
  await browser?.close();
  await s?.stop();
  await llm.close();
  await google.close();
});

describe("F-GDOC: a Google Doc on the canvas", () => {
  test("its bar says who edited it and what changed; writing shows the words first, and adds them on OK", async () => {
    llm.on(/.*/, { ask: false, why: ["A team plans."], what: { gist: "A plan.", details: [] }, here: [], name: "", blocks: [] });
    llm.on(/writing into a Google Doc/, { after: "Methods", text: "- Ice cores\n- Leaf stomata", say: "I'll list the two methods under Methods." });
    const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
    const p = await ctx.newPage();
    await p.goto(`${s.url}/c/gdocb001`);
    // + Add, with the doc's link.
    await p.locator(".start-box textarea, .start-box input").first().fill(`https://docs.google.com/document/d/${ID}/edit`);
    await p.keyboard.press("Enter");
    const bar = p.locator(".gdoc-bar");
    await bar.waitFor({ timeout: 15000 });
    await until(async () => /edited .* by Ana/.test(await bar.innerText()), 10000, "who edited it");
    await bar.getByRole("button", { name: /What changed \(1\)/ }).click();
    await bar.locator(".gdoc-changes").getByText("+ Ana: leaf stomata").waitFor();
    // Write: a draft, editable, nothing sent yet.
    await bar.getByRole("button", { name: "Write to the doc" }).click();
    await bar.getByLabel("What to add to the doc").fill("add the methods we found");
    await bar.getByRole("button", { name: "Show me" }).click();
    const draft = bar.getByLabel("What will be added");
    await draft.waitFor();
    assert.equal(await draft.inputValue(), "- Ice cores\n- Leaf stomata");
    assert.match(await bar.locator(".gdoc-draft").innerText(), /It goes at the end of “Methods”\. Nothing is written until you add it\./);
    assert.equal(google.writes.length, 0);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/gdoc-draft.png` });
    await draft.fill("- Ice cores\n- Leaf stomata\n- Tree rings");
    await bar.getByRole("button", { name: "Add to the doc" }).click();
    await bar.getByText("Added to the doc.").waitFor();
    assert.deepEqual(google.doc(ID).paras.slice(2, 5).map((x) => x.text), ["Ice cores", "Leaf stomata", "Tree rings"]);
    await bar.locator(".gdoc-changes").getByText("Saseo (for you)").waitFor();
    // The shapes were drawn from the doc before it: offered to redraw.
    await bar.getByText("The doc has changed since these shapes were drawn.").waitFor();
    const card = ((await s.api("GET", "/api/canvases/gdocb001")).body as CanvasState).items.find((i) => i.kind === "card") as CardItem;
    assert.match(card.pageText!, /Tree rings/);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/gdoc-written.png` });
    await ctx.close();
  });
});
