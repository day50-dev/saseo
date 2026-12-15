// F-FIND-KINDS: / lists everything on the canvas by its kind, narrowed to what has the words, in titles, cards' own
// words, or their sources, as asked.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv } from "../helpers/env.ts";
import { explained, objectCard, seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { FindGroup, NoteItem } from "../../shared/canvas.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url);
let s: TestServer;
const note: NoteItem = { kind: "note", id: "n1", x: 0, y: 900, w: 200, h: 80, text: "Ask about the spectral gap" } as NoteItem;
before(async () => {
  seed(env.LIBRARIAN_DATA, [
    {
      id: "find0001",
      name: "Found by kind",
      items: [
        explained("eig", "Eigenvectors", 0, 0),
        explained("ab", "adjoint", 0, 1200),
        explained("zz", "Zeros of 10 polynomials", 0, 1600),
        explained("z2", "Zeros of 9 polynomials", 0, 2000),
        explained("pg", "A page", 0, 400, { origin: { kind: "page", title: "A page", url: "https://example.org/p" }, pageText: "Here the spectral theorem is proved in full." }),
        objectCard("st", { type: "set", title: "Matrices", entries: [{ title: "Hermitian", subtitle: "kind", note: "Equal to its own conjugate transpose" }] }, 0, 800),
        objectCard("pl", { type: "playground", title: "Spin a vector", caption: "Turn it and watch", code: "draw()" } as never, 900, 0),
        note,
      ],
    },
  ]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});

const find = async (q: string, scopes = "titles,cards,media") => ((await s.api("GET", `/api/canvases/find0001/find?q=${encodeURIComponent(q)}&in=${scopes}`)).body as { groups: FindGroup[] }).groups;
const kinds = (g: FindGroup[]) => Object.fromEntries(g.map((x) => [x.label, x.hits.map((h) => h.id)]));

describe("F-FIND-KINDS: what's on a canvas, by kind", () => {
  test("with no words, everything, each under its kind, alphabetically (case aside, numbers as numbers)", async () => {
    assert.deepEqual(kinds(await find("")), { Cards: ["ab", "eig", "z2", "zz"], Playgrounds: ["pl"], Pages: ["pg"], Notes: ["n1"], Sets: ["st"] });
  });
  test("titles, cards' own words, and sources each count only when ticked", async () => {
    const t = await find("eigenv", "titles");
    assert.deepEqual(kinds(t), { Cards: ["eig"] });
    assert.equal(t[0].hits[0].in, "titles");
    const c = await find("needed eigenvectors", "cards");
    assert.deepEqual(kinds(c), { Cards: ["eig"] });
    assert.match(c[0].hits[0].snippet ?? "", /People needed Eigenvectors/);
    assert.deepEqual(kinds(await find("conjugate transpose", "cards")), { Sets: ["st"] }, "an object's words count as its own");
    // A page's text is its source: found under PDFs and videos, not under Cards.
    assert.deepEqual(kinds(await find("spectral theorem", "titles,cards")), {});
    const m = await find("spectral theorem", "media");
    assert.deepEqual(kinds(m), { Pages: ["pg"] });
    assert.match(m[0].hits[0].snippet ?? "", /spectral theorem is proved/);
    assert.deepEqual(kinds(await find("spectral")), { Pages: ["pg"], Notes: ["n1"] }, "everywhere at once");
    assert.deepEqual(kinds(await find("spectral", "")), {}, "nowhere to look, nothing found");
  });
});
