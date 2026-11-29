import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { timeline } from "../../server/canvas.ts";
import type { CanvasEvent, Item, LoggedEvent } from "../../shared/canvas.ts";
import { explained } from "../helpers/seed.ts";

const you = { id: "u1", name: "Olive" };
let n = 0;
const at = (s: number) => new Date(Date.UTC(2026, 10, 1, 10, 0, s)).toISOString();
const ev = (s: number, event: CanvasEvent, by: LoggedEvent["by"] = you): LoggedEvent => ({ seq: ++n, at: at(s), event, by });

describe("the timeline", () => {
  test("one step per thing done: a card's writing and a run of drags fold into the step that began them", () => {
    const a = explained("a", "Ice cores");
    const b = explained("b", "Leaf stomata", 800);
    const items: Item[] = [a, b];
    const steps = timeline(
      [
        ev(0, { type: "add", item: { ...a, stage: "reading" } }),
        ev(20, { type: "update", id: "a", patch: { sem: a.sem, stage: "done" } }),
        ev(21, { type: "update", id: "a", patch: { stage: "done" } }),
        ev(30, { type: "move", moves: [{ id: "a", x: 10, y: 0 }] }),
        ev(35, { type: "move", moves: [{ id: "a", x: 20, y: 0 }] }),
        ev(40, { type: "chat", id: "a", message: { role: "user", text: "aren't there other methods?", at: at(40) } }),
        ev(41, { type: "chat", id: "a", message: { role: "assistant", text: "Yes", at: at(41) } }),
        ev(50, { type: "add", item: b }),
        ev(60, { type: "hide", ids: ["b"] }),
        ev(70, { type: "show", ids: ["b"] }, { id: "u2", name: "Ana" }),
      ],
      items,
      "u1",
    );
    assert.deepEqual(
      steps.map((s) => [s.what, s.ids.join(), s.label]),
      [
        ["added", "a", "Ice cores"],
        ["moved", "a", "Ice cores"],
        ["asked", "a", "aren't there other methods?"],
        ["added", "b", "Leaf stomata"],
        ["removed", "b", "Leaf stomata"],
        ["restored", "b", "Leaf stomata"],
      ],
    );
    assert.equal(steps[1].at, at(35), "the drags end when the last one did");
    assert.equal(steps[0].mine, true);
    assert.equal(steps[5].mine, false);
    assert.equal(steps[5].by?.name, "Ana");
  });

  test("a goal is a step when it's set, reworded or finished, not when a card joins it", () => {
    const a = explained("a", "Ice cores");
    const goal = { id: "g", text: "Past CO2", kind: "goal" as const, status: "open" as const, cards: [] as string[], by: "you" as const, at: at(0) };
    const steps = timeline(
      [
        ev(0, { type: "goal", goal }),
        ev(1, { type: "add", item: a }),
        ev(2, { type: "goal", goal: { ...goal, cards: ["a"] } }),
        ev(3, { type: "goal", goal: { ...goal, cards: ["a"], status: "done" } }),
      ],
      [a],
      "u1",
    );
    assert.deepEqual(steps.map((s) => [s.what, s.label]), [["goal", "Past CO2"], ["added", "Ice cores"], ["goal", "done: Past CO2"]]);
  });

  test("a change made long after a card was written is its own step", () => {
    const a = explained("a", "Ice cores");
    const steps = timeline([ev(0, { type: "add", item: a }), ev(3600, { type: "update", id: "a", patch: { tint: "green" } })], [a], "u1");
    assert.deepEqual(steps.map((s) => s.what), ["added", "changed"]);
  });
});
