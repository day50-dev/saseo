// F-MAP-SHAPES: a spelling (a source in the shape letters) is kept only where well formed, and laid out
// by its letters alone: a fork's ways side by side under it, a versus on one row with ⊣⊢ between, a
// step straight down as a story arrow; letters without a shape yet are said, not drawn.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { cleanSpelling, layoutSpelling, type Spelling } from "../../shared/spelling.ts";

const n = (id: string, name = id) => ({ id, name, says: `what ${name} says` });
const h = () => 80;

describe("F-MAP-SHAPES: spellings", () => {
  test("cleaning keeps well-formed letters over real nodes, and drops the rest", () => {
    const s = cleanSpelling({
      nodes: [n("a"), n("b"), n("c"), { id: "", name: "x" }, n("a")],
      letters: [
        { letter: "story", from: "a", to: "b" },
        { letter: "story", from: "a", to: "zz" },
        { letter: "fork", from: "a", to: ["b", "c", "a"] },
        { letter: "y", from: ["b", "c"], to: "a" },
        { letter: "versus", a: "b", b: "b" },
        { letter: "made-up", from: "a" },
        { letter: "hole", says: "a relation no letter says" },
      ],
      glance: "a shape",
    })!;
    assert.deepEqual(s.nodes.map((x) => x.id), ["a", "b", "c"]);
    assert.deepEqual(s.letters.map((l) => l.letter), ["story", "fork", "y", "hole"]);
    assert.deepEqual((s.letters[1] as { to: string[] }).to, ["b", "c"]);
    assert.equal(cleanSpelling({ nodes: [] }), null);
  });

  test("a fork's ways sit side by side under it, and meet in a Y below", () => {
    const s: Spelling = {
      nodes: [n("q"), n("p1"), n("p2"), n("t")],
      letters: [
        { letter: "fork", from: "q", to: ["p1", "p2"] },
        { letter: "y", from: ["p1", "p2"], to: "t" },
      ],
      glance: "",
      carry: ["fork"],
    };
    const d = layoutSpelling(s, h, h);
    const at = new Map(d.nodes.map((x) => [x.id, x]));
    assert.equal(at.get("p1")!.y, at.get("p2")!.y, "the two ways on one row");
    assert.ok(at.get("p1")!.y > at.get("q")!.y && at.get("t")!.y > at.get("p1")!.y, "question above, ways, then where they meet");
    assert.ok(at.get("p1")!.x < at.get("p2")!.x);
    assert.equal(d.notDrawn.length, 0);
  });

  test("versus sits on one row with ⊣⊢ between; a step straight down is a story arrow; return is said, not drawn", () => {
    const s: Spelling = {
      nodes: [n("myth"), n("record"), n("verdict")],
      letters: [
        { letter: "versus", a: "myth", b: "record" },
        { letter: "story", from: "record", to: "verdict" },
        { letter: "return", from: "verdict", to: "myth" },
      ],
      glance: "",
      carry: [],
    };
    const d = layoutSpelling(s, h, h);
    const at = new Map(d.nodes.map((x) => [x.id, x]));
    assert.equal(at.get("myth")!.y, at.get("record")!.y);
    // No word between them.
    assert.equal(d.marks.filter((m) => m.text === "vs").length, 0);
    const myth = at.get("myth")!, record = at.get("record")!;
    const [l, r] = myth.x < record.x ? [myth, record] : [record, myth];
    // ⊣⊢: one from each side, each ending in its own wall.
    const between = d.paths.filter((p) => /^M\s*(-?[\d.]+) /.test(p.d) && [l.x + l.w, r.x].includes(+/^M\s*(-?[\d.]+) /.exec(p.d)![1]));
    assert.equal(between.length, 2);
    assert.equal(d.notDrawn.length, 1);
    assert.match(d.notDrawn[0], /comes back round/);
    assert.ok(d.nodes.every((x) => x.x >= 0 && x.y >= 0), "drawn from (0, 0)");
  });

  test("an axis lays its nodes in one row, in time order, on a timeline", () => {
    const s: Spelling = {
      nodes: [n("y95"), n("y91"), n("y93")],
      letters: [{ letter: "axis", at: [{ node: "y95", when: "1995" }, { node: "y91", when: "1991" }, { node: "y93", when: "1993" }] }],
      glance: "",
      carry: ["axis"],
    };
    const d = layoutSpelling(s, h, h);
    const row = [...d.nodes].sort((a, b) => a.x - b.x).map((x) => x.id);
    assert.deepEqual(row, ["y91", "y93", "y95"]);
    assert.ok(d.paths.some((p) => p.grey), "the timeline");
  });
});

