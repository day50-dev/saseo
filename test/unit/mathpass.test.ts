// F-MATH-PASS: the formal check on a card's math, and the model's mend of what fails it.
import assert from "node:assert/strict";
import { after, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { hasMathFault, mathFault, mathPass } from "../../server/mathpass.ts";

const llm = await fakeLlm();
after(() => llm.close());
const endpoint = { baseUrl: `${llm.url}/v1`, model: "fake-model", apiKey: "sk-test", timeoutSeconds: 10 } as never;

describe("F-MATH-PASS: the check", () => {
  test("LaTeX loose in the words fails it", () => {
    assert.ok(mathFault("The condition is s_2 = |V_{AB}|^2 + |V_{BC}|^2 \\to 0 (p. 7)."));
    assert.ok(mathFault("The ratio F_{\\mathrm{cl}} / \\mathcal{I} = 9/2 is exact."));
  });
  test("a formula that doesn't parse fails it", () => {
    assert.ok(mathFault("So \\(\\frac{1}{2\\) holds."));
  });
  test("delimited math that parses, and plain words, pass it", () => {
    assert.equal(mathFault("The condition is \\(s_2 = |V_{AB}|^2 \\to 0\\) (p. 7)."), null);
    assert.equal(mathFault("The exact 9/2 ratio between collective and single-photon information."), null);
    assert.equal(mathFault("Dollars work too: $x^2$."), null);
  });
  test("it looks through a card's whole shape, but not at its links", () => {
    assert.equal(hasMathFault({ why: ["Plain words."], sources: [{ url: "https://x.org/a_b^c" }] }), false);
    assert.equal(hasMathFault({ what: { details: ["Here s_2 \\to 0."] } }), true);
  });
});

describe("F-MATH-PASS: the mend", () => {
  test("what fails goes to the model; a mend that passes and keeps the words is kept", async () => {
    llm.on(/check the math markup/, { fixed: ["The condition is \\(s_2 = |V_{AB}|^2 \\to 0\\) (p. 7)."] });
    const sem = { why: ["Plain words."], what: { details: ["The condition is s_2 = |V_{AB}|^2 \\to 0 (p. 7)."] } };
    const out = await mathPass(endpoint, sem);
    assert.equal(out.what.details[0], "The condition is \\(s_2 = |V_{AB}|^2 \\to 0\\) (p. 7).");
    assert.equal(out.why[0], "Plain words.");
    assert.equal(sem.what.details[0], "The condition is s_2 = |V_{AB}|^2 \\to 0 (p. 7).", "the original is left alone");
  });
  test("a mend that still fails, or loses the words, is dropped", async () => {
    llm.on(/check the math markup/, { fixed: ["Something else entirely \\(x\\)."] });
    const sem = { what: { details: ["The condition is s_2 \\to 0 when fringes are faint."] } };
    assert.equal((await mathPass(endpoint, sem)).what.details[0], "The condition is s_2 \\to 0 when fringes are faint.");
  });
});
