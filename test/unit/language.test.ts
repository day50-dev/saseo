// The shape language as the model is told it comes from the specification, docs/spec.html.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { language, lettersPrompt, readLanguage, rulesPrompt } from "../../server/language.ts";

describe("F-MAP-LANGUAGE: the model is told the language from the spec", () => {
  test("every letter the code reads is in the spec, with its meaning and JSON form", () => {
    const l = language();
    const names = l.letters.map((x) => x.letter);
    for (const k of ["story", "bus", "y", "fork", "describe", "aside", "steps", "versus", "axis", "return", "correspond", "hole"]) assert.ok(names.includes(k), k);
    const p = lettersPrompt(l);
    assert.match(p, /- story: one leads to the next[^\n]*\{"letter":"story","from":"n1","to":"n2"\}/);
    assert.ok(!/<|&lt;/.test(p), "no markup");
  });
  test("decided rules as rules, proposed ones as experimental, open ones not at all", () => {
    const r = rulesPrompt(language());
    assert.match(r, /^Rules of the language:\n- Say one thing\./);
    assert.match(r, /Proposed rules \(experimental[^\n]*\n(- .*\n)*- The order of the text is never a story arrow\./);
    assert.ok(!/OPEN-/.test(r));
  });
  test("read from the markup: a letter only the spec names, with no JSON form, isn't offered", () => {
    const l = readLanguage(`<li data-letter="story">leads <b>to</b></li><li data-letter="crosslink">by the way</li><li data-rule="decided">One.</li><li data-rule="proposed">Two &amp; three.</li>`);
    assert.deepEqual(l.decided, ["One."]);
    assert.deepEqual(l.proposed, ["Two & three."]);
    assert.ok(!lettersPrompt(l).includes("crosslink"));
    assert.match(lettersPrompt(l), /- story: leads to \{/);
  });
});
