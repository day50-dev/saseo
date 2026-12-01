import assert from "node:assert/strict";
import { test } from "node:test";
import { ownRect, shownRect, turnRect } from "../../shared/canvas.ts";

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

test("a box on a turned picture shows where its pixels are, and a box drawn there maps back to the same pixels", () => {
  // A 1080 × 1920 photo shown 450 × 800, then turned a quarter left: its footprint is 800 × 450.
  const img = { w: 800, h: 450, naturalW: 1080, naturalH: 1920, turn: 3 };
  const box = { x: 108, y: 192, w: 216, h: 384 }; // a tenth in from the top-left, a fifth of the picture
  const shown = shownRect(box, img);
  // Turned left, the photo's top-left corner is at the footprint's bottom-left.
  assert.deepEqual(shown, { x: 80, y: 450 - 45 - 90, w: 160, h: 90 });
  assert.deepEqual(ownRect(shown, img), box, "and back");
  // Not turned, it's only scaled.
  assert.deepEqual(shownRect(box, { w: 450, h: 800, naturalW: 1080, naturalH: 1920 }), { x: 45, y: 80, w: 90, h: 160 });
  for (const turn of [0, 1, 2, 3]) {
    const t = { naturalW: 1080, naturalH: 1920, turn, ...(turn % 2 ? { w: 800, h: 450 } : { w: 450, h: 800 }) };
    assert.deepEqual(ownRect(shownRect(box, t), t), box, `round trip at ${turn} quarter turns`);
  }
});
