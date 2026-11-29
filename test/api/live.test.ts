// F-LIVE: every open copy of a canvas hears what changes on it as it happens; a camera's stills
// reach the other copies, and a call there can look at them.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { ImageItem } from "../../shared/canvas.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url);
let s: TestServer;
before(async () => {
  seed(env.LIBRARIAN_DATA, [{ id: "live0001", name: "Live", items: [] }]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});

/** An open copy of the canvas: the events it hears, as they come. */
function copy(client: string) {
  const heard: { event: string; data: Record<string, unknown> }[] = [];
  const ac = new AbortController();
  void (async () => {
    const r = await fetch(`${s.url}/api/canvases/live0001/live?client=${client}`, { signal: ac.signal });
    const reader = r.body!.getReader();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      buf += new TextDecoder().decode(value);
      let k;
      while ((k = buf.indexOf("\n\n")) >= 0) {
        const block = buf.slice(0, k);
        buf = buf.slice(k + 2);
        const event = /^event: (.*)$/m.exec(block)?.[1];
        const data = /^data: (.*)$/m.exec(block)?.[1];
        if (event && data) heard.push({ event, data: JSON.parse(data) });
      }
    }
  })().catch(() => {});
  return { heard, close: () => ac.abort() };
}

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9]);

describe("F-LIVE: one canvas, open in two places", () => {
  test("a change on the canvas reaches every open copy at once; each knows how many are open", async () => {
    const phone = copy("phone");
    const desk = copy("desk");
    await until(() => desk.heard.some((h) => h.event === "viewers" && h.data.n === 2), 5000, "two open");
    await s.api("POST", "/api/canvases/live0001/notes", { text: "hello", x: 0, y: 0 });
    await until(() => phone.heard.some((h) => h.event === "changed") && desk.heard.some((h) => h.event === "changed"), 5000, "both told");
    phone.close();
    await until(() => desk.heard.some((h) => h.event === "viewers" && h.data.n === 1), 5000, "one left");
    desk.close();
  });

  test("a camera's stills go to the other copies (not back to its own), can be fetched, and a call there looks at the newest", async () => {
    const cam = ((await s.api("POST", "/api/canvases/live0001/camera", { x: 0, y: 0 })).body as { image: ImageItem }).image;
    const phone = copy("phone");
    const desk = copy("desk");
    await until(() => desk.heard.some((h) => h.event === "viewers" && h.data.n === 2), 5000, "two open");
    const r = await fetch(`${s.url}/api/canvases/live0001/camera/${cam.id}/frame?client=phone`, { method: "POST", body: JPEG, headers: { "content-type": "image/jpeg" } });
    assert.equal(r.status, 200);
    await until(() => desk.heard.some((h) => h.event === "frame" && h.data.id === cam.id), 5000, "the desk told");
    assert.equal(phone.heard.some((h) => h.event === "frame"), false, "not told about its own");
    const got = await fetch(`${s.url}/api/canvases/live0001/camera/${cam.id}/frame`);
    assert.equal(got.headers.get("content-type"), "image/jpeg");
    assert.deepEqual(Buffer.from(await got.arrayBuffer()), JPEG);
    // Not a JPEG: refused.
    assert.equal((await fetch(`${s.url}/api/canvases/live0001/camera/${cam.id}/frame?client=phone`, { method: "POST", body: "nope" })).status, 400);
    // A call on the desk, with no camera of its own there: the phone's still is what it can look at.
    llm.reset();
    llm.on(/voice call/, (a) => (a.messages.length === 2 ? { look: [{ tool: "camera" }] } : undefined));
    llm.on(/voice call/, (a) => (a.messages.length === 4 ? { say: "That looks right." } : undefined));
    const said = (await s.api("POST", "/api/canvases/live0001/call", { text: "is this right?", pointing: {}, history: [], context: {} })).body as { say: string; saw?: boolean };
    assert.equal(said.say, "That looks right.");
    assert.equal(said.saw, true);
    assert.match(llm.askedFor(/voice call/)[0].user, /camera is on/);
    const parts = llm.askedFor(/voice call/)[1].messages.flatMap((m) => (Array.isArray(m.content) ? m.content : [])) as { type: string; image_url?: { url: string } }[];
    assert.equal(parts.find((p) => p.type === "image_url")?.image_url?.url, `data:image/jpeg;base64,${JPEG.toString("base64")}`);
    phone.close();
    desk.close();
  });
});
