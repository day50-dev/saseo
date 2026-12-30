// F-CALL: one turn of a call. These check what the model is shown (little, unless it asks) and what
// Librarian does with its answer. Whether a real model chooses well is in test/live.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, useEnv } from "../helpers/env.ts";
import type { CardItem, Item } from "../../shared/canvas.ts";

const llm = await fakeLlm();
useEnv(testEnv(llm.url));
const C = await import("../../server/canvas.ts");
const { callTurn, deixis, describePointing, cardContent, besideOf } = await import("../../server/call.ts");
after(() => llm.close());

const sem = { title: "Eigenvector", why: ["Matrices stretch space"], what: { gist: "A direction that only stretches", details: ["Its stretch is the eigenvalue"] }, parts: [{ symbol: "λ", meaning: "how much" }], here: ["Used on the slide"], name: "", terms: [] };
const cards: CardItem[] = [
  { kind: "card", id: "eig", parentId: "", x: 0, y: 0, w: 720, h: 600, stage: "done", subject: "Eigenvector", sem: sem as never },
  { kind: "card", id: "map1", parentId: "eig", x: 800, y: 0, w: 720, h: 500, stage: "done", subject: "Lagrange's life", objectKind: "map", object: { type: "map", title: "Lagrange", places: [{ name: "Turin", lat: 45, lon: 7, note: "born" }, { name: "Berlin", lat: 52, lon: 13 }], route: true } },
  { kind: "card", id: "g1", parentId: "eig", x: 800, y: 600, w: 720, h: 500, stage: "done", subject: "K4", objectKind: "graph", object: { type: "graph", title: "K4", nodes: [{ id: "a", label: "A" }, { id: "b", label: "B" }], edges: [{ from: "a", to: "b" }] } },
  { kind: "card", id: "g2", parentId: "eig", x: 800, y: 1200, w: 720, h: 500, stage: "done", subject: "Petersen", objectKind: "graph", object: { type: "graph", title: "P", nodes: [], edges: [] } },
];

let store: InstanceType<typeof C.CanvasStore>;
const did: string[] = [];
const hooks = {
  grow: async (c: CardItem, ext: { shape: string; at: string }) => void did.push(`grow ${c.id} ${ext.shape} ${ext.at}`),
  descend: async (c: CardItem, phrase: string) => (did.push(`descend ${c.id} ${phrase}`), cards[0]),
  find: async (near: CardItem | undefined, kind: string, request: string, focus?: string) => (did.push(`find ${near?.id} ${kind} ${request}${focus ? ` @${focus}` : ""}`), cards[0]),
  remove: async (ids: string[]) => (did.push(`remove ${ids.join(",")}`), ids),
};
const turn = (text: string, pointing = {}, ctx = {}, history: { role: "you" | "librarian"; text: string }[] = []) => callTurn(store, text, pointing, history, hooks as never, ctx);
/** The glance the model got first. */
const glance = () => llm.askedFor(/research librarian on a voice call/)[0].user;

before(async () => {
  const info = await C.createCanvas("call");
  store = (await C.canvasStore(info.id))!;
  for (const c of cards) await store.add(structuredClone(c));
  await C.addReaderNote(info.id, { q: "background?", a: "I studied physics", at: "" } as never);
});
beforeEach(() => {
  llm.reset();
  did.length = 0;
});

