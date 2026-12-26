// F-PDF: a linked PDF is read in one place, a page at a time; a page worth working on is taken out
// onto the canvas as its own page (with its words), the way stopping a video takes out its frame.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv } from "../helpers/env.ts";
import { makePdf } from "../helpers/pdf.ts";
import { seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";

const pdf = makePdf(["The first page", "Gauss on the second page", "The third page"]);
const files = createServer((req, res) => {
  if (req.url === "/paper.pdf") {
    res.writeHead(200, { "content-type": "application/pdf" });
    return res.end(pdf);
  }
  res.writeHead(404).end();
});
await new Promise<void>((r) => files.listen(0, "127.0.0.1", () => r()));
const pdfUrl = `http://127.0.0.1:${(files.address() as AddressInfo).port}/paper.pdf`;

const llm = await fakeLlm();
const env = testEnv(llm.url);
seed(env.LIBRARIAN_DATA, [{ id: "pdfs0001", name: "PDFs", items: [] }]);
let s: TestServer;
before(async () => (s = await startServer(env)));
after(async () => {
  await s?.stop();
  await llm.close();
  files.close();
});

describe("F-PDF: reading a PDF and taking pages out", () => {
  let docId = "";

  test("a linked PDF is one reader, not a page each", async () => {
    const r = await s.api("POST", "/api/canvases/pdfs0001/sources", { input: pdfUrl, x: 0, y: 0 });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.images, undefined);
    const doc = r.body.image;
    assert.equal(doc.doc.pages, 3);
    assert.equal(doc.doc.url, pdfUrl);
    assert.ok(doc.doc.file && doc.asset, "the whole PDF is kept, and its first page drawn");
    const kept = await fetch(`${s.url}/api/assets/${doc.doc.file}`);
    assert.equal(Buffer.from(await kept.arrayBuffer()).subarray(0, 5).toString(), "%PDF-");
    // The PDF, and beside it its reading (F-PDF-READ): nothing else, not a page each.
    const items = (await s.api("GET", "/api/canvases/pdfs0001")).body.items;
    assert.equal(items.length, 2);
    assert.equal(r.body.card.origin.doc, doc.id);
    docId = doc.id;
  });

  test("a page taken out is its own page, with its words, pointing back to the PDF", async () => {
    const r = await s.api("POST", `/api/canvases/pdfs0001/docs/${docId}/pages`, { page: 2, x: 700, y: 0 });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const p = r.body.image;
    assert.equal(p.pdf.page, 2);
    assert.equal(p.pdf.pages, 3);
    assert.equal(p.pdf.doc, docId);
    assert.match(p.pageText, /Gauss on the second page/);
    assert.doesNotMatch(p.pageText, /first page/);
    assert.deepEqual([p.x, p.y], [700, 0]);
  });

  test("a box on a taken-out page is read with the page's own text, not read back out of its picture", async () => {
    const page = (await s.api("POST", `/api/canvases/pdfs0001/docs/${docId}/pages`, { page: 2, x: 700, y: 900 })).body.image;
    llm.on(/selected part of an image/, { transcription: "Gauss", subject: "Gauss", topic: "pages", pageText: "a page read wrongly from its picture", terms: [], searchQuery: "Gauss" });
    const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const r = await s.api("POST", "/api/canvases/pdfs0001/regions", { imageId: page.id, rect: { x: 0, y: 0, w: 50, h: 20 }, card: { x: 1400, y: 900 }, marked: PNG, crop: PNG });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const asked = await (async () => {
      for (let i = 0; i < 100; i++) {
        const a = llm.askedFor(/selected part of an image/);
        if (a.length) return a[0];
        await new Promise((ok) => setTimeout(ok, 50));
      }
      throw new Error("never asked");
    })();
    assert.match(asked.user, /The page's own text, as the PDF has it[\s\S]*Gauss on the second page/);
    assert.match(asked.system, /return "pageText" as an empty string/);
    let card;
    for (let i = 0; i < 100; i++) {
      card = (await s.api("GET", "/api/canvases/pdfs0001")).body.items.find((x: { id: string }) => x.id === r.body.card.id);
      if (card?.pageText) break;
      await new Promise((ok) => setTimeout(ok, 50));
    }
    assert.match(card.pageText, /Gauss on the second page/, "the PDF's text is kept, not the model's reading");
  });

  test("a box the answer doesn't name is asked once more, thinking harder, so its card isn't titled \"this\"", async () => {
    const page = (await s.api("POST", `/api/canvases/pdfs0001/docs/${docId}/pages`, { page: 2, x: 700, y: 1900 })).body.image;
    let n = 0;
    llm.on(/selected part of an image/, () => (n++ === 0 ? { transcription: "", subject: "", topic: "pages", pageText: "", terms: [] } : { transcription: "U1 < U2", subject: "The ladder of work units", topic: "pages", pageText: "", terms: [], searchQuery: "work units" }));
    const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const r = await s.api("POST", "/api/canvases/pdfs0001/regions", { imageId: page.id, rect: { x: 0, y: 0, w: 50, h: 20 }, card: { x: 1400, y: 1900 }, marked: PNG, crop: PNG });
    let card;
    for (let i = 0; i < 100; i++) {
      card = (await s.api("GET", "/api/canvases/pdfs0001")).body.items.find((x: { id: string }) => x.id === r.body.card.id);
      if (card?.subject) break;
      await new Promise((ok) => setTimeout(ok, 50));
    }
    assert.equal(card.subject, "The ladder of work units");
    assert.equal(n, 2);
  });
  test("a box with a shape picked is explained, then the shape grows from that, about what's in the box", async () => {
    const page = (await s.api("POST", `/api/canvases/pdfs0001/docs/${docId}/pages`, { page: 3, x: 700, y: 2000 })).body.image;
    llm.on(/selected part of an image/, { transcription: "The third page", subject: "Page three", topic: "pages", pageText: "", terms: [], searchQuery: "page three" });
    llm.on(/about to explain something/, { ask: false });
    llm.on(/unlimited time/, { shape: "concept", why: ["Books have pages."], what: { gist: "The last page of three.", details: [] }, parts: [], here: [], name: "" });
    llm.on(/asked for more right there/, { items: ["Turn to it", "Read it"], label: "2 steps" });
    const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const r = await s.api("POST", "/api/canvases/pdfs0001/regions", { imageId: page.id, rect: { x: 0, y: 0, w: 50, h: 20 }, card: { x: 1400, y: 2000 }, marked: PNG, crop: PNG, shape: "steps", said: "Steps" });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    let card;
    for (let i = 0; i < 300; i++) {
      card = (await s.api("GET", "/api/canvases/pdfs0001")).body.items.find((x: { id: string }) => x.id === r.body.card.id);
      if (card?.ext?.[0] && card.ext[0].status !== "working") break;
      await new Promise((ok) => setTimeout(ok, 50));
    }
    assert.equal(card.sem.what.gist, "The last page of three.", "explained first");
    const e = card.ext[0];
    assert.deepEqual([e.at, e.shape, e.said, e.status, e.items], ["what-0", "steps", "Steps", "done", ["Turn to it", "Read it"]]);
    assert.equal(e.focus, "The third page", "about what's in the box");
    assert.equal(card.boxShape, undefined, "grown once");
  });

  test("only pages it has", async () => {
    assert.equal((await s.api("POST", `/api/canvases/pdfs0001/docs/${docId}/pages`, { page: 4, x: 0, y: 0 })).status, 400);
    assert.equal((await s.api("POST", `/api/canvases/pdfs0001/docs/${docId}/pages`, { page: 0, x: 0, y: 0 })).status, 400);
    assert.equal((await s.api("POST", "/api/canvases/pdfs0001/docs/nothere/pages", { page: 1, x: 0, y: 0 })).status, 404);
  });

  test("a PDF dropped on the canvas opens where it was dropped, with its reading beside it", async () => {
    const form = new FormData();
    form.append("file", new File([new Uint8Array(pdf)], "dropped.pdf", { type: "application/pdf" }));
    form.append("x", "3000");
    form.append("y", "40");
    const r = await fetch(`${s.url}/api/canvases/pdfs0001/pdfs`, { method: "POST", body: form, headers: { origin: s.url } });
    const body = await r.json();
    assert.equal(r.status, 200, JSON.stringify(body));
    assert.equal(body.image.doc.pages, 3);
    assert.equal(body.image.x, 3000);
    assert.equal(body.card.origin.doc, body.image.id);
  });

  test("a file that isn't a PDF is turned away, saying so", async () => {
    const form = new FormData();
    form.append("file", new File(["just words"], "notes.pdf", { type: "application/pdf" }));
    form.append("x", "0");
    form.append("y", "0");
    const r = await fetch(`${s.url}/api/canvases/pdfs0001/pdfs`, { method: "POST", body: form, headers: { origin: s.url } });
    assert.equal(r.status, 400);
    assert.match((await r.json()).error, /notes\.pdf isn't a PDF/);
  });
});
