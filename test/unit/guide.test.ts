import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { lookup, search, sectionsOf } from "../../server/guide.ts";

const md = `# Saseo guide

Intro.

## Put your camera on the canvas
Words: webcam, phone, paper, whiteboard
Open + Add and choose Camera.

## Use your own model (OpenAI, Anthropic, OpenRouter…)
Words: API key, provider, Claude
On your profile, under Your own models, pick Anthropic's API and paste your key.

## Connect Zotero
Words: library, references, papers
On your profile, under Connections, press Connect Zotero.
`;

describe("F-GUIDE: the librarian searches Saseo's guide", () => {
  const sections = sectionsOf(md);

  test("split at its headings, with each section's search words", () => {
    assert.deepEqual(sections.map((s) => s.title), ["Put your camera on the canvas", "Use your own model (OpenAI, Anthropic, OpenRouter…)", "Connect Zotero"]);
    assert.equal(sections[0].words, "webcam, phone, paper, whiteboard");
    assert.doesNotMatch(sections[0].text, /Words:/);
  });

  test("a how-to question finds its section, by its title, its words or its text", () => {
    assert.equal(search(sections, "how do I use anthropic keys")[0].title, sections[1].title);
    assert.equal(search(sections, "how do I get my camera on here")[0].title, sections[0].title);
    assert.equal(search(sections, "can I use my webcam")[0].title, sections[0].title);
    assert.equal(search(sections, "how do I add my references library")[0].title, sections[2].title);
    assert.deepEqual(search(sections, "how do I"), []);
  });

  test("the librarian gets the matches whole and the rest by title; a title asks for one", () => {
    const r = lookup(sections, { query: "camera" });
    assert.match(r, /## Put your camera on the canvas\nOpen \+ Add and choose Camera\./);
    assert.match(r, /other sections.*Connect Zotero/);
    assert.match(lookup(sections, { section: "connect zotero" }), /^## Connect Zotero\n/);
    assert.match(lookup(sections, { query: "teleport" }), /^Nothing in the guide matched/);
    assert.equal(lookup([], { query: "camera" }), "The guide isn't available here.");
  });
});