describe("F-CALL-1: the glance is small", () => {
  test("what they point at, what they said, who they are; not the whole canvas", async () => {
    llm.on(/voice call/, { say: "It's a direction that only stretches.", actions: [] });
    const r = await turn("what is this?", { cardId: "eig", key: "what-0", pieceText: "A direction that only stretches" });
    assert.equal(r.say, "It's a direction that only stretches.");
    const g = glance();
    assert.match(g, /Pointing at: "A direction that only stretches", on the card "Eigenvector"/);
    assert.match(g, /They just said: "what is this\?"/);
    assert.match(g, /About them: I studied physics/);
    assert.doesNotMatch(g, /Petersen|Lagrange|Turin/);
    assert.equal(llm.asked.length, 1, "no look-ups needed");
  });

  test("a selection wins over the pointer", async () => {
    llm.on(/voice call/, { say: "ok", actions: [] });
    await turn("what does this mean", { cardId: "eig", selection: "eigenvalue", selectionContext: "Its stretch is the eigenvalue" });
    assert.match(glance(), /They have SELECTED: "eigenvalue" \(in: "Its stretch is the eigenvalue"\), on "Eigenvector"/);
  });

  test("a figure part is named in the figure's terms", async () => {
    llm.on(/voice call/, { say: "ok", actions: [] });
    await turn("why here?", { cardId: "map1", figure: "place 2 of 2 on the map: Berlin" });
    assert.match(glance(), /Pointing at: place 2 of 2 on the map: Berlin, on "Lagrange's life" \(map card\)/);
  });

  test("growing is offered only on a piece pointed at: a card's short answer has none", async () => {
    llm.on(/voice call/, { say: "ok", actions: [] });
    await turn("show me an example", { cardId: "eig" });
    assert.doesNotMatch(llm.askedFor(/voice call/).at(-1)!.system, /"kind": "grow"/);
    await turn("show me an example", { cardId: "eig", key: "what-0" });
    assert.match(llm.askedFor(/voice call/).at(-1)!.system, /"kind": "grow"/);
  });

  test("not pointing at anything is said", async () => {
    llm.on(/voice call/, { say: "ok", actions: [] });
    await turn("hello there");
    assert.match(glance(), /Not pointing at anything/);
  });

  test("the call so far, the last eight turns", async () => {
    llm.on(/voice call/, { say: "ok", actions: [] });
    const history = Array.from({ length: 12 }, (_, i) => ({ role: (i % 2 ? "librarian" : "you") as "you" | "librarian", text: `turn ${i}` }));
    await turn("and then?", {}, {}, history);
    assert.match(glance(), /turn 11/);
    assert.doesNotMatch(glance(), /turn 3\b/);
  });
});

describe("F-CALL-2: \"this\" and \"that\" are what the pointer was on as each was said", () => {
  test("deixis follows the pointer through the sentence", () => {
    const ctx = { spoke: 4000, timeline: [{ at: 0, p: { cardId: "map1" } }, { at: 2500, p: { cardId: "g1" } }] };
    const d = deixis("compare this one with that one", ctx);
    assert.deepEqual(d.map((x) => [x.word, x.p.cardId]), [["this", "map1"], ["that", "g1"]]);
    assert.deepEqual(deixis("no pointing words", ctx), []);
    assert.deepEqual(deixis("this", {}), []);
  });

  test("both are in the glance, in order", async () => {
    llm.on(/voice call/, { say: "ok", actions: [] });
    await turn("compare this one with that one", {}, { spoke: 4000, timeline: [{ at: 0, p: { cardId: "map1" } }, { at: 2500, p: { cardId: "g1" } }] });
    assert.match(glance(), /As they spoke they pointed at, in order: "this" = the card "Lagrange's life" \(map card\); "that" = the card "K4" \(graph card\)/);
  });

  test("describePointing", () => {
    assert.equal(describePointing({ cardId: "nope" }, cards), "");
    assert.equal(describePointing({ cardId: "g1" }, cards), 'the card "K4" (graph card)');
  });
});

describe("F-CALL-3: look-ups, only when asked for", () => {
  test("cards, card, recent and goals; at most two rounds", async () => {
    llm.on(/voice call/, (a) => (a.messages.length === 2 ? { look: [{ tool: "cards" }, { tool: "recent" }] } : undefined));
    llm.on(/voice call/, (a) => (a.messages.length === 4 ? { look: [{ tool: "card", id: "map1" }, { tool: "goals" }] } : undefined));
    // A third look-up isn't offered: it has to answer.
    llm.on(/voice call/, (a) => (a.messages.length === 6 ? { say: "Done looking." } : undefined));
    const r = await turn("the map from before", { cardId: "g1" }, { visible: ["g1", "map1"], recent: [{ ago: 5000, what: "looked at the map" }] });
    assert.deepEqual(r.looked, ["cards", "recent", "card(map1)", "goals"]);
    const answers = llm.askedFor(/voice call/).map((a) => a.user);
    assert.match(answers[1], /map1: map card, "Lagrange's life" \(on screen\)/);
    assert.match(answers[1], /g1: graph card, "K4" \(on screen\) \(pointed at\)/);
    assert.match(answers[1], /5s ago: looked at the map/);
    assert.match(answers[2], /1\. Turin \(born\); 2\. Berlin/);
    assert.match(answers[2], /No goals yet/);
    assert.match(answers[2], /no more look-ups/);
    assert.equal(r.say, "Done looking.");
  });

  test("a card's content lists its pieces by key", () => {
    const c = cardContent(cards[0]);
    for (const k of ["[why-0]", "[what-0] A direction", "[what-1]", "[part-0] λ = how much", "[here-0]"]) assert.ok(c.includes(k), k);
  });
});

