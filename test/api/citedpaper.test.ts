// F-PDF-REF: words boxed on a PDF page that are a reference bring the paper it cites onto the canvas,
// in place of an explanation; a few words are never asked about. Through the real server, a fake model,
// a stand-in arXiv, and the cited paper's PDF already kept (no network).
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { makePdf } from "../helpers/pdf.ts";
import { seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { ImageItem, Item } from "../../shared/canvas.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url);
let s: TestServer;
const IS_REF = /part of a bibliography or reference list/;
const PAGE: ImageItem = {
  kind: "image", id: "pg", x: 0, y: 0, w: 600, h: 776, naturalW: 612, naturalH: 792, asset: "0123456789abcde1.png", name: "page 10",
  pdf: { asset: "0123456789abcde0.pdf", page: 10, pages: 46, url: "https://arxiv.org/abs/2612.13005", title: "MetroMesh" },
} as ImageItem;
const REF = "Danpeng Chen, Hai Li, Weicai Ye, Yifan Wang, Weijian Xie, Shangjin Zhai, Nan Wang, Haomin Liu, Hujun Bao, and Guofeng Zhang. PGSR: Planar-based Gaussian splatting for efficient and high-fidelity surface reconstruction. IEEE TVCG, 2025.";
const DATA = "data:image/png;base64,iVBORw0KGgo=";

before(async () => {
  seed(env.LIBRARIAN_DATA, [{ id: "cite0001", name: "MetroMesh", items: [PAGE] }]);
  // The cited paper, already kept: fetching it needs no network.
  mkdirSync(path.join(env.LIBRARIAN_DATA, "arxiv"), { recursive: true });
  for (const id of ["2406.06521", "2406.06521v1"]) writeFileSync(path.join(env.LIBRARIAN_DATA, "arxiv", `${id}.pdf`), makePdf(["PGSR: Planar-based Gaussian splatting"]));
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});

const items = async () => (await s.api("GET", "/api/canvases/cite0001")).body.items as Item[];
const box = (text: string) => s.api("POST", "/api/canvases/cite0001/regions", { imageId: "pg", rect: { x: 0.1, y: 0.7, w: 0.4, h: 0.1 }, card: { x: 700, y: 500 }, marked: DATA, crop: DATA, text });

describe("F-PDF-REF: a reference boxed on a page brings its paper", () => {
  test("the decision says it's a reference: the paper it cites is found and put where the card was, a line from the box", async () => {
    llm.on(IS_REF, { reference: true });
    llm.on(/give the cited work's title/, { title: "PGSR: Planar-based Gaussian splatting for efficient and high-fidelity surface reconstruction" });
    llm.arxivFinds([{ id: "2406.06521", title: "PGSR: Planar-based Gaussian Splatting for Efficient and High-Fidelity Surface Reconstruction", authors: ["Danpeng Chen", "Hai Li"], published: "2024-06-10" }]);
    llm.on(/Which one is the very work cited/, { pick: 1 });
    const r = await box(REF);
    assert.equal(r.status, 200);
    const { region, card } = r.body as { region: { id: string }; card: { id: string } };
    const paper = await until(async () => (await items()).find((i) => i.kind === "image" && i.doc && i.foundBy === region.id) as ImageItem | undefined, 20000, "the cited paper on the canvas");
    assert.equal(paper.x, 700, "where the card was");
    assert.equal(paper.y, 500);
    assert.match(paper.doc!.url, /arxiv\.org\/pdf\/2406\.06521/);
    assert.ok((await items()).find((i) => i.id === card.id)?.hidden, "no explanation card");
    assert.equal(llm.askedFor(/A reader selected|Here is the page and the part I selected/).length, 0, "nothing explained");
  });

  test("eight words or fewer aren't asked about: they're explained", async () => {
    const before = llm.askedFor(IS_REF).length;
    await box("Gaussian splatting for efficient and high-fidelity surface reconstruction"); // eight words
    await until(async () => llm.askedFor(/Here is the page and the part I selected/).length > 0, 10000, "explained");
    assert.equal(llm.askedFor(IS_REF).length, before, "not asked whether it's a reference");
  });
});
