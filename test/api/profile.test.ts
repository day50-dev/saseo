// F-PROFILE-ASSUME: what a reader tells Saseo when it asks before explaining, kept across their canvases
// (server/profile.ts), through the real server and a fake model: their answers (not what they read) make
// it, they say what's right and what isn't, it goes into what's written for them, and they can take it or
// forget it.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { explained, seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url);
let s: TestServer;
const PROFILE = /You keep a short profile of one reader/;
const asking = (id: string, question: string) =>
  explained(id, "Gaussian splatting", 0, 0, { stage: "asking", clarify: { question, options: ["Intuition first", "The math"] } });

before(async () => {
  seed(env.LIBRARIAN_DATA, [{ id: "prof0001", name: "Profile", items: [explained("a", "Quantum optics", 0, 2000), asking("q1", "What kind of explanation do you want here?"), asking("q2", "Do you know linear algebra?")] }]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});

type Assumption = { id: string; text: string; basis: string; status: string };
const profile = async () => (await s.api("GET", "/api/me/profile")).body as { assumptions: Assumption[]; gathered: number };

describe("F-PROFILE-ASSUME: the reader's answers, kept across canvases", () => {
  test("what they read isn't asked about: only an answer makes the profile", async () => {
    await s.api("POST", "/api/canvases/prof0001/descend", { parentId: "a", selection: "eigenvalue", context: "the eigenvalue", x: 900, y: 0 });
    await new Promise((r) => setTimeout(r, 800));
    assert.equal(llm.askedFor(PROFILE).length, 0, "words explained aren't an answer about them");
    assert.equal((await profile()).gathered, 0);
  });

  test("an answer is taken in at once, worded from what they said", async () => {
    llm.on(PROFILE, { assumptions: [{ text: "Wants the intuition before the math", basis: "Asked what kind of explanation: 'Intuition first'" }] });
    assert.equal((await s.api("POST", "/api/canvases/prof0001/cards/q1/answer", { answer: "Intuition first" })).status, 200);
    const asked = await until(async () => llm.askedFor(PROFILE).at(-1), 10000, "the profile made");
    assert.match(asked.user, /About "Gaussian splatting", asked "What kind of explanation do you want here\?": Intuition first/);
    assert.doesNotMatch(asked.user, /eigenvalue/, "nothing from what they read");
    const p = await until(async () => ((await profile()).assumptions.length ? profile() : undefined), 5000, "saved");
    assert.deepEqual(p.assumptions.map((a) => a.text), ["Wants the intuition before the math"]);
    assert.equal(p.gathered, 1);
  });

  test("right is kept as theirs; not right is gone, and never comes back", async () => {
    const [want] = (await profile()).assumptions;
    llm.on(PROFILE, { assumptions: [{ id: want.id, text: want.text, basis: want.basis }, { text: "Knows linear algebra well", basis: "Asked if they know linear algebra: 'yes, well'" }] });
    await s.api("POST", "/api/canvases/prof0001/cards/q2/answer", { answer: "yes, well" });
    await until(async () => ((await profile()).assumptions.some((a) => a.text === "Knows linear algebra well") ? true : undefined), 10000, "the second answer");
    const knows = (await profile()).assumptions.find((a) => a.text === "Knows linear algebra well")!;
    assert.equal((await s.api("POST", `/api/me/profile/${knows.id}`, { right: true })).status, 200);
    assert.equal((await s.api("POST", `/api/me/profile/${want.id}`, { right: false })).status, 200);
    const p = await profile();
    assert.deepEqual(p.assumptions.map((a) => [a.text, a.status]), [["Knows linear algebra well", "confirmed"]]);
  });

  test("what's written for them carries it, set apart as not part of the material", async () => {
    const n = llm.asked.length;
    await s.api("POST", "/api/canvases/prof0001/descend", { parentId: "a", selection: "beam splitter", context: "a beam splitter", x: 900, y: 0 });
    const a = await until(async () => llm.asked.slice(n).find((x) => /About the reader, which they've confirmed/.test(x.user)), 15000, "a prompt with the profile");
    assert.match(a.user, /=== About the reader: for you only\. It is not part of the material/);
    assert.match(a.user, /which they've confirmed:\n- Knows linear algebra well/);
  });

  test("a paragraph in their own words is kept, and read first in what's written for them (the user, 2026-12-30)", async () => {
    const said = "A research topologist at Berkeley, new to optics.";
    const r = await s.api("PUT", "/api/me/profile/said", { text: `  ${said}  ` });
    assert.equal(r.status, 200);
    assert.equal(r.body.said, said);
    assert.equal(((await s.api("GET", "/api/me/profile")).body as { said: string }).said, said);
    assert.equal((await s.api("PUT", "/api/me/profile/said", { text: "x".repeat(801) })).status, 400, "more than a paragraph");
    const n = llm.asked.length;
    await s.api("POST", "/api/canvases/prof0001/descend", { parentId: "a", selection: "photon", context: "a photon", x: 900, y: 600 });
    const a = await until(async () => llm.asked.slice(n).find((x) => x.user.includes(said)), 15000, "a prompt with their words");
    assert.match(a.user, /About the reader, in their own words:\n"""\nA research topologist at Berkeley, new to optics\.\n"""\nAbout the reader, which they've confirmed/);
  });

  test("F-PROFILE-GOALS: goals of their own beyond a canvas, and those on each canvas, under why they're here (the user, 2027-01-01)", async () => {
    await s.api("POST", "/api/canvases/prof0001/goals", { text: "Build a photon counter" });
    const added = await s.api("POST", "/api/me/goals", { text: "  Read optics papers for work  " });
    assert.equal(added.status, 200);
    assert.deepEqual(added.body.general.map((g: { text: string }) => g.text), ["Read optics papers for work"]);
    assert.equal((await s.api("POST", "/api/me/goals", { text: " " })).status, 400);
    const all = (await s.api("GET", "/api/me/goals")).body as { general: { id: string; text: string }[]; canvases: { id: string; name: string; goals: { text: string }[] }[] };
    assert.equal(all.general[0].text, "Read optics papers for work");
    assert.deepEqual(all.canvases.map((c) => [c.id, c.goals.map((g) => g.text)]), [["prof0001", ["Build a photon counter"]]]);
    const n = llm.asked.length;
    await s.api("POST", "/api/canvases/prof0001/descend", { parentId: "a", selection: "laser", context: "a laser", x: 900, y: 1200 });
    const a = await until(async () => llm.asked.slice(n).find((x) => x.user.includes("Read optics papers for work")), 15000, "a prompt with their goal");
    assert.match(a.user, /What the reader is after in general, beyond this canvas, in their own words:\n- Read optics papers for work/);
    const left = await s.api("DELETE", `/api/me/goals/${all.general[0].id}`);
    assert.deepEqual(left.body.general, []);
  });

  test("they can take it away, or have it forgotten", async () => {
    const r = await s.api("GET", "/api/me/profile/download");
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.rejected, ["Wants the intuition before the math"]);
    assert.equal((await s.api("DELETE", "/api/me/profile")).status, 200);
    assert.deepEqual((await profile()).assumptions, []);
  });
});
