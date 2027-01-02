// F-SHAPE: an explanation's shape is the model's choice. A concept is why / what / parts / here; a
// worked instance, a formula, or anything else comes as titled sections, which keep what makes a card
// work: words in them can be picked and linked to cards of their own.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import { BRIEF_MOST, type CardItem, type CanvasState } from "../../shared/canvas.ts";
import { cardMarkdown } from "../../shared/cardText.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url);
let s: TestServer;
before(async () => {
  seed(env.LIBRARIAN_DATA, [{ id: "shap0001", name: "Shapes", items: [] }]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});
beforeEach(() => {
  llm.reset();
  llm.on(/.*/, { ask: false, split: false, why: ["A fallback."], what: { gist: "Fallback.", details: [] }, here: [], name: "" });
});

const cards = async () => ((await s.api("GET", "/api/canvases/shap0001")).body as CanvasState).items.filter((i): i is CardItem => i.kind === "card");
const ask = async (q: string, y = 0) => (await s.api("POST", "/api/canvases/shap0001/sources", { input: q, x: 0, y })).body as { answer: CardItem };

describe("F-START-ASK: what's typed in the start box can ask for something made", () => {
  test("asking for a playground makes one beside the note, not an explanation of the words", async () => {
    llm.on(/conversation box on a card/, { kind: "playground", request: "feed-forward networks" });
    llm.on(/You make a playground/, {
      title: "A feed-forward network",
      knobs: [{ id: "w", label: "weight", type: "range", min: -2, max: 2, step: 0.1, value: 1 }],
      views: [{ id: "net", script: "g.axes({ x: [-5, 5], y: [-5, 5] });" }],
    });
    const { answer } = await ask("explain feed forward neural networks through a playground", 3000);
    const c = await until(async () => (await cards()).find((x) => x.id === answer.id && x.stage === "done"), 20000, "the playground");
    assert.equal(c.objectKind, "playground");
    assert.equal(c.object?.type, "playground");
    assert.equal(c.selection, undefined, "not the words, explained");
    const log = (await s.api("GET", "/api/canvases/shap0001")).body as CanvasState;
    assert.equal((log.items.find((i) => i.id === answer.id) as CardItem).selection, undefined, "and none in what's saved");
    assert.equal(llm.askedFor(/unlimited time/).length, 0, "no explanation was written");
  });

  test("a question is still explained", async () => {
    llm.on(/conversation box on a card/, { kind: "answer", request: "what a gradient is" });
    const { answer } = await ask("What is a gradient?", 6000);
    const c = await until(async () => (await cards()).find((x) => x.id === answer.id && x.stage === "done"), 20000, "the explanation");
    assert.equal(c.objectKind, undefined);
    assert.ok(c.sem, "explained");
  });
});

describe("F-SHAPE: the model picks the shape of an explanation", () => {
  test("a worked instance comes as titled sections, and nothing in the concept's slots", async () => {
    llm.on(/unlimited time/, {
      shape: "worked",
      sections: [
        { title: "What this is", kind: "list", items: ["The quadratic formula, with a = 3, b = 2 and c = 7."] },
        { title: "Working it through", kind: "steps", items: ["Under the root: \\(2^2 - 4 \\cdot 3 \\cdot 7 = 4 - 84 = -80\\).", "A negative number has no real square root."] },
        { title: "", kind: "list", items: ["a section with no title is dropped"] },
        { title: "What it comes to", kind: "sideways", items: ["There are no real answers: the curve never reaches zero."] },
      ],
      name: "",
      terms: [{ term: "discriminant", means: "the part under the root that says how many answers there are" }, "vertex"],
      standIns: [{ phrase: "under the root", concept: "discriminant" }],
    });
    const { answer } = await ask("Solve 3y^2 + 2y + 7 = 0");
    const c = await until(async () => (await cards()).find((x) => x.id === answer.id && x.stage === "done"), 20000, "the explanation");
    const sem = c.sem!;
    assert.equal(sem.shape, "worked");
    assert.deepEqual(sem.sections!.map((x) => x.title), ["What this is", "Working it through", "What it comes to"]);
    assert.deepEqual(sem.sections!.map((x) => x.kind), ["list", "steps", "list"], "an unknown kind is read as a list");
    assert.deepEqual(sem.why, []);
    assert.equal(sem.what.gist, "");
    assert.deepEqual(sem.standIns, [{ phrase: "under the root", concept: "discriminant" }]);
    assert.deepEqual(sem.terms, ["discriminant", "vertex"], "a term given with its meaning, or bare");
    assert.deepEqual(sem.termMeans, { discriminant: "the part under the root that says how many answers there are" }, "what a term means, for its hover");
    assert.match(llm.askedFor(/unlimited time/)[0].system, /"worked"[\s\S]*"formula"[\s\S]*"free"/, "the shapes are offered");
  });

  test("words in a section can be linked to a card of their own", async () => {
    llm.on(/unlimited time/, {
      shape: "free",
      sections: [{ title: "The story", kind: "steps", items: ["The bridges were mapped.", "Euler counted each land mass's bridges."] }],
    });
    const { answer } = await ask("The seven bridges", 3000);
    await until(async () => (await cards()).find((x) => x.id === answer.id && x.stage === "done"), 20000, "the explanation");
    llm.on(/unlimited time/, { why: ["To count."], what: { gist: "A count of edges.", details: [] }, here: [], name: "" });
    const r = await s.api("POST", "/api/canvases/shap0001/descend", { parentId: answer.id, selection: "each land mass", context: "Euler counted each land mass's bridges.", piece: "s0-1", x: 900, y: 3000 });
    assert.equal(r.status, 200);
    const child = await until(async () => (await cards()).find((x) => x.parentId === answer.id), 20000, "the card for those words");
    assert.deepEqual(child.mark, { piece: "s0-1", text: "each land mass" }, "where its words are, in the section");
  });

  test("a concept is still a concept", async () => {
    llm.on(/unlimited time/, { shape: "concept", why: ["Things move."], what: { gist: "Momentum is mass times speed.", details: [] }, parts: [], here: [], name: "" });
    const { answer } = await ask("What is momentum?", 6000);
    const c = await until(async () => (await cards()).find((x) => x.id === answer.id && x.stage === "done"), 20000, "the explanation");
    assert.equal(c.sem!.shape, "concept");
    assert.equal(c.sem!.what.gist, "Momentum is mass times speed.");
    assert.equal(c.sem!.sections, undefined);
  });

  test("a kind of thing: what makes one, examples, how to tell, its neighbors (near-misses are OPEN-28)", async () => {
    llm.on(/unlimited time/, {
      shape: "kind",
      what: { gist: "A function that has a complex derivative at every point around each point where it's defined.", details: ["Near each point it's a power series."] },
      examples: { is: ["z² + c, and every polynomial", "e^z everywhere", "1/z, everywhere but 0", "sin z", "a fifth, dropped"], isnt: ["the conjugate z̄", "|z|²: a derivative at 0 only"] },
      tell: ["Write f as u + iv.", "Check the Cauchy–Riemann equations.", "If they hold with continuous partials on an open set, it's holomorphic there."],
      neighbors: [
        { name: "Entire", differs: "holomorphic on the whole plane", example: "e^z" },
        { name: "Meromorphic", differs: "holomorphic except at isolated poles", example: "1/z" },
        { name: "", differs: "a neighbor without a name is dropped" },
      ],
      name: "",
      terms: [{ term: "power series", means: "an endless polynomial" }],
    });
    const { answer } = await ask("holomorphic", 9000);
    const c = await until(async () => (await cards()).find((x) => x.id === answer.id && x.stage === "done"), 20000, "the explanation");
    const sem = c.sem!;
    assert.equal(sem.shape, "kind");
    assert.match(sem.what.gist, /complex derivative/, "what makes one");
    assert.equal(sem.examples!.is.length, 4, "up to four that are one");
    assert.deepEqual(sem.examples!.isnt, [], "near-misses not kept: OPEN-28");
    assert.doesNotMatch(llm.askedFor(/unlimited time/)[0].system, /look like one but/, "nor asked for");
    assert.equal(sem.tell!.length, 3);
    assert.deepEqual(sem.parts.map((p) => [p.symbol, p.note]), [["Entire", "e^z"], ["Meromorphic", "1/z"]], "its neighbors, each with an example");
    assert.deepEqual(sem.why, [], "no reason to exist: a kind isn't a concept with an origin");
    assert.match(llm.askedFor(/unlimited time/)[0].system, /"kind"[\s\S]*parliamentary system/, "the form is offered");
    // Read as drawn, in the plain pages and by an assistant: what makes one, the examples, how to tell, its neighbors.
    const md = cardMarkdown(c);
    const at = (t: string) => md.indexOf(t);
    assert.equal(md.includes("Looks like one"), false);
    for (const t of ["## What makes one", "## Examples", "## How to tell", "## Its neighbors"]) assert.ok(at(t) >= 0, `${t} in the plain text`);
    assert.ok(at("## What makes one") < at("## Examples") && at("## Examples") < at("## How to tell") && at("## How to tell") < at("## Its neighbors"), "in the order it's drawn");
  });

  test("not sure if it's one idea or a kind of thing: the reader is asked which card they want, plainly", async () => {
    llm.on(/decide whether ONE short question/, { form: "unsure", ask: false });
    const kindReply = { shape: "kind", what: { gist: "A function with a complex derivative everywhere near each point.", details: [] }, examples: { is: ["z²"], isnt: ["z̄"] }, tell: ["Check Cauchy–Riemann."], neighbors: [{ name: "Entire", differs: "everywhere" }, { name: "Meromorphic", differs: "but poles" }], name: "" };
    llm.on(/unlimited time/, (a) => (/Explain it as a kind of thing/.test(a.user) ? kindReply : { shape: "concept", why: ["x"], what: { gist: "An idea.", details: [] }, parts: [], here: [], name: "" }));
    const { answer } = await ask("holomorphic", 12000);
    const asking = await until(async () => (await cards()).find((x) => x.id === answer.id && x.stage === "asking"), 20000, "the question");
    assert.equal(asking.clarify!.question, "What kind of card do you want?");
    assert.deepEqual(asking.clarify!.options, ["Explain the idea", "Category card: what makes one, examples, how to tell"]);
    const notesBefore = ((await s.api("GET", "/api/canvases/shap0001")).body as { reader?: unknown[] }).reader?.length ?? 0;
    assert.equal((await s.api("POST", `/api/canvases/shap0001/cards/${answer.id}/answer`, { answer: "Category card: what makes one, examples, how to tell" })).status, 200);
    const c = await until(async () => (await cards()).find((x) => x.id === answer.id && x.stage === "done"), 20000, "the card");
    assert.equal(c.form, "kind");
    assert.equal(c.sem!.shape, "kind", "made as a category card");
    assert.equal(((await s.api("GET", "/api/canvases/shap0001")).body as { reader?: unknown[] }).reader?.length ?? 0, notesBefore, "which card they wanted isn't kept as something about them");
  });

  test("decided it's a kind: no question; brief first, held to it once if it strays, then expanded as a kind", async () => {
    llm.on(/decide whether ONE short question/, { form: "a kind of thing", ask: false });
    let n = 0;
    const kind = { shape: "kind", what: { gist: "What makes a system parliamentary.", details: [] }, examples: { is: ["UK"] }, tell: ["Who picks the leader?"], neighbors: [{ name: "Presidential", differs: "separate election" }, { name: "Semi-presidential", differs: "both" }], name: "" };
    llm.on(/unlimited time/, (a) => (/has just been told/.test(a.user) ? kind : n++ === 0 ? kind : { shape: "brief", answer: "A system where the leader comes from the legislature." }));
    const { answer } = await ask("a parliamentary system", 15000);
    const c = await until(async () => (await cards()).find((x) => x.id === answer.id && x.stage === "done" && !x.expanding && x.sem?.brief), 20000, "the card");
    assert.equal(c.form, "kind");
    assert.equal(c.sem!.shape, "kind");
    assert.equal(c.sem!.brief, "A system where the leader comes from the legislature.");
    assert.equal(n, 2, "asked again, once, for the brief answer");
  });

  test("Redo, the way the reader says: what they typed reaches the model when it's written again", async () => {
    llm.on(/unlimited time/, { shape: "brief", answer: "A short answer." });
    const { answer } = await ask("a monoid", 18000);
    await until(async () => (await cards()).find((x) => x.id === answer.id && x.stage === "done" && !x.expanding), 20000, "written");
    const before = llm.askedFor(/unlimited time/).length;
    assert.equal((await s.api("POST", `/api/canvases/shap0001/cards/${answer.id}/redo`, { how: "less jargon, more succinct" })).status, 200);
    await until(async () => (llm.askedFor(/unlimited time/).length > before ? true : null), 20000, "written again");
    assert.match(llm.askedFor(/unlimited time/)[before].user, /They asked for it written again, this way: less jargon, more succinct/);
  });

  test("a brief answer: shown at once, held to its length, then expanded on, told what the reader was told", async () => {
    llm.on(/decide whether ONE short question/, { form: "a kind of thing", ask: false });
    const long = Array.from({ length: BRIEF_MOST + 20 }, () => "word").join(" ");
    const kind = { shape: "kind", what: { gist: "Swapping any two never changes the result.", details: [] }, examples: { is: ["ℤ [1]"], isnt: ["invertible matrices"] }, tell: ["Swap two."], neighbors: [{ name: "Group", differs: "order may matter" }, { name: "Ring", differs: "two operations" }], name: "", good: [1] };
    let n = 0;
    llm.on(/unlimited time/, (a) =>
      /has just been told, as a brief answer/.test(a.user)
        ? kind
        : /not the "brief" shape/.test(a.user)
          ? kind
          : n++ === 0
            ? { shape: "brief", answer: long }
            : { shape: "brief", answer: "A group in which the order you combine things doesn't matter: \\(a+b=b+a\\).\n- It's still a group: closure, grouping, identity, inverses." },
    );
    const { answer } = await ask("What's an abelian group?", 21000);
    const c = await until(async () => (await cards()).find((x) => x.id === answer.id && x.stage === "done" && !x.expanding && x.sem?.brief), 20000, "the brief answer, expanded");
    assert.match(c.sem!.brief!, /^A group in which/, "the brief answer, kept first");
    assert.equal(c.sem!.shape, "kind", "expanded in the usual shapes; the kind the librarian took it for is its shape");
    assert.equal(n, 2, "sent back once for being too long");
    const asked = llm.askedFor(/unlimited time/);
    assert.match(asked[0].system, /"brief"[\s\S]*at most 90 words/, "offered, with its length");
    assert.match(asked[0].user, /Answer it first as a brief answer/, "always brief first, though the librarian took it for a kind");
    const expand = asked.find((x) => /has just been told/.test(x.user))!;
    assert.match(expand.user, /A group in which the order/, "told what the reader was told");
    assert.match(expand.user, /Explain it as a kind of thing/, "the kind is the expansion's shape");
    assert.doesNotMatch(expand.system, /"brief"/, "no brief answer offered for the expansion");
    const md = cardMarkdown(c);
    assert.ok(md.indexOf("A group in which") < md.indexOf("Swapping any two"), "read brief first, then the rest");
    // The whole card asked for: no brief answer at all.
    assert.equal((await s.api("POST", `/api/canvases/shap0001/cards/${answer.id}/form`, { form: "depth" })).status, 200);
    const deep = await until(async () => (await cards()).find((x) => x.id === answer.id && x.stage === "done" && x.full && x.sem?.shape === "kind" && !x.sem.brief), 20000, "in depth");
    assert.equal(deep.full, true);
  });

  test("a finished card can be switched to the other form", async () => {
    llm.on(/decide whether ONE short question/, { form: "one idea", ask: false });
    llm.on(/unlimited time/, (a) => (/Explain it as a kind of thing/.test(a.user) ? { shape: "kind", what: { gist: "What makes a field epidemiology.", details: [] }, examples: { is: ["tracking flu"], isnt: ["growing a virus"] }, tell: ["Is it about populations?"], neighbors: [{ name: "Virology", differs: "the virus itself" }, { name: "Public health", differs: "acting on it" }], name: "" } : { shape: "concept", why: ["x"], what: { gist: "The study of disease in populations.", details: [] }, parts: [], here: [], name: "" }));
    const { answer } = await ask("epidemiology", 18000);
    const first = await until(async () => (await cards()).find((x) => x.id === answer.id && x.stage === "done"), 20000, "the card");
    assert.equal(first.sem!.shape, "concept");
    assert.equal((await s.api("POST", `/api/canvases/shap0001/cards/${answer.id}/form`, { form: "kind" })).status, 200);
    const c = await until(async () => (await cards()).find((x) => x.id === answer.id && x.stage === "done" && x.sem?.shape === "kind"), 20000, "remade as a category card");
    assert.equal(c.form, "kind");
    // Not lost: what it held is in its history, and brought back it's the idea card again (the user, 2027-01-01: "there's no undo").
    const v = c.versions!.findIndex((x) => x.asked === "Made it a category card");
    assert.ok(v >= 0 && c.versions![v].sem!.shape === "concept", "kept as it was");
    assert.equal((await s.api("POST", `/api/canvases/shap0001/cards/${answer.id}/versions/${v}/back`)).status, 200);
    const back = await until(async () => (await cards()).find((x) => x.id === answer.id && x.sem?.shape === "concept"), 5000, "brought back");
    assert.equal(back.form, first.form, "the form it had, too");
    assert.ok(back.versions!.some((x) => x.sem?.shape === "kind"), "and the category card kept in its place");
    assert.equal((await s.api("POST", `/api/canvases/shap0001/cards/${answer.id}/form`, { form: "nope" })).status, 400);
  });
});
