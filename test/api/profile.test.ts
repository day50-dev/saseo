// F-PROFILE-ASSUME: what Saseo gathers about a reader across their canvases (server/profile.ts), through
// the real server and a fake model: what they do is noted, a model keeps the assumptions, they say
// what's right and what isn't, it goes into what's written for them, and they can take it or forget it.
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

before(async () => {
  seed(env.LIBRARIAN_DATA, [{ id: "prof0001", name: "Profile", items: [explained("a", "Quantum optics", 0, 0)] }]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});

type Assumption = { id: string; text: string; basis: string; status: string };
const profile = async () => (await s.api("GET", "/api/me/profile")).body as { assumptions: Assumption[]; gathered: number };

describe("F-PROFILE-ASSUME: assumptions about the reader, gathered and theirs to correct", () => {
  test("what they do is noted, and a model turns it into assumptions with what they rest on", async () => {
    llm.on(PROFILE, {
      assumptions: [
        { text: "New to linear algebra", basis: "Asked what eigenvalue and eigenvector mean" },
        { text: "Reading quantum optics, likely for research", basis: "Started from quantum optics" },
      ],
    });
    await s.api("POST", "/api/canvases/prof0001/goals", { text: "Read a paper on squeezed light" });
    for (const w of ["eigenvalue", "eigenvector", "Hilbert space"])
      await s.api("POST", "/api/canvases/prof0001/descend", { parentId: "a", selection: w, context: `the ${w} here`, x: 900, y: 0 });
    const asked = await until(async () => llm.askedFor(PROFILE).at(-1), 15000, "the profile reconsidered");
    assert.match(asked.user, /asked: "eigenvalue", reading about Quantum optics/);
    assert.match(asked.user, /goal: Read a paper on squeezed light/);
    const p = await until(async () => ((await profile()).assumptions.length ? profile() : undefined), 5000, "assumptions saved");
    assert.deepEqual(p.assumptions.map((a) => a.text), ["New to linear algebra", "Reading quantum optics, likely for research"]);
    assert.equal(p.assumptions[0].basis, "Asked what eigenvalue and eigenvector mean");
    assert.ok(p.gathered >= 4);
  });

  test("right is kept as theirs; not right is gone, and never comes back", async () => {
    const [newTo, reading] = (await profile()).assumptions;
    assert.equal((await s.api("POST", `/api/me/profile/${newTo.id}`, { right: true })).status, 200);
    assert.equal((await s.api("POST", `/api/me/profile/${reading.id}`, { right: false })).status, 200);
    let p = await profile();
    assert.deepEqual(p.assumptions.map((a) => [a.text, a.status]), [["New to linear algebra", "confirmed"]]);
    // The model reconsiders, rewording what they confirmed and bringing back what they rejected: neither sticks.
    llm.on(PROFILE, {
      assumptions: [
        { id: newTo.id, text: "Knows some linear algebra", basis: "?" },
        { text: "Reading quantum optics, likely for research", basis: "Started from quantum optics" },
        { text: "Comfortable with complex numbers", basis: "Read past them" },
      ],
    });
    const before = llm.askedFor(PROFILE).length;
    for (const w of ["unitary", "commutator", "Fock state", "coherent state"])
      await s.api("POST", "/api/canvases/prof0001/descend", { parentId: "a", selection: w, context: w, x: 900, y: 0 });
    await until(async () => llm.askedFor(PROFILE).length > before, 15000, "reconsidered again");
    const rejected = llm.askedFor(PROFILE).at(-1)!;
    assert.match(rejected.user, /said these are wrong:\n- Reading quantum optics/);
    assert.match(rejected.user, /\(confirmed\) New to linear algebra/);
    p = await until(async () => ((await profile()).assumptions.length === 2 ? profile() : undefined), 5000, "saved again");
    assert.deepEqual(p.assumptions.map((a) => [a.text, a.status]), [
      ["New to linear algebra", "confirmed"],
      ["Comfortable with complex numbers", "guess"],
    ]);
  });

  test("what's written for them is told who they are, confirmed apart from guessed", async () => {
    const n = llm.asked.length;
    await s.api("POST", "/api/canvases/prof0001/descend", { parentId: "a", selection: "beam splitter", context: "a beam splitter", x: 900, y: 0 });
    const a = await until(async () => llm.asked.slice(n).find((x) => /About the reader/.test(x.user)), 15000, "a prompt with the profile");
    assert.match(a.user, /which they've confirmed:\n- New to linear algebra/);
    assert.match(a.user, /lean on it lightly\):\n- Comfortable with complex numbers/);
  });

  test("they can take it away, or have it forgotten", async () => {
    const r = await s.api("GET", "/api/me/profile/download");
    assert.equal(r.status, 200);
    assert.ok(r.body.evidence.length >= 8);
    assert.deepEqual(r.body.rejected, ["Reading quantum optics, likely for research"]);
    assert.equal((await s.api("DELETE", "/api/me/profile")).status, 200);
    const p = await profile();
    assert.deepEqual(p.assumptions, []);
    assert.equal(p.gathered, 0);
  });
});
