// F-PDF-REF: the work a reference points to, found when its entry has no link (server/findref.ts),
// through the real server, a fake model, and stand-ins for arXiv and Crossref.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv } from "../helpers/env.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import { seed } from "../helpers/seed.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url);
let s: TestServer;
const READ = /give the cited work's title/;
const PICK = /Which one is the very work cited/;

before(async () => {
  seed(env.LIBRARIAN_DATA, [
    {
      id: "refs0001",
      name: "Refs",
      items: [
        { kind: "card", id: "lp1", parentId: "", origin: { kind: "page", url: "https://arxiv.org/abs/1801.03924", title: "The Unreasonable Effectiveness of Deep Features as a Perceptual Metric" }, x: 0, y: 0, w: 600, stage: "done", subject: "LPIPS", pageText: "x" },
        { kind: "card", id: "lab1", parentId: "", origin: { kind: "page", url: "https://gureckislab.org/papers/ref/rothe2019asking", title: "Asking goal-oriented questions and learning from answers" }, x: 0, y: 900, w: 600, stage: "done", subject: "Asking", pageText: "x" },
      ],
    },
  ]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});
beforeEach(() => {
  llm.reset();
  llm.arxivFinds([]);
  llm.crossrefFinds([]);
});

const find = async (entry: string) => (await s.api("POST", "/api/references/find", { entry })).body as { href?: string; title?: string; via?: string };

describe("F-PDF-REF: a reference with no link is found", () => {
  test("on arXiv by its title, the model saying which result is the work; then kept", async () => {
    const entry = "Alexey Dosovitskiy, German Ros, Felipe Codevilla, Antonio Lopez, and Vladlen Koltun. CARLA: An open urban driving simulator. In CoRL, 2017.";
    llm.on(READ, { title: "CARLA: An open urban driving simulator" });
    llm.arxivFinds([
      { id: "2001.00001", title: "CARLA-like simulators, a survey", authors: ["Someone Else"], published: "2020-01-01" },
      { id: "1711.03938", title: "CARLA: An Open Urban Driving Simulator", authors: ["Alexey Dosovitskiy", "German Ros"], published: "2017-11-10" },
    ]);
    llm.on(PICK, (a) => (/CARLA: An Open Urban Driving Simulator/.test(a.user) ? { pick: 2 } : { pick: null }));
    assert.deepEqual(await find(entry), { href: "https://arxiv.org/abs/1711.03938v1", title: "CARLA: An Open Urban Driving Simulator", via: "arxiv" });
    assert.equal(llm.askedFor(READ).length, 1);
    // Asked again: kept, not looked up again.
    await find(entry);
    assert.equal(llm.askedFor(READ).length, 1);
  });

  test("not on arXiv: on Crossref by the whole citation, as its DOI", async () => {
    llm.on(READ, { title: "Comparing images using the Hausdorff distance" });
    llm.arxivFinds([{ id: "2101.00002", title: "Something unrelated", authors: ["A. B."], published: "2021-01-01" }]);
    llm.crossrefFinds([{ DOI: "10.1109/34.232073", title: "Comparing images using the Hausdorff distance", authors: ["Huttenlocher"], year: 1993 }]);
    llm.on(PICK, (a) => (/10\.1109|Hausdorff distance\. Huttenlocher/.test(a.user) ? { pick: 1 } : { pick: null }));
    const r = await find("Daniel P. Huttenlocher, Gregory A. Klanderman, and William J. Rucklidge. Comparing images using the Hausdorff distance. IEEE TPAMI, 15(9):850-863, 1993.");
    assert.deepEqual(r, { href: "https://doi.org/10.1109/34.232073", title: "Comparing images using the Hausdorff distance", via: "doi" });
  });

  test("nowhere: said so (nothing to read; it's looked up instead)", async () => {
    llm.on(READ, { title: "An unpublished note" });
    llm.on(PICK, { pick: null });
    assert.deepEqual(await find("Somebody. An unpublished note. Personal communication, 2024."), {});
  });

  test("an entry with its own link isn't looked up", async () => {
    assert.deepEqual(await find("Tongyan Hua et al. Sat2City v2. arXiv preprint arXiv:2606.24138, 2026."), { href: "https://arxiv.org/abs/2606.24138", via: "arxiv" });
    assert.equal(llm.askedFor(READ).length, 0);
  });
  test("a DOI's free copy is used where OpenAlex knows one: its arXiv version, else an open PDF", async () => {
    llm.openAccess("10.1109/cvpr.2018.00068", [{ landing_page_url: "https://ieeexplore.ieee.org/document/8578166" }, { pdf_url: "http://arxiv.org/pdf/1801.03924", landing_page_url: "https://arxiv.org/abs/1801.03924" }]);
    assert.deepEqual(await find("Richard Zhang et al. The unreasonable effectiveness of deep features as a perceptual metric. In CVPR, 2018. doi:10.1109/cvpr.2018.00068"), { href: "https://arxiv.org/abs/1801.03924", via: "arxiv" });
    llm.openAccess("10.1145/3592433", [{ pdf_url: "https://authors.example.org/paper.pdf" }]);
    assert.deepEqual(await find("Someone. A paper. SIGGRAPH 2023. doi:10.1145/3592433."), { href: "https://authors.example.org/paper.pdf", via: "doi" });
    // None known, and the DOI itself refuses (doi.org has no such DOI: 404): looked for elsewhere, and said where refused.
    llm.on(READ, { title: "Closed" });
    llm.on(PICK, { pick: null });
    assert.deepEqual(await find("Someone. Closed. 2020. doi:10.9999/closed.1"), { refused: "doi.org" });
  });
});

describe("F-PDF-REF: a reference to a paper already on the canvas goes to it", () => {
  const here = async (entry: string) => (await s.api("POST", "/api/canvases/refs0001/references/find", { entry })).body as { onCanvas?: string; href?: string };
  test("the same link (an arXiv paper by its number): nothing asked, nothing fetched", async () => {
    const r = await here("Richard Zhang et al. The unreasonable effectiveness of deep features as a perceptual metric. CVPR 2018. arXiv:1801.03924.");
    assert.equal(r.onCanvas, "lp1");
    assert.equal(llm.askedFor(READ).length, 0);
  });
  test("by title, wherever its copy came from: the model says which paper on the canvas it is", async () => {
    llm.on(PICK, (a) => (/Asking goal-oriented questions/.test(a.user) && /Citation: Anselm Rothe/.test(a.user) ? { pick: 2 } : { pick: null }));
    const r = await here("Anselm Rothe, Brenden M. Lake, and Todd M. Gureckis. Asking goal-oriented questions and learning from answers. CogSci 2019, pages 981–986. URL https://escholarship.org/uc/item/04q6z1mq.");
    assert.equal(r.onCanvas, "lab1");
  });
});
