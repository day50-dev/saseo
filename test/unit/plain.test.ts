// F-PLAIN: a map's plain page has what the map says (its boxes and how they join), not only its title.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ImageItem, Item, OutlineItem } from "../../shared/canvas.ts";
import { plainCanvas } from "../../server/plain.ts";

test("F-PLAIN: a map's page lists its boxes and how they connect, and links back to what it maps", async () => {
  const pdf = { kind: "image", id: "doc", asset: "a.png", name: "Gyres", x: 0, y: 0, w: 100, h: 100, naturalW: 1, naturalH: 1, doc: { file: "g.pdf", pages: 3, url: "https://example.org/g.pdf", title: "Ocean gyres" } } as ImageItem;
  const map = {
    kind: "outline", id: "m1", sourceId: "doc", unit: "para", span: { from: 0, to: -1, atFrom: 0 }, title: "Ocean gyre", x: 0, y: 0, w: 900, outlineState: "done",
    spelled: { glance: "One circle opens into everything.", carry: [], nodes: [{ id: "n1", name: "gyre", says: "Currents in circles.", at: { para: 2, page: 3 } }, { id: "n2", name: "Ekman pumping", says: "Water piles up." }], letters: [{ letter: "story", from: "n2", to: "n1" }] },
  } as unknown as OutlineItem;
  const page = (await plainCanvas("Ocean", [pdf, map] as Item[], "/c/x", "m1"))!.body;
  assert.match(page, /<h1>Ocean gyre<\/h1>/);
  assert.match(page, /One circle opens into everything\./);
  assert.match(page, /<strong>gyre<\/strong>: Currents in circles\. \(p\. 3\)/);
  assert.match(page, /“Ekman pumping” leads to “gyre”/);
  assert.match(page, /A map of: <a href="\/c\/x\?card=doc">Ocean gyres<\/a>/);
});
