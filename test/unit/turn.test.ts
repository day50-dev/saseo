import assert from "node:assert/strict";
import { test } from "node:test";
import { turnRect } from "../../shared/canvas.ts";

test("a box turns with its picture, and four quarter turns bring it back", () => {
  // A 1080 × 1920 photo; a box near its top-left corner.
  const r = { x: 100, y: 50, w: 300, h: 200 };
  // Counterclockwise: the top-left corner goes to the bottom-left of the 1920 × 1080 picture.
  assert.deepEqual(turnRect(r, 1080, 1920, -1), { x: 50, y: 1080 - 400, w: 200, h: 300 });
  // Clockwise: to the top-right.
  assert.deepEqual(turnRect(r, 1080, 1920, 1), { x: 1920 - 250, y: 100, w: 200, h: 300 });
  assert.deepEqual(turnRect(turnRect(r, 1080, 1920, -1), 1920, 1080, 1), r, "left then right");
  let t = r;
  let [w, h] = [1080, 1920];
  for (let i = 0; i < 4; i++) {
    t = turnRect(t, w, h, -1);
    [w, h] = [h, w];
  }
  assert.deepEqual(t, r, "a full turn");
});
