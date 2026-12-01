import assert from "node:assert/strict";
import { test } from "node:test";
import { forSpeech } from "../../server/providers.ts";

test("Saseo is spelled the way the voice says it right; nothing else changes", () => {
  assert.equal(forSpeech("Welcome to Saseo."), "Welcome to Sahso.");
  assert.equal(forSpeech("Saseo's librarian, SASEO"), "Sahso's librarian, Sahso");
  assert.equal(forSpeech("saseo.app"), "saseo.app", "an address stays as it is");
  assert.equal(forSpeech("Saseoville"), "Saseoville");
});
