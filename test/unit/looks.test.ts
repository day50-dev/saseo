import assert from "node:assert/strict";
import { test } from "node:test";
import { distinctLooks } from "../../src/looks.ts";

test("each spot in a photo is shown once, at the first piece in reading order that points there", () => {
  // From a real card: a photo of one formula, with every piece pointing at nearly all of it.
  const formula = { x: 207, y: 407, w: 409, h: 1040 };
  const taller = { x: 207, y: 215, w: 409, h: 1232 };
  const looks = { "part-0": formula, "part-1": formula, "part-2": formula, "part-3": { x: 207, y: 443, w: 409, h: 1004 }, together: taller, "here-0": formula, "here-1": taller, "here-2": formula, "what-2": formula };
  assert.deepEqual([...distinctLooks(looks)], ["what-2"], "nine near-identical crops become one");
  // A slide with separate things on it keeps a crop for each.
  const slide = { "why-0": { x: 0, y: 0, w: 100, h: 50 }, "part-0": { x: 0, y: 100, w: 100, h: 50 }, "part-1": { x: 200, y: 100, w: 100, h: 50 } };
  assert.deepEqual([...distinctLooks(slide)].sort(), ["part-0", "part-1", "why-0"]);
  assert.equal(distinctLooks(undefined).size, 0);
});
