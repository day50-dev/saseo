import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { diffParas, docParas, docText, gdocId } from "../../server/gdocs.ts";

describe("F-GDOC: reading a Google Doc", () => {
  test("a doc's id from its link, and nothing from other links", () => {
    assert.equal(gdocId("https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUv/edit?usp=sharing"), "1AbCdEfGhIjKlMnOpQrStUv");
    assert.equal(gdocId("https://docs.google.com/document/u/1/d/1AbCdEfGhIjKlMnOpQrStUv/"), "1AbCdEfGhIjKlMnOpQrStUv");
    assert.equal(gdocId("https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUv/edit"), null);
    assert.equal(gdocId("https://example.com/document/d/1AbCdEfGhIjKlMnOpQrStUv"), null);
  });

  test("headings, list items and paragraphs, as page text", () => {
    const paras = docParas({
      body: {
        content: [
          { endIndex: 1 },
          { startIndex: 1, endIndex: 9, paragraph: { elements: [{ textRun: { content: "Methods\n" } }], paragraphStyle: { namedStyleType: "HEADING_2" } } },
          { startIndex: 9, endIndex: 19, paragraph: { elements: [{ textRun: { content: "Ice " } }, { textRun: { content: "cores\n" } }], bullet: {} } },
          { startIndex: 19, endIndex: 20, paragraph: { elements: [{ textRun: { content: "\n" } }] } },
        ],
      },
    });
    assert.deepEqual(paras.map((p) => [p.text, p.heading, p.bullet, p.start, p.end]), [["Methods", 2, undefined, 1, 9], ["Ice cores", undefined, true, 9, 19], ["", undefined, undefined, 19, 20]]);
    assert.equal(docText(paras), "## Methods\n\n- Ice cores");
  });

  test("what changed: added and taken out, a moved paragraph isn't counted", () => {
    assert.deepEqual(diffParas("a\n\nb\n\nc", "a\n\nc\n\nd"), { added: ["d"], removed: ["b"] });
    assert.deepEqual(diffParas("a\n\nb", "a\n\nB"), { added: ["B"], removed: ["b"] });
    assert.deepEqual(diffParas("a\n\nb", "a\n\nb"), { added: [], removed: [] });
  });
});
