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

describe("F-MAP-PROGRESS: a map is made from notes taken part by part, and says what it's learning as it goes", async () => {
  const { fakeLlm } = await import("../helpers/fakeLlm.ts");
  // Part notes are kept on disk: a throwaway folder, so no run reads another's.
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  process.env.LIBRARIAN_DATA ??= mkdtempSync(`${tmpdir()}/librarian-spell-`);
  const { spell, partsOf, drawingFaults } = await import("../../server/spelling.ts");
  const { paragraphs } = await import("../../shared/canvas.ts");
  const long = (s: string) => Array.from({ length: 190 }, () => s).join(" ");
  const text = [
    "## 1 Wind",
    long("Wind drives the water across the ocean surface."),
    "## 2 Currents",
    long("The water piles up and turns into a slow current."),
  ].join("\n\n");
  test("the piece is read in parts: its sections, small ones joined", () => {
    const parts = partsOf(paragraphs(text), "Gyres");
    assert.deepEqual(parts.map((x) => x.title), ["1 Wind", "2 Currents"]);
    assert.deepEqual(partsOf(paragraphs("## A\n\nShort.\n\n## B\n\nAlso short."), "T").map((x) => x.title), ["A; B"], "small sections read together");
    const withBack = `${text}\n\n## Appendix A Implementation details\n\n${long("Batch size and learning rate.")}\n\n## B.1 More\n\nMore.\n\n## References\n\n[1] A paper.`;
    assert.deepEqual(partsOf(paragraphs(withBack), "Gyres").map((x) => x.title), ["1 Wind", "2 Currents"], "not the appendices or references");
  });
  test("each part's notes as they're written, then the shape, the boxes, the check", async () => {
    const llm = await fakeLlm();
    try {
      llm.on(/taking notes on one part/, {
        notes: [{ name: "Wind stress", says: "drives it", quote: "Wind drives the water", para: 1 }],
        relations: [{ from: "Wind stress", kind: "leads to", to: "Current", quote: "turns into a slow current" }],
      });
      llm.on(/Which one or two of these letters carry this piece/, {
        carry: [{ letter: "story", over: ["Wind", "Current"], why: "Wind leads to the current." }],
        main: [{ name: "Wind stress", says: "drives it" }],
      });
      llm.on(/You'll spell a piece of writing in a small visual language/, {
        nodes: [n("a", "Wind stress"), n("b", "Slow current")],
        letters: [{ letter: "story", from: "a", to: "b", because: "turns into a slow current" }],
        glance: "Wind makes a current.",
      });
      const seen: { phase: string; done: number; of: number; notes: string[][]; agreed?: string[]; drawing?: string[] }[] = [];
      const s = await spell({ baseUrl: `${llm.url}/v1`, model: "m", apiKey: "", timeoutSeconds: 30, protocol: "openai" } as never, "Gyres", text, async (p) => {
        seen.push({ phase: p.phase, done: p.done, of: p.of, notes: p.parts.map((x) => x.notes), agreed: p.agreed, drawing: p.drawing });
      });
      assert.ok(s);
      assert.equal(seen[0].of, 5, "two parts, then shape, drawing and check");
      assert.deepEqual(seen.find((x) => x.done === 2)?.notes, [["Wind stress"], ["Wind stress"]], "each part's notes");
      assert.deepEqual(seen.find((x) => x.phase === "drawing")?.agreed, ["Wind leads to the current."]);
      assert.equal(seen.at(-1)?.done, 5);
      // The later steps read the notes sheet, not the whole text again.
      const spellAsked = llm.asked.find((a) => /You'll spell a piece of writing/.test(a.system))!;
      assert.match(spellAsked.user, /Part 1: 1 Wind/);
      assert.ok(spellAsked.user.length < text.length, "the sheet is shorter than the text");
      assert.equal(llm.asked.filter((a) => /taking notes on one part/.test(a.system)).length, 2);
      assert.equal(llm.asked.filter((a) => /A check of this drawing found/.test(a.user)).length, 0, "nothing to mend");
    } finally {
      await llm.close();
    }
  });
  test("a part whose notes came back empty isn't kept: trying the map again asks again, not fails at once", async () => {
    const llm = await fakeLlm();
    try {
      const other = text.replace(/Wind/g, "Breeze").replace(/water/g, "sea");
      const ep = { baseUrl: `${llm.url}/v1`, model: "m", apiKey: "", timeoutSeconds: 30, protocol: "openai" } as never;
      llm.on(/taking notes on one part/, { notes: [] });
      assert.equal(await spell(ep, "Gyres", other), null, "nothing to map from");
      const asked = () => llm.asked.filter((a) => /taking notes on one part/.test(a.system)).length;
      const first = asked();
      llm.on(/taking notes on one part/, { notes: [{ name: "Breeze stress", says: "drives it", quote: "Breeze drives the water", para: 1 }], relations: [] });
      llm.on(/Which one or two of these letters carry this piece/, { carry: [{ letter: "story", over: ["Breeze"], why: "It drives it." }], main: [] });
      llm.on(/You'll spell a piece of writing in a small visual language/, { nodes: [n("a", "Breeze stress"), n("b", "Slow current")], letters: [{ letter: "story", from: "a", to: "b", because: "turns into a slow current" }], glance: "x" });
      assert.ok(await spell(ep, "Gyres", other), "drawn on the second try");
      assert.equal(asked() - first, 2, "both parts asked again");
    } finally {
      await llm.close();
    }
  });

  test("each box is placed in the source: by its quote's paragraph, else by the note it came from", async () => {
    const { placeNodes } = await import("../../server/spelling.ts");
    const paras = ["Intro words here.", "Wind drives the water across the ocean.", "The water turns into a slow current."];
    const sp: Spelling = { nodes: [n("a", "Wind stress"), n("b", "Slow current"), n("c", "Nowhere")], letters: [], glance: "", carry: [] };
    placeNodes(sp, { nodes: [{ id: "a", quote: "drives the water across" }, { id: "b", quote: "not in the text at all" }] }, [{ title: "", from: 0, to: 2, notes: [{ name: "Slow current", says: "", quote: "", para: 2 }], relations: [] }], paras);
    assert.deepEqual(sp.nodes.map((x) => x.at?.para), [1, 2, undefined]);
  });
  test("the check: a box joined to nothing, a pair joined twice, a quote that isn't in the text", () => {
    const f = drawingFaults(
      {
        nodes: [n("a", "A"), n("b", "B"), n("c", "C"), n("d", "Loose")],
        letters: [
          { letter: "bus", from: "a", to: ["b", "c"], because: "Wind drives the water" },
          { letter: "story", from: "a", to: "b", because: "made up words here" },
        ],
      },
      text,
    );
    assert.equal(f.length, 3, JSON.stringify(f));
    assert.ok(f.some((x) => /Loose.*joined to nothing/.test(x)));
    assert.ok(f.some((x) => /joined twice/.test(x)));
    assert.ok(f.some((x) => /isn't in the text/.test(x)));
    assert.deepEqual(drawingFaults({ nodes: [n("a", "A"), n("b", "B")], letters: [{ letter: "versus", a: "a", b: "b", because: "Wind drives / slow current" }] }, text), [], "a quote from each side");
  });
  test("the check: a loop of arrows, a pair also joined by a correspondence, two boxes named alike", () => {
    const f = drawingFaults(
      {
        nodes: [n("a", "Evaluation metric"), n("b", "Evaluation metrics"), n("c", "Warm start")],
        letters: [
          { letter: "story", from: "a", to: "c", because: "Wind drives the water" },
          { letter: "story", from: "c", to: "a", because: "Wind drives the water" },
          { letter: "correspond", pairs: [["a", "b"]], because: "Wind drives / slow current" },
          { letter: "story", from: "b", to: "a", because: "Wind drives the water" },
        ],
      },
      text,
    );
    assert.equal(f.length, 3, JSON.stringify(f));
    assert.ok(f.some((x) => /a loop of arrows: "Evaluation metric" → "Warm start" → "Evaluation metric"/.test(x)));
    assert.ok(f.some((x) => /"Evaluation metric" and "Evaluation metrics" are joined twice, by correspond and story/.test(x)));
    assert.ok(f.some((x) => /"Evaluation metric" and "Evaluation metrics" have nearly the same name/.test(x)));
  });
  test("the check: a versus whose two are also joined by a chain of arrows", () => {
    const f = drawingFaults(
      {
        nodes: [n("a", "Old method"), n("b", "The problem"), n("c", "New method")],
        letters: [
          { letter: "story", from: "a", to: "b", because: "Wind drives the water" },
          { letter: "story", from: "b", to: "c", because: "Wind drives the water" },
          { letter: "versus", a: "c", b: "a", because: "Wind drives the water" },
        ],
      },
      text,
    );
    assert.equal(f.length, 1, JSON.stringify(f));
    assert.match(f[0], /"New method" and "Old method" are set against each other, but arrows also lead from one to the other: "Old method" → "The problem" → "New method"/);
  });
  test("the check: decided rules from the spec; story arrows between steps, a box reached by a y and a story arrow", () => {
    const f = drawingFaults(
      {
        nodes: [n("a", "Train it"), n("b", "Pretrain"), n("c", "Distill"), n("d", "Flour"), n("e", "Water"), n("g", "Dough"), n("h", "Yeast")],
        letters: [
          { letter: "steps", of: "a", steps: ["b", "c"], because: "Wind drives the water" },
          { letter: "story", from: "b", to: "c", because: "Wind drives the water" },
          { letter: "y", from: ["d", "e"], to: "g", because: "Wind drives the water" },
          { letter: "story", from: "h", to: "g", because: "Wind drives the water" },
        ],
      },
      text,
    );
    assert.ok(f.some((x) => /a story arrow from "Pretrain" to "Distill", two steps of one steps letter/.test(x)), JSON.stringify(f));
    assert.ok(f.some((x) => /"Dough" is reached two ways, by a y and by a story arrow from "Yeast"/.test(x)), JSON.stringify(f));
  });
  test("what fails the check is mended once, and the mend kept only if it's better", async () => {
    const llm = await fakeLlm();
    try {
      llm.on(/taking notes on one part/, { notes: [{ name: "Wind", says: "drives it", quote: "Wind drives the water", para: 1 }], relations: [] });
      llm.on(/Which one or two of these letters carry this piece/, { carry: [{ letter: "story", over: ["a", "b"], why: "w" }], main: [] });
      llm.on(/You'll spell a piece of writing in a small visual language/, {
        nodes: [n("a", "Wind"), n("b", "Current"), n("c", "Loose")],
        letters: [{ letter: "story", from: "a", to: "b", because: "turns into a slow current" }],
        glance: "",
      });
      llm.on(/A check of this drawing found/, {
        nodes: [n("a", "Wind"), n("b", "Current")],
        letters: [{ letter: "story", from: "a", to: "b", because: "turns into a slow current" }],
        glance: "",
      });
      const s = await spell({ baseUrl: `${llm.url}/v1`, model: "m", apiKey: "", timeoutSeconds: 30, protocol: "openai" } as never, "Gyres", text);
      assert.deepEqual(s?.nodes.map((x) => x.id), ["a", "b"], "the loose box mended away");
    } finally {
      await llm.close();
    }
  });
});

describe("F-MAP-SHAPES: layout, continued", () => {
  test("a correspondence is drawn: a dotted rung between each pair, a ring at each end; a box only in it sits beside its partner", () => {
    const s: Spelling = {
      nodes: [n("m"), n("a"), n("b"), n("ta"), n("tb")],
      letters: [
        { letter: "y", from: ["a", "b"], to: "m" },
        { letter: "correspond", pairs: [["a", "ta"], ["b", "tb"]] },
      ],
      glance: "",
      carry: [],
    };
    const d = layoutSpelling(s, () => 80, () => 20);
    assert.equal(d.notDrawn.length, 0, "drawn, not said in words");
    assert.equal(d.paths.filter((p) => p.dot).length, 2);
    assert.equal(d.rings.length, 4);
    const at = new Map(d.nodes.map((x) => [x.id, x]));
    assert.equal(at.get("ta")!.y, at.get("a")!.y, "in its partner's row");
    assert.equal(at.get("tb")!.y, at.get("b")!.y);
    assert.ok(at.get("ta")!.x > at.get("a")!.x && at.get("ta")!.x - at.get("a")!.x < 400, "just beside it");
    for (const r of d.rings) {
      const box = d.nodes.find((x) => Math.abs(x.x + x.w + 5 - r.x) < 1 || Math.abs(x.x - 5 - r.x) < 1)!;
      assert.ok(box, "on a box's side");
      assert.equal(r.y, box.y + box.h / 2, "at the side's middle");
    }
    for (const [i, r] of d.rings.entries()) for (const o of d.rings.slice(i + 1)) assert.ok(Math.hypot(r.x - o.x, r.y - o.y) > 12, "rings don't overlap");
  });
  test("a loop of arrows: rows from where it starts, and the arrow that would climb back up is said, not drawn through the boxes", () => {
    const s: Spelling = {
      nodes: [n("a"), n("b"), n("c"), n("d")],
      letters: [
        { letter: "story", from: "a", to: "b" },
        { letter: "story", from: "b", to: "a" },
        { letter: "story", from: "b", to: "c" },
        { letter: "y", from: ["a", "c"], to: "d" },
        { letter: "story", from: "d", to: "c" },
      ],
      glance: "",
      carry: [],
    };
    const d = layoutSpelling(s, () => 80, () => 20);
    const at = new Map(d.nodes.map((x) => [x.id, x]));
    assert.ok(at.get("a")!.y < at.get("b")!.y && at.get("b")!.y < at.get("c")!.y && at.get("c")!.y < at.get("d")!.y, "in the order the spelling starts it");
    assert.equal(d.notDrawn.length, 2, JSON.stringify(d.notDrawn));
    assert.ok(d.notDrawn.some((t) => /leads back.*“b” to “a”/.test(t)));
    assert.ok(d.notDrawn.some((t) => /leads back.*“d” to “c”/.test(t)));
    // Every line that's drawn goes down the page.
    for (const p of d.paths) {
      const m = /^M\s*(-?[\d.]+)\s+(-?[\d.]+).*?(-?[\d.]+)\s*$/.exec(p.d.trim());
      if (m && /[CL]/.test(p.d)) assert.ok(+m[3] >= +m[2], `climbs: ${p.d}`);
    }
  });
  test("a versus the arrows also join: the chain keeps its rows and is drawn, the versus is said; a y comes in beside the story arrow, not down its stem", () => {
    const s: Spelling = {
      nodes: ["collapse", "old", "flux", "fix", "taylor"].map((id) => ({ id, name: id, says: "" })),
      letters: [
        { letter: "story", from: "old", to: "collapse" },
        { letter: "story", from: "collapse", to: "fix" },
        { letter: "y", from: ["flux", "taylor"], to: "fix" },
        { letter: "versus", a: "old", b: "fix" },
      ],
      glance: "",
      carry: [],
    };
    const d = layoutSpelling(s, () => 80, () => 20);
    const at = new Map(d.nodes.map((x) => [x.id, x]));
    assert.ok(at.get("old")!.y < at.get("collapse")!.y && at.get("collapse")!.y < at.get("fix")!.y);
    assert.deepEqual(d.notDrawn, ["set against each other: “old” and “fix”"]);
    const fix = at.get("fix")!;
    const stems = d.paths.filter((p) => new RegExp(`V\\s*${fix.y - 9}$`).test(p.d.trim()));
    assert.equal(stems.length, 1);
    assert.ok(Math.abs(+/^M\s*(-?[\d.]+)/.exec(stems[0].d)![1] - (fix.x + fix.w / 2)) > 30, "beside the middle");
  });
  test("a y whose straight line would run through a box goes round it", () => {
    const s: Spelling = {
      nodes: ["left", "top", "right", "middle", "made"].map((id) => ({ id, name: id, says: "" })),
      letters: [
        { letter: "story", from: "top", to: "middle" },
        { letter: "story", from: "middle", to: "made" },
        { letter: "y", from: ["left", "right", "top"], to: "made" },
      ],
      glance: "",
      carry: [],
    };
    const d = layoutSpelling(s, () => 80, () => 20);
    const m = d.nodes.find((x) => x.id === "middle")!;
    assert.deepEqual(d.notDrawn, []);
    for (const p of d.paths) {
      const pts = [...p.d.matchAll(/[ML]\s*(-?[\d.]+)\s+(-?[\d.]+)/g)].map((x) => ({ x: +x[1], y: +x[2] }));
      for (let i = 1; i < pts.length; i++)
        for (let k = 0; k <= 40; k++) {
          const x = pts[i - 1].x + ((pts[i].x - pts[i - 1].x) * k) / 40;
          const y = pts[i - 1].y + ((pts[i].y - pts[i - 1].y) * k) / 40;
          assert.ok(!(x > m.x && x < m.x + m.w && y > m.y && y < m.y + m.h), `through the middle box: ${p.d}`);
        }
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
