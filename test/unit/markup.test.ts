// A map as markup: read by code, its problems said so the model can fix them, then kept as boxes and letters.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { readMarkup, xmlIn } from "../../server/markup.ts";
import { cleanSpelling } from "../../shared/spelling.ts";

const ok = `Here it is:
\`\`\`xml
<map>
  <glance>Flour and water make dough.</glance>
  <box id="f" name="Flour" quote="two cups of flour">the dry part</box>
  <box id="w" name="Water">the wet part</box>
  <box id="d" name="Dough">what they make</box>
  <box id="s" name="Kneading">work it</box>
  <y from="f w" to="d">flour / water</y>
  <aside of="d" by="s">knead it</aside>
  <axis><at box="f" when="9am"/></axis>
  <correspond><pair a="f" b="w"/></correspond>
  <hole between="f s">what it is</hole>
  <propose about="the y">a y wants a word for "in what amounts"</propose>
</map>
\`\`\``;

describe("F-MAP-MARKUP: the model writes a map as XML, and code checks it", () => {
  test("a valid map: read past the words around it, into the boxes and letters kept today", () => {
    assert.match(xmlIn(ok), /^<map>[\s\S]*<\/map>$/);
    const { problems, raw } = readMarkup(ok);
    assert.deepEqual(problems, []);
    assert.equal(raw!.glance, "Flour and water make dough.");
    assert.deepEqual(raw!.nodes[0], { id: "f", name: "Flour", says: "the dry part", quote: "two cups of flour" });
    assert.deepEqual(raw!.letters[0], { letter: "y", from: ["f", "w"], to: "d", because: "flour / water" });
    assert.deepEqual(raw!.proposals, [{ about: "the y", says: 'a y wants a word for "in what amounts"' }]);
    const s = cleanSpelling(raw);
    assert.deepEqual(s!.letters.map((l) => l.letter), ["y", "aside", "axis", "correspond", "hole"]);
  });
  test("what's wrong is said so the model can fix it", () => {
    assert.match(readMarkup(`<map><box id="a" name="A">x</box>`).problems[0], /isn't well-formed/);
    assert.deepEqual(readMarkup(`<boxes/>`).problems, ["everything goes inside one <map> element"]);
    const p = readMarkup(`<map><box id="a" name="A">x</box><box id="a" name="B">y</box><story from="a" to="z">q</story><y from="a" to="a">q</y><arrow from="a" to="a"/></map>`).problems;
    assert.ok(p.some((x) => /two boxes have the id "a"/.test(x)), JSON.stringify(p));
    assert.ok(p.some((x) => /<story> to="z": there's no box with the id "z"/.test(x)));
    assert.ok(p.some((x) => /<y> joins several into one/.test(x)));
    assert.ok(p.some((x) => /<arrow> isn't a letter of the language; .*<propose>/.test(x)));
  });
});
