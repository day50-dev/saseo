// F-EMPHASIS: in the background, what matters most on each card for this reader, from the goals they set: words in a
// piece, each with why. Nothing is a full answer. Judged again when their goals change, and not before.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import type { CanvasState, CardItem } from "../../shared/canvas.ts";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { explained, seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url);
let s: TestServer;
before(async () => {
  seed(env.LIBRARIAN_DATA, [
    { id: "emph0001", name: "Marked", items: [explained("m1", "Consideration in contract law", 0, 0)] },
    { id: "emph0002", name: "Unrelated", items: [explained("z1", "The guanaco", 0, 0)] },
  ]);
  // The pieces as the model is shown them: "- key: text".
  const pieces = (user: string) => [...user.matchAll(/^- ([\w.-]+): (.*)$/gm)].map((m) => [m[1], m[2]] as const);
  llm.on(/You mark what matters most/, (a) => {
    if (a.user.includes("The guanaco")) return { marks: [] };
    const [[key, text]] = pieces(a.user).filter(([, t]) => t.includes("Consideration"));
    return {
      marks: [
        { at: key, words: text.split(" ").slice(-3).join(" "), why: "Consideration is a required element on the bar's contracts questions." },
        { at: key, words: "words that are not in it", why: "Made up." },
        { at: "no-such-piece", words: "People", why: "No such piece." },
      ],
    };
  });
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});

const card = async (cid: string, id: string) => ((await s.api("GET", `/api/canvases/${cid}`)).body as CanvasState).items.find((i): i is CardItem => i.id === id)!;
const asks = () => llm.asked.filter((a) => a.system.includes("You mark what matters most")).length;

describe("F-EMPHASIS: what matters for this reader, from their goals", () => {
  test("a goal set marks the canvas in the background: only words really in the piece, each with why; the goal is what it's judged from", async () => {
    assert.equal((await card("emph0001", "m1")).emphasis, undefined, "nothing before a goal");
    await s.api("POST", "/api/canvases/emph0001/goals", { text: "Pass the California bar exam" });
    const c = await until(async () => (await card("emph0001", "m1")).emphasis, 10_000, "the pass");
    assert.equal(c.marks.length, 1, "the made-up words and the unknown piece are dropped");
    assert.match(c.marks[0].why, /bar's contracts/);
    assert.ok((await card("emph0001", "m1")).sem && JSON.stringify((await card("emph0001", "m1")).sem).includes(c.marks[0].words));
    const asked = llm.asked.find((a) => a.system.includes("You mark what matters most") && a.user.includes("Consideration"))!;
    assert.match(asked.user, /Pass the California bar exam/);
    assert.match(asked.system, /\{"marks": \[\]\} is a complete/, "nothing is offered as an answer");
  });

  test("nothing marked is kept as an answer, and not asked again until the goals change", async () => {
    await s.api("POST", "/api/canvases/emph0002/goals", { text: "Pass the California bar exam" });
    const c = await until(async () => (await card("emph0002", "z1")).emphasis, 10_000, "the pass");
    assert.deepEqual(c.marks, []);
    const n = asks();
    const goal = ((await s.api("GET", "/api/canvases/emph0002")).body as CanvasState).goals!.find((g) => g.by === "you")!;
    await s.api("PATCH", `/api/canvases/emph0002/goals/${goal.id}`, { kind: "goal" });
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(asks(), n, "the same goals: not judged again");
    await s.api("PATCH", `/api/canvases/emph0002/goals/${goal.id}`, { text: "Pass the bar exam, and keep llamas" });
    await until(async () => asks() > n || null, 10_000, "judged again for the new wording");
  });

  test("with their goals cleared, the marks go", async () => {
    const goal = ((await s.api("GET", "/api/canvases/emph0001")).body as CanvasState).goals!.find((g) => g.by === "you")!;
    await s.api("PATCH", `/api/canvases/emph0001/goals/${goal.id}`, { status: "dropped" });
    await until(async () => ((await card("emph0001", "m1")).emphasis === undefined ? true : null), 10_000, "the marks gone");
  });
});
