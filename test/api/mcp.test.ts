// F-MCP: a share link as a connector for an assistant (MCP over HTTP): it reads the canvas, and with a link to edit,
// leaves notes and adds documents, recorded as its doing; with a link to look, only reads.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv } from "../helpers/env.ts";
import { explained, seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { CanvasState, CardItem, NoteItem } from "../../shared/canvas.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url);
let s: TestServer;
before(async () => {
  seed(env.LIBRARIAN_DATA, [{ id: "mcp00001", name: "Gyres", items: [explained("g1", "Ocean gyre", 0, 0), explained("g2", "Ekman pumping", 900, 0)] }]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});

const rpc = async (token: string, method: string, params: object = {}, session?: string) => {
  const r = await fetch(`${s.url}/mcp/${token}`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(session ? { "mcp-session-id": session } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  return { status: r.status, session: r.headers.get("mcp-session-id") ?? undefined, body: r.status === 202 ? null : ((await r.json()) as { result?: any; error?: any }) };
};
const call = async (token: string, session: string, name: string, args: object = {}) => (await rpc(token, "tools/call", { name, arguments: args }, session)).body!.result as { content: { text: string }[]; isError?: boolean };
const state = async () => (await s.api("GET", "/api/canvases/mcp00001")).body as CanvasState;

describe("F-MCP: an assistant on a share link", () => {
  let edit = "";
  let look = "";
  before(async () => {
    edit = (await s.api("POST", "/api/canvases/mcp00001/links", { role: "editor" })).body.token;
    look = (await s.api("POST", "/api/canvases/mcp00001/links", { role: "viewer" })).body.token;
  });

  test("introduced, it reads the canvas by kind and any card on it", async () => {
    const init = await rpc(edit, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "claude-ai", version: "1" } });
    assert.equal(init.status, 200);
    assert.ok(init.session, "a session");
    assert.equal(init.body!.result.serverInfo.name, "saseo");
    assert.equal((await rpc(edit, "notifications/initialized", {}, init.session)).status, 202);
    const tools = (await rpc(edit, "tools/list", {}, init.session)).body!.result.tools.map((t: { name: string }) => t.name);
    assert.deepEqual(tools, ["read_canvas", "read_card", "add_note", "add_document"]);
    const canvas = (await call(edit, init.session!, "read_canvas")).content[0].text;
    assert.match(canvas, /# Gyres/);
    assert.match(canvas, /Ekman pumping \(id: g2\)/);
    assert.match((await call(edit, init.session!, "read_card", { id: "g1" })).content[0].text, /# Ocean gyre/);
    assert.equal((await call(edit, init.session!, "read_card", { id: "nope" })).isError, true);
  });

  test("with a link to edit, a note on a card and a document, each recorded as the assistant's", async () => {
    const { session } = await rpc(edit, "initialize", { clientInfo: { name: "claude-ai" } });
    assert.match((await call(edit, session!, "add_note", { text: "Ekman pumping is what drives the gyre", card_id: "g2" })).content[0].text, /Left the note on "Ekman pumping"/);
    const note = (await state()).items.find((i): i is NoteItem => i.kind === "note")!;
    assert.equal(note.on?.id, "g2");
    assert.equal(note.author?.name, "Claude");
    assert.equal(note.context.via, "ai");
    const added = (await call(edit, session!, "add_document", { title: "Gyres for beginners", markdown: "# Gyres\\n\\nA gyre is a huge loop of ocean current." })).content[0].text;
    assert.match(added, /Added "Gyres for beginners"/);
    const doc = (await state()).items.find((i): i is CardItem => i.kind === "card" && i.subject === "Gyres for beginners")!;
    assert.equal(doc.origin?.kind, "page");
    assert.match(doc.pageText ?? "", /huge loop of ocean current/);
    assert.equal(doc.origin && "site" in doc.origin ? doc.origin.site : "", "Written by Claude");
    const readers = (await s.api("GET", "/api/canvases/mcp00001")).body.aiReaders as { name: string }[];
    assert.ok(readers.some((r) => r.name === "Claude"), "listed under People and AI");
  });

  test("with a link to look, only reading; a link that's gone, nothing", async () => {
    const { session } = await rpc(look, "initialize", { clientInfo: { name: "ChatGPT" } });
    const tools = (await rpc(look, "tools/list", {}, session)).body!.result.tools.map((t: { name: string }) => t.name);
    assert.deepEqual(tools, ["read_canvas", "read_card"]);
    assert.equal((await call(look, session!, "add_note", { text: "hi" })).isError, true);
    assert.equal((await rpc("no-such-token", "initialize")).status, 404);
  });
});

describe("F-NOTE-LINK: a note left by following a link, for an assistant that can only GET", () => {
  test("a card's page through a link to edit offers a signed address; it leaves the note once, as the assistant", async () => {
    const edit = (await s.api("POST", "/api/canvases/mcp00001/links", { role: "editor" })).body.token as string;
    const look = (await s.api("POST", "/api/canvases/mcp00001/links", { role: "viewer" })).body.token as string;
    const ua = { "user-agent": "Mozilla/5.0 AppleWebKit/537.36; compatible; ChatGPT-User/1.0; +https://openai.com/bot" };
    const page = await (await fetch(`${s.url}/s/${edit}/gyres?card=g1`, { headers: ua })).text();
    const at = page.match(/needed: (https?:\/\/\S+?\/s\/[^/]+\/note\?card=g1&amp;t=\d+&amp;sig=[\w-]+)/);
    assert.ok(at, "the address is offered");
    const url = at[1].replace(/&amp;/g, "&").replace(/^https:\/\/[^/]+/, s.url);
    const left = await fetch(`${url}&text=${encodeURIComponent("Gyres turn clockwise in the north")}`, { headers: ua });
    assert.equal(left.status, 200);
    const said = await left.text();
    assert.match(said, /^Done: your note was added to the card "Ocean gyre"\. It's listed under "Notes on it" on the card's page: \S+\?card=g1#note-\w+$/);
    const note = (await state()).items.find((i): i is NoteItem => i.kind === "note" && i.text === "Gyres turn clockwise in the north")!;
    assert.equal(note.on?.id, "g1");
    assert.equal(note.author?.name, "ChatGPT");
    // The same address and note again (a reader that fetches twice) is the same answer, and no second note.
    const again = await fetch(`${url}&text=${encodeURIComponent("Gyres turn clockwise in the north")}`);
    assert.equal(again.status, 200);
    assert.equal(await again.text(), said);
    assert.equal((await state()).items.filter((i) => i.kind === "note" && i.text === "Gyres turn clockwise in the north").length, 1);
    assert.equal((await fetch(`${url}&text=another`)).status, 403, "once, for one note");
    // The card's page shows it, where the answer points.
    const cardPage = await (await fetch(`${s.url}/s/${edit}/gyres?card=g1`, { headers: ua })).text();
    assert.match(cardPage, /<h2>Notes on it<\/h2><ul><li id="note-\w+">Gyres turn clockwise in the north <small>\(ChatGPT\)<\/small><\/li>/);
    const b64 = Buffer.from("Base64 works too").toString("base64url");
    const fresh = (await (await fetch(`${s.url}/s/${edit}/gyres?card=g2`, { headers: ua })).text()).match(/needed: (\S+?sig=[\w-]+)/)![1].replace(/&amp;/g, "&").replace(/^https:\/\/[^/]+/, s.url);
    assert.equal((await fetch(fresh.replace("card=g2", "card=g1") + "&text=moved")).status, 403, "signed for its card only");
    assert.equal((await fetch(`${fresh}&b64=${b64}`)).status, 200);
    assert.ok((await state()).items.some((i) => i.kind === "note" && i.text === "Base64 works too"));
    assert.doesNotMatch(await (await fetch(`${s.url}/s/${look}/gyres?card=g1`, { headers: ua })).text(), /\/note\?card=/, "not through a link to look");
  });
});

describe("F-PLAIN-AGENTS: everyone gets the app with the plain pages under it; an assistant sees them at once; ?plain=1 is them alone", () => {
  test("ChatGPT, Lightpanda, the Claude app's browser and people all get the app script; assistants' plain pages aren't held back", async () => {
    const look = (await s.api("POST", "/api/canvases/mcp00001/links", { role: "viewer" })).body.token as string;
    const get = async (ua: string) => (await fetch(`${s.url}/s/${look}/gyres`, { headers: { "user-agent": ua } })).text();
    for (const ua of ["Mozilla/5.0 AppleWebKit/537.36; compatible; ChatGPT-User/1.0", "Lightpanda/1.0", "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Claude/19.39161.1 Chrome/156.0.8078.129 Safari/537.36"]) {
      const html = await get(ua);
      assert.match(html, /<script/, ua);
      assert.match(html, /<main class="plain-canvas"/, "shown at once");
      assert.match(html, /Ekman pumping/);
    }
    const people = await get("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36");
    assert.match(people, /<script/);
    assert.match(people, /<main class="no-app plain-canvas"/);
    // ?plain=1, where the app's Loading… leads: the plain pages alone, shown at once, for anyone.
    const alone = await (await fetch(`${s.url}/s/${look}/gyres?plain=1`)).text();
    assert.doesNotMatch(alone, /<script/);
    assert.match(alone, /<main class="plain-canvas"/);
    assert.match(alone, /Ekman pumping/);
  });
});
