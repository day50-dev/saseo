// F-ASK (a card's conversation), F-FIG (figures it makes, and redoing them), F-CALL (a call's turns
// over HTTP) and F-SPEECH (the server's voice and ears), through the real server and a fake model.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { explained, objectCard, seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { CardItem, CanvasState } from "../../shared/canvas.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url, { LIBRARIAN_TTS_URL: llm.url, LIBRARIAN_STT_URL: llm.url, LIBRARIAN_WIKIPEDIA: llm.url, LIBRARIAN_WIKIPEDIA_EDITION: `${llm.url}/{lang}` });
let s: TestServer;

before(async () => {
  seed(env.LIBRARIAN_DATA, [
    {
      id: "talk0001",
      name: "Talk",
      items: [
        explained("eig", "Eigenvectors", 0, 0, { h: 400 }),
        explained("src", "Linear forms", 0, 6000, {
          h: 400,
          sources: [
            { n: 1, url: `${llm.url}/no-such-page`, title: "Gone", snippet: "", searcher: "keenable" },
            { n: 2, url: "http://127.0.0.1:9/nothing-listens", title: "Unreachable", snippet: "", searcher: "keenable" },
          ],
        }),
        explained("wiki", "Mizohata–Takeuchi conjecture", 2000, 0, { h: 400, origin: { kind: "page", title: "Mizohata–Takeuchi conjecture", url: "https://en.wikipedia.org/wiki/Mizohata%E2%80%93Takeuchi_conjecture" }, pageText: "Takeuchi studied the Cauchy problem for a perturbed Schrodinger equation, PAGEMARKER." }),
        explained("cauchy", "Cauchy problem", 4000, 0, { h: 400 }),
        objectCard("g1", { type: "graph", title: "K4", nodes: [{ id: "a", label: "A" }], edges: [] }, 0, 3000, { h: 300 }),
        explained("g1kid", "Complete graphs", 900, 3000, { parentId: "g1", h: 300 }),
        objectCard("g2", { type: "graph", title: "Petersen", nodes: [{ id: "a", label: "A" }], edges: [] }, 0, 4000, { h: 300 }),
        objectCard("pg1", { type: "playground", title: "Broken", knobs: [{ id: "r", label: "r", type: "range", min: 0, max: 4, step: 0.1, value: 2 }], views: [{ id: "v1", script: "board.setAttr({});" }] }, 0, 5000, { h: 300 }),
      ],
    },
  ]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});
beforeEach(() => llm.reset());

const items = async () => ((await s.api("GET", "/api/canvases/talk0001")).body as CanvasState).items.filter((i): i is CardItem => i.kind === "card");
const card = async (id: string) => (await items()).find((c) => c.id === id)!;
const chat = (id: string, text: string) => s.api("POST", `/api/canvases/talk0001/cards/${id}/chat`, { text });
// Done when it isn't pending and the last word is a reply: just after a message is sent, it isn't marked pending yet.
const settled = (id: string) =>
  until(async () => {
    const c = await card(id);
    return c?.chatPending === false && c.chat?.at(-1)?.role === "assistant" ? c : null;
  }, 15000, "the answer");
const made = (id: string) => until(async () => {
  const c = await card(id);
  return c && (c.stage === "done" || c.stage === "failed") ? c : null;
}, 15000, "the object card");

describe("F-ASK: ask about anything, right where it is", () => {
  test("a question is answered on the card, with what the card knows", async () => {
    llm.on(/conversation box on a card/, { kind: "answer", request: "what is it" });
    llm.on(/talking with a curious/, "It's a direction a matrix only stretches [1].");
    assert.equal((await chat("eig", "What is an eigenvector, really?")).status, 200);
    const c = await settled("eig");
    assert.deepEqual(c.chat!.map((m) => [m.role, m.text]), [
      ["user", "What is an eigenvector, really?"],
      ["assistant", "It's a direction a matrix only stretches [1]."],
    ]);
    const asked = llm.askedFor(/talking with a curious/)[0];
    assert.match(asked.system, /Eigenvectors in one line/, "the card's explanation went with it");
    assert.equal(asked.effort, "medium", "a conversation thinks at medium, though the reader's own setting is off");
  });

  test("asked to think harder or less, the conversation does from then on, and says so", async () => {
    llm.on(/conversation box on a card/, { kind: "thinking", request: "more" }, 1);
    assert.equal((await chat("cauchy", "Think harder about this, please.")).status, 200);
    let c = await settled("cauchy");
    assert.equal(c.chat!.at(-1)!.text, "I'll think at high in this conversation from now on (it was medium).");
    assert.equal(c.chatThinking, "high");
    llm.on(/conversation box on a card/, { kind: "answer", request: "why" }, 1);
    llm.on(/talking with a curious/, "Because the data fixes the solution.", 1);
    await chat("cauchy", "Why is it well posed?");
    c = await settled("cauchy");
    assert.equal(llm.askedFor(/talking with a curious/).at(-1)!.effort, "high", "the next answer thinks harder");
    llm.on(/conversation box on a card/, { kind: "thinking", request: "low" }, 1);
    await chat("cauchy", "You can think less now, at low.");
    c = await settled("cauchy");
    assert.equal(c.chatThinking, "low");
  });
  test("F-GUIDE: a question about Saseo itself is answered from its guide", async () => {
    llm.on(/conversation box on a card/, { kind: "saseo", request: "use my Anthropic key" });
    llm.on(/talking with a curious/, "Open your profile, then Models.");
    await chat("eig", "how do I use my anthropic key here?");
    const c = await settled("eig");
    assert.equal(c.chat!.at(-1)!.text, "Open your profile, then Models.");
    const asked = llm.askedFor(/talking with a curious/)[0];
    assert.match(asked.system, /Use your own model/, "the guide's section on it went with the question");
  });

  test("a question about a subject: the model makes it a card beside this one, not a paragraph", async () => {
    llm.on(/conversation box on a card/, { kind: "explain", request: "Abelian group" });
    assert.equal((await chat("cauchy", "What is an abelian group")).status, 200);
    const c = await settled("cauchy");
    const kid = (await items()).find((i) => i.parentId === "cauchy" && i.subject === "Abelian group");
    assert.ok(kid, "a card on it, from this one");
    assert.equal(c.chat!.at(-1)!.objectId, kid!.id, "the reply points at it");
    assert.equal(llm.askedFor(/talking with a curious/).length, 0, "not answered in words");
  });

  test("how two things relate: a relation card between them, both picked by the model", async () => {
    llm.on(/conversation box on a card/, { kind: "relate", request: "the Mizohata–Takeuchi conjecture" });
    const num = (u: string, re: RegExp) => u.split("\n").filter((l) => /^\d+\. /.test(l)).findIndex((l) => re.test(l)) + 1;
    llm.on(/Pick the two things' cards/, (a) => ({ a: num(a.user, /Cauchy/), b: num(a.user, /Mizohata/) }));
    assert.equal((await chat("cauchy", "how are they related")).status, 200);
    const c = await settled("cauchy");
    const rel = (await items()).find((i) => i.relates?.includes("cauchy") && i.relates.includes("wiki"));
    assert.ok(rel, "a relation card between the two");
    assert.equal(c.chat!.at(-1)!.objectId, rel!.id);
  });

  test("an empty message is refused; one sent while it's still answering is kept, and answered next", async () => {
    assert.equal((await chat("eig", "  ")).status, 400);
    llm.on(/conversation box on a card/, { kind: "answer", request: "x" });
    let n = 0;
    llm.on(/talking with a curious/, () => new Promise((r) => setTimeout(() => r(++n === 1 ? "Slowly." : "And then quickly."), 1500)));
    const before = (await card("eig")).chat?.length ?? 0;
    assert.equal((await chat("eig", "first")).status, 200);
    await new Promise((r) => setTimeout(r, 400)); // while the first is being answered
    const second = await chat("eig", "and then?");
    assert.equal(second.status, 200, "not refused");
    assert.equal((second.body as { queued?: boolean }).queued, true);
    await until(async () => ((await card("eig")).chat?.length ?? 0) === before + 4 && !(await card("eig")).chatPending, 15000, "both answered");
    assert.deepEqual((await card("eig")).chat!.slice(before).map((m) => [m.role, m.text]), [
      ["user", "first"],
      ["user", "and then?"],
      ["assistant", "Slowly."],
      ["assistant", "And then quickly."],
    ]);
    assert.match(llm.askedFor(/talking with a curious/).at(-1)!.user, /and then\?/, "the second is answered with it in view");
  });

  test("retry answers your latest message again; edit sends yours again, changed; what's replaced is kept, not shown", async () => {
    llm.on(/conversation box on a card/, { kind: "answer", request: "x" });
    llm.on(/talking with a curious/, "First try.");
    await chat("eig", "What does it stretch?");
    await until(async () => (await card("eig")).chat!.at(-1)!.text === "First try.", 10000, "answered");
    const n = (await card("eig")).chat!.length;
    llm.on(/talking with a curious/, "Second try.");
    assert.equal((await s.api("POST", "/api/canvases/talk0001/cards/eig/chat/retry", {})).status, 200);
    await until(async () => (await card("eig")).chat!.at(-1)!.text === "Second try.", 10000, "answered again");
    let c = await card("eig");
    assert.equal(c.chat!.length, n, "the reply replaced, not added to");
    assert.equal(c.chatWas!.at(-1)!.text, "First try.", "the first is kept");
    // Edit your message: it and everything after it are replaced.
    llm.on(/talking with a curious/, "About vectors.");
    assert.equal((await s.api("POST", "/api/canvases/talk0001/cards/eig/chat/edit", { index: n - 2, text: "What does it stretch, exactly?" })).status, 200);
    await until(async () => (await card("eig")).chat!.at(-1)!.text === "About vectors.", 10000, "answered the edit");
    c = await card("eig");
    assert.deepEqual(c.chat!.slice(-2).map((m) => m.text), ["What does it stretch, exactly?", "About vectors."]);
    assert.deepEqual(c.chatWas!.slice(-2).map((m) => m.text), ["What does it stretch?", "Second try."]);
    assert.equal((await s.api("POST", "/api/canvases/talk0001/cards/eig/chat/edit", { index: n - 1, text: "not mine" })).status, 400, "only your own messages");
  });

  test("while it thinks, the card shows its progress, as any card's work does", async () => {
    llm.on(/conversation box on a card/, { kind: "answer", request: "x" });
    llm.on(/talking with a curious/, () => new Promise((r) => setTimeout(() => r("Done thinking."), 2000)));
    await chat("eig", "Take your time.");
    const during = await until(async () => {
      const c = await card("eig");
      return c.chatPending && c.progress ? c.progress : null;
    }, 5000, "progress while pending");
    assert.equal(typeof during.ms, "number");
    await until(async () => (await card("eig")).chat!.at(-1)!.text === "Done thinking.", 10000, "answered");
    assert.equal((await card("eig")).progress, undefined, "gone when it's done");
  });

  test("a model failure is said on the card, not swallowed", async () => {
    llm.on(/conversation box on a card/, { kind: "answer", request: "x" });
    // No rule for the answer: the fake model errors.
    await chat("eig", "Why does it matter?");
    const c = await settled("eig");
    assert.match(c.chat!.at(-1)!.text, /Couldn't answer/);
  });
});

describe("F-EDIT: the card changed from its conversation", () => {
  test("a dead source is checked, taken off with why, and the model told what the check found", async () => {
    llm.on(/conversation box on a card/, { kind: "edit", request: "replace source 1, it's a 404" });
    llm.on(/asked for a change to a card/, { edits: [{ source: 1, replace: "a 404" }], reply: "Took off source 1." });
    assert.equal((await chat("src", "the 1st reference here is a 404 page")).status, 200);
    const c = await settled("src");
    assert.match(c.sources!.find((x) => x.n === 1)!.broken ?? "", /404/, "what the check found");
    assert.equal(c.sources!.find((x) => x.n === 2)!.broken, undefined, "only the one they meant");
    assert.match(llm.askedFor(/asked for a change to a card/)[0].user, /\[1\] Gone .*checked just now: it returns 404/);
    assert.match(c.chat!.at(-1)!.text, /^Took off source 1\. I couldn't find a page that loads to replace \[1\]\.$/);
    assert.equal(c.versions!.length, 1, "how it was before is kept");
    assert.equal(c.versions![0].sources![0].broken, undefined);
    const notes = ((await s.api("GET", "/api/canvases/talk0001")).body as CanvasState).items.filter((i) => i.kind === "note");
    assert.equal(notes.length, 0, "nothing noted beside the card");
  });

  test("a mistake in a piece is corrected in place, the rest left as it was", async () => {
    llm.on(/conversation box on a card/, { kind: "edit", request: "1+1 is not 3,123,123" });
    llm.on(/asked for a change to a card/, { edits: [{ key: "why-0", text: "Adding one and one gives two." }], reply: "You're right: fixed it, 1 + 1 is 2." });
    const before = (await card("eig")).sem!;
    await chat("eig", "yo 1+1 you have as 3,123,123 I don't think that's right");
    const c = await settled("eig");
    assert.equal(c.sem!.why[0], "Adding one and one gives two.");
    assert.deepEqual(c.sem!.what, before.what, "the rest as it was");
    assert.match(llm.askedFor(/asked for a change to a card/)[0].user, /why-0: /, "the pieces go with their keys");
    assert.deepEqual(c.versions!.at(-1)!.sem, before);
    assert.match(c.chat!.at(-1)!.text, /fixed it/);
  });

  test("F-OUTSIDE: not knowing what it is opens a card beside it, written from outside its page; the card stays", async () => {
    llm.on(/conversation box on a card/, { kind: "outside", request: "what the conjecture is" });
    const before = (await card("wiki")).sem!;
    await chat("wiki", "The why it exists is just history. I still have no idea what this is");
    const c = await settled("wiki");
    assert.deepEqual(c.sem, before, "the card it was asked from is as it was");
    assert.match(c.chat!.at(-1)!.text, /from sources outside this page/);
    const kid = await until(async () => (await items()).find((i) => i.outside && i.parentId === "wiki") ?? null, 15000, "the card from outside");
    assert.equal(kid.subject, "Mizohata–Takeuchi conjecture");
    assert.equal(c.chat!.at(-1)!.objectId, kid.id);
    assert.ok(kid.x > c.x + c.w, "beside it, not on it");
    await until(async () => { const k = await card(kid.id); return k.stage === "done" || k.stage === "failed" || k.stage === "asking" ? k : null; }, 15000, "the card written");
    const after = llm.asked.filter((a) => a.user.includes("I still have no idea what this is") || a.user.includes("Mizohata"));
    assert.ok(after.some((a) => /I still have no idea what this is/.test(a.user)), "their words go with it");
  });

  test("F-OUTSIDE: it opens with the one kind of thing it is and what it's basically like, and what it takes for granted, found from other languages' Wikipedia too", async () => {
    llm.wikiEditions(
      "Cauchy problem",
      { en: { title: "Cauchy problem", text: "conditions given on a hypersurface in the domain" }, ru: { title: "Задача Коши", text: "процесс, закон эволюции и начальное состояние RUSSIANMARK" }, zh: { title: "柯西问题", text: "柯西问题 CHINESEMARK" } },
      "Cauchy problem",
    );
    llm.on(/conversation box on a card/, { kind: "outside", request: "what it is" });
    llm.on(/A reader met something they don't know at all/, {
      kind: "a kind of math question",
      line: "A Cauchy problem is a math question: given how something starts and the rule it changes by, what happens next?",
      premises: [{ name: "Derivative", means: "rate of change", line: "How fast a quantity changes." }],
    });
    llm.on(/research librarian with unlimited time/, { shape: "concept", why: ["SHOULD NOT SHOW"], what: { gist: "Start a process in a known state and follow its law of change.", details: [] }, parts: [{ symbol: "x", meaning: "nope", note: "" }], together: "", here: ["nope"], name: "" });
    llm.on(/about to explain something/, { ask: false });
    await chat("cauchy", "I don't know what that is");
    const kid = await until(async () => { const k = (await items()).find((i) => i.outside && i.subject === "Cauchy problem"); return k?.stage === "done" ? k : null; }, 15000, "the card from outside");
    assert.equal(kid.sem!.what.gist, "A Cauchy problem is a math question: given how something starts and the rule it changes by, what happens next?", "opens with what kind of thing it is, as found");
    assert.deepEqual(kid.sem!.what.details, ["Start a process in a known state and follow its law of change."], "the writing goes on from there");
    assert.deepEqual(kid.sem!.why, [], "no chain of categories, no history");
    assert.deepEqual(kid.sem!.parts.map((p) => p.symbol), ["Derivative"], "what it takes for granted, as its parts");
    assert.deepEqual(kid.sem!.here, []);
    assert.equal(kid.outside!.kind, "a kind of math question");
    const framing = llm.askedFor(/A reader met something they don't know at all/)[0].user;
    assert.match(framing, /RUSSIANMARK/, "the Russian edition is read");
    assert.match(framing, /CHINESEMARK/, "and the Chinese");
    assert.ok(kid.sources!.some((x) => /Russian Wikipedia, read in translation/.test(x.title)), "and cited as what it is");
    const writing = llm.askedFor(/research librarian with unlimited time/).at(-1)!.user;
    assert.match(writing, /What kind of thing it is: a kind of math question/, "the writing is handed what kind of thing it is");
    const leak = llm.asked.filter((a) => a.user.includes("PAGEMARKER") && !/conversation box on a card/.test(a.system));
    assert.deepEqual(leak.map((a) => a.system.slice(0, 80)), [], "not the page it was asked from");
  });

  test("when the card was right, nothing changes and no version is kept", async () => {
    llm.on(/conversation box on a card/, { kind: "edit", request: "the gist is wrong" });
    llm.on(/asked for a change to a card/, { edits: [], reply: "That one's right as it stands: here's why." });
    const before = await card("eig");
    await chat("eig", "the gist is wrong");
    const c = await settled("eig");
    assert.deepEqual(c.sem, before.sem);
    assert.equal(c.versions?.length ?? 0, before.versions?.length ?? 0);
    assert.equal(c.chat!.at(-1)!.text, "That one's right as it stands: here's why.");
  });
});

describe("F-FIG: figures made from a card's conversation", () => {
  let plotId = "";

  test("asking to plot makes a plot card beside it, linked from the conversation", async () => {
    llm.on(/conversation box on a card/, { kind: "plot", request: "sin x and cos x" });
    llm.on(/You plot mathematics/, { title: "Sine and cosine", x: { min: 0, max: 6.3 }, y: {}, series: [{ label: "sin", fn: "sin(x)" }, { label: "cos", fn: "cos(x)" }] });
    await chat("eig", "Can you plot sin x and cos x?");
    const c = await settled("eig");
    const note = c.chat!.at(-1)!;
    assert.equal(note.text, "Plotting: sin x and cos x");
    plotId = note.objectId!;
    const p = await made(plotId);
    assert.equal(p.stage, "done");
    assert.equal(p.parentId, "eig");
    assert.ok(p.x >= 720, "beside, not on, the card it came from");
    assert.equal(p.object!.type, "plot");
    assert.equal(p.subject, "Sine and cosine");
  });

  test("while a card it opened is still being made, the conversation goes on: the next message is answered now", async () => {
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    let n = 0;
    llm.on(/conversation box on a card/, () => (++n === 1 ? { kind: "plot", request: "tan x" } : { kind: "answer", request: "x" }));
    llm.on(/You plot mathematics/, () => held.then(() => ({ title: "Tangent", x: { min: 0, max: 1 }, y: {}, series: [{ label: "tan", fn: "tan(x)" }] })));
    llm.on(/talking with a curious/, "Here it is, in words.");
    await chat("eig", "Plot tan x");
    const plot = (await until(async () => (await card("eig")).chat?.find((m) => m.text === "Plotting: tan x") ?? null, 10_000, "the plot started")).objectId!;
    await chat("eig", "and meanwhile, what is it?");
    await until(async () => ((await card("eig")).chat?.at(-1)?.text === "Here it is, in words." ? true : null), 10_000, "answered while the plot is still being made");
    assert.notEqual((await card(plot)).stage, "done", "the plot was still being made");
    release();
    assert.equal((await made(plot)).stage, "done");
  });

  test("asking to play with it makes a playground; a script that doesn't parse is asked for again", async () => {
    llm.on(/conversation box on a card/, { kind: "playground", request: "the quadratic's coefficients" });
    let asked = 0;
    const reply = (script: string) => ({
      title: "Quadratic",
      formula: "$ax^2 + bx + c$",
      knobs: [
        { id: "a", label: "a", type: "range", min: -5, max: 5, step: 0.1, value: 1 },
        { id: "c", label: "c", type: "range", min: 5, max: -5, value: 0 },
        { id: "on", label: "Show roots", type: "switch", value: true },
        { id: "bad id", label: "x", type: "range", min: 0, max: 1, value: 0 },
      ],
      views: [{ id: "curve", height: 9999, script }],
      readouts: [{ label: "Doubled", expr: "2*a" }, { label: "Nonsense", expr: "a +* )" }],
    });
    llm.on(/You make a playground/, () => (asked++ === 0 ? reply("const P = g.axes({ ;") : reply("g.axes({ x: [-5, 5], y: [-5, 5] });")));
    await chat("eig", "Can I play with the coefficients?");
    const c = await settled("eig");
    assert.equal(c.chat!.at(-1)!.text, "Making a playground: the quadratic's coefficients");
    const p = await made(c.chat!.at(-1)!.objectId!);
    assert.equal(p.object!.type, "playground");
    const pg = p.object as Extract<NonNullable<typeof p.object>, { type: "playground" }>;
    assert.equal(asked, 2, "asked again, with what didn't parse");
    assert.match(llm.askedFor(/You make a playground/)[1].user, /don't parse/);
    assert.deepEqual(pg.knobs.map((k) => k.id), ["a", "on"], "a range backwards and a bad id are dropped");
    assert.equal(pg.views[0].height, 520, "a height is kept within reason");
    assert.deepEqual(pg.readouts!.map((r) => r.label), ["Doubled"], "math Saseo can't read is dropped");
  });

  test("a picture that failed in a browser is rewritten from the error, up to three times, each told the earlier errors", async () => {
    let n = 0;
    llm.on(/failed with this error/, () => ({ script: `kit.say('Try', '${++n}');` }));
    const view = async () => {
      const c = (await items()).find((i) => i.id === "pg1")!;
      return c.object?.type === "playground" ? c.object.views[0] : null;
    };
    const repair = (error: string) => s.api("POST", "/api/canvases/talk0001/cards/pg1/playground/repair", { view: "v1", error, knobs: { r: 3 } });
    for (const [i, error] of ["board.setAttr is not a function", "Can't create line with parent types", "Parse error on line 1"].entries()) {
      assert.equal((await repair(error)).status, 200);
      await until(async () => ((await view())?.repairs === i + 1 ? true : null), 15000, `rewrite ${i + 1}`);
    }
    const v = (await view())!;
    assert.equal(v.script, "kit.say('Try', '3');");
    assert.deepEqual(v.errors, ["board.setAttr is not a function", "Can't create line with parent types", "Parse error on line 1"]);
    const asked = llm.askedFor(/failed with this error/);
    assert.match(asked[0].user, /board\.setAttr is not a function/, "given the error");
    assert.match(asked[0].user, /"r":3/, "and the knobs it failed at");
    assert.doesNotMatch(asked[0].user, /Earlier rewrites/, "the first has nothing earlier");
    assert.match(asked[2].user, /Earlier rewrites[\s\S]*setAttr[\s\S]*Can't create line/, "the third knows what the first two got wrong");
    // Not a fourth time: it can't loop.
    assert.equal(((await repair("still broken")).body as { already?: boolean }).already, true);
    assert.equal(llm.askedFor(/failed with this error/).length, 3);
  });

  test("asking the plot card for a change redoes it in place, given the plot it had", async () => {
    llm.on(/holds something found or made/, { change: true, request: "sin x and cos x, from -10 to 10" });
    llm.on(/You plot mathematics/, { title: "Wider", x: { min: -10, max: 10 }, y: {}, series: [{ fn: "sin(x)" }] });
    await chat(plotId, "show it from -10 to 10");
    const p = await until(async () => ((await card(plotId)).subject === "Wider" ? card(plotId) : null), 15000, "the redo");
    assert.equal(p.chat!.at(-1)!.text, "Plotting it again: sin x and cos x, from -10 to 10");
    assert.equal(p.replaced!.subject, "Sine and cosine");
    assert.match(llm.askedFor(/You plot mathematics/)[0].user, /The plot they had[\s\S]*Sine and cosine/);
  });

  test("the earlier one can be brought back, and swapped again", async () => {
    assert.equal((await s.api("POST", `/api/canvases/talk0001/cards/${plotId}/object/back`)).status, 200);
    assert.equal((await card(plotId)).subject, "Sine and cosine");
    await s.api("POST", `/api/canvases/talk0001/cards/${plotId}/object/back`);
    assert.equal((await card(plotId)).subject, "Wider");
    assert.equal((await s.api("POST", "/api/canvases/talk0001/cards/eig/object/back")).status, 409);
  });

  test("a question about what the card holds is answered, not redone", async () => {
    llm.on(/holds something found or made/, { change: false, request: "" });
    llm.on(/conversation box on a card/, { kind: "answer", request: "x" });
    llm.on(/talking with a curious/, "Where they cross, sin x equals cos x.");
    await chat(plotId, "where do they cross?");
    const p = await settled(plotId);
    assert.equal(p.subject, "Wider");
    assert.equal(p.chat!.at(-1)!.text, "Where they cross, sin x equals cos x.");
  });

  test("a graph and a table, each its own kind of card", async () => {
    llm.on(/conversation box on a card/, (a) => (/Their message: .*graph/.test(a.user) ? { kind: "graph", request: "a tree" } : { kind: "table", request: "eigenvalues of small matrices" }));
    llm.on(/You draw a graph/, { title: "A tree", directed: true, nodes: [{ id: "r", label: "root" }, { id: "c", label: "child" }], edges: [{ from: "r", to: "c" }] });
    llm.on(/web search query/, { query: "eigenvalues" });
    llm.on(/You make a table of data/, { title: "Eigenvalues", columns: ["matrix", "λ"], rows: [["I", 1]], sources: [] });
    await chat("eig", "draw me a graph of it");
    const g = await made((await settled("eig")).chat!.at(-1)!.objectId!);
    assert.equal(g.object!.type, "graph");
    await chat("eig", "a table of eigenvalues please");
    const t = await made((await settled("eig")).chat!.at(-1)!.objectId!);
    assert.equal(t.object!.type, "table");
    assert.equal((t.object as { fromMemory?: boolean }).fromMemory, true);
  });

  test("a figure that can't be made says why on its card", async () => {
    llm.on(/conversation box on a card/, { kind: "plot", request: "nonsense" });
    llm.on(/You plot mathematics/, { title: "x", series: [{ fn: "rm -rf" }] });
    await chat("eig", "plot nonsense");
    const p = await made((await settled("eig")).chat!.at(-1)!.objectId!);
    assert.equal(p.stage, "failed");
    assert.match(p.error!, /Couldn't read the math/);
  });
});

describe("F-CALL over HTTP", () => {
  const call = (body: object) => s.api("POST", "/api/canvases/talk0001/call", body);

  test("what it says it's doing on the canvas but can't is said, never skipped in silence", async () => {
    llm.on(/voice call/, { say: "Let me lay those reasons out on the card.", actions: [{ kind: "grow", shape: "why" }] });
    const r = (await call({ text: "can you lay that out on the card" })).body as { say: string; did?: string };
    assert.match(r.say, /Let me lay those reasons out on the card\. Though I couldn't grow it there: point at the line/, "it says it couldn't, and how to get it");
    assert.equal(r.did, undefined, "nothing claimed as done");
  });

  test("noise gets no answer and costs nothing", async () => {
    assert.deepEqual((await call({ text: "um" })).body, { say: "" });
    assert.equal(llm.asked.length, 0);
    assert.equal((await call({ text: " " })).status, 400);
  });

  test("a picked number is answered even when it's a stray-sounding word", async () => {
    llm.on(/voice call/, { say: "That one.", actions: [] });
    assert.equal((await call({ text: "uh", context: { picked: 1, marks: [{ n: 1, cardId: "g1", label: "K4" }] } })).body.say, "That one.");
  });

  test("categorized, the call knows the kinds the cards are sorted into, as they see them", async () => {
    llm.on(/wants to see what kinds of things are on it/, { groups: [{ name: "Function spaces", note: "Spaces whose points are functions." }, { name: "Graphs", note: "Nodes and edges." }] });
    llm.on(/Put each thing in the group it fits best/, (a) => ({ groups: a.user.split("The things:\n")[1].split("\n").map((l) => (/K4|Petersen|Complete/.test(l) ? 2 : 1)) }));
    llm.on(/Categories aren't exclusive/, (a) => ({ also: a.user.split("The things:\n")[1].split("\n").map(() => []) }));
    assert.equal((await s.api("GET", "/api/canvases/talk0001/borders")).status, 200);
    await s.api("POST", "/api/canvases/talk0001/borders/categorized", { on: true, before: {} });
    llm.on(/voice call/, { say: "It's the region of spaces whose points are functions.", actions: [] });
    await call({ text: "what's a function space" });
    const asked = llm.askedFor(/voice call/).at(-1)!.user;
    assert.match(asked, /The canvas is categorized/);
    assert.match(asked, /- Function spaces: Spaces whose points are functions\. Cards: [^\n]*"Eigenvectors"/);
    assert.match(asked, /- Graphs: [^\n]*"K4"/);
    await s.api("POST", "/api/canvases/talk0001/borders/categorized", { on: false });
    await call({ text: "and now" });
    assert.doesNotMatch(llm.askedFor(/voice call/).at(-1)!.user, /The canvas is categorized/, "not once it's turned off");
  });

  test("removing on a call hides the cards; showing undoes it", async () => {
    llm.on(/voice call/, { say: "I'll take it off.", actions: [{ kind: "remove", ids: ["g2"] }] });
    const r = (await call({ text: "get rid of the Petersen graph" })).body;
    assert.deepEqual(r.removed, ["g2"]);
    assert.equal((await card("g2")).hidden, true);
    await s.api("POST", "/api/canvases/talk0001/show", { ids: r.removed });
    assert.equal((await card("g2")).hidden, false);
  });

  test("on a call, cards can be collapsed and expanded: named ones, or all of them", async () => {
    llm.on(/voice call/, { say: "Folding it up.", actions: [{ kind: "collapse", ids: ["g1"] }] });
    let r = (await call({ text: "collapse the K4 card" })).body;
    assert.match(r.did, /collapsed 1 card/);
    assert.equal((await card("g1")).collapsed, true);
    assert.notEqual((await card("eig")).collapsed, true, "only the one they meant");
    llm.on(/voice call/, { say: "Tidying up.", actions: [{ kind: "collapse", all: true }] });
    r = (await call({ text: "collapse everything" })).body;
    assert.match(r.did, /collapsed every card/);
    assert.ok((await items()).filter((c) => !c.hidden).every((c) => c.collapsed), "every card");
    // Expanding one whose parent is folded opens the parent too, so it can be seen.
    llm.on(/voice call/, { say: "Opening that one back up.", actions: [{ kind: "expand", ids: ["g1kid"] }] });
    await call({ text: "expand the complete graphs card" });
    assert.equal((await card("g1kid")).collapsed, false);
    assert.equal((await card("g1")).collapsed, false, "its folded parent opened too");
    llm.on(/voice call/, { say: "Opening them up.", actions: [{ kind: "expand", all: true }] });
    await call({ text: "open them all back up" });
    assert.ok((await items()).every((c) => !c.collapsed));
    assert.match(llm.askedFor(/voice call/).at(-1)!.system, /"collapse" \| "expand"/, "it's told it can");
  });

  test("on a call, the librarian can search the web and answer from it", async () => {
    llm.on(/voice call/, { say: "From what I found, it opens at ten." });
    llm.on(/voice call/, { look: [{ tool: "search", query: "Adamson House opening hours" }] }, 1);
    const r = (await call({ text: "when does the Adamson House open?" })).body;
    assert.equal(r.say, "From what I found, it opens at ten.");
    assert.deepEqual(r.looked, ["search(Adamson House opening hours)"]);
    const second = llm.askedFor(/voice call/).at(-1)!;
    assert.match(JSON.stringify(second.messages), /search Adamson House opening hours|Nothing came back for that/, "the search's results went back to it");
    assert.match(second.system, /"tool": "search"/, "it's told it can");
  });

  test("F-CALL-EARLIER: each call's turns are kept; a new call starts fresh and can read the earlier ones", async () => {
    llm.on(/voice call/, { say: "We were on the second eigenvector." });
    await call({ text: "walk me through the eigenvectors", call: "first-call-1" });
    llm.on(/voice call/, { say: "Right where we left off." });
    llm.on(/voice call/, { look: [{ tool: "calls" }] }, 1);
    await call({ text: "where were we before I hung up", call: "second-call-2" });
    const asked = llm.askedFor(/voice call/);
    assert.match(asked.at(-2)!.user, /Earlier calls on this canvas: \d+, the last one ended just now\. This call starts fresh/);
    assert.doesNotMatch(asked.at(-2)!.user, /The call so far/, "fresh, not resumed");
    assert.match(JSON.stringify(asked.at(-1)!.messages), /Reader: walk me through the eigenvectors\\nYou: We were on the second eigenvector\./, "the earlier call, read back");
    assert.doesNotMatch(JSON.stringify(asked.at(-1)!.messages), /Reader: where were we before I hung up/, "not this call itself");
  });

  test("finding on a call puts a new card beside what they point at", async () => {
    llm.on(/voice call/, { say: "Plotting it.", actions: [{ kind: "find", find: "plot", request: "x squared" }] });
    llm.on(/You plot mathematics/, { title: "x squared", series: [{ fn: "x^2" }] });
    const r = (await call({ text: "can you plot x squared", pointing: { cardId: "eig" } })).body;
    const id = r.did.match(/\((\w+)\)$/)[1];
    const p = await made(id);
    assert.equal(p.parentId, "eig");
    assert.equal(p.object!.type, "plot");
  });

  test("a failed turn is said briefly", async () => {
    // No rule: the fake model errors.
    assert.match((await call({ text: "what is this thing" })).body.say, /lost that one/);
  });
});

describe("F-SPEECH: the server's voice and ears", () => {
  test("/api/me says both are there", async () => {
    assert.deepEqual((await s.api("GET", "/api/me")).body.speech, { tts: true, stt: true });
  });

  test("words in, speech out", async () => {
    const r = await fetch(`${s.url}/api/speech/say`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "Hello there" }) });
    assert.equal(r.headers.get("content-type"), "audio/wav");
    assert.equal(llm.spoken.at(-1), "Hello there");
    assert.equal((await s.api("POST", "/api/speech/say", { text: "" })).status, 400);
  });

  test("speech in, words out, primed with the canvas's subjects", async () => {
    llm.hears("why do eigenvectors matter");
    const r = await fetch(`${s.url}/api/speech/listen?cid=talk0001`, { method: "POST", body: Buffer.from("wav bytes") });
    assert.deepEqual(await r.json(), { text: "why do eigenvectors matter" });
    assert.equal(llm.heard.at(-1)!.toString(), "wav bytes");
  });

  test("what a recogniser invents from room noise is dropped", async () => {
    for (const noise of ["Thank you.", "you", "[Music]", "..."]) {
      llm.hears(noise);
      const r = await fetch(`${s.url}/api/speech/listen`, { method: "POST", body: Buffer.from("x") });
      assert.deepEqual(await r.json(), { text: "" }, noise);
    }
  });
});

describe("F-DIAGRAM-NO: diagrams are numbered, and can be changed from any card", () => {
  const svg = (label: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><title>A network</title><text x="10" y="50">${label}</text></svg>`;
  test("each new diagram gets the next number, in its title", async () => {
    llm.on(/conversation box on a card/, { kind: "diagram", request: "a small network" });
    llm.on(/draw clear explanatory diagrams/, svg("inputs"));
    await chat("g1kid", "Draw a small network");
    const one = await made((await settled("g1kid")).chat!.at(-1)!.objectId!);
    await chat("g1kid", "Draw another one");
    const two = await made((await settled("g1kid")).chat!.at(-1)!.objectId!);
    assert.equal(one.number, 1);
    assert.equal(two.number, 2);
    assert.equal(one.subject, "Diagram 1: A network");
    assert.equal(two.subject, "Diagram 2: A network");
  });

  test("asked from another card, the diagram named by number is changed from how it is, keeping its number", async () => {
    const two = (await items()).find((c) => c.number === 2)!;
    llm.on(/conversation box on a card/, { kind: "redraw", request: "add the bias to each neuron" });
    llm.on(/draw clear explanatory diagrams/, svg("inputs and bias"));
    await chat("src", "Can you add this concept to diagram 2?");
    const c = await settled("src");
    assert.equal(c.chat!.at(-1)!.text, "Changing Diagram 2: A network: add the bias to each neuron");
    assert.equal(c.chat!.at(-1)!.objectId, two.id);
    const after = await until(async () => ((await card(two.id)).object?.type === "diagram" && (await card(two.id)).stage === "done" && /bias/.test(JSON.stringify((await card(two.id)).object)) ? card(two.id) : null), 15000, "redrawn");
    assert.equal(after.number, 2, "keeps its number");
    assert.equal(after.subject, "Diagram 2: A network");
    const asked = llm.askedFor(/draw clear explanatory diagrams/).at(-1)!;
    assert.match(asked.user, /The diagram as it is now[\s\S]*inputs<\/text>/, "drawn from how it was");
    assert.match(asked.user, /Linear forms/, "with the card the concept came from");
    assert.equal((await items()).filter((i) => i.objectKind === "diagram").length, 2, "no new diagram");
  });

  test("a number that isn't there is said so", async () => {
    llm.on(/conversation box on a card/, { kind: "redraw", request: "add it" });
    await chat("src", "add this to diagram 9");
    assert.equal((await settled("src")).chat!.at(-1)!.text, "There's no diagram 9 on this canvas.");
  });
});
