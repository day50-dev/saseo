// A map as markup: read by code, its problems said so the model can fix them, then kept as boxes and letters.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { readMarkup, xmlIn } from "../../server/markup.ts";
import { cleanSpelling } from "../../shared/spelling.ts";

const ok = `Here it is:
\`\`\`xml
<map>
  <glance>Flour and water make dough.</glance>
  <narrative purpose="What dough is made of">
  <box id="f" name="Flour" quote="two cups of flour">the dry part</box>
  <box id="w" name="Water">the wet part</box>
  <box id="d" name="Dough">what they make</box>
  <box id="s" name="Kneading">work it</box>
  <y from="f w" to="d">flour / water</y>
  <aside of="d" by="s">knead it</aside>
  <axis><at box="f" when="9am"/></axis>
  <correspond><pair a="f" b="w"/></correspond>
  <hole between="f s">what it is</hole>
  </narrative>
  <narrative purpose="Before and after">
  <box id="f" name="Flour">dry</box>
  <box id="d" name="Dough">made</box>
  <story from="f" to="d">flour / water</story>
  </narrative>
  <propose about="the y">a y wants a word for "in what amounts"</propose>
</map>
\`\`\``;

describe("F-MAP-MARKUP: the model writes a map as XML, and code checks it", () => {
  test("a valid map: read past the words around it, into the boxes and letters kept today", () => {
    assert.match(xmlIn(ok), /^<map>[\s\S]*<\/map>$/);
    const { problems, raw } = readMarkup(ok);
    assert.deepEqual(problems, []);
    assert.equal(raw!.glance, "Flour and water make dough.");
    assert.equal(raw!.narratives.length, 2, "two narratives, the same box ids in each");
    assert.equal(raw!.narratives[0].purpose, "What dough is made of");
    assert.deepEqual(raw!.narratives[0].nodes[0], { id: "f", name: "Flour", says: "the dry part", quote: "two cups of flour" });
    assert.deepEqual(raw!.narratives[0].letters[0], { letter: "y", from: ["f", "w"], to: "d", because: "flour / water" });
    assert.deepEqual(raw!.proposals, [{ about: "the y", says: 'a y wants a word for "in what amounts"' }]);
    const s = cleanSpelling(raw!.narratives[0]);
    assert.equal(s!.purpose, "What dough is made of");
    assert.deepEqual(s!.letters.map((l) => l.letter), ["y", "aside", "axis", "correspond", "hole"]);
  });
  test("what's wrong is said so the model can fix it", () => {
    assert.match(readMarkup(`<map><box id="a" name="A">x</box>`).problems[0], /isn't well-formed/);
    assert.deepEqual(readMarkup(`<boxes/>`).problems, ["everything goes inside one <map> element"]);
    const p = readMarkup(`<map><narrative purpose="P"><box id="a" name="A">x</box><box id="a" name="B">y</box><story from="a" to="z">q</story><y from="a" to="a">q</y><arrow from="a" to="a"/></narrative><narrative><box id="b" name="B">x</box><story from="a" to="b">q</story></narrative><box id="c" name="C">x</box></map>`).problems;
    assert.ok(p.some((x) => /two boxes have the id "a"/.test(x)), JSON.stringify(p));
    assert.ok(p.some((x) => /<story> to="z": there's no box with the id "z"/.test(x)));
    assert.ok(p.some((x) => /<y> joins several into one/.test(x)));
    assert.ok(p.some((x) => /<arrow> isn't a letter of the language; .*<propose>/.test(x)));
    assert.ok(p.some((x) => /^in narrative 2: a <narrative> needs purpose/.test(x)), "a narrative names its purpose");
    assert.ok(p.some((x) => /^in narrative 2: <story> from="a": there's no box with the id "a" in this narrative/.test(x)), "ids are a narrative's own");
    assert.ok(p.some((x) => /<box> is outside a narrative/.test(x)));
    assert.match(p[0], /^in the narrative "P": /, "each problem says which narrative it's in");
  });
});

describe("F-MAP-SKETCH: a map is drawn as it's written", () => {
  test("markup cut off partway is read up to its last finished element, closed off", async () => {
    const { sketchOf } = await import("../../server/markup.ts");
    const soFar = `<map><glance>x</glance><narrative purpose="P"><box id="a" name="A">one</box><box id="b" name="B">two</box><story from="a" to="b">q</story><box id="c" name="C">thr`;
    const [n] = sketchOf(soFar);
    assert.deepEqual(n.nodes.map((x) => x.id), ["a", "b"], "the box still being written waits");
    assert.deepEqual(n.letters.map((l) => l.letter), ["story"]);
    assert.deepEqual(sketchOf("Thinking about it…"), []);
    assert.equal(sketchOf(`<map><narrative purpose="P"><box id="a" name="A">x</box><axis><at box="a" when="1"/>`)[0].letters[0].letter, "axis");
  });
});