describe("F-CALL-4: what it does on the canvas", () => {
  test("grow the piece pointed at; an unknown shape becomes an aside", async () => {
    llm.on(/voice call/, { say: "Let me break that down.", actions: [{ kind: "grow", shape: "parts" }, { kind: "grow", shape: "dance" }] });
    const r = await turn("break this down", { cardId: "eig", key: "what-0" });
    assert.deepEqual(did, ["grow eig parts what-0", "grow eig aside what-0"]);
    assert.match(r.did!, /grew parts on what-0/);
  });

  test("descend on the selection, else the phrase it names", async () => {
    llm.on(/voice call/, { say: "ok", actions: [{ kind: "descend", phrase: "stretch" }] });
    await turn("what does this word mean", { cardId: "eig", selection: "eigenvalue" });
    await turn("what's a stretch", { cardId: "eig" });
    assert.deepEqual(did, ["descend eig eigenvalue", "descend eig stretch"]);
  });

  test("find things beside what they point at, about the piece pointed at; an unknown kind is videos", async () => {
    llm.on(/voice call/, { say: "ok", actions: [{ kind: "find", find: "map", request: "Lagrange's travels" }, { kind: "find", find: "podcasts", request: "x" }] });
    await turn("map it", { cardId: "eig", key: "why-0", pieceText: "Matrices stretch space" });
    assert.deepEqual(did, ["find eig map Lagrange's travels @Matrices stretch space", "find eig videos x @Matrices stretch space"]);
  });

  test("an action written as a bare tool call is done, not read out", async () => {
    llm.on(/voice call/, '<tool_call> <function={"kind": "find", "find": "videos", "request": "sin x"} </parameter> </function> </tool_call>', 1);
    const r = await turn("find a video on this");
    assert.deepEqual(did, ["find g2 videos sin x"]);
    assert.equal(r.say, "Okay.");
  });

  test("a look-up written as a tool call is looked up, then answered", async () => {
    // Newest rules answer first: the tool call, then the answer.
    llm.on(/voice call/, { say: "Found one.", actions: [{ kind: "find", find: "videos", request: "sin x" }] }, 1);
    llm.on(/voice call/, "<tool_call> <function=look> <parameter=tool> canvas </parameter> </function> </tool_call>", 1);
    const r = await turn("find a video on this");
    assert.deepEqual(r.looked, ["canvas"]);
    assert.deepEqual(did, ["find g2 videos sin x"]);
    assert.equal(r.say, "Found one.");
  });

  test("a look-up written as an action is looked up, then answered, not refused", async () => {
    llm.on(/voice call/, { say: "Your goals are open.", actions: [] }, 1);
    llm.on(/voice call/, { say: "Let me check.", actions: [{ kind: "goals" }] }, 1);
    const r = await turn("what am I after here");
    assert.deepEqual(r.looked, ["goals"]);
    assert.equal(r.say, "Your goals are open.");
  });

  test("a look-up written as a bare tool call is looked up too", async () => {
    llm.on(/voice call/, { say: "Found it.", actions: [] }, 1);
    llm.on(/voice call/, '<tool_call>\n<function={"tool": "goals"}\n</parameter>\n</function>\n</tool_call>', 1);
    const r = await turn("what am I after here");
    assert.deepEqual(r.looked, ["goals"]);
    assert.equal(r.say, "Found it.");
  });

  test("what a find makes is gone to: it can land far from where they're looking", async () => {
    llm.on(/voice call/, { say: "Hanging one.", actions: [{ kind: "find", find: "graph", request: "the concepts" }] });
    const r = await turn("map the major concepts");
    assert.equal(r.opened, "eig");
  });

  test("a card still being made is shown as being made, so it isn't taken for one that failed", async () => {
    await store.add({ kind: "card", id: "mk1", parentId: "eig", x: 7650, y: 30, w: 720, stage: "reading", subject: "Concept map from functors to monads", objectKind: "graph" } as CardItem);
    try {
      llm.on(/voice call/, { say: "It's still being drawn.", actions: [] });
      await turn("I don't see it");
      assert.match(glance(), /Being made right now, not finished yet: graph "Concept map from functors to monads" \(id mk1\)/);
    } finally {
      await store.record({ type: "hide", ids: ["mk1"] });
    }
  });

  test("a map of the main ideas is the page's own Map it, and it's gone to", async () => {
    await store.add({ kind: "card", id: "pg1", parentId: "", x: 0, y: 2000, w: 720, stage: "done", subject: "Monad", origin: { kind: "page", url: "https://en.wikipedia.org/wiki/Monad", title: "Monad" }, pageText: "A monad is…" } as CardItem);
    const mapped: string[] = [];
    try {
      llm.on(/voice call/, { say: "Mapping it.", actions: [{ kind: "mapit", id: "pg1" }] });
      const r = await callTurn(store, "make a map of the major concepts", {}, [], { ...hooks, map: async (id: string) => (mapped.push(id), { id: "out1", what: "mapped" }) } as never, {});
      assert.deepEqual(mapped, ["pg1"]);
      assert.equal(r.opened, "out1");
    } finally {
      await store.record({ type: "hide", ids: ["pg1"] });
    }
  });

  test("with nothing pointed at, beside the newest card", async () => {
    llm.on(/voice call/, { say: "ok", actions: [{ kind: "find", find: "plot", request: "sin x" }] });
    await turn("plot sine");
    assert.deepEqual(did, ["find g2 plot sin x"]);
  });

  test("remove only cards that exist; a made-up id is admitted to", async () => {
    llm.on(/voice call/, { say: "Taking it off.", actions: [{ kind: "remove", ids: ["g1"] }] }, 1);
    const r = await turn("get rid of the K4 graph");
    assert.deepEqual(r.removed, ["g1"]);
    llm.on(/voice call/, { say: "Taking it off.", actions: [{ kind: "remove", ids: ["ghost"] }] }, 1);
    const r2 = await turn("get rid of the ghost");
    assert.equal(r2.removed, undefined);
    assert.match(r2.say, /I couldn't tell which card to take off \(ghost\)/, "it says what didn't work");
  });

  test("a card named by its kind, not its id (\"map\"), is the one card of that kind", async () => {
    llm.on(/voice call/, { say: "Taking the map off.", actions: [{ kind: "remove", ids: ["map"] }] }, 1);
    const r = await turn("take the map off");
    assert.deepEqual(r.removed, ["map1"]);
    assert.doesNotMatch(r.say, /couldn't/);
  });

  test("at most three actions", async () => {
    llm.on(/voice call/, { say: "ok", actions: Array(5).fill({ kind: "grow", shape: "why" }) });
    await turn("more more more", { cardId: "eig", key: "what-0" });
    assert.equal(did.length, 3);
  });

  test("plain words instead of JSON are spoken; JSON-looking junk is not", async () => {
    llm.on(/voice call/, "It means a direction that only stretches.", 1);
    assert.equal((await turn("what is it")).say, "It means a direction that only stretches.");
    llm.on(/voice call/, "{not json", 1);
    assert.match((await turn("what is it")).say, /didn't catch that/);
  });
});

describe("F-CALL-SHOW: asked where something is, it goes there and it blinks", () => {
  test("the card asked about is shown, by id or by what it's called; one that isn't there isn't", async () => {
    llm.on(/voice call/, { say: "It's over here.", actions: [{ kind: "show", id: "g2" }] });
    const r = await turn("where did I put the Petersen graph?");
    assert.equal(r.show, "g2");
    assert.equal(r.say, "It's over here.");
    llm.on(/voice call/, { say: "It's over here.", actions: [{ kind: "show", id: "ghost" }] });
    const gone = await turn("where's the ghost?");
    assert.equal(gone.show, undefined);
    assert.match(gone.say, /couldn't find which one to show/);
  });
});

describe("F-CALL-FRESH: asked to start fresh, it starts a new canvas", () => {
  test("what to start it on goes back with the answer; this canvas is left as it is", async () => {
    llm.on(/voice call/, { say: "Starting a new canvas on black holes.", actions: [{ kind: "fresh", text: "black holes" }] });
    const r = await turn("let's start fresh on black holes");
    assert.deepEqual(r.fresh, { text: "black holes" });
    assert.equal(r.removed, undefined);
  });
});

describe("F-CALL-5: when it could be more than one thing, it numbers them and asks", () => {
  test("marks are numbered, only on cards that exist, at most five", async () => {
    llm.on(/voice call/, { say: "Which one? I've numbered them.", actions: [{ kind: "mark", marks: [{ card: "g1", label: "K4" }, { card: "ghost", label: "?" }, { card: "g2", piece: "what-0", label: "Petersen" }] }] });
    const r = await turn("get rid of the graph");
    assert.deepEqual(r.marks, [{ n: 1, cardId: "g1", label: "K4" }, { n: 2, cardId: "g2", key: "what-0", label: "Petersen" }]);
    assert.deepEqual(did, [], "nothing removed while asking");
  });

  test("the marks still showing are in the next glance", async () => {
    llm.on(/voice call/, { say: "ok", actions: [] });
    await turn("hmm, the first", {}, { marks: [{ n: 1, cardId: "g1", label: "K4" }, { n: 2, cardId: "g2", label: "Petersen" }] });
    assert.match(glance(), /Numbered on screen from your last turn: 1 = K4; 2 = Petersen/);
  });

  test("a pick is the answer to its question, and points at the picked card", async () => {
    llm.on(/voice call/, (a) => (a.messages.length === 2 ? { look: [{ tool: "cards" }] } : { say: "Removing it.", actions: [{ kind: "remove", ids: ["g2"] }] }));
    const history = [{ role: "you" as const, text: "get rid of the other graph" }, { role: "librarian" as const, text: "Which one? I've numbered them." }];
    const r = await turn("two", {}, { picked: 2, marks: [{ n: 1, cardId: "g1", label: "K4" }, { n: 2, cardId: "g2", label: "Petersen" }] }, history);
    assert.match(glance(), /They picked number 2: the card "Petersen" \(graph card\) \(id g2\)\. That is the thing their earlier request was about/);
    assert.doesNotMatch(glance(), /Numbered on screen from your last turn/);
    assert.match(llm.askedFor(/voice call/)[1].user, /g2: graph card, "Petersen" \(the one they picked\)/);
    assert.deepEqual(r.removed, ["g2"]);
  });
});

describe("F-CALL-6: where a card opened from a call goes", () => {
  test("beside its card if that's clear, else the nearest clear spot any way: never on another (the user, 2026-12-29)", () => {
    const from = cards[0];
    const h = (c: unknown) => (c as { h?: number }).h ?? 300;
    const at = besideOf(cards, from, h);
    for (const c of cards) {
      const r = c as unknown as { x: number; y: number; w: number };
      assert.ok(at.x + 720 <= r.x || at.x >= r.x + r.w || at.y + 1100 <= r.y || at.y >= r.y + h(c), `clear of ${c.id}: ${JSON.stringify(at)}`);
    }
  });
  test("never on a map, a PDF or anything else there: everything on the canvas takes room, not only cards", async () => {
    const { likelyHeight } = await import("../../shared/canvas.ts");
    // As on the Transformer canvas, 2026-12-10: a reading card, then its map just past where a card would go.
    const reading = { kind: "card", id: "r", x: 724, y: 81, w: 960, h: 900 } as unknown as CardItem;
    const map = { kind: "outline", id: "m", x: 1784, y: 81, w: 1500 } as unknown as Item;
    const at = besideOf([reading, map], reading, (i) => likelyHeight(i));
    const clear = at.x + 720 + 24 <= 1784 || at.x >= 1784 + 1500 + 24 || at.y >= 81 + 800 + 24;
    assert.ok(clear, `not on the map: ${JSON.stringify(at)}`);
  });
});

describe("F-CALL-11: the camera, looked through only when the words need it", () => {
  const frame = "data:image/jpeg;base64,/9j/AAAA";
  const images = (m: { content: unknown }) => (Array.isArray(m.content) ? m.content.filter((p: { type: string }) => p.type === "image_url") : []);

  test("with the camera on, the model is told it can look; asking attaches the frame, once", async () => {
    llm.on(/voice call/, (a) => (a.messages.length === 2 ? { look: [{ tool: "camera" }] } : undefined));
    llm.on(/voice call/, (a) => (a.messages.length === 4 ? { say: "The step where you divide by x: that's fine as long as x isn't zero." } : undefined));
    const r = await turn("is this right?", {}, { camera: frame });
    assert.match(glance(), /camera is on/);
    const asked = llm.askedFor(/voice call/);
    assert.equal(asked[0].messages.flatMap(images).length, 0, "not sent until it asks");
    const sent = asked[1].messages.flatMap(images) as { image_url: { url: string } }[];
    assert.equal(sent.length, 1);
    assert.equal(sent[0].image_url.url, frame);
    assert.equal(r.saw, true);
    assert.deepEqual(r.looked, ["camera"]);
  });

  test("a question about the canvas doesn't need it: no frame goes", async () => {
    llm.on(/voice call/, { say: "That's the eigenvalue." });
    const r = await turn("what's this?", { cardId: "eig" }, { camera: frame });
    assert.equal(llm.askedFor(/voice call/).flatMap((a) => a.messages.flatMap(images)).length, 0);
    assert.equal(r.saw, undefined);
  });

  test("with the camera off, it isn't offered, and asking finds nothing", async () => {
    llm.on(/voice call/, (a) => (a.messages.length === 2 ? { look: [{ tool: "camera" }] } : undefined));
    llm.on(/voice call/, (a) => (a.messages.length === 4 ? { say: "I can't see your paper." } : undefined));
    const r = await turn("is this right?");
    assert.doesNotMatch(glance(), /camera is on/);
    assert.match(llm.askedFor(/voice call/)[1].user, /camera is off/);
    assert.equal(r.saw, undefined);
  });
});

describe("F-CALL-12: finding places in a video, and playing them one after another", () => {
  const vid = { kind: "image", id: "vid1", x: 0, y: 2000, w: 640, h: 360, asset: "", video: { videoId: "abcdefghijk", title: "Flashlight review", channel: "Lumen Lab", duration: 1320 } };
  const heard = {
    caps: [
      { t: 0, text: "Today we look at three lights." },
      { t: 30, text: "First, beam patterns: flood versus throw, we'll get to it." },
      { t: 300, text: "Beam pattern in detail: the reflector shapes the hotspot." },
      { t: 900, text: "Battery life, and beam pattern again at low output." },
    ],
    piece: 30,
    upTo: 960,
    done: false,
  };
  const withVideo = { ...hooks, transcript: async (id: string) => (assert.equal(id, "abcdefghijk"), heard) };
  const play = (text: string, ctx = {}) => callTurn(store, text, {}, [], withVideo as never, ctx);
  before(async () => {
    await store.add(structuredClone(vid) as never);
  });

  test("the glance lists the video, where it's at; the transcript comes with times, on request", async () => {
    llm.on(/voice call/, (a) => (a.messages.length === 2 ? { look: [{ tool: "transcript", id: "vid1" }] } : undefined));
    llm.on(/voice call/, (a) =>
      a.messages.length === 4 ? { say: "There are three places; here's the first, where he only mentions it.", actions: [{ kind: "play", video: "vid1", at: "0:30", places: [900, 30, 300] }] } : undefined,
    );
    const r = await play("where do they talk about beam pattern?", { videos: [{ id: "vid1", t: 75.2, playing: true, visible: true }] });
    assert.match(glance(), /vid1: "Flashlight review" \(Lumen Lab\), 22:00 long, at 1:15, playing \(on screen\)/);
    const t = llm.askedFor(/voice call/)[1].user;
    assert.match(t, /Each line is what was said in the 30 seconds from its time\. Heard so far up to 16:00; the rest is still being heard\./);
    assert.match(t, /\[5:00\] Beam pattern in detail/);
    assert.deepEqual(r.play, { id: "vid1", t: 30, places: [30, 300, 900] });
    assert.deepEqual(r.looked, ["transcript(vid1)"]);
  });

  test("“the next one”: it's told the places it found and which it played, and moving on keeps them", async () => {
    llm.on(/voice call/, { say: "Here's the second, where the reflector is explained.", actions: [{ kind: "play", video: "vid1", at: 300 }] });
    const r = await play("no, that's just the intro, next one", { places: { video: "vid1", ts: [30, 300, 900], at: 0 } });
    assert.match(glance(), /The places you found in "Flashlight review": 1\) 0:30 \(the one you played last\), 2\) 5:00, 3\) 15:00\./);
    assert.deepEqual(r.play, { id: "vid1", t: 300, places: [30, 300, 900] });
  });

  test("past the end it plays the last second; a time it can't read is said, not guessed", async () => {
    llm.on(/voice call/, { say: "Here's the end.", actions: [{ kind: "play", video: "vid1", at: 99999 }] });
    assert.deepEqual((await play("go to the end")).play, { id: "vid1", t: 1319 });
    llm.on(/voice call/, { say: "Playing.", actions: [{ kind: "play", video: "vid1", at: "soon" }] });
    const r = await play("play it from somewhere");
    assert.equal(r.play, undefined);
    assert.match(r.say, /couldn't tell which video to play, or from where/);
  });

  test("the video's own voice, heard by the microphone, gets no answer", async () => {
    llm.on(/voice call/, { ignore: true });
    const r = await play("the reflector shapes the hotspot", { videos: [{ id: "vid1", t: 310, playing: true }] });
    assert.equal(r.say, "");
    assert.equal(r.ignored, true);
  });
});

describe("F-CALL-PDF: in a call, the model can read a PDF on the canvas", () => {
  const pdf = { kind: "image", id: "pdf1", x: 0, y: 4000, w: 600, h: 800, asset: "", doc: { file: "f.pdf", pages: 12, url: "https://arxiv.org/abs/1512.03385", title: "Deep Residual Learning" } };
  const read = {
    text: ["## 1 Introduction", "Deeper networks are harder to train.", "We let layers fit a residual mapping.", "## 3 Deep Residual Learning", "A building block: y = F(x) + x, the shortcut adds the input."].join("\n\n"),
    pageOf: [1, 1, 2, 3, 3],
  };
  const withPdf = { ...hooks, pdfText: async (id: string) => (assert.equal(id, "pdf1"), read) };
  const talk = (text: string, pointing = {}) => callTurn(store, text, pointing, [], withPdf as never, {});
  before(async () => {
    await store.add(structuredClone(pdf) as never);
  });

  test("the glance lists the PDF; a page, or the passages with some words, come back with their pages", async () => {
    llm.on(/voice call/, (a) => (a.messages.length === 2 ? { look: [{ tool: "pdf", id: "pdf1", find: "shortcut" }] } : undefined));
    llm.on(/voice call/, (a) => (a.messages.length === 4 ? { say: "On page 3: the shortcut adds the input back.", actions: [] } : undefined));
    const r = await talk("what does the paper say about the shortcut?", { cardId: "pdf1" });
    assert.match(glance(), /PDFs on the canvas[^\n]*\npdf1: "Deep Residual Learning", 12 pages \(pointed at\)/);
    const t = llm.askedFor(/voice call/).at(-1)!.user;
    assert.match(t, /\[page 3\] A building block: y = F\(x\) \+ x, the shortcut adds the input\./);
    assert.match(r.say, /page 3/);
    llm.on(/voice call/, (a) => (a.messages.length === 2 ? { look: [{ tool: "pdf", page: 2 }] } : undefined));
    llm.on(/voice call/, (a) => (a.messages.length === 4 ? { say: "Page two is about residual mappings.", actions: [] } : undefined));
    await talk("what's on page 2?", { cardId: "pdf1" });
    assert.match(llm.askedFor(/voice call/).at(-1)!.user, /"Deep Residual Learning", page 2:\n\nWe let layers fit a residual mapping\./);
  });

  test("with neither, its headings with their pages and how it opens", async () => {
    const { pdfLookup } = await import("../../server/call.ts");
    const out = pdfLookup("Deep Residual Learning", read, {});
    assert.match(out, /Its headings: 1 Introduction \(page 1\); 3 Deep Residual Learning \(page 3\)/);
    assert.match(out, /How it opens:[\s\S]*Deeper networks are harder to train\./);
    assert.match(pdfLookup("X", read, { find: "transformer" }), /isn't in the text/);
  });
});
