// F-GDOC: a Google Doc link becomes a card that reads the doc through Saseo's own Google account,
// follows it as others edit, says who changed what, and writes into it when the reader approves.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { fakeGoogle } from "../helpers/fakeGoogle.ts";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { CanvasState, CardItem } from "../../shared/canvas.ts";

const llm = await fakeLlm();
const google = await fakeGoogle();
const env = testEnv(llm.url, google.env);
const EMAIL = "saseo@saseo-docs.iam.gserviceaccount.com";
let s: TestServer;
before(async () => {
  seed(env.LIBRARIAN_DATA, [{ id: "gdoc0001", name: "Plans", items: [] }]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
  await google.close();
});
beforeEach(() => {
  llm.reset();
  llm.on(/.*/, { ask: false, why: ["A team plans."], what: { gist: "A plan.", details: [] }, here: [], name: "", blocks: [] });
});

const C = "/api/canvases/gdoc0001";
const card = async (id: string) => ((await s.api("GET", C)).body as CanvasState).items.find((i) => i.id === id) as CardItem;
const add = async (docId: string) => ((await s.api("POST", `${C}/sources`, { input: `https://docs.google.com/document/d/${docId}/edit?usp=sharing`, x: 0, y: 0 })).body as { card: CardItem }).card;
const settled = (id: string) => until(async () => {
  const c = await card(id);
  return c.stage === "done" || c.stage === "failed" ? c : null;
}, 10_000, "the doc read");

const PLAN = [
  { text: "Q1 plan", style: "TITLE" },
  { text: "Methods", style: "HEADING_1" },
  { text: "We compare proxies." },
  { text: "Owners", style: "HEADING_1" },
  { text: "Olive: ice cores" },
];
const ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123";

describe("F-GDOC: a Google Doc, followed and written to", () => {
  test("without Saseo's Google account, the card says Google Docs isn't set up", async () => {
    google.add("1NotSetUpYetNotSetUpYet00", "Nope", [{ text: "x" }]);
    const c = await settled((await add("1NotSetUpYetNotSetUpYet00")).id);
    assert.equal(c.stage, "failed");
    assert.match(c.error!, /isn't set up/);
  });

  test("a doc link is read through Saseo's account: its text, headings, who edited it, and its recent history", async () => {
    google.account(env.LIBRARIAN_DATA);
    google.add(ID, "Q1 plan", PLAN, { by: "Olive" });
    google.edit(ID, "Ana", (p) => p.push({ text: "Ana: leaf stomata" }));
    const c = await settled((await add(ID)).id);
    assert.equal(c.stage, "done", c.error ?? "");
    assert.equal(c.subject, "Q1 plan");
    assert.equal(c.origin?.kind === "page" && c.origin.site, "Google Doc");
    assert.match(c.pageText!, /## Methods\n\nWe compare proxies\.\n\n## Owners/);
    assert.equal(c.gdoc?.by, "Ana");
    assert.equal(c.gdoc?.canEdit, true);
    assert.deepEqual(c.gdoc?.changes?.map((x) => [x.by, x.added]), [["Ana", ["Ana: leaf stomata"]]]);
  });

  test("following it: an edit by someone else is taken in, with who and what; the shapes are marked as earlier", async () => {
    const id = ((await s.api("GET", C)).body as CanvasState).items.find((i) => i.kind === "card" && i.gdoc?.id === ID)!.id;
    google.edit(ID, "Ben", (p) => {
      p.splice(2, 1, { text: "We compare three proxies." });
    });
    const r = await s.api("POST", `${C}/cards/${id}/gdoc/check`, {});
    assert.deepEqual(r.body, { changed: true });
    const c = await card(id);
    assert.match(c.pageText!, /three proxies/);
    const last = c.gdoc!.changes!.at(-1)!;
    assert.equal(last.by, "Ben");
    assert.deepEqual(last.added, ["We compare three proxies."]);
    assert.deepEqual(last.removed, ["We compare proxies."]);
    assert.equal(c.gdoc!.stale, true);
    // Asked again at once: Google isn't asked again.
    assert.deepEqual((await s.api("POST", `${C}/cards/${id}/gdoc/check`, {})).body, { changed: false });
  });

  test("the card's conversation knows who changed what", async () => {
    const id = ((await s.api("GET", C)).body as CanvasState).items.find((i) => i.kind === "card" && i.gdoc?.id === ID)!.id;
    llm.on(/follows a shared Google Doc/, "Ben changed it to three proxies.");
    llm.on(/Their message/, { kind: "answer", request: "what did Ben change" });
    await s.api("POST", `${C}/cards/${id}/chat`, { text: "what did Ben change most recently?" });
    await until(async () => (await card(id)).chat?.some((m) => m.role === "assistant"), 10_000, "an answer");
    const asked = llm.askedFor(/follows a shared Google Doc/).at(-1)!;
    assert.match(asked.system, /Ben: added "We compare three proxies\."; took out "We compare proxies\."/);
  });

  test("writing: a draft first, then on the reader's OK it goes at the end of the section it belongs to", async () => {
    const id = ((await s.api("GET", C)).body as CanvasState).items.find((i) => i.kind === "card" && i.gdoc?.id === ID)!.id;
    llm.on(/writing into a Google Doc/, { after: "Methods", text: "- Ice cores\n- Leaf stomata", say: "I'll list the two methods under Methods." });
    const d = await s.api("POST", `${C}/cards/${id}/gdoc/draft`, { ask: "add the methods we found" });
    assert.deepEqual(d.body, { after: "Methods", text: "- Ice cores\n- Leaf stomata", say: "I'll list the two methods under Methods." });
    assert.match(llm.askedFor(/writing into a Google Doc/)[0].user, /its headings: "Q1 plan", "Methods", "Owners"/);
    assert.equal(google.writes.length, 0, "nothing written by a draft");
    const w = await s.api("POST", `${C}/cards/${id}/gdoc/write`, { after: "Methods", text: "- Ice cores\n- Leaf stomata" });
    assert.equal(w.status, 200, JSON.stringify(w.body));
    assert.deepEqual(
      google.doc(ID).paras.map((p) => [p.text, p.style ?? "NORMAL_TEXT", Boolean(p.bullet)]),
      [
        ["Q1 plan", "TITLE", false],
        ["Methods", "HEADING_1", false],
        ["We compare three proxies.", "NORMAL_TEXT", false],
        ["Ice cores", "NORMAL_TEXT", true],
        ["Leaf stomata", "NORMAL_TEXT", true],
        ["Owners", "HEADING_1", false],
        ["Olive: ice cores", "NORMAL_TEXT", false],
        ["Ana: leaf stomata", "NORMAL_TEXT", false],
      ],
    );
    const c = await card(id);
    const last = c.gdoc!.changes!.at(-1)!;
    assert.equal(last.saseo, true);
    assert.deepEqual(last.added, ["- Ice cores", "- Leaf stomata"]);
  });

  test("a doc Saseo may only read: writing is refused, saying whose access to give", async () => {
    google.add("1ReadOnlyReadOnlyReadOnly0", "Read only", [{ text: "Hello" }], { canEdit: false });
    const c = await settled((await add("1ReadOnlyReadOnlyReadOnly0")).id);
    assert.equal(c.gdoc?.canEdit, false);
    const w = await s.api("POST", `${C}/cards/${c.id}/gdoc/write`, { after: "", text: "Hi" });
    assert.equal(w.status, 409);
    assert.match((w.body as { error: string }).error, new RegExp(`Let ${EMAIL} edit it`));
  });

  test("a doc not shared with Saseo: the card says to share it with Saseo's address, or by link", async () => {
    google.add("1LockedLockedLockedLocked00", "Private", [{ text: "Secret" }], { locked: true });
    const c = await settled((await add("1LockedLockedLockedLocked00")).id);
    assert.equal(c.stage, "failed");
    assert.match(c.error!, new RegExp(`Share it with ${EMAIL}, or set it to "Anyone with the link"`));
    assert.equal(c.gdoc?.access, true);
  });
});