describe("F-MAP-PROGRESS: a map being made says what it's learning as it goes", async () => {
  const { fakeLlm } = await import("../helpers/fakeLlm.ts");
  const { spell } = await import("../../server/spelling.ts");
  test("each reading's main things and its sense of the shape, what they agreed on, then the boxes", async () => {
    const llm = await fakeLlm();
    try {
      llm.on(/Which one or two of these letters carry this piece/, {
        carry: [{ letter: "fork", over: ["Wind", "Water"], why: "One cause splits into two currents." }],
        main: [{ name: "Wind stress", says: "drives it" }, { name: "Ekman pumping", says: "piles water" }],
      });
      llm.on(/You'll spell a piece of writing in a small visual language/, {
        nodes: [n("a", "Wind stress"), n("b", "Ekman pumping"), n("c", "Sverdrup flow")],
        letters: [{ letter: "fork", from: "a", to: ["b", "c"] }],
        glance: "",
      });
      const seen: { done: number; main: string[]; why: string[]; agreed?: string[]; drawing?: string[] }[] = [];
      const s = await spell({ baseUrl: `${llm.url}/v1`, model: "m", apiKey: "", timeoutSeconds: 30, protocol: "openai" } as never, "Gyres", "Wind drives the water.", async (p) => {
        const f = p.found.reduce((a, x) => (x.main.length > a.main.length ? x : a), { main: [] as string[], why: [] as string[] });
        seen.push({ done: p.done, main: f.main, why: f.why, agreed: p.agreed, drawing: p.drawing });
      });
      assert.ok(s);
      assert.deepEqual(seen.find((x) => x.done === 1)?.main, ["Wind stress", "Ekman pumping"], "a reading's main things, once it has them");
      assert.deepEqual(seen.find((x) => x.done === 1)?.why, ["One cause splits into two currents."]);
      assert.deepEqual(seen.find((x) => x.agreed)?.agreed, ["One cause splits into two currents."], "what all three agreed on, before drawing");
      assert.deepEqual(seen.at(-1)?.drawing, ["Wind stress", "Ekman pumping", "Sverdrup flow"], "the boxes as they're drawn");
      assert.equal(seen.at(-1)?.done, 4);
    } finally {
      await llm.close();
    }
  });
  test("a bus branch with a box in its way (a story put it lower) runs down beside the column, not under the story arrow", () => {
    const s: Spelling = {
      nodes: ["n2", "n3", "n4"].map((id) => ({ id, name: id, says: "" })),
      letters: [
        { letter: "bus", from: "n2", to: ["n3", "n4"] },
        { letter: "story", from: "n3", to: "n4" },
      ],
      glance: "",
      carry: [],
    };
    const d = layoutSpelling(s, () => 80, () => 20);
    const at = new Map(d.nodes.map((x) => [x.id, x]));
    const n3 = at.get("n3")!;
    const n4 = at.get("n4")!;
    assert.ok(n4.y > n3.y + n3.h, "the story puts n4 under n3");
    const mid = n3.x + n3.w / 2;
    // No line runs straight down the middle from above n3 to n4's top (that was the double arrow).
    const through = d.paths.filter((p) => { const m = /^M\s*(-?[\d.]+)\s+(-?[\d.]+)\s*V\s*(-?[\d.]+)$/.exec(p.d.trim()); return m && Math.abs(+m[1] - mid) < 2 && +m[2] < n3.y && +m[3] > n3.y + n3.h; });
    assert.equal(through.length, 0);
    // The branch comes in at n4's left side.
    assert.ok(d.paths.some((p) => new RegExp(`H\\s*${n4.x - 9}$`).test(p.d.trim())), "in at the side");
  });
});
