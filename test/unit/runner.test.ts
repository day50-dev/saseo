// The notebook's Python runner (sandbox/runner.py), run here as the sandbox runs it: one cell per line in, a result
// per line out.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, test } from "node:test";

const RUNNER = path.join(import.meta.dirname, "../../sandbox/runner.py");
const run = (...cells: string[]) => {
  const r = spawnSync("python3", ["-I", RUNNER], { input: cells.map((code) => JSON.stringify({ code })).join("\n") + "\n", encoding: "utf8" });
  return r.stdout.trim().split("\n").map((l) => JSON.parse(l) as { stderr: string; images: string[]; error: boolean });
};
const hasMatplotlib = spawnSync("python3", ["-c", "import matplotlib"]).status === 0;

describe("the notebook's runner", () => {
  test("a figure draws after IPython's stand-in is imported (matplotlib asks which IPython it is)", { skip: !hasMatplotlib && "no matplotlib here" }, () => {
    const [, fig] = run("from IPython.display import display, HTML", "import matplotlib.pyplot as plt\nfig, ax = plt.subplots()\nax.plot([0, 1], [1, 0])");
    assert.equal(fig.error, false, fig.stderr);
    assert.equal(fig.images.length, 1);
  });
  test("a last line ending in ; isn't shown, as in Jupyter", () => {
    const [shown, hidden] = run("1 + 1", "1 + 1;");
    assert.equal((shown as unknown as { result: string }).result, "2");
    assert.equal((hidden as unknown as { result: string | null }).result, null);
  });
});
