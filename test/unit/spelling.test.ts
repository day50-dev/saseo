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
  const { spell, partsOf, drawingFaults, connectLoose } = await import("../../server/spelling.ts");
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
      llm.on(/You'll spell a piece of writing in a small visual language/, `<map><glance>Wind makes a current.</glance><narrative purpose="How wind makes a current"><box id="a" name="Wind stress">x</box><box id="b" name="Slow current">x</box><story from="a" to="b">turns into a slow current</story></narrative></map>`);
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
      assert.equal(llm.asked.filter((a) => /Checking this map found/.test(a.user)).length, 0, "nothing to mend");
    } finally {
      await llm.close();
    }
  });
  test("a carrying letter given as a word, not a list, still makes the map (the user saw a crash, 2026-12-30)", async () => {
    const llm = await fakeLlm();
    try {
      const other = text.replace(/Wind/g, "Gust").replace(/water/g, "lake");
      llm.on(/taking notes on one part/, { notes: [{ name: "Gust stress", says: "drives it", quote: "Gust drives the lake", para: 1 }] });
      llm.on(/Which one or two of these letters carry this piece/, { carry: "story" });
      llm.on(/You'll spell a piece of writing in a small visual language/, `<map><glance>Gusts.</glance><narrative purpose="How"><box id="a" name="Gust">x</box><box id="b" name="Current">x</box><story from="a" to="b">turns into a slow current</story></narrative></map>`);
      const s = await spell({ baseUrl: `${llm.url}/v1`, model: "m", apiKey: "", timeoutSeconds: 30, protocol: "openai" } as never, "Lakes", other);
      assert.ok(s, "a map, not a crash");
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
      llm.on(/You'll spell a piece of writing in a small visual language/, `<map><glance>x</glance><narrative purpose="How wind makes a current"><box id="a" name="Breeze stress">x</box><box id="b" name="Slow current">x</box><story from="a" to="b">turns into a slow current</story></narrative></map>`);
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
    assert.match(f[0], /"New method" and "Old method" are set against each other, and arrows also lead from one to the other: "Old method" → "The problem" → "New method"/);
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
  test("a box nothing joins hangs there, then is compared with the others and joined if a letter fits and the checker agrees", async () => {
    const llm = await fakeLlm();
    try {
      const ep = { baseUrl: `${llm.url}/v1`, model: "m", apiKey: "", timeoutSeconds: 30, protocol: "openai" } as never;
      const narrative = (): Spelling[] => [
        { purpose: "How wind makes a current", nodes: [{ id: "a", name: "Wind", says: "x" }, { id: "b", name: "Current", says: "x" }, { id: "c", name: "Surface", says: "x" }], letters: [{ letter: "story", from: "a", to: "b" }], glance: "", carry: [] },
      ];
      const updated: unknown[] = [];
      const store = { findItem: async () => ({ kind: "outline", hidden: false }), update: async (_id: string, patch: unknown) => void updated.push(patch) } as never;
      // Asked with the box's own choices: which other box, by which letter.
      llm.on(/Compare that box with each of the other boxes/, (q) => {
        const tool = (q as { tools?: { function: { parameters: { properties: { other: { enum: string[] } } } } }[] }).tools?.[0];
        if (JSON.stringify(tool?.function.parameters.properties.other.enum) !== '["a","b"]') return { other: "x", letter: "none", from: "this", because: "", propose: "wrong choices" };
        return { other: "a", letter: "aside", from: "other", because: "across the ocean surface", propose: "" };
      });
      const joined = narrative();
      await connectLoose(ep, store, ["m1"], joined, text, "Gyres");
      assert.deepEqual(joined[0].letters.at(-1), { letter: "aside", of: "a", by: ["c"] });
      assert.equal(updated.length, 1, "the card redrawn");
      // A quote that isn't in the writing, or a letter that breaks a rule (a loop), isn't added.
      llm.on(/Compare that box with each of the other boxes/, { other: "a", letter: "aside", from: "other", because: "words nowhere in it", propose: "" });
      const unquoted = narrative();
      await connectLoose(ep, store, ["m1"], unquoted, text, "Gyres");
      assert.equal(unquoted[0].letters.length, 1);
      llm.on(/Compare that box with each of the other boxes/, { other: "a", letter: "y", from: "this", because: "across the ocean surface", propose: "" });
      const noY = narrative();
      await connectLoose(ep, store, ["m1"], noY, text, "Gyres");
      assert.equal(noY[0].letters.length, 1, "a y makes one thing of several: there's none into Wind to join");
    } finally {
      await llm.close();
    }
  });
  test("what fails the check is sent back to be fixed, and the fix kept only if it's better", async () => {
    const llm = await fakeLlm();
    try {
      llm.on(/taking notes on one part/, { notes: [{ name: "Wind", says: "drives it", quote: "Wind drives the water", para: 1 }], relations: [] });
      llm.on(/Which one or two of these letters carry this piece/, { carry: [{ letter: "story", over: ["a", "b"], why: "w" }], main: [] });
      llm.on(/You'll spell a piece of writing in a small visual language/, `<map><narrative purpose="How wind makes a current"><box id="a" name="Wind">x</box><box id="b" name="Current">x</box><box id="c" name="Loose">x</box><story from="a" to="b">turns into a slow current</story></narrative></map>`);
      llm.on(/Checking this map found/, `<map><narrative purpose="How wind makes a current"><box id="a" name="Wind">x</box><box id="b" name="Current">x</box><story from="a" to="b">turns into a slow current</story></narrative></map>`);
      const s = await spell({ baseUrl: `${llm.url}/v1`, model: "m", apiKey: "", timeoutSeconds: 30, protocol: "openai" } as never, "Gyres", text);
      assert.deepEqual(s?.[0].nodes.map((x) => x.id), ["a", "b"], "the loose box mended away");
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
    assert.equal(d.notDrawn.length, 3, JSON.stringify(d.notDrawn));
    assert.ok(d.notDrawn.some((t) => /leads back.*“b” to “a”/.test(t)));
    assert.ok(d.notDrawn.some((t) => /one of what makes it, with a box in the way: “a” and “d”/.test(t)), "never bent round the boxes between");
    assert.ok(d.notDrawn.some((t) => /leads back.*“d” to “c”/.test(t)));
    // Every line that's drawn goes down the page.
    for (const p of d.paths) {
      const m = /^M\s*(-?[\d.]+)\s+(-?[\d.]+).*?(-?[\d.]+)\s*$/.exec(p.d.trim());
      if (m && /[CL]/.test(p.d)) assert.ok(+m[3] >= +m[2], `climbs: ${p.d}`);
    }
  });
  test("a versus the arrows also join: the chain keeps its rows and is drawn, the versus is said", () => {
    const s: Spelling = {
      nodes: ["collapse", "old", "fix"].map((id) => ({ id, name: id, says: "" })),
      letters: [
        { letter: "story", from: "old", to: "collapse" },
        { letter: "story", from: "collapse", to: "fix" },
        { letter: "versus", a: "old", b: "fix" },
      ],
      glance: "",
      carry: [],
    };
    const d = layoutSpelling(s, () => 80, () => 20);
    const at = new Map(d.nodes.map((x) => [x.id, x]));
    assert.ok(at.get("old")!.y < at.get("collapse")!.y && at.get("collapse")!.y < at.get("fix")!.y);
    assert.deepEqual(d.notDrawn, ["set against each other: “old” and “fix”"]);
  });
  // Lines a test reads off a drawing, each a run of points (M, L, H, V; a Q's end).
  const runs = (d: { paths: { d: string }[] }) =>
    d.paths.map((p) => {
      const t = p.d.match(/[MLHVQ]|-?[\d.]+/g)!;
      const pts: { x: number; y: number }[] = [];
      let x = 0, y = 0, cmd = "";
      for (let i = 0; i < t.length; ) {
        if (/[A-Z]/.test(t[i])) cmd = t[i++];
        if (cmd === "M" || cmd === "L") (x = +t[i++]), (y = +t[i++]);
        else if (cmd === "H") x = +t[i++];
        else if (cmd === "V") y = +t[i++];
        else if (cmd === "Q") (i += 2), (x = +t[i++]), (y = +t[i++]);
        pts.push({ x, y });
      }
      return pts;
    });
  const through = (d: Parameters<typeof runs>[0], b: { x: number; y: number; w: number; h: number }) =>
    runs(d).some((pts) => pts.some((p, i) => i && [...Array(41).keys()].some((k) => {
      const x = pts[i - 1].x + ((p.x - pts[i - 1].x) * k) / 40;
      const y = pts[i - 1].y + ((p.y - pts[i - 1].y) * k) / 40;
      return x > b.x + 2 && x < b.x + b.w - 2 && y > b.y + 2 && y < b.y + b.h - 2;
    })));
  test("a box in a y's way is moved aside, the y's lines stay straight (Flour, Water, Yeast: decided 2026-12-10)", () => {
    const s: Spelling = {
      nodes: ["flour", "water", "sugar", "yeast", "dough"].map((id) => ({ id, name: id, says: "" })),
      letters: [
        { letter: "y", from: ["flour", "water"], to: "dough" },
        { letter: "story", from: "sugar", to: "yeast" },
        { letter: "story", from: "yeast", to: "dough" },
      ],
      glance: "",
      carry: [],
    };
    const d = layoutSpelling(s, () => 80, () => 20);
    assert.deepEqual(d.notDrawn, []);
    for (const b of d.nodes) assert.ok(!through(d, b), `a line runs through ${b.id}`);
    // The y's lines are single straight strokes, never round a box.
    const dough = d.nodes.find((x) => x.id === "dough")!;
    const meet = { x: dough.x + dough.w / 2, y: dough.y - 34 };
    const ys = d.paths.filter((p) => new RegExp(`^M\\s*[\\d.]+\\s+[\\d.]+\\s*L\\s*${meet.x}\\s+${meet.y}$`).test(p.d.trim()));
    assert.equal(ys.length, 2, "one straight line from each source");
    // Yeast came in by the bended arrow: into dough's side, traveling right.
    assert.ok(d.paths.some((p) => new RegExp(`H\\s*${dough.x - 9}$`).test(p.d.trim())));
  });
  test("a bus part with a box in its way is said in words, never bent round it", () => {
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
    for (const b of d.nodes) assert.ok(!through(d, b), `a line runs through ${b.id}`);
    assert.deepEqual(d.notDrawn, ["a part of it, with a box in the way: “n2” and “n4”"]);
  });
  test("steps are drawn as the Numeral plate: a label, the angular bend, a numeral level with each step", () => {
    const s: Spelling = {
      nodes: ["do", "a", "b", "c", "done"].map((id) => ({ id, name: id, says: "" })),
      letters: [
        { letter: "steps", of: "do", steps: ["a", "b", "c"] },
        { letter: "story", from: "c", to: "done" },
      ],
      glance: "",
      carry: [],
    };
    const d = layoutSpelling(s, () => 80, () => 20);
    const at = new Map(d.nodes.map((x) => [x.id, x]));
    assert.deepEqual(d.notDrawn, []);
    assert.ok(d.marks.some((m) => m.text === "3 steps" && m.plain), "the label");
    for (const [i, id] of ["a", "b", "c"].entries()) {
      const b = at.get(id)!;
      assert.equal(b.x, at.get("a")!.x, "one column");
      const n = d.marks.find((m) => m.text === String(i + 1))!;
      assert.ok(n.x < b.x && Math.abs(n.y - (b.y + 24)) < 6, `numeral ${i + 1} level with its step`);
    }
    assert.ok(at.get("a")!.y > at.get("do")!.y + 80 && at.get("b")!.y > at.get("a")!.y && at.get("c")!.y > at.get("b")!.y, "stacked in order under it");
    assert.ok(at.get("done")!.y > at.get("c")!.y + 80, "what the last step leads to is below the stack");
    for (const b of d.nodes) assert.ok(!through(d, b), `a line runs through ${b.id}`);
  });
  test("the aside plate: the first aside straight out, level with its thing; the bend turns down only to the rest", () => {
    const one: Spelling = {
      nodes: ["a", "b"].map((id) => ({ id, name: id, says: "" })),
      letters: [{ letter: "aside", of: "a", by: ["b"] }],
      glance: "",
      carry: [],
    };
    const d1 = layoutSpelling(one, () => 80, () => 20);
    assert.equal(d1.paths.length, 1);
    assert.match(d1.paths[0].d.trim(), /^M\s*[\d.]+\s+[\d.]+\s*H\s*[\d.]+$/, "one straight stroke");
    const three: Spelling = { ...one, nodes: ["a", "b", "c", "e"].map((id) => ({ id, name: id, says: "" })), letters: [{ letter: "aside", of: "a", by: ["b", "c", "e"] }] };
    const d3 = layoutSpelling(three, () => 80, () => 20);
    const ys = d3.lines.map((l) => l.y);
    const y0 = Number(d3.paths[0].d.trim().split(/\s+|(?=[A-Z])/).filter(Boolean)[2]);
    // Every stroke of the bend runs at or below the straight one: it never climbs back up.
    for (const p of d3.paths.slice(1)) for (const m of p.d.matchAll(/V\s*(-?[\d.]+)/g)) assert.ok(Number(m[1]) >= y0);
    assert.ok(ys[0] < ys[1] && ys[1] < ys[2]);
  });
});
