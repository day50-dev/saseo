// API server: holds keys and proxies every external call, so keys never reach the browser.
import { checkSources } from "./linkcheck.ts";
import { splitGroup } from "./cluster.ts";
import { keptFor, notInterested, pass, unpass, setSuggestOn, unsubscribe, startSuggesting, suggestAndSend } from "./suggest.ts";
import { bordersOf, kept, setCategorized, sortingProgress, splitBorder, unsplitBorder } from "./borders.ts";
import { dailyPapers } from "./dailypapers.ts";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { type Context, Hono, type Next } from "hono";
import { randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { strToU8, Zip, ZipDeflate, ZipPassThrough } from "fflate";
import { Readable } from "node:stream";
import path from "node:path";
import { likelyHeight, KIND_OF_CARD, DOC_WIDTH, PAGE_WIDTH, RELATION_KINDS, type RelationKind, CARD_WIDTH, EXTENSION_SHAPES, type NotebookCell, substantive, type Extension, MOMENT_WIDTH, VIDEO_WIDTH, type CanvasInfo, type CanvasLink, SOURCE_WIDTH, type CanvasSummary, type Role, type CardItem, type CardMark, MARK_PIECE, PLAY_REPAIRS, repairsOf, type Goal, type ImageItem, type Item, type NoteItem, type InkItem, inkFrom, type OutlineItem, OUTLINE_WIDTH, CHUNK_MAP_WIDTH, stepSpan, type Move, type Rect, type RegionItem, TINTS, type Tint, type CardHighlight, type PdfHighlight, type ClusterChart, clusterGroupAt } from "../shared/canvas.ts";
import { type ConfigUpdate, SEARCHER_IDS, type SearcherId } from "../shared/providers.ts";
import { remember } from "./pagecache.ts";
import { openPdf, pageOfPdf, pdfLink, servesPdf } from "./pdf.ts";
import { addGoal, dropGoal, forgetProfile, getProfile, GOAL_MAX, judge, noteEvidence, SAID_MAX, setSaid } from "./profile.ts";
import { answerRequest, noteAiReader, requestAccess, goBack, stateAt, actor, addReaderNote, transferCanvases, addShareLink, assetPath, autoName, changesSince, timeline, DATA_DIR, joinByLink, markSeen, removeMember, removeShareLink, roleOf, deleteCanvas, DEFAULT_NAME, nameFromItems, namedByItems, type CanvasStore, canvasStore, createCanvas, duplicateCanvas, preparedExamples, getCanvasInfo, listCanvases, listSummary, newId, saveAsset, updateCanvas } from "./canvas.ts";
import { changePassword, lockedCookie, PASSWORD_FROM_ENV, unlock } from "./admin.ts";
import { resumeErrands, setAbilities, startErrand } from "./errands.ts";
import { AUTH_ON, auth, signed, currentUser, initAuth, emailOf, nameOf, isAnonymousUser, PROVIDERS, userByEmail, type User } from "./auth.ts";
import { jobInThread, readThreadReply, type MailJob, startJob, unfinishedJobs, updateJob } from "./mailjobs.ts";
import { type Candidate, candidates, fileKind, type InboundMail, inboundToken, type Landmark, parseInbound, placeAt, readAsk, readPlacement, replies } from "./inbound.ts";
import { sendMail } from "./mail.ts";
import { imageSize } from "./gallery.ts";
import { allSightings } from "./curriculum.ts";
import { besideOf, type CallContext, callTurn, canListen, canSpeak, listen, type Pointing, say, SPEECH, type Turn } from "./call.ts";
import { findOnCanvas, titleOf } from "./find.ts";
import { searchInside } from "./canvassearch.ts";
import { plainCanvas, withPlain } from "./plain.ts";
import { mcpPost, takeWrite } from "./mcp.ts";
import type { FindScope } from "../shared/canvas.ts";
import { around, captions, clock, spokenText, ytUrl, heardAround, heardCaptions, hearWhole, isOwnVideo, knownTranscript, copyPath, copyProgress, fetchCopy, frameAt, ownPoster, ownVideos, type VideoInfo, videoInfo, youtubeId, webVideo, isWebVideo } from "./video.ts";
import { CONFIG_PATH, diagramEndpoint, loadConfig, loadSystemConfig, toPublic, updateConfig } from "./config.ts";
import { pdfReferences, readPdf } from "./pdftext.ts";
import { alreadyHere, findReference, type FoundRef, freeCopy, type Held, isReference } from "./findref.ts";
import { kindOf, proposed, setUserModel, toPublicModel, userModel, userThinking, setUserThinking, thinkingOf } from "./usermodel.ts";
import { saveGoal } from "./goals.ts";
import { emphasizeCanvas } from "./emphasis.ts";
import { referenceParts } from "./refparts.ts";
import { alsoCited } from "./alsocited.ts";
import { marked } from "marked";
import { prepare } from "./prepare.ts";
import { askAboutBox, lookAtWork } from "./work.ts";
import { asked, crossCheck, startCrossChecks } from "./crosscheck.ts";
import { defineWords, checkGdoc, draftGdoc, writeToGdoc, continueAfterAnswer, restartCard, startStatement, explainRegion, relate, explainSelection, handleChat, locate, extendPiece, findFor, makeObject, mapCourses, pointAt, readSource, refillSections, shapePage, shapeSections, nameStatements, webSearch, decideIntent } from "./explain.ts";
import { latestFrame, listen as listenLive, pointer, putFrame } from "./live.ts";
import { streamSSE } from "hono/streaming";
import { createNodeWebSocket } from "@hono/node-ws";
import { GdocError, gdocId } from "./gdocs.ts";
import { checkUrl, looksLikeLink } from "./pages.ts";
import { addNote, editNote, noteHistory } from "./notes.ts";
import { arxivMacros } from "./arxivtex.ts";
import { spellSource } from "./spelling.ts";
import { mapOutline } from "./outline.ts";
import { reviseMap } from "./revise.ts";
import { repairView } from "./playground.ts";
import { languageOf, restartSession, runInSession } from "./sandbox.ts";
import { spendingOn, spentOn } from "./spend.ts";
import { chatJson, decideYesNo, metered, modelLoad, stoppable, systemOneConfigured, tokensPerSecond } from "./llm.ts";
import { sectionsOf } from "./guide.ts";
import { boundaryGeojson } from "./boundaries.ts";
import { earlierBrief, earlierCalls, keepTurn, keptCalls } from "./calls.ts";
import { referenceHref, referencesSelected } from "../shared/paperrefs.ts";
import { arxivPdf, parseArxivId, searchArxiv } from "./arxiv.ts";
import { listEmbedModels, listModels, runSearch, testEmbed, testLlm, testSystemOne, testTts } from "./providers.ts";
import { addToLibrary, beginLink, finishLink, getLink, linkWithKey, listLibrary, safeBack, signInAvailable, unlink } from "./zotero.ts";
import { otherGlossaries } from "./othercanvases.ts";


const app = new Hono<{ Variables: { user: User } }>();

// ---- Accounts ----
// Off unless LIBRARIAN_AUTH=on: a local copy has one user, who can do everything.

const authHandler = auth;
if (authHandler) app.on(["GET", "POST"], "/api/auth/*", (c) => authHandler.handler(c.req.raw));

// How fast the model is streaming right now, all work together: a diagnostic on the desktop's corner.
app.get("/api/llm/rate", (c) => c.json({ tps: tokensPerSecond(), ...modelLoad() }));

app.get("/api/me", async (c) => {
  const user = await currentUser(c.req.raw);
  // Email the librarian: the address mail is read at, when this server reads mail.
  const mailIn = (await inboundToken(DATA_DIR)) ? (/<([^>]+)>/.exec(LIBRARIAN_FROM)?.[1] ?? null) : null;
  // Zotero is always on offer: by its own sign-in where this server is registered with it, else by pasting a key.
  const link = user ? await getLink(user.id) : null;
  const zotero = { linked: link ? link.username || `Zotero user ${link.userID}` : null, signIn: await signInAvailable(), ...(link?.write === false ? { readOnly: true } : {}) };
  return c.json({ accounts: AUTH_ON, providers: PROVIDERS, user, speech: { tts: await canSpeak(), stt: await canListen() }, zotero, mailIn });
});

// ---- Moving to a new address ----
// Sessions belong to an address, so after a move people would arrive at the new one as strangers,
// cut off from their canvases (most people never sign in). The old address sends every visit here
// first: whoever it was there gets a one-time token, and claiming it at the new address (as whoever
// they are there) brings their canvases along. Then they land on the page they asked for.
const handoffs = new Map<string, { from: string; until: number }>();
const HOME = (process.env.BETTER_AUTH_URL ?? "").replace(/\/$/, "");
const localPath = (p: string | undefined) => (p && p.startsWith("/") && !p.startsWith("//") ? p : "/");

app.get("/api/handoff", async (c) => {
  const to = localPath(c.req.query("to"));
  const user = AUTH_ON ? await currentUser(c.req.raw) : null;
  if (!user) return c.redirect(`${HOME}${to}`, 302);
  const token = randomBytes(18).toString("base64url");
  handoffs.set(token, { from: user.id, until: Date.now() + 10 * 60_000 });
  return c.redirect(`${HOME}/handoff?t=${token}&to=${encodeURIComponent(to)}`, 302);
});

// Everything else under /api needs someone signed in, except images, which are named by their
// content hash and carry nothing private, mail from the mail server, which carries its own token, and the list
// of Saseo's own tutorials, which Docs shows to anyone.
app.use("/api/*", async (c, next) => {
  if (c.req.path.startsWith("/api/auth/") || c.req.path === "/api/me" || c.req.path === "/api/mail/inbound" || c.req.path.startsWith("/api/assets/") || c.req.path === "/api/youtube/iframe_api" || c.req.path.startsWith("/api/boundaries/") || c.req.path.startsWith("/api/videos/") || c.req.path === "/api/tutorials" || c.req.path === "/api/version" || c.req.path === "/api/events") return next();
  const user = await currentUser(c.req.raw);
  if (!user) return c.json({ error: "sign in first" }, 401);
  c.set("user", user);
  return next();
});

// The build being served, named by its main script (which is named by its contents): an open tab compares it with its
// own and says when Saseo has been updated since it was loaded.
/** The build being served: its main script, named by its contents. */
const currentBuild = async () => /\/assets\/index-[^"']+\.js/.exec(await readFile("./dist/index.html", "utf8").catch(() => ""))?.[0] ?? null;

app.get("/api/version", async (c) => {
  c.header("Cache-Control", "no-store");
  return c.json({ build: await currentBuild() });
});

// The site's own events, for every page: the build being served (said on connecting, so a page that reconnects after a
// deploy hears it's out of date) and how fast the model is streaming, said only when it changes.
const siteListeners = new Set<(event: string, data: unknown) => void>();
let lastRate = "";
let rateTimer: ReturnType<typeof setInterval> | undefined;
const rateNow = () => JSON.stringify({ tps: tokensPerSecond(), ...modelLoad() });
app.get("/api/events", (c) => {
  c.header("Cache-Control", "no-cache, no-transform");
  c.header("X-Accel-Buffering", "no");
  return streamSSE(c, async (stream) => {
    let open = true;
    const send = (event: string, data: unknown) => void stream.writeSSE({ event, data: JSON.stringify(data) }).catch(() => (open = false));
    send("version", { build: await currentBuild() });
    send("rate", JSON.parse(rateNow()));
    siteListeners.add(send);
    // One look a second for everyone, only while someone is listening; told only when the number moves.
    rateTimer ??= setInterval(() => {
      const now = rateNow();
      if (now === lastRate) return;
      lastRate = now;
      for (const l of siteListeners) l("rate", JSON.parse(now));
    }, 1000);
    stream.onAbort(() => {
      open = false;
    });
    while (open) {
      await stream.write(": ping\n\n").catch(() => (open = false));
      await stream.sleep(25_000);
    }
    siteListeners.delete(send);
    if (!siteListeners.size) {
      clearInterval(rateTimer);
      rateTimer = undefined;
    }
  });
});

// Models, keys and searchers are shared by everyone, so only admins (who gave the administrator
// password, admin.ts) see or change them.
const adminOnly = async (c: Context<{ Variables: { user: User } }>, next: Next) =>
  c.get("user").admin ? next() : c.json({ error: "only an admin can do that" }, 403);
app.use("/api/config", adminOnly);
app.use("/api/test/*", adminOnly);
app.use("/api/models/*", adminOnly);
app.use("/api/search", adminOnly);
app.use("/api/admin/password", adminOnly);

// Unlocking with the administrator password (see admin.ts) marks this browser as an admin's.
app.post("/api/admin/unlock", async (c) => {
  const { password } = (await c.req.json().catch(() => ({}))) as { password?: unknown };
  const cookie = typeof password === "string" ? await unlock(password) : null;
  if (!cookie) return c.json({ error: "that isn't the administrator password" }, 403);
  c.header("Set-Cookie", cookie);
  return c.json({ ok: true });
});
app.post("/api/admin/lock", (c) => {
  c.header("Set-Cookie", lockedCookie());
  return c.json({ ok: true });
});
app.get("/api/admin/password", (c) => c.json({ fromEnv: PASSWORD_FROM_ENV }));
app.put("/api/admin/password", async (c) => {
  const { password } = (await c.req.json().catch(() => ({}))) as { password?: unknown };
  try {
    c.header("Set-Cookie", changePassword(typeof password === "string" ? password : ""));
    return c.json({ ok: true });
  } catch (err) {
    return c.json({ error: (err as Error).message }, 400);
  }
});

/**
 * Who may open a canvas: its owner (for one from before accounts, an admin; everyone, with accounts
 * off), and whoever it's shared with.
 */
const canOpen = (info: CanvasInfo, user: User) => roleOf(info, user, AUTH_ON) !== null;

/** A canvas's details as someone with this role may see them: links only for its owner, nobody's read marks. */
function infoFor(info: CanvasInfo, role: Role) {
  const { links, seen, requests, aiReaders, ...rest } = info;
  // Who shared it, for whoever it's shared with: the name the owner last shared it under, or their account's.
  const ownerName = rest.ownerName || (rest.owner ? nameOf(rest.owner) : null) || undefined;
  return { ...rest, ownerName, role, ...(role === "owner" ? { links: links ?? [], requests: requests ?? [], aiReaders: aiReaders ?? [] } : {}) };
}

/** The name someone goes by on a canvas: what they gave when they joined, or their account's. */
const nameOn = (info: CanvasInfo, user: User) => info.members?.find((m) => m.id === user.id)?.name || user.name || "Someone";

// On a canvas: someone it's shared with to view can look but not change anything, and everything
// done for a request (and the work it starts) is recorded as done by whoever asked.
const onCanvas = async (c: Context<{ Variables: { user: User } }>, next: Next) => {
  const info = await getCanvasInfo(c.req.param("cid") ?? "");
  const user = c.get("user");
  const role = info ? roleOf(info, user, AUTH_ON) : null;
  if (!info || !role) return next();
  if (role === "viewer" && c.req.method !== "GET") return c.json({ error: "you can only view this canvas" }, 403);
  // Asked for something: its cross-checks wait until it's quiet again.
  if (c.req.method !== "GET") asked(info.id);
  return actor.run({ id: user.id, name: nameOn(info, user) }, () => spendingOn(info.id, next));
};
app.use("/api/canvases/:cid", onCanvas);
app.use("/api/canvases/:cid/*", onCanvas);

/** Only the canvas's owner may do this (share it, trash or delete it). */
async function ownerOnly(c: Context<{ Variables: { user: User } }>) {
  const info = await getCanvasInfo(c.req.param("cid") ?? "");
  return info && roleOf(info, c.get("user"), AUTH_ON) === "owner" ? info : null;
}

/** The store for a canvas this user may open, or undefined, which every route answers as not found. */
async function canvasFor(c: Context<{ Variables: { user: User } }>): Promise<CanvasStore | undefined> {
  const info = await getCanvasInfo(c.req.param("cid") ?? "");
  if (!info || !canOpen(info, c.get("user"))) return undefined;
  return canvasStore(info.id);
}

app.get("/api/config", async (c) => c.json(toPublic(await loadSystemConfig())));

app.put("/api/config", async (c) => {
  const update = (await c.req.json()) as ConfigUpdate;
  return c.json(toPublic(await updateConfig(update)));
});

app.post("/api/test/llm", async (c) => c.json(await testLlm((await loadSystemConfig()).llm)));
app.post("/api/test/tts", async (c) => c.json(await testTts((await loadSystemConfig()).tts)));
app.post("/api/test/diagram", async (c) => c.json(await testLlm(diagramEndpoint(await loadSystemConfig()))));

app.post("/api/test/systemone", async (c) =>
  c.json(await testSystemOne((await loadSystemConfig()).systemOne)),
);

app.get("/api/models/:which", async (c) => {
  const which = c.req.param("which");
  if (which !== "llm" && which !== "systemOne" && which !== "diagram") return c.json({ error: "unknown endpoint" }, 404);
  try {
    const config = await loadSystemConfig();
    return c.json({ models: await listModels(which === "diagram" ? diagramEndpoint(config) : config[which]) });
  } catch (err) {
    return c.json({ models: [], error: (err as Error).message });
  }
});

app.post("/api/search", async (c) => {
  const body = (await c.req.json()) as { query?: string; searchers?: string[]; count?: number };
  const query = body.query?.trim();
  if (!query) return c.json({ error: "query is required" }, 400);
  const config = await loadConfig();
  const ids = (body.searchers ?? SEARCHER_IDS.filter((id) => config.searchers[id].enabled)).filter(
    (id): id is SearcherId => (SEARCHER_IDS as readonly string[]).includes(id),
  );
  const count = Math.min(Math.max(body.count ?? 5, 1), 20);
  return c.json(await runSearch(config, query, ids, count));
});

// ---- arXiv ----

// Today's papers from Hugging Face's Daily Papers, for the Papers page.
app.get("/api/papers/daily", async (c) => {
  const date = c.req.query("date");
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return c.json({ error: "date is YYYY-MM-DD" }, 400);
  try {
    return c.json({ papers: await dailyPapers(date, process.env.LIBRARIAN_HF_BASE || undefined) });
  } catch (err) {
    return c.json({ error: `Couldn't get today's papers: ${(err as Error).message}` }, 502);
  }
});

app.get("/api/arxiv/search", async (c) => {
  const q = c.req.query("q")?.trim();
  if (!q) return c.json({ error: "q is required" }, 400);
  const sort = c.req.query("sort") === "date" ? "submittedDate" : "relevance";
  try {
    return c.json(await searchArxiv(q, { start: Number(c.req.query("start") ?? 0) || 0, max: 15, sort }));
  } catch (err) {
    return c.json({ error: (err as Error).message }, 502);
  }
});

// The PDF goes through the server: arXiv doesn't allow pages to fetch it directly, and the copy is cached.
app.get("/api/arxiv/pdf", async (c) => {
  const id = parseArxivId(c.req.query("id") ?? "");
  if (!id) return c.json({ error: "an arXiv id is required" }, 400);
  try {
    return c.body(new Uint8Array(await arxivPdf(id)), 200, { "Content-Type": "application/pdf", "Cache-Control": "private, max-age=86400" });
  } catch (err) {
    return c.json({ error: (err as Error).message }, 502);
  }
});

// ---- Canvas ----

// The list says what each canvas holds and when it last changed, newest first.
app.get("/api/canvases", async (c) => {
  const user = c.get("user");
  const mine = (await listCanvases()).filter((info) => canOpen(info, user));
  const summaries: CanvasSummary[] = await Promise.all(
    mine.map(async (info) => {
      const sum = await listSummary(info);
      // Untitled ones are named after what's on them here too, not only when opened.
      if (sum.name && sum.name !== info.name) info = (await autoName(info.id, sum.name, true)) ?? info;
      return {
        ...infoFor(info, roleOf(info, user, AUTH_ON)!),
        updatedAt: sum.updatedAt ?? info.createdAt,
        cards: sum.cards,
        pages: sum.pages,
      };
    }),
  );
  return c.json(summaries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
});

// Looking inside every canvas the reader can open, for words not in any name: slower, so the list asks for it.
app.get("/api/canvases/search", async (c) => {
  const user = c.get("user");
  const q = (c.req.query("q") ?? "").trim().slice(0, 200);
  if (!q) return c.json([]);
  const mine = (await listCanvases()).filter((info) => !info.trashedAt && canOpen(info, user));
  const dated = await Promise.all(mine.map(async (info) => ({ info, last: (await listSummary(info)).updatedAt ?? info.createdAt })));
  dated.sort((a, b) => b.last.localeCompare(a.last));
  // A message per batch as it's done: what it found, and how many of how many have been looked through.
  const total = dated.length;
  c.header("Cache-Control", "no-cache, no-transform");
  c.header("X-Accel-Buffering", "no");
  return streamSSE(c, async (stream) => {
    const send = (v: unknown) => stream.writeSSE({ data: JSON.stringify(v) });
    await send({ hits: [], done: 0, total });
    try {
      await searchInside(dated, q, (hits, done) => void send({ hits, done, total }));
      await send({ hits: [], done: total, total, end: true });
    } catch (e) {
      await send({ error: (e as Error).message, end: true });
    }
  });
});

app.post("/api/canvases", async (c) => {
  const { name } = (await c.req.json().catch(() => ({}))) as { name?: string };
  return c.json(await createCanvas(name ?? "", AUTH_ON ? c.get("user").id : undefined));
});

// Rename, or move into or out of the trash (deleting for good is DELETE, below).
app.patch("/api/canvases/:cid", async (c) => {
  const { name, trashed } = (await c.req.json()) as { name?: string; trashed?: boolean };
  if (!(await canvasFor(c))) return c.json({ error: "unknown canvas" }, 404);
  if (typeof trashed === "boolean" && !(await ownerOnly(c))) return c.json({ error: "only its owner can do that" }, 403);
  const info = await updateCanvas(c.req.param("cid"), { name, trashed: typeof trashed === "boolean" ? trashed : undefined });
  return info ? c.json(info) : c.json({ error: "unknown canvas" }, 404);
});

// Deletes a canvas for good. The client asks first; this can't be undone.
app.delete("/api/canvases/:cid", async (c) => {
  if (!(await canvasFor(c))) return c.json({ error: "unknown canvas" }, 404);
  if (!(await ownerOnly(c))) return c.json({ error: "only its owner can do that" }, 403);
  return (await deleteCanvas(c.req.param("cid"))) ? c.json({ ok: true }) : c.json({ error: "unknown canvas" }, 404);
});

// Which examples are ready-made canvases; the rest start from their link or question.
// An arXiv paper's own LaTeX commands, for drawing its math: read from its source, once per paper.
app.get("/api/tex-macros/arxiv/*", async (c) => {
  const id = c.req.path.replace(/^\/api\/tex-macros\/arxiv\//, "");
  try {
    return c.json({ macros: await arxivMacros(id) });
  } catch {
    return c.json({ macros: {} });
  }
});

app.get("/api/examples", async (c) => c.json({ prepared: Object.keys(await preparedExamples()) }));

// Opens an example: a copy of its canvas, the visitor's own to explore further.
app.post("/api/examples/:key", async (c) => {
  const id = (await preparedExamples())[c.req.param("key")];
  if (!id) return c.json({ error: "no such example" }, 404);
  const { name } = (await c.req.json().catch(() => ({}))) as { name?: string };
  const info = await duplicateCanvas(id, AUTH_ON ? c.get("user").id : undefined, typeof name === "string" && name.trim() ? name.trim() : undefined);
  if (!info) return c.json({ error: "no such example" }, 404);
  // The visitor placed none of it, so it's all free to be rearranged as its cards grow: a card
  // placed by hand while the example was made would otherwise be left where a taller card covers it.
  const copy = await canvasStore(info.id);
  for (const item of (await copy?.view())?.items ?? []) if (item.kind === "card" && item.held) await copy!.update(item.id, { held: false });
  return c.json(info);
});

app.post("/api/canvases/:cid/duplicate", async (c) => {
  if (!(await canvasFor(c))) return c.json({ error: "unknown canvas" }, 404);
  const info = await duplicateCanvas(c.req.param("cid"), AUTH_ON ? c.get("user").id : undefined);
  return info ? c.json(info) : c.json({ error: "unknown canvas" }, 404);
});

app.get("/api/canvases/:cid", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const view = await store.view();
  let info = await getCanvasInfo(store.id);
  // Still "Untitled canvas": name it after what it was started from, once that has a title.
  if (info && namedByItems(info, view.items)) {
    const name = nameFromItems(view.items);
    if (name && name !== info.name) info = (await autoName(store.id, name, view.items)) ?? info;
  }
  return c.json({ ...infoFor(info!, roleOf(info!, c.get("user"), AUTH_ON)!), ...view });
});

// Claiming a handoff from the old address: what that visitor had is now yours. Each token works once.
app.post("/api/handoff/claim", async (c) => {
  const { t } = (await c.req.json().catch(() => ({}))) as { t?: string };
  const h = typeof t === "string" ? handoffs.get(t) : undefined;
  if (t) handoffs.delete(t);
  if (!h || h.until < Date.now()) return c.json({ error: "that hand-off has expired" }, 404);
  const me = c.get("user").id;
  if (h.from !== me) await transferCanvases(h.from, me);
  return c.json({ ok: true });
});

// ---- Sharing ----

// A link anyone can join with, as an editor or a viewer. Only the owner makes or removes them.
app.post("/api/canvases/:cid/links", async (c) => {
  const info = await ownerOnly(c);
  if (!info) return c.json({ error: "only its owner can share it" }, 403);
  const { role } = (await c.req.json().catch(() => ({}))) as { role?: string };
  if (role !== "editor" && role !== "viewer") return c.json({ error: "role is editor or viewer" }, 400);
  const user = c.get("user");
  return c.json(await addShareLink(info.id, role, { id: user.id, name: user.name || "The owner" }));
});

app.delete("/api/canvases/:cid/links/:token", async (c) => {
  const info = await ownerOnly(c);
  if (!info) return c.json({ error: "only its owner can do that" }, 403);
  return (await removeShareLink(info.id, c.req.param("token"))) ? c.json({ ok: true }) : c.json({ error: "no such link" }, 404);
});

// Someone who can't open a canvas (a link led them here): it exists, and they can ask to be let in.
// What's on it, and its name, stay private until they are. Routes outside /api/canvases/:cid, which
// answers anyone who can't open it as if there were no canvas there.
app.get("/api/access/:cid", async (c) => {
  const info = await getCanvasInfo(c.req.param("cid"));
  const user = c.get("user");
  if (!info || info.trashedAt) return c.json({ exists: false });
  return c.json({ exists: true, canOpen: canOpen(info, user), asked: Boolean(info.requests?.some((r) => r.id === user.id)), signedIn: !user.anonymous });
});

app.post("/api/access/:cid", async (c) => {
  const info = await getCanvasInfo(c.req.param("cid"));
  const user = c.get("user");
  if (!info || info.trashedAt) return c.json({ error: "unknown canvas" }, 404);
  if (canOpen(info, user)) return c.json({ ok: true, canOpen: true });
  const name = (user.anonymous ? "" : user.name) || "Someone without an account";
  if (await requestAccess(info.id, { id: user.id, name })) {
    // Its owner hears of it now, not only the next time they open it.
    const to = info.owner ? emailOf(info.owner) : null;
    if (to)
      void sendMail({
        to,
        subject: `${name} asked to join “${info.name}”`,
        text: `${name}${user.anonymous ? "" : ` (${user.email})`} asked to join your canvas “${info.name}” on Saseo.\n\nOpen it, then Share, to let them in or not:\n${new URL(c.req.url).origin}/c/${info.id}\n`,
      }).catch((err) => console.warn("access request mail failed:", (err as Error).message));
  }
  return c.json({ ok: true, canOpen: false });
});

// Its owner answers: let them edit, let them look, or not.
app.post("/api/canvases/:cid/requests/:uid", async (c) => {
  const info = await ownerOnly(c);
  if (!info) return c.json({ error: "only its owner can do that" }, 403);
  const body = (await c.req.json().catch(() => ({}))) as { role?: unknown };
  const role = body.role === "editor" || body.role === "viewer" ? body.role : null;
  return (await answerRequest(info.id, c.req.param("uid"), role)) ? c.json({ ok: true }) : c.json({ error: "no such request" }, 404);
});

app.delete("/api/canvases/:cid/members/:uid", async (c) => {
  const info = await ownerOnly(c);
  if (!info) return c.json({ error: "only its owner can do that" }, 403);
  return (await removeMember(info.id, c.req.param("uid"))) ? c.json({ ok: true }) : c.json({ error: "not a member" }, 404);
});

// What a link is to, before joining: the canvas's name, who shared it, and what it lets you do.
app.get("/api/join/:token", async (c) => {
  const token = c.req.param("token");
  const info = (await listCanvases()).find((x) => !x.trashedAt && x.links?.some((l) => l.token === token));
  if (!info) return c.json({ error: "that link doesn't work any more" }, 404);
  const role = info.links!.find((l) => l.token === token)!.role;
  return c.json({ name: info.name, ownerName: info.ownerName ?? "Someone", role, already: roleOf(info, c.get("user"), AUTH_ON) });
});

// Joining with a link: the canvas is then in your list. A visitor not signed in gives a name, so
// the owner can tell who changed what.
app.post("/api/join/:token", async (c) => {
  const user = c.get("user");
  const { name } = (await c.req.json().catch(() => ({}))) as { name?: string };
  const given = typeof name === "string" ? name.trim().replace(/\s+/g, " ").slice(0, 60) : "";
  const info = await joinByLink(c.req.param("token"), { id: user.id, name: given || user.name || "Someone" });
  return info ? c.json({ id: info.id, name: info.name }) : c.json({ error: "that link doesn't work any more" }, 404);
});

// The canvas as it was at a step of the timeline: everything on it then, removed since or not.
app.get("/api/canvases/:cid/at/:seq", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const seq = Number(c.req.param("seq"));
  if (!Number.isInteger(seq) || seq < 0) return c.json({ error: "seq: a step number" }, 400);
  const events = await store.events();
  const then = stateAt(events, seq);
  return c.json({ seq: then.seq, at: events.find((e) => e.seq === then.seq)?.at, items: then.items.filter((i) => !i.hidden), goals: then.goals ?? [], lens: then.lens });
});

// Makes the canvas look as it did at a step: puts back what's been removed since, takes away what's
// been added, and moves things back. Recorded as a new step, so nothing is lost and it can be undone.
app.post("/api/canvases/:cid/go-back", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const { seq } = (await c.req.json()) as { seq?: number };
  if (!Number.isInteger(seq) || (seq as number) < 0) return c.json({ error: "seq: a step number" }, 400);
  const now = await store.getState();
  const { show, hide, moves } = goBack(stateAt(await store.events(), seq as number), now);
  const was = moves.flatMap((m) => {
    const i = now.items.find((x) => x.id === m.id);
    return i && i.kind !== "region" ? [{ id: i.id, x: i.x, y: i.y, ...(i.kind === "card" ? { w: i.w } : {}) }] : [];
  });
  if (show.length) await store.record({ type: "show", ids: show });
  if (hide.length) await store.record({ type: "hide", ids: hide });
  if (moves.length) await store.record({ type: "move", moves });
  return c.json({ show, hide, moves, was });
});

// Everything that happened here, oldest first, for the timeline.
app.get("/api/canvases/:cid/timeline", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const state = await store.getState();
  return c.json({ seq: state.seq, steps: timeline(await store.events(), state.items, c.get("user").id), tokens: await spentOn(store.id) });
});

// What other people did here since you last looked; the first time, nothing (you've seen it as it is).
app.get("/api/canvases/:cid/since", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const info = (await getCanvasInfo(store.id))!;
  const me = c.get("user").id;
  const state = await store.getState();
  const since = info.seen?.[me];
  if (since === undefined) {
    await markSeen(store.id, me, state.seq);
    return c.json({ since: state.seq, latest: state.seq, changes: [] });
  }
  return c.json({ since, latest: state.seq, changes: changesSince(await store.events(), since, me, state.items) });
});

app.post("/api/canvases/:cid/seen", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const { seq } = (await c.req.json().catch(() => ({}))) as { seq?: number };
  const latest = (await store.getState()).seq;
  await markSeen(store.id, c.get("user").id, Math.min(typeof seq === "number" ? seq : latest, latest));
  return c.json({ ok: true });
});

// A set of region outlines a map colors by a number (server/boundaries.ts): kept sets only, the same for everyone.
app.get("/api/boundaries/:key", async (c) => {
  const geojson = await boundaryGeojson(c.req.param("key"));
  if (!geojson) return c.json({ error: "no such boundary set" }, 404);
  return c.body(geojson, 200, { "Content-Type": "application/geo+json", "Cache-Control": "public, max-age=604800" });
});

// YouTube's player loader, served from here: fetched from youtube.com straight, it sets YouTube's cookies before
// anything is played. From here, with the player itself from youtube-nocookie.com, none are set until someone plays one.
let ytLoader: { at: number; js: string } | null = null;
app.get("/api/youtube/iframe_api", async (c) => {
  if (!ytLoader || Date.now() - ytLoader.at > 3_600_000) {
    const r = await fetch("https://www.youtube.com/iframe_api", { signal: AbortSignal.timeout(10_000) }).catch(() => null);
    const js = r?.ok ? await r.text() : "";
    if (js) ytLoader = { at: Date.now(), js };
    else if (!ytLoader) return c.text("// YouTube's player couldn't be loaded.", 502, { "Content-Type": "text/javascript" });
  }
  return c.body(ytLoader!.js, 200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "public, max-age=3600" });
});

// A figure a card shows from its page, fetched here so the reader's browser can box part of it (other sites don't let
// a page read their pictures' pixels). Only a picture the card's page has, never any address.
app.get("/api/canvases/:cid/cards/:id/figure", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const card = await store.findItem(c.req.param("id"));
  const src = c.req.query("src") ?? "";
  if (card?.kind !== "card" || !src || !(card.pageText ?? "").includes(`](${src})`)) return c.json({ error: "not a figure on that card" }, 404);
  try {
    const url = new URL(src, "https://saseo.app");
    if (url.origin === "https://saseo.app" && url.pathname.startsWith("/api/assets/")) return c.redirect(url.pathname);
    // Every hop checked: a redirect mustn't lead inside a private network.
    let at = url;
    let r: Response | undefined;
    for (let hop = 0; hop < 5; hop++) {
      await checkUrl(at);
      r = await fetch(at, { redirect: "manual", headers: { "User-Agent": "Saseo/1.0 (figure for a reader's box)" }, signal: AbortSignal.timeout(20_000) });
      const next = r.status >= 300 && r.status < 400 ? r.headers.get("location") : null;
      if (!next) break;
      at = new URL(next, at);
    }
    if (!r) throw new Error("no answer");
    const type = r.headers.get("content-type") ?? "";
    if (!r.ok || !type.startsWith("image/")) return c.json({ error: `the figure couldn't be fetched (${r.status})` }, 502);
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (bytes.length > 15_000_000) return c.json({ error: "the figure is too big" }, 413);
    return c.body(bytes, 200, { "Content-Type": type, "Cache-Control": "private, max-age=3600" });
  } catch (e) {
    return c.json({ error: `the figure couldn't be fetched: ${(e as Error).message}` }, 502);
  }
});

app.get("/api/assets/:name", async (c) => {
  const found = assetPath(c.req.param("name"));
  if (!found) return c.notFound();
  try {
    const bytes = await readFile(found.file);
    return c.body(bytes, 200, { "Content-Type": found.mime, "Cache-Control": "public, max-age=31536000, immutable" });
  } catch {
    return c.notFound();
  }
});

// Every open copy of a canvas hears what changes on it, as it happens (server-sent events).
app.get("/api/canvases/:cid/live", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const client = (c.req.query("client") ?? "").slice(0, 64) || newId();
  // Not buffered or compressed on the way (Apache, nginx): each event goes out as it's written.
  c.header("Cache-Control", "no-cache, no-transform");
  c.header("X-Accel-Buffering", "no");
  return streamSSE(c, async (stream) => {
    let open = true;
    const off = listenLive(store.id, { client, send: (event, data) => void stream.writeSSE({ event, data: JSON.stringify(data) }).catch(() => {}) });
    stream.onAbort(() => {
      open = false;
      off();
    });
    // A comment now and then keeps the connection from looking idle to anything in between.
    while (open) {
      await stream.write(": ping\n\n").catch(() => (open = false));
      await stream.sleep(20_000);
    }
    off();
  });
});

// Where someone's pointer is, passed on to the other open copies of the canvas, like Figma's: nothing is kept.
const pointerNames = new Map<string, { name: string; at: number }>();
/** Someone's pointer on a canvas, told to the others there; false if it isn't one. */
async function sharePointer(cid: string, client: string, user: User | null | undefined, b: { x?: unknown; y?: unknown; gone?: unknown }): Promise<boolean> {
  const who = user?.id ?? client;
  if (b.gone) {
    pointer(cid, client, { user: who, gone: true });
    return true;
  }
  if (typeof b.x !== "number" || typeof b.y !== "number" || !Number.isFinite(b.x) || !Number.isFinite(b.y)) return false;
  // The name the others know them by: as they joined, else their account's, looked up once a minute.
  const key = `${cid}/${who}`;
  let n = pointerNames.get(key);
  if (!n || Date.now() - n.at > 60_000) {
    const info = (await listCanvases()).find((x) => x.id === cid);
    const member = info?.members?.find((m) => m.id === who)?.name;
    const own = user ? nameOf(user.id) || (!isAnonymousUser(user.id) ? user.name : "") : "";
    n = { name: member || own || (info?.owner === who ? info?.ownerName : "") || "Someone", at: Date.now() };
    pointerNames.set(key, n);
    for (const [k, v] of pointerNames) if (Date.now() - v.at > 600_000) pointerNames.delete(k);
  }
  pointer(cid, client, { user: who, name: n.name, x: Math.round(b.x), y: Math.round(b.y) });
  return true;
}

app.post("/api/canvases/:cid/pointer", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const client = (c.req.query("client") ?? "").slice(0, 64);
  if (!client) return c.json({ error: "client is required" }, 400);
  const b = (await c.req.json().catch(() => ({}))) as { x?: unknown; y?: unknown; gone?: unknown };
  if (!(await sharePointer(store.id, client, c.get("user") as User | null | undefined, b))) return c.json({ error: "x and y are required numbers" }, 400);
  return c.json({ ok: true });
});

// One socket per open copy of a canvas, both ways: what happens there comes down it as it happens (changes, work in
// progress, who's here, their pointers, camera stills), and this copy's pointer goes up it. The stream above and the
// pointer's POST are for where a socket can't connect.
const { upgradeWebSocket, injectWebSocket } = createNodeWebSocket({ app });
app.get(
  "/api/canvases/:cid/socket",
  async (c, next) => {
    const store = await canvasFor(c);
    if (!store) return c.json({ error: "unknown canvas" }, 404);
    if (!(c.req.query("client") ?? "")) return c.json({ error: "client is required" }, 400);
    await next();
  },
  upgradeWebSocket((c) => {
    const cid = c.req.param("cid")!;
    const client = (c.req.query("client") ?? "").slice(0, 64);
    const user = c.get("user") as User | null | undefined;
    let off = () => {};
    let ping: ReturnType<typeof setInterval> | undefined;
    return {
      onOpen(_e, ws) {
        off = listenLive(cid, { client, send: (event, data) => ws.send(JSON.stringify({ event, data })) });
        // Now and then, so nothing in between takes it for idle.
        ping = setInterval(() => ws.send(JSON.stringify({ event: "ping" })), 25_000);
      },
      onMessage(e) {
        let m: { type?: string; x?: unknown; y?: unknown; gone?: unknown };
        try {
          m = JSON.parse(String(e.data));
        } catch {
          return;
        }
        if (m.type === "pointer") void sharePointer(cid, client, user, m);
      },
      onClose() {
        clearInterval(ping);
        off();
      },
    };
  }),
);

// A camera's newest still, shared about once a second while another copy of the canvas is open.
app.post("/api/canvases/:cid/camera/:id/frame", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const item = await store.findItem(c.req.param("id"));
  if (item?.kind !== "image" || !item.camera) return c.json({ error: "not a camera" }, 404);
  const jpeg = Buffer.from(await c.req.arrayBuffer());
  if (!jpeg.length || jpeg.length > 1_500_000 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return c.json({ error: "a JPEG under 1.5 MB" }, 400);
  putFrame(store.id, item.id, (c.req.query("client") ?? "").slice(0, 64), jpeg);
  return c.json({ ok: true });
});

app.get("/api/canvases/:cid/camera/:id/frame", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const f = latestFrame(store.id, c.req.param("id"), 60_000);
  if (!f) return c.json({ error: "no picture from this camera lately" }, 404);
  return c.body(new Uint8Array(f.jpeg), 200, { "content-type": "image/jpeg", "cache-control": "no-store" });
});

// A live camera on the canvas: a frame like a video's, showing whoever looks at it their own camera.
app.post("/api/canvases/:cid/camera", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const { x, y } = (await c.req.json()) as { x?: unknown; y?: unknown };
  if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return c.json({ error: "x and y are required numbers" }, 400);
  const item: ImageItem = { kind: "image", id: newId(), asset: "", name: "Camera", topic: "Camera", x: Math.round(x), y: Math.round(y), w: VIDEO_WIDTH, h: Math.round((VIDEO_WIDTH * 9) / 16), naturalW: 1280, naturalH: 720, camera: true };
  await store.add(item);
  return c.json({ image: item });
});

// A PDF dropped on the canvas: opened as an emailed one is, its reading beside it, where it was dropped.
app.post("/api/canvases/:cid/pdfs", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const body = await c.req.parseBody();
  const file = body.file;
  if (!(file instanceof File)) return c.json({ error: "file is required" }, 400);
  const x = Number(body.x), y = Number(body.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return c.json({ error: "x and y are required" }, 400);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (new TextDecoder().decode(bytes.subarray(0, 1024)).indexOf("%PDF") < 0) return c.json({ error: `${file.name || "That file"} isn't a PDF` }, 400);
  try {
    const opened = await openPdf({ url: file.name || "document.pdf" }, bytes);
    return c.json(await placePdf(store, opened, file.name || "document.pdf", { x: Math.round(x), y: Math.round(y) }));
  } catch (err) {
    return c.json({ error: (err as Error).message }, 502);
  }
});

app.post("/api/canvases/:cid/images", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const body = await c.req.parseBody();
  const file = body.file;
  if (!(file instanceof File)) return c.json({ error: "file is required" }, 400);
  const num = (k: string) => Number(body[k]);
  const asset = await saveAsset(Buffer.from(await file.arrayBuffer()), file.type);
  // A page added from arXiv says where it came from.
  let source: ImageItem["source"];
  try {
    const s = typeof body.source === "string" ? JSON.parse(body.source) : undefined;
    if (s?.kind === "arxiv" && parseArxivId(String(s.id))) {
      source = { kind: "arxiv", id: String(s.id), title: String(s.title ?? "").slice(0, 300), page: Number(s.page) || 1, url: `https://arxiv.org/abs/${s.id}` };
    }
  } catch {}
  const item: ImageItem = {
    kind: "image",
    id: newId(),
    asset,
    name: file.name || "image",
    x: num("x"),
    y: num("y"),
    w: num("w"),
    h: num("h"),
    naturalW: num("naturalW"),
    naturalH: num("naturalH"),
    ...(source ? { source } : {}),
  };
  if ([item.x, item.y, item.w, item.h, item.naturalW, item.naturalH].some((n) => !Number.isFinite(n))) {
    return c.json({ error: "x, y, w, h, naturalW and naturalH are required numbers" }, 400);
  }
  await store.add(item);
  return c.json(item);
});

// Turns an image a quarter turn (a photo taken sideways). Only how it's shown: the picture, its
// pixels and the boxes on it stay as they are, and are drawn turned with it.
app.post("/api/canvases/:cid/images/:id/rotate", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const img = await store.findItem(c.req.param("id"));
  if (img?.kind !== "image" || img.camera || img.video || img.doc || !img.asset) return c.json({ error: "only a picture can be turned" }, 400);
  const { turn } = (await c.req.json()) as { turn?: number };
  if (turn !== 1 && turn !== -1) return c.json({ error: "turn is 1 (clockwise) or -1" }, 400);
  await store.record({ type: "rotate", id: img.id, turn });
  return c.json({ ok: true });
});

app.post("/api/canvases/:cid/regions", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const body = (await c.req.json()) as {
    imageId: string;
    rect: Rect;
    card: { x: number; y: number };
    marked: string;
    crop: string;
    /** Words selected on a PDF page, exactly as the PDF has them. */
    text?: string;
    /** Look at the work in the box (what it's doing, what that's called) rather than explain it. */
    look?: boolean;
    /** The reader's own question about what's in the box, answered instead of an explanation. */
    ask?: string;
    /** A shape picked for the box (and its label): grown from the box's explanation once it's written. */
    shape?: string;
    said?: string;
    /** On a card showing a paper's figures: which figure, by its picture's address. */
    figure?: string;
  };
  const image = await store.findItem(body.imageId);
  // A picture, or a card holding a drawn diagram (the box's rect is then fractions of the diagram), or one of the
  // figures a card shows from its page.
  const diagram = image?.kind === "card" && image.object?.type === "diagram";
  const figure = image?.kind === "card" && typeof body.figure === "string" && body.figure && (image.pageText ?? "").includes(`](${body.figure})`) ? body.figure : undefined;
  if (image?.kind !== "image" && !diagram && !figure) return c.json({ error: "unknown image" }, 404);
  if (!body.marked?.startsWith("data:image/") || !body.crop?.startsWith("data:image/")) {
    return c.json({ error: "marked and crop must be image data URLs" }, 400);
  }
  const region: RegionItem = { kind: "region", id: newId(), imageId: image!.id, rect: body.rect, ...(figure ? { figure } : {}) };
  const text = typeof body.text === "string" ? body.text.replace(/\s+/g, " ").trim().slice(0, 2000) : "";
  const ask = typeof body.ask === "string" ? body.ask.trim().slice(0, 1000) : "";
  const look = !ask && body.look === true;
  const picked = !ask && !look ? EXTENSION_SHAPES.find((k) => k === body.shape) : undefined;
  const boxShape = picked ? { shape: picked, said: typeof body.said === "string" ? body.said.trim().slice(0, 80) : picked } : undefined;
  const card: CardItem = { kind: "card", id: newId(), parentId: region.id, x: body.card.x, y: body.card.y, w: CARD_WIDTH, stage: "reading", ...(text ? { selection: text } : {}), ...(look ? { look: true } : {}), ...(ask ? { boxQuestion: ask } : {}), ...(boxShape ? { boxShape } : {}) };
  await store.add(region);
  await store.add(card);
  const images = { marked: body.marked, crop: body.crop };
  if (ask || look) void (ask ? askAboutBox : lookAtWork)(store, card.id, images);
  // Words on a PDF page may be a reference: then the paper it cites, not an explanation.
  else
    void (async () => {
      const instead = image?.kind === "image" && text && !boxShape ? await citedPaperInstead(store, image, region, card).catch(() => false) : false;
      if (!instead) await explainRegion(store, card.id, images);
    })();
  return c.json({ region, card });
});

app.post("/api/canvases/:cid/descend", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const body = (await c.req.json()) as { parentId: string; selection: string; context?: string; piece?: string; x: number; y: number; mapAt?: { id?: unknown; node?: unknown } };
  const parent = await store.findItem(body.parentId);
  if (parent?.kind !== "card") return c.json({ error: "unknown card" }, 404);
  const selection = body.selection?.trim().slice(0, 300);
  if (!selection) return c.json({ error: "selection is required" }, 400);
  const context = typeof body.context === "string" ? body.context.trim().slice(0, 500) : undefined;
  // The words were picked right there, so where they are is known, not looked for later.
  const mark: CardMark = { ...(typeof body.piece === "string" && MARK_PIECE.test(body.piece) ? { piece: body.piece } : {}), text: selection };
  // Explained from a map's box: the box it lights.
  const mapAt = typeof body.mapAt?.id === "string" && typeof body.mapAt?.node === "string" ? { id: body.mapAt.id.slice(0, 20), node: body.mapAt.node.slice(0, 20) } : undefined;
  const card: CardItem = { kind: "card", id: newId(), parentId: parent.id, selection, context, mark, ...(mapAt ? { mapAt } : {}), x: body.x, y: body.y, w: CARD_WIDTH, stage: "reading", subject: selection };
  await store.add(card);
  void explainSelection(store, card.id);
  void noteEvidence(c.get("user").id, { kind: "asked", text: `"${selection}", reading about ${parent.subject ?? "a card"}`, canvas: store.id });
  return c.json({ card });
});

// Runs a failed card again in place. A card from a box needs the images re-sent, since
// only the box's position is stored, not the pixels sent to the model.
// The course map gathered so far: every sighting of a concept in a course.
app.get("/api/curriculum", async (c) => c.json({ sightings: await allSightings() }));

// ---- A call with the librarian ----

// Audio in, words out. The canvas's subjects prime the recogniser with its vocabulary.
app.post("/api/speech/listen", async (c) => {
  if (!SPEECH.stt) return c.json({ error: "speech isn't set up on this server" }, 404);
  const cid = c.req.query("cid");
  const store = cid ? await canvasStore(cid) : undefined;
  const hint = store
    ? (await store.getState()).items
        .flatMap((i) => (i.kind === "card" && !i.hidden ? [i.subject ?? "", ...(i.sem?.terms ?? [])] : []))
        .filter(Boolean)
        .join(", ")
    : "";
  try {
    return c.json({ text: await listen(await c.req.arrayBuffer(), hint) });
  } catch (err) {
    // Not answering at all (stopped, or its machine is down): said plainly, so the page can listen itself.
    const down = err instanceof TypeError || /fetch failed|ECONNREFUSED|EHOSTUNREACH|ENOTFOUND/i.test(String(err));
    return c.json(down ? { error: "The server's speech recognition isn't answering.", unavailable: true } : { error: String(err) }, down ? 503 : 502);
  }
});

// Words in, speech out.
app.post("/api/speech/say", async (c) => {
  if (!(await canSpeak())) return c.json({ error: "speech isn't set up on this server" }, 404);
  const { text } = (await c.req.json()) as { text?: string };
  if (!text?.trim()) return c.json({ error: "text is required" }, 400);
  try {
    return c.body(await say(text.trim().slice(0, 2000)), 200, { "Content-Type": "audio/wav" });
  } catch (err) {
    return c.json({ error: String(err) }, 502);
  }
});

// One turn of a call: what they said, what they're pointing at; the librarian answers and may act.
// What a video on the canvas says, as far as it's known: on a call, the page drops the video's own
// voice from what the microphone hears, as it does the librarian's.
// Find (/): everything on the canvas by kind, narrowed to what has the words, in titles, cards' own words, or
// their sources (PDFs, videos, linked pages), as asked.
app.get("/api/canvases/:cid/find", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const scopes = (c.req.query("in") ?? "titles,cards,media").split(",").filter((s): s is FindScope => s === "titles" || s === "cards" || s === "media");
  return c.json({ groups: await findOnCanvas((await store.getState()).items, c.req.query("q") ?? "", scopes) });
});

app.get("/api/canvases/:cid/videos/:id/transcript", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const v = (await store.getState()).items.find((i): i is ImageItem => i.id === c.req.param("id") && i.kind === "image" && Boolean(i.video));
  if (!v) return c.json({ error: "no such video" }, 404);
  const known = await knownTranscript(v.video!.videoId);
  // Still being heard (YouTube gave no captions): how far it's got, so the player can say so.
  const hearing = SPEECH.stt && (known.piece ? !known.done : !known.caps.length);
  return c.json({ caps: known.caps, ...(known.piece ? { piece: known.piece, upTo: known.upTo, done: known.done } : {}), ...(hearing ? { hearing: true } : {}) });
});

/** A call turn's tokens so far, by canvas and call, while it's being answered. */
const thinking = new Map<string, number>();
app.get("/api/canvases/:cid/call/tokens", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  return c.json({ tokens: thinking.get(`${store.id}/${c.req.query("call") ?? ""}`) ?? 0 });
});

app.post("/api/canvases/:cid/call", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const body = (await c.req.json()) as { text?: string; pointing?: Pointing; history?: Turn[]; context?: CallContext; call?: string };
  // Which call this is (the page makes one id per call): its turns are kept, and earlier calls can be read.
  const callId = typeof body.call === "string" && /^[\w-]{6,64}$/.test(body.call) ? body.call : "";
  const calls = await keptCalls(store.id);
  // A camera frame is a JPEG of a few hundred kilobytes; anything else is dropped.
  const cam = body.context?.camera;
  if (body.context && cam !== undefined && !(typeof cam === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(cam) && cam.length < 4_000_000)) delete body.context.camera;
  const text = body.text?.trim().slice(0, 2000);
  if (!text) return c.json({ error: "text is required" }, 400);
  // No camera on this device, but one on another open copy of the canvas (the phone held over the
  // paper): its newest still is what the librarian can look at.
  if (!body.context?.camera) {
    const f = latestFrame(store.id);
    if (f) body.context = { ...body.context, camera: `data:image/jpeg;base64,${f.jpeg.toString("base64")}` };
  }
  // A stray syllable or noise gets no answer at all (the call goes on listening).
  if (!substantive(text) && body.context?.picked === undefined) return c.json({ say: "" });
  // The tokens the turn has received so far, for the call's "Thinking…" (the page asks while it waits).
  const tkey = `${store.id}/${callId}`;
  thinking.set(tkey, 0);
  const turn = await metered((n) => thinking.set(tkey, n), () => callTurn(store, text, body.pointing ?? {}, Array.isArray(body.history) ? body.history.slice(-12) : [], {
    calls: { brief: earlierBrief(calls, callId), read: () => earlierCalls(calls, callId) },
    grow: async (card, ext) => {
      await store.edit(card.id, (now) => (now?.kind === "card" ? { ext: [...(now.ext ?? []), ext] } : null));
      void extendPiece(store, card.id, ext.id);
    },
    find: (near, kind, request, focus) => findFor(store, near, kind, request, focus),
    remove: async (ids) => {
      const hidden = await store.withDependents(ids);
      if (hidden.length) await store.record({ type: "hide", ids: hidden });
      return hidden;
    },
    note: (text, on) => addNote(store, { text, by: "librarian", via: "call", on, said: body.text }),
    collapse: async (ids, collapsed) => {
      const { items } = await store.getState();
      const shown = items.filter((i) => !i.hidden && (i.kind === "card" || i.kind === "image"));
      const valid = ids === "all" ? shown.filter((i) => i.kind === "card").map((i) => i.id) : ids.filter((id) => shown.some((i) => i.id === id));
      // A folded card hides what hangs below it: to be seen again, a card's folded ancestors open too.
      const opened = new Set(valid);
      if (!collapsed)
        for (const id of valid) {
          let up = items.find((i) => i.id === id);
          for (let n = 0; up && n < 100; n++) {
            const parent: Item | undefined = items.find((i) => i.id === (up!.kind === "card" ? up!.parentId : up!.kind === "region" ? up!.imageId : ""));
            if ((parent?.kind === "card" || parent?.kind === "image") && parent.collapsed) opened.add(parent.id);
            up = parent;
          }
        }
      if (opened.size) await store.record({ type: "collapse", ids: [...opened], collapsed });
      return valid.length;
    },
    relate: (a, b) => relate(store, a, b),
    map: async (sourceId) => {
      const r = await startMap(store, sourceId);
      return "error" in r ? null : { id: r.outline.id, what: `mapped "${r.outline.title}"` };
    },
    transcript: (videoId) => knownTranscript(videoId),
    pdfText: async (pdfId) => {
      const pdf = (await store.getState()).items.find((i): i is ImageItem => i.kind === "image" && i.id === pdfId && Boolean(i.doc) && !i.hidden);
      return pdf ? readPdf(pdf.doc!) : null;
    },
    search: (query) => webSearch(query),
    read: async (pdfId) => {
      const { items } = await store.getState();
      const shown = items.filter((i) => !i.hidden);
      const pdf = shown.find((i): i is ImageItem => i.kind === "image" && i.id === pdfId && Boolean(i.doc));
      if (!pdf) return null;
      // Its reading, if it's on the canvas, is read again; otherwise one is made beside it.
      const reading = shown.find((i): i is CardItem => i.kind === "card" && i.origin?.kind === "page" && i.origin.doc === pdf.id);
      if (reading) {
        void readSource(store, reading.id, true);
        return { id: reading.id, what: `reading "${pdf.doc!.title}" again` };
      }
      void readingsForPdfs(store, pdf.id);
      return { id: pdf.id, what: `a card reading "${pdf.doc!.title}"` };
    },
    open: async (input, near) => {
      // Beside what they're pointing at, else to the right of everything, level with the top.
      const { items } = await store.getState();
      const shown = items.filter((i) => !i.hidden && i.kind !== "region") as (CardItem | ImageItem | NoteItem)[];
      const cards = shown.filter((i): i is CardItem => i.kind === "card");
      const at = near
        ? besideOf(items, near, (x) => likelyHeight(x, x.kind === "card" && x.sem ? 900 : 300))
        : { x: shown.length ? Math.max(...shown.map((i) => i.x + i.w)) + 120 : 0, y: shown.length ? Math.min(...shown.map((i) => i.y)) : 0 };
      const r = await addSource(store, input, at);
      const id = (r.image?.doc ? r.image.id : (r.card?.id ?? r.image?.id)) ?? "";
      const what = r.image?.doc ? `the PDF "${r.image.doc.title}"` : r.image?.video ? `the video "${r.image.video.title}"` : r.card?.origin?.kind === "page" ? `the page ${input}` : `a card on "${input.slice(0, 80)}"`;
      return { id, what };
    },
    descend: async (card, phrase) => {
      const at = besideOf((await store.getState()).items, card, (x) => likelyHeight(x, x.kind === "card" && x.sem ? 900 : 300));
      const mark = locate(card, phrase);
      const child: CardItem = { kind: "card", id: newId(), parentId: card.id, selection: phrase, ...(mark ? { mark } : {}), ...at, w: CARD_WIDTH, stage: "reading", subject: phrase };
      await store.add(child);
      void explainSelection(store, child.id);
      return child;
    },
  }, body.context ?? {})).catch((err) => {
    // Said briefly: the details go to the log, not out loud.
    console.warn("call turn failed:", err);
    return { say: "Sorry, I lost that one. Could you say it again?", did: undefined };
  });
  thinking.delete(tkey);
  if (callId && !("ignored" in turn && turn.ignored)) await keepTurn(store.id, callId, text, turn.say).catch((e) => console.warn("call not kept:", e));
  return c.json(turn);
});

// A followed Google Doc: has it changed? (The page asks every minute or so while the canvas is open.)
app.post("/api/canvases/:cid/cards/:id/gdoc/check", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  return c.json({ changed: await checkGdoc(store, c.req.param("id")) });
});

// What Saseo would write into the doc for what was asked: shown first, written only when they say so.
app.post("/api/canvases/:cid/cards/:id/gdoc/draft", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const card = await store.findItem(c.req.param("id"));
  if (card?.kind !== "card" || !card.gdoc) return c.json({ error: "not a Google Doc card" }, 404);
  const { ask } = (await c.req.json()) as { ask?: unknown };
  if (typeof ask !== "string" || !ask.trim()) return c.json({ error: "ask: what to add" }, 400);
  try {
    return c.json(await draftGdoc(store, card.id, ask.trim().slice(0, 2000)));
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : String(err) }, 502);
  }
});

app.post("/api/canvases/:cid/cards/:id/gdoc/write", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const { after, text } = (await c.req.json()) as { after?: unknown; text?: unknown };
  if (typeof text !== "string" || !text.trim()) return c.json({ error: "text: what to write" }, 400);
  try {
    await writeToGdoc(store, c.req.param("id"), typeof after === "string" ? after : "", text.slice(0, 20000));
    return c.json({ ok: true });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : String(err) }, err instanceof GdocError ? 409 : 502);
  }
});

// Restructures the whole of a linked page section by section, for page cards read before that existed.
app.post("/api/canvases/:cid/cards/:id/sections", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const card = await store.findItem(c.req.param("id"));
  if (card?.kind !== "card" || card.origin?.kind !== "page" || !card.pageText) return c.json({ error: "not a read page" }, 409);
  if (!card.sections?.some((s) => s.status === "working")) void shapeSections(store, card.id);
  return c.json({ ok: true });
});

/** The entries of a PDF's reference list some selected words are in; else the words themselves are the entry. */
async function referenceEntries(store: CanvasStore, img: ImageItem, text: string): Promise<{ n?: number; entry: string }[]> {
  const doc = img.doc ? img : img.pdf?.doc ? await store.findItem(img.pdf.doc) : undefined;
  const refs = doc?.kind === "image" && doc.doc ? await pdfReferences(doc.doc.file).catch(() => ({}) as Record<number, string>) : ({} as Record<number, string>);
  const found = referencesSelected(text, refs).slice(0, 5);
  return found.length ? found.map((n) => ({ n, entry: refs[n] })) : [{ entry: text.replace(/\s+/g, " ") }];
}

/**
 * Words boxed on a PDF page that are a reference: what the reader wants is the paper it cites, not an
 * explanation of the citation. It's found and put on the canvas where the card was, a line from the
 * box to it; the card goes. False if they aren't a reference (explained as ever). Not found, the card
 * says so.
 */
async function citedPaperInstead(store: CanvasStore, img: ImageItem, region: RegionItem, card: CardItem): Promise<boolean> {
  if (!card.selection || !(img.pdf || img.doc)) return false;
  if (!(await isReference({ selected: card.selection, page: img.pdf?.page, pages: img.doc?.pages }))) return false;
  const [first] = await referenceEntries(store, img, card.selection);
  // Already on the canvas: a line from the box to it, and nothing fetched.
  const here = await alreadyHere(first.entry, await papersOn(store, img.pdf?.doc ?? img.id)).catch(() => undefined);
  if (here) {
    const it = await store.findItem(here.id);
    if (it && !("foundBy" in it && it.foundBy)) await store.update(here.id, { foundBy: region.id });
    await store.record({ type: "hide", ids: [card.id] });
    return true;
  }
  const found = await findReference(first.entry).catch(() => ({}) as FoundRef);
  if (!found.href) {
    await store.update(card.id, { stage: "failed", subject: card.selection.slice(0, 120), error: "That's a reference, but the paper it cites couldn't be found on arXiv, Crossref or the web." });
    return true;
  }
  try {
    const r = await addSource(store, found.href, { x: card.x, y: card.y });
    const made = r.image ?? r.card;
    if (made) await store.update(made.id, { foundBy: region.id });
    await store.record({ type: "hide", ids: [card.id] });
  } catch (err) {
    await store.update(card.id, { stage: "failed", subject: found.title ?? card.selection.slice(0, 120), error: `That's a reference to “${found.title ?? "a paper"}”, but it couldn't be fetched: ${(err as Error).message}` });
  }
  return true;
}

// Words selected in a PDF: are they a reference, a work it cites? The decision model says (else the
// language model); if so, the entries of the PDF's reference list they're in, each with the way to it.
// Someone engaging with a reference wants the work it points to, not an explanation of the citation.
app.post("/api/canvases/:cid/docs/:id/selected", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const img = await store.findItem(c.req.param("id"));
  if (img?.kind !== "image") return c.json({ error: "not a PDF" }, 404);
  const body = (await c.req.json().catch(() => ({}))) as { text?: unknown; page?: unknown; around?: unknown };
  const text = typeof body.text === "string" ? body.text.trim().slice(0, 1500) : "";
  if (text.length < 4) return c.json({ reference: false, entries: [] });
  const around = typeof body.around === "string" ? body.around.slice(0, 3000) : "";
  const yes = await isReference({ selected: text, page: Number(body.page) || img.pdf?.page || undefined, pages: img.doc?.pages, ...(around ? { around } : {}) });
  if (!yes) return c.json({ reference: false, entries: [] });
  const entries = await referenceEntries(store, img, text);
  return c.json({ reference: true, entries: entries.map((e) => ({ ...e, href: referenceHref(e.entry) })) });
});

/** The papers on a canvas (read pages and PDFs), but `besides`: the one the reference is in. */
async function papersOn(store: CanvasStore, besides?: string): Promise<Held[]> {
  const out: Held[] = [];
  for (const i of (await store.getState()).items) {
    if (i.hidden || i.id === besides || (i.kind === "image" && i.pdf?.doc && i.pdf.doc === besides)) continue;
    if (i.kind === "card" && i.origin?.kind === "page" && i.origin.url) out.push({ id: i.id, title: i.origin.title ?? i.subject ?? "", url: i.origin.url });
    else if (i.kind === "image" && i.doc && i.id !== besides) out.push({ id: i.id, title: i.doc.title || i.name, url: i.doc.url });
  }
  return out;
}

// On a canvas: a paper already on it is gone to, not fetched again; else the work is found as below.
app.post("/api/canvases/:cid/references/find", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const body = (await c.req.json().catch(() => ({}))) as { entry?: unknown; from?: unknown };
  const entry = typeof body.entry === "string" ? body.entry.replace(/\s+/g, " ").trim().slice(0, 800) : "";
  if (entry.length < 10) return c.json({ error: "entry is required" }, 400);
  try {
    // The paper the reference is in is never the one it cites; and if the canvas can't be checked, it's found as ever.
    const here = await alreadyHere(entry, await papersOn(store, typeof body.from === "string" ? body.from : undefined)).catch(() => undefined);
    if (here) return c.json({ onCanvas: here.id, title: here.title, href: here.url });
    return c.json(await findReference(entry));
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : String(err) }, 502);
  }
});

// The work a reference points to, found when its entry has no link of its own (findref.ts).
app.post("/api/references/find", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { entry?: unknown };
  const entry = typeof body.entry === "string" ? body.entry.replace(/\s+/g, " ").trim().slice(0, 800) : "";
  if (entry.length < 10) return c.json({ error: "entry is required" }, 400);
  try {
    return c.json(await findReference(entry));
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : String(err) }, 502);
  }
});

// For each of a PDF's references, the reader's other papers (on any canvas they can open) that cite it too.
app.get("/api/canvases/:cid/docs/:id/references/also", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const img = await store.findItem(c.req.param("id"));
  if (img?.kind !== "image" || !img.doc) return c.json({ error: "not a PDF" }, 404);
  try {
    const refs = await pdfReferences(img.doc.file);
    const mine = (await listCanvases()).filter((info) => canOpen(info, c.get("user")));
    return c.json({ also: await alsoCited(mine, img.doc.file, refs) });
  } catch (err) {
    return c.json({ also: {}, error: err instanceof Error ? err.message : String(err) });
  }
});

// A reference's parts, read by the model where the patterns couldn't tell them apart (refparts.ts).
app.post("/api/references/parts", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { entry?: unknown };
  const entry = typeof body.entry === "string" ? body.entry.replace(/\s+/g, " ").trim().slice(0, 1500) : "";
  if (entry.length < 10) return c.json({ error: "entry is required" }, 400);
  try {
    return c.json({ parts: await referenceParts(entry) });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : String(err) }, 502);
  }
});

// A read PDF's reference list, so its "[74]" can say what 74 is (kept apart from the reading itself).
app.get("/api/canvases/:cid/docs/:id/references", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const img = await store.findItem(c.req.param("id"));
  if (img?.kind !== "image" || !img.doc) return c.json({ error: "not a PDF" }, 404);
  try {
    return c.json({ references: await pdfReferences(img.doc.file) });
  } catch (err) {
    return c.json({ references: {}, error: err instanceof Error ? err.message : String(err) });
  }
});

// Names the theorems, lemmas and the like in a read page's outline that have no name yet.
// The pages a card found, checked in the background once; what surely doesn't work is struck through.
app.post("/api/canvases/:cid/cards/:id/sources/check", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const card = await store.findItem(c.req.param("id"));
  if (card?.kind !== "card" || !card.sources?.length) return c.json({ error: "no pages found" }, 409);
  await checkSources(store, card.id);
  return c.json({ ok: true });
});

app.post("/api/canvases/:cid/cards/:id/names", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const card = await store.findItem(c.req.param("id"));
  if (card?.kind !== "card" || !card.sections?.length) return c.json({ error: "no sections" }, 409);
  void nameStatements(store, card.id).catch(() => {});
  return c.json({ ok: true });
});

// Grows a shape from one piece of a card's diagram: one the reader picked, or the one their words call for.
app.post("/api/canvases/:cid/cards/:id/extend", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const card = await store.findItem(c.req.param("id"));
  // A map is a card, with the same rules: its boxes grow like a card's pieces.
  if (!((card?.kind === "card" && card.sem) || (card?.kind === "outline" && card.spelled))) return c.json({ error: "not a card with a diagram" }, 409);
  const body = (await c.req.json()) as { at?: string; shape?: string; ask?: string; said?: string; focus?: string };
  const at = typeof body.at === "string" ? body.at.slice(0, 80) : "";
  const said = typeof body.said === "string" ? body.said.trim().slice(0, 80) : "";
  const ask = typeof body.ask === "string" ? body.ask.trim().slice(0, 500) : "";
  const shape = EXTENSION_SHAPES.find((s) => s === body.shape) ?? (ask ? "aside" : undefined);
  if (!at || !shape) return c.json({ error: "a piece and a shape (or a question) are required" }, 400);
  const ext: Extension = {
    id: newId(),
    at,
    shape,
    ...(ask ? { ask } : said ? { said } : {}),
    ...(typeof body.focus === "string" && body.focus.trim() ? { focus: body.focus.trim().slice(0, 200) } : {}),
    status: "working",
  };
  await store.edit(card.id, (now) => (now?.kind === "card" || now?.kind === "outline" ? { ext: [...(now.ext ?? []), ext] } : null));
  void extendPiece(store, card.id, ext.id);
  return c.json({ ext });
});

// Takes a grown shape away, with everything grown from its pieces.
// A cross-check's fix taken: added beside its piece as something grown from it (the piece stays as it was). Or set aside.
app.post("/api/canvases/:cid/cards/:id/checks/:checkId", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const { action } = (await c.req.json().catch(() => ({}))) as { action?: string };
  if (action !== "add" && action !== "dismiss") return c.json({ error: "add or dismiss" }, 400);
  const checkId = c.req.param("checkId");
  let added: Extension | undefined;
  await store.edit(c.req.param("id"), (now) => {
    if (!(now?.kind === "card" || now?.kind === "outline")) return null;
    const check = now.checks?.find((k) => k.id === checkId && k.status === "open");
    if (!check) return null;
    const checks = now.checks!.map((k) => (k.id === checkId ? { ...k, status: action === "add" ? ("added" as const) : ("dismissed" as const) } : k));
    if (action === "dismiss") return { checks };
    added = { id: newId(), at: check.at, shape: "aside", label: "Cross-check", items: check.fix, status: "done" };
    return { checks, ext: [...(now.ext ?? []), added] };
  });
  return c.json({ ok: true, ext: added });
});

// Checks a card's or map's pieces now (all of them, a pass at a time), rather than waiting for the canvas to go quiet.
app.post("/api/canvases/:cid/cards/:id/checks", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  void crossCheck(store, c.req.param("id")).catch((e) => console.warn("cross-check", e));
  return c.json({ ok: true });
});

app.post("/api/canvases/:cid/cards/:id/extend/:extId/remove", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const card = await store.findItem(c.req.param("id"));
  if (card?.kind !== "card" && card?.kind !== "outline") return c.json({ error: "unknown card" }, 404);
  const gone = new Set([c.req.param("extId")]);
  let taken: Extension[] = [];
  await store.edit(card.id, (now) => {
    if (now?.kind !== "card" && now?.kind !== "outline") return null;
    for (let grew = true; grew; ) {
      grew = false;
      for (const e of now.ext ?? []) {
        const from = /^x([^.]+)\./.exec(e.at)?.[1];
        if (from && gone.has(from) && !gone.has(e.id)) {
          gone.add(e.id);
          grew = true;
        }
      }
    }
    taken = (now.ext ?? []).filter((e) => gone.has(e.id));
    return { ext: (now.ext ?? []).filter((e) => !gone.has(e.id)) };
  });
  // A card found for one of them (its videos) goes with it.
  const made = await store.withDependents(taken.flatMap((e) => (e.made ? [e.made] : [])));
  if (made.length) await store.record({ type: "hide", ids: made });
  return c.json({ removed: [...gone], taken });
});

// Goals: the learner adds one of their own, or changes one (reword, finish, clear, reopen, move,
// or give it a card). Rewording keeps what it was; a whole goal sent back (undo) is put as it was.
app.post("/api/canvases/:cid/goals", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const body = (await c.req.json()) as { text?: string; parentId?: string; pick?: boolean };
  const text = String(body.text ?? "").trim().slice(0, 200);
  if (!text) return c.json({ error: "text is required" }, 400);
  const goals = (await store.getState()).goals ?? [];
  const parentId = goals.find((g) => g.id === body.parentId)?.id;
  const goal: Goal = { id: newId(), text, ...(parentId ? { parentId } : {}), kind: parentId ? "subgoal" : "goal", status: "open", cards: [], by: "you", at: new Date().toISOString() };
  await saveGoal(store, goal);
  void noteEvidence(c.get("user").id, { kind: "goal", text, canvas: store.id });
  // A goal they just wrote is the one they mean to look through.
  if (body.pick !== false) await store.record({ type: "lens", goal: goal.id });
  // What matters on the canvas is judged again for the goal they've just set, in the background.
  void emphasizeCanvas(store);
  return c.json({ goal });
});

// The goal the reader looks through: everything written next is written for it (null: none).
app.put("/api/canvases/:cid/lens", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const body = (await c.req.json()) as { goal?: string | null };
  const goals = (await store.getState()).goals ?? [];
  const goal = body.goal ? goals.find((g) => g.id === body.goal)?.id : null;
  if (body.goal && !goal) return c.json({ error: "unknown goal" }, 404);
  await store.record({ type: "lens", goal: goal ?? null });
  return c.json({ lens: goal ?? null });
});

app.patch("/api/canvases/:cid/goals/:gid", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const goals = (await store.getState()).goals ?? [];
  const goal = goals.find((g) => g.id === c.req.param("gid"));
  if (!goal) return c.json({ error: "unknown goal" }, 404);
  const body = (await c.req.json()) as Partial<Goal> & { restore?: Goal; addCard?: string; removeCard?: string };
  if (body.restore?.id === goal.id) {
    await saveGoal(store, body.restore);
    void emphasizeCanvas(store);
    return c.json({ goal: body.restore });
  }
  const next: Goal = { ...goal };
  const text = typeof body.text === "string" ? body.text.trim().slice(0, 200) : "";
  if (text && text !== goal.text) {
    next.was = [...(goal.was ?? []), goal.text];
    next.text = text;
    next.by = "you";
  }
  if (body.status === "open" || body.status === "done" || body.status === "dropped") next.status = body.status;
  if (body.kind === "goal" || body.kind === "subgoal" || body.kind === "detour") next.kind = body.kind;
  if ("parentId" in body) {
    // Never under itself or one of its own.
    const below = (id: string | undefined): boolean => !!id && (id === goal.id || below(goals.find((g) => g.id === id)?.parentId));
    if (!body.parentId) delete next.parentId;
    else if (!below(body.parentId) && goals.some((g) => g.id === body.parentId)) next.parentId = body.parentId;
    if (!next.parentId) next.kind = "goal";
    else if (next.kind === "goal") next.kind = "subgoal";
  }
  if (body.addCard) {
    // A card works toward one goal: it moves here from wherever it was.
    for (const g of goals) if (g.id !== goal.id && g.cards.includes(body.addCard)) await saveGoal(store, { ...g, cards: g.cards.filter((x) => x !== body.addCard) });
    if (!next.cards.includes(body.addCard)) next.cards = [...next.cards, body.addCard];
  }
  if (body.removeCard) next.cards = next.cards.filter((x) => x !== body.removeCard);
  await saveGoal(store, next);
  // Their goals changed (worded, finished, cleared, reopened): what matters is judged again. Unchanged, nothing's done.
  void emphasizeCanvas(store);
  return c.json({ goal: next });
});

// Brings back one of a card's earlier versions; what it holds now goes into its history in its place, so nothing is lost.
app.post("/api/canvases/:cid/cards/:id/versions/:n/back", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const card = await store.findItem(c.req.param("id"));
  const n = Number(c.req.param("n"));
  const was = card?.kind === "card" ? card.versions?.[n] : undefined;
  if (card?.kind !== "card" || !was?.sem) return c.json({ error: "no such version" }, 404);
  if (card.stage !== "done" && card.stage !== "failed") return c.json({ error: "it's being written" }, 409);
  const now = card.sem ? [{ at: new Date().toISOString(), asked: "Brought back an earlier version", sem: card.sem, sources: card.sources ?? [], ext: card.ext, levels: card.levels, subject: card.subject, form: card.form ?? ("auto" as const) }] : [];
  const versions = [...card.versions!.filter((_, i) => i !== n), ...now];
  await store.update(card.id, { ...(was.form ? { form: was.form === "auto" ? undefined : was.form } : {}), sem: was.sem, sources: was.sources ?? [], ext: was.ext ?? [], levels: was.levels, subject: was.subject ?? card.subject, versions, changes: undefined, rewriteAs: undefined, rewriteSaid: undefined, rewriteAsks: undefined, semWas: undefined, levelsWas: undefined, stage: "done", error: "" });
  return c.json({ ok: true });
});

// Brings back what an object card held before a message asked for something else (and swaps, so it can go again).
app.post("/api/canvases/:cid/cards/:id/object/back", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const card = await store.findItem(c.req.param("id"));
  if (card?.kind !== "card" || !card.replaced) return c.json({ error: "nothing to bring back" }, 409);
  const now = card.object ? { object: card.object, request: card.request, subject: card.subject } : undefined;
  await store.update(card.id, { object: card.replaced.object, request: card.replaced.request, subject: card.replaced.subject, stage: "done", replaced: now });
  return c.json({ ok: true });
});

// A playground's picture failed in a reader's browser: its script is rewritten from the error, up to
// PLAY_REPAIRS times, each rewrite told what the earlier ones got wrong.
// Answers at once; the fixed picture arrives like any other change to the canvas.
const repairing = new Set<string>();
app.post("/api/canvases/:cid/cards/:id/playground/repair", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const card = await store.findItem(c.req.param("id"));
  if (card?.kind !== "card" || card.object?.type !== "playground") return c.json({ error: "not a playground" }, 404);
  const body = (await c.req.json()) as { view?: string; error?: string; knobs?: Record<string, unknown> };
  const view = card.object.views.find((v) => v.id === body.view);
  const error = typeof body.error === "string" ? body.error.trim().slice(0, 500) : "";
  if (!view || !error) return c.json({ error: "which picture, and what went wrong" }, 400);
  const key = `${store.id}:${card.id}:${view.id}`;
  if (repairsOf(view) >= PLAY_REPAIRS || repairing.has(key)) return c.json({ ok: true, already: true });
  repairing.add(key);
  void (async () => {
    try {
      const script = await repairView(card.object as Extract<typeof card.object, { type: "playground" }>, view.id, error, body.knobs && typeof body.knobs === "object" ? body.knobs : {}, view.errors ?? []);
      // The card as it is when written, in one step: two pictures repaired at once would otherwise
      // each write back the other's view as it was, losing its count. A failed repair is marked too,
      // so it isn't asked again; counted even when no usable rewrite came back, so it can't be asked forever.
      await store.edit(card.id, (now) => {
        if (now?.kind !== "card" || now.object?.type !== "playground") return null;
        const views = now.object.views.map((v) =>
          v.id === view.id && v.script === view.script ? { ...v, ...(script ? { script } : {}), repairs: repairsOf(v) + 1, errors: [...(v.errors ?? []), error].slice(-PLAY_REPAIRS) } : v,
        );
        return { object: { ...now.object, views } };
      });
    } catch (err) {
      console.error("repairing a playground picture:", err);
    } finally {
      repairing.delete(key);
    }
  })();
  return c.json({ ok: true });
});

// Puts grown shapes back as they were (undoing their removal); any still being grown carry on.
app.post("/api/canvases/:cid/cards/:id/extend/restore", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const card = await store.findItem(c.req.param("id"));
  if (card?.kind !== "card" && card?.kind !== "outline") return c.json({ error: "unknown card" }, 404);
  const body = (await c.req.json()) as { ext?: Extension[] };
  const back = (Array.isArray(body.ext) ? body.ext : []).filter((e) => e && typeof e.id === "string" && typeof e.at === "string");
  let added: Extension[] = [];
  await store.edit(card.id, (now) => {
    if (now?.kind !== "card" && now?.kind !== "outline") return null;
    const have = new Set((now.ext ?? []).map((e) => e.id));
    added = back.filter((e) => !have.has(e.id));
    return { ext: [...(now.ext ?? []), ...added] };
  });
  for (const e of added) if (e.status === "working") void extendPiece(store, card.id, e.id);
  const made = added.flatMap((e) => (e.made ? [e.made] : []));
  if (made.length) await store.record({ type: "show", ids: made });
  return c.json({ ok: true });
});

// Looks up where a finished card's subject is taught, for cards written before the course map.
app.post("/api/canvases/:cid/cards/:id/courses", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const card = await store.findItem(c.req.param("id"));
  if (card?.kind !== "card" || card.stage !== "done" || !card.sem) return c.json({ error: "not a finished card" }, 409);
  const subject = card.subject ?? card.origin?.title ?? "";
  const page = card.origin?.kind === "page" ? [{ n: 1, url: card.origin.url, title: card.origin.title, snippet: (card.pageText ?? "").slice(0, 600), searcher: "page" }] : [];
  if (subject) void mapCourses(store, card.id, subject, [...(card.sources ?? []), ...page]);
  else await store.update(card.id, { taught: [] });
  return c.json({ ok: true });
});

// Finds where on its page each piece of a finished card points, for cards written before that existed.
app.post("/api/canvases/:cid/cards/:id/look", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const card = await store.findItem(c.req.param("id"));
  if (card?.kind !== "card" || card.stage !== "done" || !card.sem) return c.json({ error: "not a finished card" }, 409);
  if (card.looking !== "working") void pointAt(store, card.id);
  return c.json({ ok: true });
});

// Your edits to a notebook: its cells, as they are now.
app.put("/api/canvases/:cid/cards/:id/notebook", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const { cells } = (await c.req.json()) as { cells?: NotebookCell[] };
  if (!Array.isArray(cells)) return c.json({ error: "cells is required" }, 400);
  const clean = cells
    .filter((x) => x && typeof x.source === "string" && typeof x.id === "string")
    .slice(0, 500)
    .map((x) => ({ id: x.id.slice(0, 40), kind: x.kind === "markdown" ? ("markdown" as const) : ("code" as const), source: x.source.slice(0, 100_000) }));
  const done = await store.edit(c.req.param("id"), (now) =>
    now?.kind === "card" && now.object?.type === "notebook" ? { object: { ...now.object, cells: clean } } : null,
  );
  return c.json({ ok: true, done });
});

// Runs a notebook cell on the server (languages the browser can't run), in the notebook's own
// session, so what earlier cells defined is still there.
app.post("/api/canvases/:cid/cards/:id/run", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const { code, language, restart } = (await c.req.json()) as { code?: string; language?: string; restart?: boolean };
  const lang = languageOf(language);
  if (!lang) return c.json({ error: "Only Python and Julia run here" }, 400);
  const card = await store.findItem(c.req.param("id"));
  if (card?.kind !== "card" || card.object?.type !== "notebook") return c.json({ error: "not a notebook" }, 409);
  const key = `${c.req.param("cid")}/${card.id}`;
  if (restart) {
    restartSession(key, lang);
    return c.json({ ok: true });
  }
  if (typeof code !== "string") return c.json({ error: "code is required" }, 400);
  return c.json(await runInSession(key, lang, code.slice(0, 100_000)));
});

app.post("/api/canvases/:cid/cards/:id/retry", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const card = await store.findItem(c.req.param("id"));
  if (card?.kind !== "card") return c.json({ error: "unknown card" }, 404);
  // A linked page can be read again at any time (it may have changed); anything else only after failing.
  const reread = card.origin?.kind === "page" && card.stage === "done";
  if (card.stage !== "failed" && !reread) return c.json({ error: "only a failed card can be retried" }, 409);
  // The page retries a box on a slide by itself too (`auto`): that keeps the count of tries.
  const body = (await c.req.json().catch(() => ({}))) as { marked?: string; crop?: string; auto?: boolean };
  if (await restartCard(store, card.id, !body.auto)) return c.json({ ok: true });
  // A box on a slide: its crop comes from the page.
  if (!body.marked?.startsWith("data:image/") || !body.crop?.startsWith("data:image/")) {
    return c.json({ error: "marked and crop must be image data URLs" }, 400);
  }
  await store.update(card.id, { stage: "reading", error: "", retryAt: "", ...(body.auto ? {} : { retries: 0 }) });
  void (card.boxQuestion ? askAboutBox : card.look ? lookAtWork : explainRegion)(store, card.id, { marked: body.marked, crop: body.crop });
  return c.json({ ok: true });
});

// The reader asks for a card to be made again from scratch (after saying yes to losing what it holds): read, explained or
// made anew, and what grew from its old pieces goes with them.
app.post("/api/canvases/:cid/cards/:id/redo", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const card = await store.findItem(c.req.param("id"));
  if (card?.kind !== "card") return c.json({ error: "unknown card" }, 404);
  if (card.stage !== "done" && card.stage !== "failed") return c.json({ error: "it's still being written" }, 409);
  const body = (await c.req.json().catch(() => ({}))) as { marked?: string; crop?: string; how?: unknown; said?: unknown; asks?: unknown[]; thinking?: unknown };
  // How hard it thinks for this rewrite, when they chose it in the rewrite box: all the work it starts thinks that hard.
  const thinking = thinkingOf(body.thinking);
  const who = actor.getStore();
  // What it thinks at now, shown by its Redo.
  await store.update(card.id, { thinking: thinking ?? (await userThinking(who?.id)) });
  return thinking && who ? actor.run({ ...who, thinking }, () => redo(c, store, card, body)) : redo(c, store, card, body);
});

async function redo(c: Context, store: CanvasStore, card: CardItem, body: { marked?: string; crop?: string; how?: unknown; said?: unknown; asks?: unknown[] }) {
  // How the reader would rewrite it ("less jargon, more succinct"): kept on the card, said to the model when it's written.
  const how = typeof body.how === "string" ? body.how.trim().slice(0, 500) : "";
  // What it read as before, kept so the rewrite box can show whether it moved the way they asked.
  const said = typeof body.said === "string" ? body.said.trim().slice(0, 500) : how;
  const asks = Array.isArray(body.asks) ? body.asks.filter((a): a is string => typeof a === "string" && !!a.trim()).map((a) => a.trim().slice(0, 200)).slice(0, 8) : [];
  // What it held is kept in its history, with what grew from it, so it can be brought back.
  const versions = card.sem ? [...(card.versions ?? []), { at: new Date().toISOString(), asked: said || "Redo", sem: card.sem, sources: card.sources ?? [], ext: card.ext, levels: card.levels, subject: card.subject }] : card.versions;
  await store.update(card.id, { ext: [], versions, rewriteAs: how, rewriteSaid: said, rewriteAsks: asks, semWas: card.sem, changes: undefined, levelsWas: card.levels, levels: undefined });
  if (await restartCard(store, card.id, true)) return c.json({ ok: true });
  if (!body.marked?.startsWith("data:image/") || !body.crop?.startsWith("data:image/")) return c.json({ error: "marked and crop must be image data URLs" }, 400);
  await store.update(card.id, { stage: "reading", error: "", retryAt: "", retries: 0 });
  void (card.boxQuestion ? askAboutBox : card.look ? lookAtWork : explainRegion)(store, card.id, { marked: body.marked, crop: body.crop });
  return c.json({ ok: true });
}

// The reader switches a card between its two forms (one idea, a kind of thing), or asks for a brief answer in depth:
// explained again as they chose.
// A box on a picture needs its crop from the page, as a retry does.
app.post("/api/canvases/:cid/cards/:id/form", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const card = await store.findItem(c.req.param("id"));
  if (card?.kind !== "card" || !card.sem || card.origin || card.objectKind || card.relates || card.outside) return c.json({ error: "only an explanation can be switched" }, 404);
  if (card.stage !== "done" && card.stage !== "failed") return c.json({ error: "it's still being written" }, 409);
  const body = (await c.req.json().catch(() => ({}))) as { form?: unknown; marked?: string; crop?: string };
  if (body.form !== "idea" && body.form !== "kind" && body.form !== "depth") return c.json({ error: "form is idea, kind or depth" }, 400);
  // What it held is kept in its history, as a rewrite's is, to bring back (the user, 2027-01-01: "there's no undo").
  const asked = body.form === "kind" ? "Made it a category card" : body.form === "idea" ? "Made it an idea card" : "Made it the whole card";
  const versions = [...(card.versions ?? []), { at: new Date().toISOString(), asked, sem: card.sem, sources: card.sources ?? [], ext: card.ext, levels: card.levels, subject: card.subject, form: card.form ?? ("auto" as const) }];
  // Not asked again: they've said which they want, and that it's the whole card, not a brief answer.
  await store.update(card.id, { ...(body.form === "depth" ? {} : { form: body.form }), full: true, versions, clarify: card.clarify ?? { question: "", options: [], answer: "" } });
  if (await restartCard(store, card.id, true)) return c.json({ ok: true });
  if (!body.marked?.startsWith("data:image/") || !body.crop?.startsWith("data:image/")) return c.json({ error: "marked and crop must be image data URLs" }, 400);
  await store.update(card.id, { stage: "reading", error: "", retryAt: "", retries: 0 });
  void (card.boxQuestion ? askAboutBox : card.look ? lookAtWork : explainRegion)(store, card.id, { marked: body.marked, crop: body.crop });
  return c.json({ ok: true });
});

// A linked page whose shapes couldn't be drawn: draw them again, from the text already read.
app.post("/api/canvases/:cid/cards/:id/reshape", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const card = await store.findItem(c.req.param("id"));
  if (card?.kind !== "card" || !card.pageText) return c.json({ error: "unknown page" }, 404);
  if (card.shaping === "working") return c.json({ ok: true });
  // Tried again after it failed: it thinks harder this time.
  const failed = card.shaping === "failed";
  await store.update(card.id, { shaping: "working" });
  void shapePage(store, card.id, failed);
  return c.json({ ok: true });
});

// The reader answers the librarian's question (or skips it), and the explanation carries on.
// The answer is kept for the canvas, so later cards are pitched to it too.
// The writing from an answer, by card: answered again meanwhile, it's stopped, so only the new answer's is written.
const answering = new Map<string, { stop: AbortController; done: Promise<unknown> }>();
function continueStoppably(store: CanvasStore, cardId: string) {
  const key = `${store.id}/${cardId}`;
  const stop = new AbortController();
  const done = stoppable(stop.signal, () => continueAfterAnswer(store, cardId)).finally(() => {
    if (answering.get(key)?.stop === stop) answering.delete(key);
  });
  answering.set(key, { stop, done });
}

app.post("/api/canvases/:cid/cards/:id/answer", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const card = await store.findItem(c.req.param("id"));
  const body = (await c.req.json().catch(() => ({}))) as { answer?: unknown; again?: unknown };
  // Answered again, on a card already written from the first answer: written again from the new one, what it held
  // kept in its history (as a redo keeps it), so it can be brought back.
  // Also while it's still being written from the first: that writing is stopped first (the wrong option, picked).
  const again = body.again === true && card?.kind === "card" && !!card.clarify && card.stage !== "asking";
  if (card?.kind !== "card" || !card.clarify || (card.stage !== "asking" && !again)) return c.json({ error: "that card isn't waiting for an answer" }, 409);
  const answer = typeof body.answer === "string" ? body.answer.trim().slice(0, 500) : "";
  const job = answering.get(`${store.id}/${card.id}`);
  if (again && job) {
    job.stop.abort();
    await Promise.race([job.done, new Promise((r) => setTimeout(r, 10_000))]);
    // Its stop isn't a failure to show: the new answer's writing starts now.
    await store.update(card.id, { error: "", retryAt: "" });
  }
  if (again && card.sem && card.stage === "done") {
    const versions = [...(card.versions ?? []), { at: new Date().toISOString(), asked: card.clarify.answer ? `Answered: ${card.clarify.answer}` : "Skipped the question", sem: card.sem, sources: card.sources ?? [], ext: card.ext, levels: card.levels, subject: card.subject }];
    await store.update(card.id, { versions, ext: [], semWas: card.sem, changes: undefined, levelsWas: card.levels, levels: undefined });
  }
  // Which kind of card they want: that's the card's form, not something about them.
  if (card.clarify.about === "form") {
    const form = answer === KIND_OF_CARD.kind ? "kind" : answer === KIND_OF_CARD.idea ? "idea" : undefined;
    await store.update(card.id, { stage: "searching", clarify: { ...card.clarify, answer }, ...(form ? { form, full: true } : {}) });
    continueStoppably(store, card.id);
    return c.json({ ok: true });
  }
  await store.update(card.id, { stage: "searching", clarify: { ...card.clarify, answer } });
  await addReaderNote(store.id, { q: card.clarify.question, a: answer });
  // With what it was asked about: "how familiar are you with this?" means nothing without the topic.
  if (answer) void noteEvidence(c.get("user").id, { kind: "told", text: `About "${card.subject ?? card.selection ?? "a card"}", asked "${card.clarify.question}": ${answer}`, canvas: store.id });
  continueStoppably(store, card.id);
  return c.json({ ok: true });
});

app.post("/api/canvases/:cid/move", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const { moves, auto, free } = (await c.req.json()) as { moves: Move[]; auto?: boolean; free?: boolean };
  if (!Array.isArray(moves) || !moves.length) return c.json({ error: "moves is required" }, 400);
  const result = await store.moveItems(moves, auto === true, free === true);
  return result.ok ? c.json(result) : c.json(result, 409);
});

// Keeping a card to come back to: it's listed under Bookmarks.
app.post("/api/canvases/:cid/cards/:id/bookmark", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const card = await store.findItem(c.req.param("id"));
  if (card?.kind !== "card" && card?.kind !== "outline") return c.json({ error: "unknown card" }, 404);
  const { on } = (await c.req.json()) as { on?: unknown };
  if (typeof on !== "boolean") return c.json({ error: "on: boolean" }, 400);
  await store.update(card.id, { bookmarked: on });
  return c.json({ ok: true });
});

// A color the reader gave a card, for their own sorting; null takes it off.
app.post("/api/canvases/:cid/cards/:id/tint", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const card = await store.findItem(c.req.param("id"));
  if (card?.kind !== "card" && card?.kind !== "outline") return c.json({ error: "unknown card" }, 404);
  const { tint } = (await c.req.json()) as { tint?: unknown };
  if (tint !== null && !TINTS.includes(tint as Tint)) return c.json({ error: `tint: one of ${TINTS.join(", ")}, or null` }, 400);
  await store.update(card.id, { tint: tint as Tint | null });
  return c.json({ ok: true });
});

// Words the reader highlights in a card, for themselves; the whole list, so undo is putting the last one back.
app.post("/api/canvases/:cid/cards/:id/highlights", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const card = await store.findItem(c.req.param("id"));
  if (card?.kind !== "card") return c.json({ error: "unknown card" }, 404);
  const { highlights } = (await c.req.json()) as { highlights?: unknown };
  const ok = (h: unknown): h is CardHighlight =>
    !!h && typeof h === "object" && typeof (h as CardHighlight).text === "string" && !!(h as CardHighlight).text.trim() && (h as CardHighlight).text.length <= 2000 && ((h as CardHighlight).piece === undefined || (typeof (h as CardHighlight).piece === "string" && (h as CardHighlight).piece!.length <= 60));
  if (!Array.isArray(highlights) || highlights.length > 500 || !highlights.every(ok)) return c.json({ error: "highlights: a list of { text, piece? }" }, 400);
  await store.update(card.id, { highlights: highlights.map((h) => ({ text: h.text, ...(h.piece ? { piece: h.piece } : {}) })) });
  return c.json({ ok: true });
});

// Words the reader asks to have defined: a sentence or two, as they're used here, kept on the card for the glossary.
app.post("/api/canvases/:cid/:kind{cards|docs}/:id/define", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const card = await store.findItem(c.req.param("id"));
  // A card, or a PDF (its words picked in the whole PDF).
  if (card?.kind !== "card" && !(card?.kind === "image" && card.doc)) return c.json({ error: "unknown card" }, 404);
  const { text, context, piece } = (await c.req.json()) as { text?: unknown; context?: unknown; piece?: unknown };
  if (typeof text !== "string" || !text.trim() || text.length > 300) return c.json({ error: "text: the words to define" }, 400);
  try {
    const means = await defineWords(store, card, text.trim(), typeof context === "string" ? context.slice(0, 3000) : "");
    const now = (await store.findItem(card.id)) as CardItem | ImageItem;
    const same = (t: string) => t.trim().toLowerCase();
    await store.update(card.id, { defined: [...(now.defined ?? []).filter((d) => same(d.text) !== same(text)), { text: text.trim(), means, ...(typeof piece === "string" && piece.length <= 60 ? { piece } : {}) }] });
    return c.json({ means });
  } catch (e) {
    console.warn("defining failed:", (e as Error).message);
    return c.json({ error: "Couldn't define it just now." }, 502);
  }
});

// A word taken out of the glossary: off the card or PDF it was defined on.
app.post("/api/canvases/:cid/undefine/:id", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const item = await store.findItem(c.req.param("id"));
  if (item?.kind !== "card" && item?.kind !== "image") return c.json({ error: "unknown card" }, 404);
  const { text } = (await c.req.json().catch(() => ({}))) as { text?: unknown };
  if (typeof text !== "string" || !text.trim()) return c.json({ error: "text: the word to take out" }, 400);
  const same = (t: string) => t.trim().toLowerCase();
  await store.update(item.id, { defined: (item.defined ?? []).filter((d) => same(d.text) !== same(text)) });
  return c.json({ ok: true });
});

// The words defined on the reader's other canvases, for the glossary: a larger topic spans canvases.
app.get("/api/canvases/:cid/glossary/others", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  return c.json({ terms: await otherGlossaries(store) });
});

// Words the reader highlights in a whole PDF, for themselves: the whole list, as for a card.
app.post("/api/canvases/:cid/docs/:id/highlights", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const doc = await store.findItem(c.req.param("id"));
  if (doc?.kind !== "image" || !doc.doc) return c.json({ error: "unknown PDF" }, 404);
  const { highlights } = (await c.req.json()) as { highlights?: unknown };
  const frac = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= -0.01 && v <= 1.01;
  const ok = (h: unknown): h is PdfHighlight => {
    const x = h as PdfHighlight;
    return !!x && typeof x === "object" && Number.isInteger(x.page) && x.page >= 1 && x.page <= doc.doc!.pages && typeof x.text === "string" && !!x.text.trim() && x.text.length <= 4000 &&
      Array.isArray(x.boxes) && x.boxes.length > 0 && x.boxes.length <= 200 && x.boxes.every((b) => b && frac(b.x) && frac(b.y) && frac(b.w) && frac(b.h));
  };
  if (!Array.isArray(highlights) || highlights.length > 2000 || !highlights.every(ok)) return c.json({ error: "highlights: a list of { page, text, boxes }" }, 400);
  await store.update(doc.id, { highlights: highlights.map((h) => ({ page: h.page, text: h.text, boxes: h.boxes.map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h })) })) });
  return c.json({ ok: true });
});

app.post("/api/canvases/:cid/collapse", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const { ids, collapsed } = (await c.req.json()) as { ids: string[]; collapsed: boolean };
  const known = new Map((await store.getState()).items.map((i) => [i.id, i]));
  const valid = (Array.isArray(ids) ? ids : []).filter((id) => {
    const kind = known.get(id)?.kind;
    return kind === "card" || kind === "image" || kind === "outline";
  });
  if (!valid.length || typeof collapsed !== "boolean") return c.json({ error: "ids of cards, images or maps, and collapsed: boolean" }, 400);
  await store.record({ type: "collapse", ids: valid, collapsed });
  return c.json({ ok: true });
});

// The learner asks how two things relate; a card between them finds out.
app.post("/api/canvases/:cid/relate", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const body = (await c.req.json()) as { a: string; b: string; x: number; y: number; kind?: string };
  if (!Number.isFinite(body.x) || !Number.isFinite(body.y)) return c.json({ error: "x and y are required" }, 400);
  const kind = (RELATION_KINDS as readonly string[]).includes(body.kind ?? "") ? (body.kind as RelationKind) : "relates";
  const card = await relate(store, body.a, body.b, { x: body.x, y: body.y }, kind);
  return card ? c.json({ card }) : c.json({ error: "two different cards or images are required" }, 400);
});

// A conversation held at a card: the question is recorded, and the answer arrives in the log.
app.post("/api/canvases/:cid/cards/:id/chat", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const card = await store.findItem(c.req.param("id"));
  // A map is a card, with the same rules: it can be asked about too.
  if (card?.kind !== "card" && !(card?.kind === "outline" && card.spelled)) return c.json({ error: "unknown card" }, 404);
  const { text } = (await c.req.json()) as { text?: string };
  const clean = typeof text === "string" ? text.trim().slice(0, 4000) : "";
  if (!clean) return c.json({ error: "text is required" }, 400);
  await store.record({ type: "chat", id: card.id, message: { role: "user", text: clean, at: new Date().toISOString() } });
  return c.json({ ok: true, ...(answerChat(store, card.id) ? {} : { queued: true }) });
});

/**
 * Answers a card's conversation, again when more came in meanwhile. Returns false when it's already
 * being answered: what was added is answered when that reply is done.
 */
function answerChat(store: CanvasStore, cardId: string): boolean {
  const key = `${store.id}:${cardId}`;
  if (chatting.has(key)) return false;
  // Stop cancels every model call this conversation makes, and the cards it opens.
  const stop = new AbortController();
  chatting.set(key, stop);
  // A conversation thinks at medium unless the one asking chose to think harder: a reply worked through, not dashed off.
  const who = actor.getStore();
  // Asked there to think harder or less ("think harder about this"): as they asked, from then on.
  const think = async <T,>(job: () => Promise<T>): Promise<T> => {
    const own = who?.thinking ?? (await userThinking(who?.id));
    const card = await store.findItem(cardId);
    const asked = card?.kind === "card" ? card.chatThinking : undefined;
    return actor.run({ ...(who ?? { id: "", name: "" }), thinking: asked ?? (own === "high" ? "high" : "medium") }, job);
  };
  void think(() => stoppable(stop.signal, async () => {
    try {
      // Again only when something new came in meanwhile, so a reply that fails can't go round.
      for (let i = 0; i < 20 && !stop.signal.aborted; i++) {
        const asked = (((await store.findItem(cardId)) as CardItem | undefined)?.chat ?? []).filter((m) => m.role === "user").length;
        await store.update(cardId, { chatPending: true });
        // Counted like any card's work: the tokens so far and the seconds, shown while it thinks.
        store.startProgress(cardId);
        await metered((tokens) => store.setLive(cardId, { progress: { tokens, ms: 0 } }), () => handleChat(store, cardId))
          .catch((err) => stop.signal.aborted || console.error("chat:", err))
          .finally(() => store.endProgress(cardId));
        const now = ((await store.findItem(cardId)) as CardItem | undefined)?.chat ?? [];
        if (now.filter((m) => m.role === "user").length === asked) break;
      }
    } finally {
      if (chatting.get(key) === stop) chatting.delete(key);
      // The cards it opened are still being written: Stop reaches them for a while yet.
      if (!stop.signal.aborted) {
        opened.set(key, stop);
        setTimeout(() => opened.get(key) === stop && opened.delete(key), 15 * 60_000).unref?.();
        await store.update(cardId, { chatPending: false }).catch(() => {});
      }
    }
  }));
  return true;
}

// Borders: the canvas's cards sorted into the basic kinds of thing they are, as a chart of countries; and a kind
// split by what the reader says. Sorting can take a while: the page says it's sorting meanwhile.
app.get("/api/canvases/:cid/borders", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  try {
    // Only what's kept, without sorting: whether it's categorized, for a page opening.
    if (c.req.query("peek")) {
      const k = await kept(store.id);
      return c.json(k ? { chart: k.chart, on: Boolean(k.on), before: k.before ?? {} } : { chart: null, on: false, before: {} });
    }
    const k = await bordersOf(store.id, (await store.view()).items);
    return c.json({ chart: k.chart, on: Boolean(k.on), before: k.before ?? {} });
  } catch (err) {
    return c.json({ error: (err as Error).message }, 502);
  }
});

// How far along sorting this canvas is (model calls made, of how many), for the page to say while it waits.
app.get("/api/canvases/:cid/borders/progress", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  return c.json(sortingProgress(store.id) ?? {});
});

// Categorized on (with where things were, to put them back) or off (handing back where they were). The page moves
// the cards: it knows their sizes.
app.post("/api/canvases/:cid/borders/categorized", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const { on, before } = (await c.req.json().catch(() => ({}))) as { on?: boolean; before?: Record<string, { x: number; y: number }> };
  const clean = before && typeof before === "object" ? Object.fromEntries(Object.entries(before).filter(([, p]) => p && Number.isFinite(p.x) && Number.isFinite(p.y)).map(([id, p]) => [id, { x: Math.round(p.x), y: Math.round(p.y) }])) : undefined;
  try {
    const k = await setCategorized(store.id, on === true, clean);
    return c.json({ on: Boolean(k.on), before: k.before ?? {} });
  } catch (err) {
    return c.json({ error: (err as Error).message }, 409);
  }
});

app.post("/api/canvases/:cid/borders/split", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const { path, by } = (await c.req.json().catch(() => ({}))) as { path?: string; by?: string };
  if (typeof path !== "string" || !/^\d+(\.\d+)*$/.test(path)) return c.json({ error: "no such kind" }, 400);
  try {
    return c.json({ chart: await splitBorder(store.id, path, typeof by === "string" ? by : "") });
  } catch (err) {
    return c.json({ error: (err as Error).message }, 502);
  }
});

app.post("/api/canvases/:cid/borders/unsplit", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const { path } = (await c.req.json().catch(() => ({}))) as { path?: string };
  if (typeof path !== "string" || !/^\d+(\.\d+)*$/.test(path)) return c.json({ error: "no such kind" }, 400);
  try {
    return c.json({ chart: await unsplitBorder(store.id, path) });
  } catch (err) {
    return c.json({ error: (err as Error).message }, 409);
  }
});

// A cluster chart's group split into the kinds among its things, at the reader's ask; kept on the chart.
app.post("/api/canvases/:cid/cards/:id/cluster/split", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const card = await store.findItem(c.req.param("id"));
  if (card?.kind !== "card" || card.object?.type !== "cluster") return c.json({ error: "not a cluster chart" }, 404);
  // A group ("2"), or a kind it was split into ("2.1"), at any depth.
  const { path, group } = (await c.req.json().catch(() => ({}))) as { path?: string; group?: number };
  const g = String(path ?? group ?? "");
  if (!/^\d+(\.\d+)*$/.test(g) || !clusterGroupAt(card.object, g)) return c.json({ error: "no such group" }, 400);
  if (card.object.splits?.[g]) return c.json({ ok: true, already: true });
  // Several groups can be split at once: each change is made to the chart as it is then.
  const change = async (f: (o: ClusterChart & { type: "cluster" }) => Partial<ClusterChart>) => {
    const now = await store.findItem(card.id);
    if (now?.kind === "card" && now.object?.type === "cluster") await store.update(card.id, { object: { ...now.object, ...f(now.object) } });
  };
  const others = (o: ClusterChart) => (o.splitting ?? []).map(String).filter((n) => n !== g);
  await change((o) => ({ splitting: [...others(o), g] }));
  try {
    const split = await splitGroup(card.object, g);
    await change((o) => ({ splitting: others(o), splits: { ...(o.splits ?? {}), [g]: split } }));
    return c.json({ ok: true });
  } catch (err) {
    await change((o) => ({ splitting: others(o) }));
    return c.json({ error: (err as Error).message }, 502);
  }
});

// Retry: the librarian's reply to your latest message is taken out (kept in the card's history) and
// it answers again. Edit: your message, and everything after it, is taken out the same way, and the
// edited one is sent in its place.
app.post("/api/canvases/:cid/cards/:id/chat/retry", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const card = await store.findItem(c.req.param("id"));
  if (card?.kind !== "card") return c.json({ error: "unknown card" }, 404);
  if (chatting.has(`${store.id}:${card.id}`)) return c.json({ error: "still answering: stop it first" }, 409);
  const chat = card.chat ?? [];
  const last = chat.map((m) => m.role).lastIndexOf("user");
  if (last < 0) return c.json({ error: "nothing to answer again" }, 400);
  if (last + 1 < chat.length) await store.record({ type: "chatTrim", id: card.id, from: last + 1 });
  answerChat(store, card.id);
  return c.json({ ok: true });
});

app.post("/api/canvases/:cid/cards/:id/chat/edit", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const card = await store.findItem(c.req.param("id"));
  if (card?.kind !== "card") return c.json({ error: "unknown card" }, 404);
  if (chatting.has(`${store.id}:${card.id}`)) return c.json({ error: "still answering: stop it first" }, 409);
  const { index, text } = (await c.req.json()) as { index?: number; text?: string };
  const clean = typeof text === "string" ? text.trim().slice(0, 4000) : "";
  const chat = card.chat ?? [];
  if (!clean || typeof index !== "number" || chat[index]?.role !== "user") return c.json({ error: "which message of yours, and its new words" }, 400);
  await store.record({ type: "chatTrim", id: card.id, from: index });
  await store.record({ type: "chat", id: card.id, message: { role: "user", text: clean, at: new Date().toISOString() } });
  answerChat(store, card.id);
  return c.json({ ok: true });
});

/** Cards whose conversation is being answered right now, and the stop for each. */
const chatting = new Map<string, AbortController>();
/** The stop for what a card's conversation opened, after its reply, while those may still be written. */
const opened = new Map<string, AbortController>();

// Stops what a card's conversation is doing: its reply, and any cards it opened that are still being written.
app.post("/api/canvases/:cid/cards/:id/chat/stop", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const card = await store.findItem(c.req.param("id"));
  if (card?.kind !== "card") return c.json({ error: "unknown card" }, 404);
  const key = `${store.id}:${card.id}`;
  const stop = chatting.get(key) ?? opened.get(key);
  chatting.delete(key);
  opened.delete(key);
  stop?.abort();
  await store.record({ type: "chat", id: card.id, message: { role: "assistant", text: "Stopped.", at: new Date().toISOString() } });
  await store.update(card.id, { chatPending: false });
  return c.json({ ok: true, stopped: Boolean(stop) });
});

app.post("/api/canvases/:cid/z", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const { order } = (await c.req.json()) as { order: { id: string; z: number }[] };
  const known = new Map((await store.getState()).items.map((i) => [i.id, i.kind]));
  const valid = (Array.isArray(order) ? order : []).filter(
    (o) => Number.isFinite(o.z) && (known.get(o.id) === "card" || known.get(o.id) === "image"),
  );
  if (!valid.length) return c.json({ error: "order of cards or images is required" }, 400);
  await store.record({ type: "z", order: valid.map((o) => ({ id: o.id, z: Math.round(o.z) })) });
  return c.json({ ok: true });
});

// Start from a link (the page is read) or a statement (explained straight away).
// Email the librarian: the mail server pipes each message for Saseo's address here (with the shared
// token), and it's handled after the answer, so the mail server never waits on a PDF being read.
app.post("/api/mail/inbound", async (c) => {
  const token = await inboundToken(DATA_DIR);
  if (!token || c.req.header("x-inbound-token") !== token) return c.json({ error: "not allowed" }, 403);
  const raw = new Uint8Array(await c.req.arrayBuffer());
  void handleInbound(raw).catch((err) => console.error(`inbound mail failed: ${(err as Error).message}`));
  return c.json({ ok: true });
});

const LIBRARIAN_FROM = process.env.INBOUND_FROM ?? "Saseo <saseo@saseo.app>";

const clipName = (s: string) => (s.length > 80 ? `${s.slice(0, 79)}…` : s);

async function handleInbound(raw: Uint8Array): Promise<void> {
  const mail = await parseInbound(raw);
  if (!mail.from || mail.from === (/<([^>]+)>/.exec(LIBRARIAN_FROM)?.[1] ?? "")) return;
  const reply = (text: string) =>
    sendMail({ to: mail.from, from: LIBRARIAN_FROM, subject: /^re:/i.test(mail.subject) ? mail.subject : `Re: ${mail.subject || "your email"}`, text, inReplyTo: mail.messageId || undefined }).catch((err) =>
      console.error(`reply to ${mail.from} failed: ${(err as Error).message}`),
    );
  // Everything in it that could go on a canvas; which of it they meant is the model's to say.
  const things = candidates(mail);
  // Each email that sends something is a job. Writing back in a job's thread is read by the model: more
  // to add (a new job), or something about that job ("what's up? it's been 30 seconds"), answered from
  // where it's really got to.
  const earlier = await jobInThread(mail.thread);
  if (earlier) {
    const t = await readThreadReply((await loadConfig()).llm, earlier, mail.text, things.map((x) => x.label));
    if (!t.add) return void (await reply(t.reply));
  }
  // Something to go and do, not things to put down ("find other episodes like this and email me what's interesting"): an
  // errand, on a canvas of its own, answered in this thread when it's done. The model decides which it is.
  const user = userByEmail(mail.from);
  if (user && mail.text.trim()) {
    const words = `${mail.subject}\n\n${mail.text}`.slice(0, 4000);
    const decided = await decideIntent(words, mail.subject || "an email to Saseo").catch(() => null);
    if (decided?.kind === "errand") {
      const info = await createCanvas(clipName(decided.request || mail.subject || "An errand"), user.id);
      const store = await canvasStore(info.id);
      if (store) {
        const card: CardItem = { kind: "card", id: newId(), parentId: "", x: 0, y: 0, w: CARD_WIDTH, stage: "done", subject: decided.request };
        await store.add(card);
        await reply(`On it. I've planned it out on a new canvas, where you can watch it go: ${HOME}/c/${info.id}\n\nI'll write again here when it's done.\n\nSaseo`);
        void startErrand(store, card.id, `${decided.request}${things.length ? `\n\nWhat they sent with it: ${things.map((t) => t.link ?? t.file?.name).join(", ")}` : ""}`, { to: mail.from, from: LIBRARIAN_FROM, subject: mail.subject || "your errand", inReplyTo: mail.messageId || undefined }).catch((err) =>
          console.error(`errand from ${mail.from} failed: ${(err as Error).message}`),
        );
        return;
      }
    }
  }
  if (!things.length) return void (await reply(replies.nothing()));
  // Never silence: that it's here, at once; then one more reply saying how it went, whatever happens.
  const job = await startJob({ messageId: mail.messageId, from: mail.from, subject: mail.subject, sent: things.map((t) => t.file?.name ?? t.link!) });
  await reply(replies.received());
  try {
    await placeInbound(mail, things, reply, job);
  } catch (err) {
    console.error(`inbound mail from ${mail.from} failed: ${(err as Error).message}`);
    await updateJob(job, { state: "failed", step: "stopped", why: "something went wrong on our end" });
    await reply(replies.failed(job.sent));
  }
}

/** Jobs a restart cut off are told so, never left waiting. */
async function recoverMailJobs(): Promise<void> {
  for (const job of await unfinishedJobs()) {
    await updateJob(job, { state: "failed", step: "stopped", why: "the server restarted while working on it" });
    await sendMail({ to: job.from, from: LIBRARIAN_FROM, subject: /^re:/i.test(job.subject) ? job.subject : `Re: ${job.subject || "your email"}`, text: replies.failed(job.sent), inReplyTo: job.messageId || undefined }).catch((err) =>
      console.error(`reply to ${job.from} failed: ${(err as Error).message}`),
    );
  }
}

async function placeInbound(mail: InboundMail, things: Candidate[], reply: (text: string) => Promise<unknown>, job: MailJob): Promise<void> {
  const user = userByEmail(mail.from);
  const llm = (await loadConfig()).llm;
  await updateJob(job, { step: "working out which canvas it's for" });

  // Which canvas: one they name by its id, else one of theirs. The model reads what they wrote.
  const mine = user ? (await listCanvases()).filter((i) => i.owner === user.id && !i.trashedAt) : [];
  const dated = (await Promise.all(mine.map(async (i) => ({ id: i.id, name: i.name, updatedAt: (await listSummary(i)).updatedAt ?? i.createdAt })))).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const ask = await readAsk(llm, mail, things, dated);
  // What they meant, as the model read it; and of that, what the canvas can open.
  const meant = things.filter((t) => ask.take.includes(t.ref));
  const files = meant.flatMap((t) => (t.file && fileKind(t.file) !== "other" ? [t.file] : []));
  const links = meant.flatMap((t) => (t.link ? [t.link] : []));
  const unopenable = meant.flatMap((t) => (t.file && fileKind(t.file) === "other" ? [t.file.name] : []));
  const sent = [...files.map((f) => f.name), ...links];
  await updateJob(job, { sent: meant.map((t) => t.file?.name ?? t.link!) });
  if (!meant.length) {
    await updateJob(job, { state: "refused", step: "stopped", why: "nothing in it looked meant to be added" });
    return void (await reply(replies.noneMeant(things.map((t) => t.file?.name ?? t.link!))));
  }
  const theirs = /^c(\d+)$/.exec(ask.canvas);
  let info = theirs ? await getCanvasInfo(dated[Number(theirs[1]) - 1]?.id ?? "") : ask.canvas === "new" ? undefined : await getCanvasInfo(ask.canvas);
  if (info?.trashedAt) info = undefined;
  // A named canvas takes mail from anyone if it's a visitor's (no account: anyone with its address can
  // change it anyway), else from its owner and the people it's shared with to edit. Everyone hears back.
  const allowed = info && ((info.owner && isAnonymousUser(info.owner)) || (user && roleOf(info, { id: user.id, admin: false }, AUTH_ON) !== null && roleOf(info, { id: user.id, admin: false }, AUTH_ON) !== "viewer"));
  if (info && !allowed) {
    console.log(`inbound mail from ${mail.from} for canvas ${info.id}: not theirs, ignored`);
    // Whoever sent it hears why.
    await updateJob(job, { state: "refused", step: "stopped", why: "that canvas belongs to another account and isn't shared with them to change" });
    await reply(replies.notYours(mail.from));
    return;
  }
  if (!info && !user) {
    console.log(`inbound mail from ${mail.from}: no account and no canvas named, ignored`);
    await updateJob(job, { state: "refused", step: "stopped", why: "there's no account for their address, and no canvas was named" });
    await reply(replies.noCanvas(mail.from));
    return;
  }

  if (!info && user) {
    if (ask.canvas !== "new" && dated.length) info = await getCanvasInfo(dated[0].id);
    else info = await createCanvas(mail.subject.slice(0, 80), user.id);
  }
  const store = info ? await canvasStore(info.id) : undefined;
  if (!info || !store) {
    await updateJob(job, { state: "failed", step: "stopped", why: "the canvas couldn't be opened" });
    return void (await reply(replies.done([], ["it"], "your canvas", "")));
  }
  const named = `"${info.name || "Untitled"}"`;
  await updateJob(job, { canvas: { id: info.id, name: info.name || "Untitled" }, step: `working out where on ${named} it goes` });

  // Where: what they said about it ("to the right", "under the lecture"), read by the model; else to the
  // right of everything. One below another from there, and their own words about it as a note beside them.
  const { items } = await store.getState();
  const landmarks: Landmark[] = items.flatMap((i, k) => {
    const b = i as { hidden?: boolean; under?: string; x?: number; y?: number; w?: number; h?: number };
    if (b.hidden || b.under || !Number.isFinite(b.x) || !Number.isFinite(b.y)) return [];
    const label = mailLabel(i);
    return label ? [{ ref: `t${k + 1}`, label, x: b.x!, y: b.y!, w: b.w ?? 600, h: b.h ?? 600 }] : [];
  });
  const where = await readPlacement(llm, mail, sent, landmarks);
  await updateJob(job, { step: `putting it on ${named}${files.some((f) => fileKind(f) === "pdf") ? " (a PDF is read page by page, which takes a little while)" : ""}` });
  const at = placeAt(where, landmarks);
  const x = at.x;
  let y = at.y;
  const actorOf = user ? { id: user.id, name: user.name || mail.fromName || mail.from } : undefined;
  if (where.note) {
    await store.add({ kind: "note", id: newId(), text: where.note, by: "you", at: new Date().toISOString(), x, y, w: 340, context: { via: "email", seq: (await store.getState()).seq }, ...(actorOf ? { author: actorOf } : {}) });
    y += 200;
  }
  const placed: string[] = [];
  const failed: string[] = [];
  for (const f of files) {
    try {
      if (fileKind(f) === "pdf") {
        const opened = await openPdf({ url: f.name }, f.bytes);
        const { image } = await placePdf(store, opened, f.name, { x, y });
        y += image.h + 160;
      } else {
        const buf = Buffer.from(f.bytes);
        const size = imageSize(buf);
        if (!size) throw new Error("not a picture");
        const w = Math.min(size.w, 800);
        const h = Math.round((size.h * w) / size.w);
        await store.add({ kind: "image", id: newId(), asset: await saveAsset(buf, f.type), name: f.name, x, y, w, h, naturalW: size.w, naturalH: size.h });
        y += h + 160;
      }
      placed.push(f.name);
    } catch (err) {
      console.error(`inbound ${f.name} from ${mail.from}: ${(err as Error).message}`);
      failed.push(f.name);
    }
  }
  for (const link of links) {
    try {
      await addSource(store, link, { x, y });
      y += 900;
      placed.push(link);
    } catch (err) {
      console.error(`inbound link from ${mail.from}: ${(err as Error).message}`);
      failed.push(link);
    }
  }
  await updateJob(job, { state: "done", step: "finished", placed, failed: [...failed, ...unopenable], url: `${HOME}/c/${info.id}` });
  await reply(replies.done(placed, failed, named, `${HOME}/c/${info.id}`, unopenable));
}

/** What a thing on the canvas is called, for the model placing mail by it. */
function mailLabel(i: Item): string {
  const cut = (t: string) => t.replace(/\s+/g, " ").trim().slice(0, 100);
  if (i.kind === "card") return cut(`card: ${i.subject ?? i.origin?.title ?? i.selection ?? ""}`);
  if (i.kind === "note") return cut(`note: ${i.text}`);
  if (i.kind === "image") return cut(i.video ? `video: ${i.video.title}` : i.doc ? `PDF: ${i.doc.title ?? i.name}` : `picture: ${i.name}`);
  if (i.kind === "outline") return cut(`map: ${i.title}`);
  return "";
}

app.post("/api/canvases/:cid/sources", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const body = (await c.req.json()) as { input?: string; x?: number; y?: number; from?: string };
  const input = typeof body.input === "string" ? body.input.trim().slice(0, 2000) : "";
  if (!input) return c.json({ error: "a link or a statement is required" }, 400);
  if (!Number.isFinite(body.x) || !Number.isFinite(body.y)) return c.json({ error: "x and y are required" }, 400);
  try {
    const r = await addSource(store, input, { x: Math.round(body.x!), y: Math.round(body.y!) });
    // Added from a card (a page or a video it found): kept, so a line leads back to it.
    const finder = typeof body.from === "string" ? (await store.getState()).items.find((i) => i.id === body.from && i.kind === "card") : undefined;
    const made = r.image ?? r.card;
    if (finder && made) {
      await store.update(made.id, { foundBy: finder.id });
      made.foundBy = finder.id;
    }
    return c.json(r);
  } catch (err) {
    return c.json({ error: (err as Error).message }, 502);
  }
});

/** A video as it sits on the canvas: its poster, its size, and what's known about it. */
function videoItem(info: VideoInfo, asset: string, at: { x: number; y: number }, extra: Partial<NonNullable<ImageItem["video"]>> = {}): ImageItem {
  return {
    kind: "image",
    id: newId(),
    asset,
    name: info.title,
    ...at,
    w: VIDEO_WIDTH,
    h: Math.round((VIDEO_WIDTH * 9) / 16),
    naturalW: 1280,
    naturalH: 720,
    topic: info.title,
    pageText: [info.title, info.channel && `by ${info.channel}`, info.description].filter(Boolean).join("\n"),
    video: { videoId: info.videoId, title: info.title, channel: info.channel, duration: info.duration, embeddable: info.embeddable, ...(info.audio ? { audio: true as const } : {}), ...extra },
  };
}

// Saseo's own tutorials: the list, and putting one on a canvas, where it plays (and can be stopped
// and asked about) like any other video.
app.get("/api/tutorials", async (c) => c.json({ tutorials: await ownVideos() }));

app.post("/api/canvases/:cid/tutorials", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const body = (await c.req.json().catch(() => ({}))) as { videoId?: string; x?: number; y?: number };
  const id = String(body.videoId ?? "");
  if (!isOwnVideo(id) || !(await ownVideos()).some((v) => v.videoId === id)) return c.json({ error: "no such tutorial" }, 404);
  if (!Number.isFinite(body.x) || !Number.isFinite(body.y)) return c.json({ error: "x and y are required" }, 400);
  const info = await videoInfo(id);
  let asset = "";
  try {
    asset = await saveAsset(await readFile(ownPoster(id)), "image/jpeg");
  } catch {}
  const video = videoItem(info, asset, { x: Math.round(body.x!), y: Math.round(body.y!) }, { hosted: "ready" });
  await store.add(video);
  return c.json({ image: video });
});

/** A PDF, opened, put on the canvas: the document, and beside it the PDF read whole, like a linked page. */
async function placePdf(store: CanvasStore, opened: Awaited<ReturnType<typeof openPdf>>, url: string, at: { x: number; y: number }, ask?: string): Promise<{ image: ImageItem; card: CardItem }> {
  const w = DOC_WIDTH;
  const image: ImageItem = {
    kind: "image",
    id: newId(),
    asset: opened.cover.png,
    name: opened.title,
    ...at,
    w,
    h: Math.round((opened.cover.h * w) / opened.cover.w),
    naturalW: opened.cover.w,
    naturalH: opened.cover.h,
    topic: opened.title,
    doc: { file: opened.asset, pages: opened.pages, url, title: opened.title },
  };
  await store.add(image);
  // Beside it, the PDF read whole, like a linked page: its shape, its sections, and a
  // conversation that can find things anywhere in it.
  const reading: CardItem = {
    kind: "card",
    id: newId(),
    parentId: "",
    origin: { kind: "page", url: image.doc!.url, title: opened.title, site: `PDF, ${opened.pages} pages`, doc: image.id },
    x: at.x + w + 64,
    y: at.y,
    w: SOURCE_WIDTH,
    stage: "reading",
    subject: opened.title,
  };
  await store.add(reading);
  void readSource(store, reading.id).then(() => askOnceRead(store, reading.id, ask));
  return { image, card: reading };
}

/**
 * Starts something new on the canvas from what was typed or pasted: a YouTube link (the video), a
 * PDF (its pages), any other link (the page, read), or a statement or question (explained).
 */
async function addSource(store: CanvasStore, input: string, at: { x: number; y: number }, ask?: string): Promise<{ card?: CardItem; answer?: CardItem; image?: ImageItem; images?: ImageItem[]; total?: number }> {
  // A link with words around it ("classify these projects <link>", "explain <link> to a nurse"): the link is
  // what to read, and the words are what to do with it (AXIOMS 25). It's put on the canvas and read, then the
  // words are asked on it, as if typed in its conversation.
  const inside = looksLikeLink(input) ? null : /https?:\/\/\S+/i.exec(input)?.[0].replace(/[)\].,;:!?'"]+$/, "");
  if (inside && !ask) {
    const placed = await addSource(store, inside, at, input.trim());
    // A video has no reading to ask on: the words are explained beside it, as a statement.
    if (!placed.card) {
      const beside = { x: at.x + VIDEO_WIDTH + 64, y: at.y };
      const more = await addSource(store, input.trim(), beside, "-");
      return { ...placed, card: more.card, answer: more.answer };
    }
    return placed;
  }
  if (ask === "-") ask = undefined;
  // A YouTube link is a lecture to watch here, stopping where it loses you.
  const yt = youtubeId(input);
  if (yt) {
    const info = await videoInfo(yt);
    let asset = "";
    try {
      const r = await fetch(`https://i.ytimg.com/vi/${yt}/hqdefault.jpg`, { signal: AbortSignal.timeout(15000) });
      if (r.ok) asset = await saveAsset(Buffer.from(await r.arrayBuffer()), "image/jpeg");
    } catch {}
    const video = videoItem(info, asset, at);
    await store.add(video);
    // Its uploader doesn't allow playing it elsewhere: fetch our own copy to play here.
    if (!info.embeddable) void hostVideo(store, video.id, "not-embeddable");
    // Someone put this video here, so they'll likely stop it and ask: have what was said ready.
    // YouTube's captions when it gives them; otherwise our own copy, heard once and kept.
    void captions(yt)
      .catch(() => [])
      .then((caps) => (caps.length || !SPEECH.stt ? undefined : fetchCopy(yt).then(() => hearWhole(yt, (wav) => listen(wav, info.title, 180_000)))))
      .catch(() => {});
    return { image: video };
  }
  // A DOI's page is usually its publisher's, often paywalled: a free copy of the paper is read instead,
  // where there is one (its arXiv version, or an open PDF).
  const doi = /^\s*https?:\/\/(?:dx\.)?doi\.org\/(10\.\S+)\s*$/i.exec(input)?.[1];
  const free = doi ? await freeCopy(decodeURIComponent(doi)) : null;
  if (free) input = free;
  // A PDF (an arXiv paper, or any .pdf) is read in one place, a page at a time; a page the reader
  // wants to work on is taken out onto the canvas (the docs route), as a moment is from a video.
  const pdf = pdfLink(input) ?? (looksLikeLink(input) && (await servesPdf(input)) ? { url: input } : null);
  if (pdf) {
    const opened = await openPdf(pdf);
    return placePdf(store, opened, pdf.arxiv ? `https://arxiv.org/pdf/${pdf.arxiv}` : pdf.url, at, ask);
  }
  // A Google Doc is read through Saseo's own Google account, and followed as others edit it.
  const gid = gdocId(input);
  if (gid) {
    const card: CardItem = { kind: "card", id: newId(), parentId: "", origin: { kind: "page", url: input.trim(), title: "Google Doc", site: "Google Doc" }, gdoc: { id: gid, url: input.trim() }, ...at, w: SOURCE_WIDTH, stage: "reading", subject: "Google Doc" };
    await store.add(card);
    void readSource(store, card.id).then(() => askOnceRead(store, card.id, ask));
    return { card };
  }
  // A post that is a video (a LinkedIn post's): the video, played from our own copy, as a YouTube one would be.
  const posted = looksLikeLink(input) ? await webVideo(input).catch(() => null) : null;
  if (posted) {
    let asset = "";
    try {
      const r = await fetch(posted.thumbnail, { signal: AbortSignal.timeout(15000) });
      if (r.ok) asset = await saveAsset(Buffer.from(await r.arrayBuffer()), r.headers.get("content-type")?.split(";")[0] || "image/jpeg");
    } catch {}
    const video = videoItem(posted, asset, at);
    await store.add(video);
    void hostVideo(store, video.id, "not-embeddable");
    void captions(posted.videoId)
      .catch(() => [])
      .then((caps) => (caps.length || !SPEECH.stt ? undefined : fetchCopy(posted.videoId).then(() => hearWhole(posted.videoId, (wav) => listen(wav, posted.title, 180_000)))))
      .catch(() => {});
    return { image: video };
  }
  if (looksLikeLink(input)) {
    const card: CardItem = { kind: "card", id: newId(), parentId: "", origin: { kind: "page", url: input, title: input }, ...at, w: SOURCE_WIDTH, stage: "reading", subject: input };
    await store.add(card);
    // Before it's drawn, the librarian decides what else answering them takes (a repository's files, its paper…).
    void readSource(store, card.id, false, () => prepare(store, card.id, ask)).then(() => askOnceRead(store, card.id, ask));
    return { card };
  }
  // A statement is what you want to understand, so it is explained right away, beside it.
  const note: CardItem = { kind: "card", id: newId(), parentId: "", origin: { kind: "note", title: input }, ...at, w: CARD_WIDTH, stage: "done", subject: input, pageText: input };
  // Its selection is set once it's known to be explained (not something to make).
  const answer: CardItem = { kind: "card", id: newId(), parentId: note.id, x: at.x + CARD_WIDTH + 64, y: at.y, w: CARD_WIDTH, stage: "reading", subject: input };
  await store.add(note);
  await store.add(answer);
  void startStatement(store, answer.id, input);
  return { card: note, answer };
}

/**
 * What was typed around a link, asked on the link's reading once it's read: in its conversation, as if typed
 * there. Not read, it says so there, with what was asked, so nothing goes silent.
 */
async function askOnceRead(store: CanvasStore, cardId: string, ask: string | undefined) {
  if (!ask) return;
  const card = await store.findItem(cardId);
  if (card?.kind !== "card") return;
  const at = new Date().toISOString();
  await store.record({ type: "chat", id: cardId, message: { role: "user", text: ask, at } });
  if (card.stage === "done") return void answerChat(store, cardId);
  await store.record({ type: "chat", id: cardId, message: { role: "assistant", text: "I couldn't read the link, so I couldn't do this yet. Once it's read (Retry on the card), ask again here.", at } });
}

/** Fetches a copy of a video to play here, recording progress on its item so the canvas can show it. */
async function hostVideo(store: CanvasStore, itemId: string, why?: "not-embeddable" | "player-refused") {
  const item = await store.findItem(itemId);
  if (item?.kind !== "image" || !item.video) return;
  await store.update(itemId, { video: { ...item.video, hosted: "downloading", hostError: undefined, why: why ?? item.video.why } });
  let hosted: "ready" | "failed" = "ready";
  let hostError: string | undefined;
  try {
    await fetchCopy(item.video.videoId);
  } catch (err) {
    hosted = "failed";
    hostError = (err instanceof Error ? err.message : String(err)).slice(0, 300);
  }
  const now = await store.findItem(itemId);
  // A podcast episode's length may be known only once its copy is here.
  const duration = hosted === "ready" && now?.kind === "image" && now.video && !now.video.duration ? await videoInfo(now.video.videoId).then((i) => i.duration, () => 0) : 0;
  if (now?.kind === "image" && now.video) await store.update(itemId, { video: { ...now.video, hosted, hostError, ...(duration ? { duration } : {}) } });
}

// The player found it can't be embedded after all, or a fetch failed and is asked for again.
app.post("/api/canvases/:cid/videos/:id/host", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const item = await store.findItem(c.req.param("id"));
  if (item?.kind !== "image" || !item.video) return c.json({ error: "unknown video" }, 404);
  if (item.video.hosted !== "downloading" && item.video.hosted !== "ready")
    void hostVideo(store, item.id, item.video.embeddable === false ? "not-embeddable" : "player-refused");
  return c.json({ ok: true });
});

// How the download of a video's copy is going.
app.get("/api/video-progress/:id", (c) => c.json(copyProgress(c.req.param("id")) ?? { phase: "starting" }));

// Our copy of a video, with ranges so the player can seek.
app.get("/api/videos/:file", async (c) => {
  const m = /^([A-Za-z0-9_-]{11})\.mp4$/.exec(c.req.param("file"));
  if (!m) return c.notFound();
  return sendRanged(c, copyPath(m[1]), "video/mp4");
});

// The explainer video about Librarian itself (made with docs/explainer/), if this server has one.
app.get("/explainer.mp4", (c) => sendRanged(c, path.join(DATA_DIR, "explainer.mp4"), "video/mp4"));
app.get("/explainer.jpg", (c) => sendRanged(c, path.join(DATA_DIR, "explainer.jpg"), "image/jpeg"));

/** Serves a file with byte ranges, so a player can seek. */
async function sendRanged(c: Context, file: string, type: string): Promise<Response> {
  let size: number;
  try {
    size = (await stat(file)).size;
  } catch {
    return c.notFound();
  }
  const range = /bytes=(\d*)-(\d*)/.exec(c.req.header("range") ?? "");
  const headers: Record<string, string> = { "Content-Type": type, "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=3600" };
  if (!range) {
    return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, { status: 200, headers: { ...headers, "Content-Length": String(size) } });
  }
  const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (start >= size || start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  return new Response(Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream, {
    status: 206,
    headers: { ...headers, "Content-Length": String(end - start + 1), "Content-Range": `bytes ${start}-${end}/${size}` },
  });
}

// Taking a page out of a PDF being read: it lands on the canvas as its own page, crisp, with its
// words selectable and anything on it boxable, as a stopped video's frame does.
app.post("/api/canvases/:cid/docs/:id/pages", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const doc = await store.findItem(c.req.param("id"));
  if (doc?.kind !== "image" || !doc.doc) return c.json({ error: "unknown PDF" }, 404);
  const body = (await c.req.json()) as { page?: number; x?: number; y?: number };
  const n = Number(body.page);
  if (!Number.isInteger(n) || n < 1 || n > doc.doc.pages) return c.json({ error: `page must be 1 to ${doc.doc.pages}` }, 400);
  if (!Number.isFinite(body.x) || !Number.isFinite(body.y)) return c.json({ error: "x and y are required" }, 400);
  const found = assetPath(doc.doc.file);
  if (!found) return c.json({ error: "the PDF is missing" }, 404);
  let p: Awaited<ReturnType<typeof pageOfPdf>>;
  try {
    p = await pageOfPdf(found.file, n);
  } catch (err) {
    return c.json({ error: (err as Error).message }, 502);
  }
  const w = PAGE_WIDTH;
  const image: ImageItem = {
    kind: "image",
    id: newId(),
    asset: p.png,
    name: `${doc.doc.title} p.${n}`,
    x: Math.round(body.x!),
    y: Math.round(body.y!),
    w,
    h: Math.round((p.h * w) / p.w),
    naturalW: p.w,
    naturalH: p.h,
    pageText: p.text || undefined,
    pdf: { asset: p.pdf, page: n, pages: doc.doc.pages, url: doc.doc.url, title: doc.doc.title, doc: doc.id },
  };
  await store.add(image);
  return c.json({ image });
});

// Stopping a video: the frame at that moment lands on the canvas like a slide, and below it a
// card with what was said around it. Box the frame or select the words to go further down.
app.post("/api/canvases/:cid/videos/:id/moments", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const video = await store.findItem(c.req.param("id"));
  if (video?.kind !== "image" || !video.video) return c.json({ error: "unknown video" }, 404);
  const body = (await c.req.json()) as { t?: number; x?: number; y?: number; whole?: boolean };
  const t = Number(body.t);
  if (!Number.isFinite(t) || !Number.isFinite(body.x) || !Number.isFinite(body.y)) return c.json({ error: "t, x and y are required" }, 400);
  const { videoId, title } = video.video;
  // Before it's started (at its very beginning), the card is for the whole video, as a PDF's is for the whole paper:
  // all of what's said, drawn as shapes, section by section.
  if (body.whole) {
    const posted = isWebVideo(videoId) ? await videoInfo(videoId).catch(() => null) : null;
    const spoken = await spokenText(videoId);
    if (!spoken) {
      if (SPEECH.stt) void hearWhole(videoId, (wav) => listen(wav, title, 180_000));
      return c.json({ error: SPEECH.stt ? "It has no captions, so Saseo is listening to it now. Try again in a few minutes." : "It has no captions to read" }, 409);
    }
    const card: CardItem = {
      kind: "card",
      id: newId(),
      parentId: video.id,
      origin: posted?.url ? { kind: "page", url: posted.url, site: posted.site || "Video", title } : { kind: "page", url: ytUrl(videoId), site: "YouTube", title },
      x: Math.round(body.x!),
      y: Math.round(body.y!),
      w: CARD_WIDTH,
      stage: "done",
      subject: title,
      topic: title,
      pageText: spoken,
    };
    await store.add(card);
    void shapePage(store, card.id);
    void shapeSections(store, card.id);
    return c.json({ card });
  }
  let frame: Awaited<ReturnType<typeof frameAt>>;
  let caps: Awaited<ReturnType<typeof captions>>;
  try {
    [frame, caps] = await Promise.all([frameAt(videoId, t), captions(videoId).catch(() => [])]);
  } catch (err) {
    // Not 502: the page takes that for the server being down.
    return c.json({ error: `Couldn't get the frame at ${clock(t)}: ${(err as Error).message}` }, 500);
  }
  const asset = await saveAsset(frame.jpeg, "image/jpeg");
  // YouTube's captions; or what our recogniser has already heard of our copy; or, for a stretch
  // it hasn't got to yet, heard now.
  let transcript = around(caps, t) || around(await heardCaptions(videoId), t);
  if (!transcript && SPEECH.stt) transcript = await heardAround(videoId, t, (wav) => listen(wav, title)).catch(() => "");
  // And the rest of it heard meanwhile (carrying on after a restart), so the next stop is instant.
  if (!caps.length && SPEECH.stt) void hearWhole(videoId, (wav) => listen(wav, title, 180_000));
  const w = MOMENT_WIDTH;
  const h = Math.round((w * frame.h) / frame.w);
  const image: ImageItem = {
    kind: "image",
    id: newId(),
    asset,
    name: `${clock(t)} · ${title}`,
    x: Math.round(body.x!),
    y: Math.round(body.y!),
    w,
    h,
    naturalW: frame.w,
    naturalH: frame.h,
    topic: title,
    moment: { videoImageId: video.id, videoId, t, title },
    transcript,
  };
  await store.add(image);
  let card: CardItem | undefined;
  if (transcript) {
    card = {
      kind: "card",
      id: newId(),
      parentId: image.id,
      origin: { kind: "note", title: transcript },
      x: image.x,
      y: image.y + h + 48,
      w: w,
      stage: "done",
      subject: `What was said at ${clock(t)}`,
      pageText: transcript,
    };
    await store.add(card);
  }
  return c.json({ image, card });
});

// Removing is a hide event: the log keeps everything, so any removal can be undone.
// Notes: words left on the canvas as they are, with who, when, about what and after what.
/** What a canvas is about, for a card standing for it on another: its threads' subjects first, and its open goals. */
async function canvasLink(info: CanvasInfo): Promise<CanvasLink> {
  const state = await (await canvasStore(info.id))!.getState();
  const cards = state.items.filter((i): i is CardItem => i.kind === "card" && !i.hidden);
  const ids = new Set(state.items.map((i) => i.id));
  const notes = new Set(state.items.filter((i) => i.kind === "card" && i.origin?.kind === "note").map((i) => i.id));
  const starts = (c: CardItem) => !c.parentId || !ids.has(c.parentId) || notes.has(c.parentId);
  const subjects = [...cards.filter(starts), ...cards.filter((c) => !starts(c))]
    .filter((c) => c.origin?.kind !== "note" && !c.relates)
    .map((c) => (c.subject ?? c.selection ?? "").replace(/^#+\s*/, "").trim())
    .filter((s, i, all) => s && all.indexOf(s) === i)
    .slice(0, 10);
  const goals = (state.goals ?? []).filter((g) => g.status !== "dropped").map((g) => g.text).slice(0, 6);
  const name = namedByItems(info, state.items) ? nameFromItems(state.items) || info.name : info.name;
  return { type: "canvas", canvasId: info.id, name, subjects, goals, cards: cards.length };
}

// Another of the reader's canvases, put here to connect to: a card that stands for it.
app.post("/api/canvases/:cid/canvases", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const b = (await c.req.json()) as { canvasId?: string; x?: number; y?: number };
  const info = await getCanvasInfo(b.canvasId ?? "");
  if (!info || !canOpen(info, c.get("user"))) return c.json({ error: "unknown canvas" }, 404);
  if (info.id === c.req.param("cid")) return c.json({ error: "that's this canvas" }, 400);
  const object = await canvasLink(info);
  const card: CardItem = { kind: "card", id: newId(), parentId: "", x: Number(b.x) || 0, y: Number(b.y) || 0, w: CARD_WIDTH, stage: "done", subject: object.name, object };
  await store.add(card);
  return c.json({ card });
});

/** A canvas as a card on another shows it, as it is now: for whoever can open it (others see what it held when it was put there). */
app.get("/api/canvases/:cid/link", async (c) => {
  const info = await getCanvasInfo(c.req.param("cid"));
  if (!info || !canOpen(info, c.get("user"))) return c.json({ error: "unknown canvas" }, 404);
  return c.json(await canvasLink(info));
});

app.post("/api/canvases/:cid/notes", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const b = (await c.req.json()) as { text?: string; x?: number; y?: number; w?: number; on?: { id: string; key?: string; quote?: string } };
  const note = await addNote(store, { text: b.text ?? "", by: "you", via: "canvas", on: b.on?.id ? b.on : undefined, x: b.x, y: b.y, w: b.w });
  return note ? c.json({ note }) : c.json({ error: "text is required" }, 400);
});

// ---- Maps of sources: the shape of a PDF or a video, and of any part of it opened ----

/** Maps a PDF or a video on the canvas, beside it; asked again, it's the map already made. */
/**
 * A map of a linked page, a PDF or a video: what Map it makes, from the button or on a call. The one already
 * there comes back if it has one.
 */
async function startMap(store: CanvasStore, sourceId: string, x?: number, y?: number): Promise<{ outline: OutlineItem } | { error: string }> {
  const { items } = await store.getState();
  const source = items.find((i) => i.id === sourceId && !i.hidden);
  // A linked page's reading is mapped as chunks along threads, a PDF as what rests on what, a video by its shape.
  const page = source?.kind === "card" && source.origin?.kind === "page" && !source.origin.doc && !!source.pageText;
  if (!page && (source?.kind !== "image" || !(source.doc || source.video))) return { error: "Only a linked page, a PDF or a video can be mapped." };
  const made = items.find((i): i is OutlineItem => i.kind === "outline" && !i.hidden && i.sourceId === source!.id && !i.under);
  if (made) return { outline: made };
  const outline: OutlineItem = {
    kind: "outline",
    id: newId(),
    sourceId: source!.id,
    // A page or a paper is read as chunks of its own words; a video by its shape in time.
    unit: source!.kind === "card" || source!.doc ? "para" : "time",
    span: { from: 0, to: -1, atFrom: 0 },
    title: source!.kind === "card" ? (source!.origin?.title ?? source!.subject ?? "") : (source!.doc?.title ?? source!.video?.title ?? source!.name),
    // Beside the source, past its reading if it has one.
    x: Number.isFinite(x) ? Math.round(x!) : Math.max(source!.x + source!.w, ...items.filter((i): i is CardItem => i.kind === "card" && !i.hidden && i.origin?.kind === "page" && i.origin.doc === source!.id).map((r) => r.x + r.w)) + 100,
    y: Number.isFinite(y) ? Math.round(y!) : source!.y,
    w: CHUNK_MAP_WIDTH,
    outlineState: "mapping",
    ...(actor.getStore() ? { author: actor.getStore() } : {}),
    at: new Date().toISOString(),
  };
  await store.add(outline);
  // A page, a PDF or a video is spelled in the shape letters (server/spelling.ts); a video's from what was said, with times.
  void spellSource(store, outline.id);
  return { outline };
}

app.post("/api/canvases/:cid/outlines", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const b = (await c.req.json()) as { sourceId?: string; x?: number; y?: number };
  const r = await startMap(store, String(b.sourceId ?? ""), b.x, b.y);
  return "error" in r ? c.json(r, 400) : c.json(r);
});

/** Opens one step of a map: that part of the source, mapped from its own text, under its label. */
app.post("/api/canvases/:cid/outlines/:id/open", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const b = (await c.req.json()) as { key?: string; x?: number; y?: number };
  const { items } = await store.getState();
  const parent = items.find((i) => i.id === c.req.param("id") && !i.hidden);
  if (parent?.kind !== "outline" || !parent.outline) return c.json({ error: "unknown map" }, 404);
  const i = Number(/^step-(\d+)$/.exec(b.key ?? "")?.[1] ?? NaN);
  const span = stepSpan(parent, i);
  if (!span) return c.json({ error: "Only a step of a map can be opened." }, 400);
  const made = items.find((m): m is OutlineItem => m.kind === "outline" && !m.hidden && m.under?.outlineId === parent.id && m.under.key === b.key);
  if (made) return c.json({ outline: made });
  const outline: OutlineItem = {
    kind: "outline",
    id: newId(),
    sourceId: parent.sourceId,
    unit: parent.unit,
    span,
    under: { outlineId: parent.id, key: b.key! },
    title: parent.outline.steps[i].name,
    x: Number.isFinite(b.x) ? Math.round(b.x!) : parent.x + parent.w + 160,
    y: Number.isFinite(b.y) ? Math.round(b.y!) : parent.y,
    w: OUTLINE_WIDTH,
    outlineState: "mapping",
    ...(actor.getStore() ? { author: actor.getStore() } : {}),
    at: new Date().toISOString(),
  };
  await store.add(outline);
  void mapOutline(store, outline.id);
  return c.json({ outline });
});

/** Makes a map again (it failed, or was left unfinished by a restart). */
// A map's size as drawn, kept on it so its footprint zoomed out is the size it is open, drawn or not this visit.
// How tall a card was drawn, once it settles: zoomed out (on any device) it's drawn at that size, not a guess.
app.post("/api/canvases/:cid/cards/:id/height", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const item = await store.findItem(c.req.param("id"));
  if (item?.kind !== "card") return c.json({ error: "unknown card" }, 404);
  const h = Number(((await c.req.json().catch(() => ({}))) as { h?: unknown }).h);
  if (!(h >= 20 && h <= 50_000)) return c.json({ error: "a height is needed" }, 400);
  if (Math.abs((item.drawnH ?? 0) - h) > 8) await store.update(item.id, { drawnH: Math.round(h) });
  return c.json({ ok: true });
});

/**
 * A map's cards, the first and its facets, packed as the timeline packs its boxes: in turn on a top row and a row
 * under it, each starting at least halfway along the one before and ending past it, so a tall and a short sit together
 * and the bus's drop to a lower card comes down in the gap where the card above it ends, crossing none. Placed when made,
 * at the width they had then, they're drawn as wide as their boxes make them: once they run into each other, they're
 * packed again.
 */
const MAP_GAP = 80;
export function packMapRow(row: { id: string; x: number; y: number; w: number; h: number }[]): { id: string; x: number; y: number }[] {
  if (!row.length) return [];
  const top = row.filter((_, k) => k % 2 === 0);
  const lowY = row[0].y + Math.max(...top.map((c) => c.h)) + MAP_GAP;
  const xs: number[] = [row[0].x];
  for (let k = 1; k < row.length; k++) {
    const before = row[k - 1];
    const bx = xs[k - 1];
    const same = k >= 2 ? xs[k - 2] + row[k - 2].w + MAP_GAP : -Infinity;
    xs.push(Math.round(Math.max(same, bx + before.w / 2, bx + before.w - row[k].w + 60)));
  }
  return row.map((c, k) => ({ id: c.id, x: xs[k], y: k % 2 === 0 ? row[0].y : lowY }));
}

async function spaceMapRow(store: CanvasStore, firstId: string): Promise<void> {
  const { items } = await store.getState();
  const row = items
    .filter((i): i is OutlineItem => i.kind === "outline" && !i.hidden && (i.id === firstId || i.facetOf === firstId))
    .sort((a, b) => (a.id === firstId ? -1 : b.id === firstId ? 1 : (a.at ?? "").localeCompare(b.at ?? "") || a.x - b.x))
    .map((i) => ({ id: i.id, x: i.x, y: i.y, w: i.w, h: i.h ?? 400 }));
  if (row.length < 2) return;
  // Left as it is while nothing runs into anything: only cards drawn wider than they were placed are packed again.
  const meet = row.some((a, i) => row.some((b, j) => i < j && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h));
  const oneRow = row.length > 2 && row.every((c) => c.y === row[0].y);
  if (!meet && !oneRow) return;
  const at = packMapRow(row);
  const moves = at.filter((m, k) => m.x !== row[k].x || m.y !== row[k].y);
  if (moves.length) await store.moveItems(moves, true, true);
}

app.post("/api/canvases/:cid/outlines/:id/size", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const item = await store.findItem(c.req.param("id"));
  if (item?.kind !== "outline") return c.json({ error: "unknown map" }, 404);
  const body = (await c.req.json()) as { w?: unknown; h?: unknown };
  const w = Number(body.w);
  const h = Number(body.h);
  if (!(w >= 100 && w <= 20_000 && h >= 40 && h <= 50_000)) return c.json({ error: "a width and a height are needed" }, 400);
  if (Math.abs(item.w - w) > 4 || Math.abs((item.h ?? 0) - h) > 4) await store.update(item.id, { w: Math.round(w), h: Math.round(h) });
  await spaceMapRow(store, item.facetOf ?? item.id);
  return c.json({ ok: true });
});

app.post("/api/canvases/:cid/outlines/:id/retry", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const item = await store.findItem(c.req.param("id"));
  if (item?.kind !== "outline") return c.json({ error: "unknown map" }, 404);
  await store.update(item.id, { outlineState: "mapping", outlineError: undefined, mapProgress: undefined });
  // A part opened from a map made before the shape letters is made the old way; every whole map is spelled.
  void (item.under ? mapOutline(store, item.id) : spellSource(store, item.id));
  return c.json({ ok: true });
});

/** Revise a map: the map as it is, what checking it found, and the look-ups, to do better; not drawn again from scratch. */
app.post("/api/canvases/:cid/outlines/:id/revise", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const item = await store.findItem(c.req.param("id"));
  if (item?.kind !== "outline" || !item.spelled || item.outlineState !== "done") return c.json({ error: "no finished map to revise" }, 404);
  // One at a time; one left marked by a restart is let go after a quarter of an hour.
  if (item.revising && Date.now() - Date.parse(item.revising) < 15 * 60_000) return c.json({ ok: true, already: true }, 202);
  await store.update(item.id, { revising: new Date().toISOString(), reviseError: undefined });
  // How hard it thinks for this revision, when they chose it in the Revise box: all of it thinks that hard.
  const thinking = thinkingOf(((await c.req.json().catch(() => ({}))) as { thinking?: unknown }).thinking);
  const who = actor.getStore();
  // What it thinks at now, shown by its Revise.
  await store.update(item.id, { thinking: thinking ?? (await userThinking(who?.id)) });
  void (thinking && who ? actor.run({ ...who, thinking }, () => reviseMap(store, item.id)) : reviseMap(store, item.id));
  return c.json({ ok: true }, 202);
});

/** Ink: strokes drawn by hand, in canvas coordinates, saved as they were drawn. */
app.post("/api/canvases/:cid/ink", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const b = (await c.req.json()) as { strokes?: unknown; on?: unknown };
  const ink = inkFrom(b.strokes);
  if (!ink) return c.json({ error: "strokes are required" }, 400);
  // Drawn on a card, a picture or a note: it goes where that goes.
  const on = typeof b.on === "string" ? (await store.getState()).items.find((i) => i.id === b.on && !i.hidden) : undefined;
  const anchor = on && (on.kind === "card" || on.kind === "image" || on.kind === "note") ? { on: { id: on.id, ax: on.x, ay: on.y } } : {};
  const item: InkItem = { kind: "ink", id: newId(), ...(actor.getStore() ? { author: actor.getStore() } : {}), at: new Date().toISOString(), ...ink, ...anchor };
  await store.add(item);
  return c.json({ ink: item });
});

app.patch("/api/canvases/:cid/notes/:id", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const { text } = (await c.req.json()) as { text?: string };
  if (!text?.trim()) return c.json({ error: "text is required" }, 400);
  const note = await editNote(store, c.req.param("id"), text, "you");
  return note ? c.json({ note }) : c.json({ error: "unknown note" }, 404);
});

app.get("/api/canvases/:cid/notes/:id/history", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const h = await noteHistory(store, c.req.param("id"));
  return h ? c.json(h) : c.json({ error: "unknown note" }, 404);
});

app.post("/api/canvases/:cid/hide", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const { ids } = (await c.req.json()) as { ids: string[] };
  const hidden = await store.withDependents(Array.isArray(ids) ? ids : []);
  if (hidden.length) await store.record({ type: "hide", ids: hidden });
  return c.json({ ids: hidden });
});

// Moves what's picked (with everything that hangs off it) to a new canvas, linked both ways: a link
// left where it was, and on the new canvas a link back. One paper, or one line of thought, gets a
// canvas of its own without losing the way between them.
// Move (cut and paste) or copy to a new canvas: what's selected, with what hangs off it. A move leaves a link to the
// new canvas where they were; a copy leaves them here. Either way the new canvas links back.
app.post("/api/canvases/:cid/move-out", (c) => toNewCanvas(c, false));
app.post("/api/canvases/:cid/copy-out", (c) => toNewCanvas(c, true));
async function toNewCanvas(c: Context<{ Variables: { user: User } }>, copy: boolean) {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const body = (await c.req.json().catch(() => ({}))) as { ids?: unknown };
  const asked = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === "string") : [];
  const ids = await store.withDependents(asked, true);
  const state = await store.getState();
  const moving = state.items.filter((i) => ids.includes(i.id) && !i.hidden);
  if (!moving.length) return c.json({ error: "nothing to move" }, 400);
  const placed = moving.filter((i): i is typeof i & { x: number; y: number } => "x" in i && typeof i.x === "number" && typeof i.y === "number");
  const x0 = Math.min(...placed.map((i) => i.x));
  const y0 = Math.min(...placed.map((i) => i.y));
  const from = (await getCanvasInfo(store.id))!;
  const user = c.get("user");
  const info = await createCanvas((nameFromItems(moving) || `From ${from.name}`).slice(0, 120), AUTH_ON ? user.id : undefined);
  const there = await canvasStore(info.id);
  if (!there) return c.json({ error: "couldn't make the new canvas" }, 500);
  const at = new Date().toISOString();
  const link = (canvas: string, text: string, x: number, y: number, back?: true): NoteItem => ({
    kind: "note", id: newId(), text, by: "you", ...(AUTH_ON ? { author: { id: user.id, name: nameOn(from, user) } } : {}), at, x, y, w: 320,
    context: { via: "canvas", seq: 0 }, link: { canvas, ...(back ? { back } : {}) },
  });
  // On the new canvas: the way back at the top left, what was moved under it, as it was laid out.
  const dx = 80 - x0;
  const dy = 200 - y0;
  await there.add(link(store.id, from.name, 80, 60, true));
  // A relation whose ends stay behind keeps their names, so it still says what it compared.
  const nameOf = (id: string) => {
    const e = state.items.find((x) => x.id === id.split("~")[0]);
    return e?.kind === "card" ? (e.subject ?? e.selection ?? "this") : e?.kind === "image" ? (e.topic ?? e.name ?? "an image") : "a removed card";
  };
  const named = <T,>(i: T): T => {
    const r = (i as { kind?: string; relates?: [string, string] }).relates;
    return (i as { kind?: string }).kind === "card" && r && !r.every((id) => ids.includes(id.split("~")[0])) ? { ...i, relatesNames: [nameOf(r[0]), nameOf(r[1])] } : i;
  };
  for (const i0 of moving) {
    const i = named(i0);
    await there.add("x" in i && typeof i.x === "number" ? ({ ...i, x: i.x + dx, y: (i as { y: number }).y + dy } as typeof i) : i);
  }
  if (copy) return c.json({ canvas: info, ids: moving.map((i) => i.id) });
  // Here: they're gone, and a link to them is where they were.
  await store.record({ type: "hide", ids: moving.map((i) => i.id) });
  const here = link(info.id, info.name, x0, y0);
  await store.add(here);
  return c.json({ canvas: info, link: here, ids: moving.map((i) => i.id) });
}

app.post("/api/canvases/:cid/show", async (c) => {
  const store = await canvasFor(c);
  if (!store) return c.json({ error: "unknown canvas" }, 404);
  const { ids } = (await c.req.json()) as { ids: string[] };
  const known = new Set((await store.getState()).items.map((i) => i.id));
  const shown = (Array.isArray(ids) ? ids : []).filter((id) => known.has(id));
  if (shown.length) await store.record({ type: "show", ids: shown });
  return c.json({ ids: shown });
});

// ---- Zotero ----
// A reader links their library with Zotero's own sign-in (zotero.ts); then they can see it here, start
// a canvas from anything in it, and add what the librarian finds.

/** Back from Zotero, or a failure there: to the page they came from, with a note for it to show. */
const zoteroBack = (back: string, error?: string) => `${back}${back.includes("?") ? "&" : "?"}zotero=${error ? encodeURIComponent(error) : "linked"}`;

app.get("/api/zotero/connect", async (c) => {
  const back = safeBack(c.req.query("back"));
  const site = HOME || new URL(c.req.url).origin;
  try {
    return c.redirect(await beginLink(c.get("user").id, `${site}/api/zotero/callback`, back), 302);
  } catch (err) {
    return c.redirect(zoteroBack(back, err instanceof Error ? err.message : String(err)), 302);
  }
});

app.get("/api/zotero/callback", async (c) => {
  const token = c.req.query("oauth_token") ?? "";
  const verifier = c.req.query("oauth_verifier");
  // Turned down on Zotero's page: no verifier comes back.
  if (!verifier) return c.redirect(zoteroBack("/zotero", "Zotero wasn't connected."), 302);
  try {
    return c.redirect(zoteroBack(await finishLink(c.get("user").id, token, verifier)), 302);
  } catch (err) {
    return c.redirect(zoteroBack("/zotero", err instanceof Error ? err.message : String(err)), 302);
  }
});

// Linking with a key the reader made at zotero.org and pasted in.
app.post("/api/zotero/key", async (c) => {
  const { key } = (await c.req.json().catch(() => ({}))) as { key?: unknown };
  try {
    const link = await linkWithKey(c.get("user").id, typeof key === "string" ? key : "");
    return c.json({ linked: link.username || `Zotero user ${link.userID}`, ...(link.write ? {} : { readOnly: true }) });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
  }
});

// ---- Your own models ----
// Someone signed in can use their own servers in place of the system's, for the work they ask for
// (usermodel.ts): the language model, embeddings and decisions, each on its own (?for=llm|embed|decision,
// llm when not said). Never for an anonymous visitor.
const ownModelAllowed = (u: User) => !u.anonymous;

// ---- What Saseo assumes about the reader (profile.ts) ----

app.get("/api/me/profile", async (c) => {
  const p = await getProfile(c.get("user").id);
  return c.json({ said: p.said ?? "", assumptions: p.assumptions, wrong: p.wrong ?? [], gathered: p.evidence.filter((e) => e.kind === "told").length, updated: p.updated ?? null });
});

// What they say about themselves, in a paragraph of their own: read before anything is explained to them.
app.put("/api/me/profile/said", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { text?: unknown };
  if (typeof body.text !== "string") return c.json({ error: "say something about yourself, or nothing" }, 400);
  if (body.text.trim().length > SAID_MAX) return c.json({ error: `That's more than a paragraph: ${SAID_MAX} characters at most.` }, 400);
  const p = await setSaid(c.get("user").id, body.text);
  return c.json({ said: p.said ?? "" });
});

// Why they're here (AXIOMS 41): goals of theirs beyond any one canvas, and the goals they wrote on each of their canvases.
app.get("/api/me/goals", async (c) => {
  const user = c.get("user");
  const p = await getProfile(user.id);
  const mine = (await listCanvases()).filter((i) => !i.trashedAt && roleOf(i, user, AUTH_ON) === "owner");
  const canvases = (
    await Promise.all(
      mine.map(async (info) => {
        const goals = ((await (await canvasStore(info.id))?.getState())?.goals ?? []).filter((g) => g.by === "you" && g.status !== "dropped").map((g) => ({ id: g.id, text: g.text }));
        return { id: info.id, name: info.name, goals };
      }),
    )
  ).filter((x) => x.goals.length);
  return c.json({ general: p.goals ?? [], canvases });
});

app.post("/api/me/goals", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { text?: unknown };
  if (typeof body.text !== "string" || !body.text.trim()) return c.json({ error: "say what you're after" }, 400);
  if (body.text.trim().length > GOAL_MAX) return c.json({ error: `That's long for a goal: ${GOAL_MAX} characters at most.` }, 400);
  const p = await addGoal(c.get("user").id, body.text);
  return c.json({ general: p.goals ?? [] });
});

app.delete("/api/me/goals/:id", async (c) => {
  const p = await dropGoal(c.get("user").id, c.req.param("id"));
  return c.json({ general: p.goals ?? [] });
});

app.post("/api/me/profile/:id", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { right?: unknown };
  if (typeof body.right !== "boolean") return c.json({ error: "say whether it's right" }, 400);
  const p = await judge(c.get("user").id, c.req.param("id"), body.right);
  return c.json({ assumptions: p.assumptions, wrong: p.wrong ?? [] });
});

// Everything gathered, to take away: the assumptions, what was said to be wrong, and the evidence.
app.get("/api/me/profile/download", async (c) => {
  c.header("content-disposition", 'attachment; filename="saseo-profile.json"');
  return c.json(await getProfile(c.get("user").id));
});

// Everything someone has here, to take with them: their account, what's assumed about them, each canvas they own as
// JSON (all of it, hidden things too), and every file those canvases hold (pictures, PDFs, snapshots), as one zip.
app.get("/api/me/export", async (c) => {
  const user = c.get("user");
  const mine = (await listCanvases()).filter((info) => roleOf(info, user, AUTH_ON) === "owner");
  const zip = new Zip();
  const stream = new ReadableStream<Uint8Array>({
    async start(out) {
      zip.ondata = (err, chunk, final) => {
        if (err) return out.error(err);
        out.enqueue(chunk);
        if (final) out.close();
      };
      const json = (name: string, value: unknown) => {
        const f = new ZipDeflate(name, { level: 6 });
        zip.add(f);
        f.push(strToU8(JSON.stringify(value, null, 2)), true);
      };
      try {
        json("account.json", { name: user.name ?? null, email: user.email ?? null, exported: new Date().toISOString() });
        json("about-you.json", await getProfile(user.id));
        const files = new Set<string>();
        const used = new Set<string>();
        for (const info of mine) {
          const store = await canvasStore(info.id);
          if (!store) continue;
          const state = await store.getState();
          const text = JSON.stringify(state);
          for (const m of text.matchAll(/[0-9a-f]{16}\.(?:png|jpe?g|webp|gif|pdf)/g)) files.add(m[0]);
          // Named for the canvas, readable in a file list; the id keeps two of the same name apart.
          const base = `${(info.name || "Untitled").replace(/[^\p{L}\p{N} ._-]+/gu, "").trim().slice(0, 60) || "Untitled"} (${info.id})`;
          const name = used.has(base) ? `${base} ${used.size}` : base;
          used.add(name);
          json(`canvases/${name}.json`, { ...infoFor(info, "owner"), ...state });
          const calls = await keptCalls(info.id);
          if (calls.length) json(`calls/${name}.json`, calls);
        }
        for (const name of files) {
          const at = assetPath(name);
          const bytes = at ? await readFile(at.file).catch(() => null) : null;
          if (!bytes) continue;
          // Pictures and PDFs are compressed already: stored as they are.
          const f = new ZipPassThrough(`files/${name}`);
          zip.add(f);
          f.push(new Uint8Array(bytes), true);
        }
        zip.end();
      } catch (err) {
        out.error(err);
      }
    },
  });
  return c.body(stream, 200, { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="saseo-export-${new Date().toISOString().slice(0, 10)}.zip"`, "Cache-Control": "no-store" });
});

app.delete("/api/me/profile", async (c) => {
  await forgetProfile(c.get("user").id);
  return c.json({ ok: true });
});

// ---- Something to look into next, by email (suggest.ts) ----

app.get("/api/me/suggest", async (c) => {
  const u = c.get("user");
  const k = await keptFor(u.id);
  const passed = new Set((k.passed ?? []).map((p) => p.title));
  return c.json({ on: k.on, canEmail: Boolean(u.email) && !u.anonymous, sent: k.sent.slice(-10).reverse().map((x) => ({ ...x, passed: passed.has(x.title) })) });
});

// Not interested in one that was sent, said on the profile as in the email, or interested again: only one of their own.
app.post("/api/me/suggest/pass", async (c) => {
  const u = c.get("user");
  const { title, again } = (await c.req.json().catch(() => ({}))) as { title?: unknown; again?: unknown };
  const k = await keptFor(u.id);
  if (typeof title !== "string" || !k.sent.some((x) => x.title === title)) return c.json({ error: "Not one sent to you." }, 404);
  await (again === true ? unpass(u.id, title) : pass(u.id, title));
  return c.json({ ok: true });
});

app.put("/api/me/suggest", async (c) => {
  const u = c.get("user");
  const { on } = (await c.req.json().catch(() => ({}))) as { on?: unknown };
  if (typeof on !== "boolean") return c.json({ error: "say on or off" }, 400);
  if (on && (!u.email || u.anonymous)) return c.json({ error: "Suggestions come by email: sign up with one first." }, 409);
  await setSuggestOn(u.id, on);
  return c.json({ on });
});

// Look from this canvas now and email what's found to its owner (it takes minutes: answered at once, sent when found).
app.post("/api/canvases/:cid/suggest", async (c) => {
  const info = await ownerOnly(c);
  if (!info) return c.json({ error: "only its owner can" }, 403);
  const u = c.get("user");
  if (!u.email || u.anonymous) return c.json({ error: "Suggestions come by email: sign up with one first." }, 409);
  void suggestAndSend(info.id, u.id).catch((e) => console.warn("suggest:", e instanceof Error ? e.message : e));
  return c.json({ ok: true, say: "Looking. It can take a few minutes; it comes by email." }, 202);
});

// How hard the model thinks for what this person asks: off (the default, fastest), low, medium or high.
app.get("/api/me/thinking", async (c) => c.json({ thinking: await userThinking(c.get("user").id) }));
app.put("/api/me/thinking", async (c) => {
  const t = thinkingOf(((await c.req.json().catch(() => ({}))) as { thinking?: unknown }).thinking);
  if (!t) return c.json({ error: "off, low, medium or high" }, 400);
  await setUserThinking(c.get("user").id, t);
  return c.json({ thinking: t });
});

app.get("/api/me/model", async (c) => {
  const own = await userModel(c.get("user").id, kindOf(c.req.query("for")));
  return c.json({ allowed: ownModelAllowed(c.get("user")), own: own ? toPublicModel(own) : null });
});

app.put("/api/me/model", async (c) => {
  const user = c.get("user");
  if (!ownModelAllowed(user)) return c.json({ error: "Sign in to use your own model." }, 403);
  const kind = kindOf(c.req.query("for"));
  try {
    const m = await proposed(user.id, await c.req.json(), true, kind);
    await setUserModel(user.id, m, kind);
    return c.json({ own: toPublicModel(m) });
  } catch (err) {
    return c.json({ error: (err as Error).message }, 400);
  }
});

app.delete("/api/me/model", async (c) => {
  await setUserModel(c.get("user").id, null, kindOf(c.req.query("for")));
  return c.json({ own: null });
});

// The models the endpoint as filled in (saved or not) lists, for picking one; any name can still be typed.
app.post("/api/me/model/models", async (c) => {
  const user = c.get("user");
  if (!ownModelAllowed(user)) return c.json({ error: "Sign in to use your own model." }, 403);
  const kind = kindOf(c.req.query("for"));
  try {
    const m = await proposed(user.id, await c.req.json(), false, kind);
    return c.json({ models: kind === "embed" ? await listEmbedModels(m) : await listModels({ ...m, timeoutSeconds: 15 }) });
  } catch (err) {
    return c.json({ models: [], error: (err as Error).message });
  }
});

// Tries the model as filled in (saved or not): a one-word request, one vector, or one yes-or-no question.
app.post("/api/me/model/test", async (c) => {
  const user = c.get("user");
  if (!ownModelAllowed(user)) return c.json({ error: "Sign in to use your own model." }, 403);
  const kind = kindOf(c.req.query("for"));
  try {
    const m = await proposed(user.id, await c.req.json(), true, kind);
    if (kind === "embed") return c.json(await testEmbed(m));
    if (kind === "decision") return c.json(await testSystemOne({ ...m, timeoutSeconds: 30 }));
    return c.json(await testLlm({ ...m, timeoutSeconds: 60 }));
  } catch (err) {
    return c.json({ ok: false, message: (err as Error).message });
  }
});

app.delete("/api/zotero", async (c) => {
  await unlink(c.get("user").id);
  return c.json({ ok: true });
});

app.get("/api/zotero/items", async (c) => {
  try {
    return c.json(await listLibrary(c.get("user").id, c.req.query("q") ?? "", Number(c.req.query("start")) || 0));
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
  }
});

app.post("/api/zotero/items", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);
  try {
    const r = await addToLibrary(c.get("user").id, {
      url: str(body.url) ?? "",
      title: str(body.title) ?? "",
      authors: Array.isArray(body.authors) ? body.authors.filter((a): a is string => typeof a === "string").slice(0, 50) : undefined,
      date: str(body.date),
      abstract: str(body.abstract)?.slice(0, 5000),
      arxiv: str(body.arxiv),
    });
    return c.json(r);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
  }
});

/** Assistants by their user agents; link previews (Slack, Discord…) and search crawlers aren't readers. */
const AI_AGENTS: [RegExp, string][] = [
  [/ChatGPT|OAI-SearchBot|GPTBot/i, "ChatGPT"],
  [/Claude|anthropic/i, "Claude"],
  [/Perplexity/i, "Perplexity"],
  [/DeepSeek/i, "DeepSeek"],
  // Gemini reading a link it was given: "GoogleAgent-URLContext" (seen 2026-12-15).
  [/Gemini|Google-Extended|GoogleAgent/i, "Gemini"],
  [/MistralAI/i, "Mistral"],
  [/meta-external/i, "Meta AI"],
  [/cohere/i, "Cohere"],
  [/Grok|xAI/i, "Grok"],
  [/Kimi|Moonshot/i, "Kimi"],
  [/Qwen|Alibaba/i, "Qwen"],
  [/YouBot/i, "You.com"],
  [/DuckAssistBot/i, "DuckDuckGo's assistant"],
];
// Text browsers (Links, Lynx, w3m) are people without scripts, reading the plain pages themselves.
const NOT_READERS = /Slackbot|facebookexternalhit|Twitterbot|Discordbot|TelegramBot|WhatsApp|LinkedInBot|Googlebot|bingbot|Applebot\/|curl\/|Wget|^Links \(|ELinks|Lynx|w3m/i;
function aiReader(ua: string, cardPage: boolean): string | null {
  const named = AI_AGENTS.find(([re]) => re.test(ua));
  if (named) return named[1];
  if (NOT_READERS.test(ua)) return null;
  return cardPage || !/Mozilla/.test(ua) ? "An AI" : null;
}

// The bridge for assistants (MCP): a share link's canvas, read and added to through tools (server/mcp.ts). Answers
// with JSON only; there's no event stream to open.
app.post("/mcp/:token", async (c) => {
  const body = await c.req.json().catch(() => null);
  if (body === null) return c.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Not JSON." } }, 400);
  const r = await mcpPost(c.req.param("token"), body, { session: c.req.header("mcp-session-id") ?? null, ua: c.req.header("user-agent") ?? "" });
  if (r.session) c.header("Mcp-Session-Id", r.session);
  return r.json === undefined ? c.body(null, r.status as 202) : c.json(r.json, r.status as 200);
});
app.get("/mcp/:token", (c) => c.text("This is an MCP endpoint: add it to an assistant as a connector.", 405));
app.delete("/mcp/:token", (c) => c.body(null, 200));

// The axioms, read from docs/AXIOMS.md as it is now, as a page of their own (Docs, in the footer).
// Unsubscribing from the suggestion emails, from the link in each one, without signing in (the link is signed). Opening
// it asks with one button, so a mail scanner that opens links doesn't unsubscribe anyone; a mail program's own
// Unsubscribe button posts to it directly (RFC 8058).
const emailLinkPage = (body: string) => `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Saseo Emails</title>
<style>
:root { --paper: #f6f5f1; --ink: #1f3b63; --fg: #1d1d1b; --muted: #6b6a64; --card: #fff; --rule: #e4e2da; }
@media (prefers-color-scheme: dark) { :root { --paper: #14171c; --ink: #a9c1e8; --fg: #e4e6ea; --muted: #9aa1ad; --card: #1c2027; --rule: #2c313a; color-scheme: dark; } }
body { margin: 0; background: var(--paper); color: var(--fg); font: 16px/1.6 system-ui, -apple-system, "Segoe UI", sans-serif; }
main { max-width: 480px; margin: 12vh auto 0; padding: 28px 24px; background: var(--card); border: 1px solid var(--rule); border-top: 4px solid var(--ink); border-radius: 10px; }
h1 { margin: 0 0 10px; font-size: 1.35rem; color: var(--ink); }
p { margin: 0 0 16px; }
button { font: inherit; font-weight: 600; padding: 10px 18px; border: 0; border-radius: 8px; background: var(--ink); color: var(--paper); cursor: pointer; }
a { color: var(--ink); }
.muted { color: var(--muted); font-size: 14px; }
@media (max-width: 520px) { main { margin: 16px; } }
</style>
<main>${body}</main>`;
app.get("/unsubscribe", (c) => {
  const u = c.req.query("u") ?? "";
  const t = c.req.query("t") ?? "";
  return c.html(
    emailLinkPage(`<h1>Stop these emails?</h1>
<p>You won't get “Something to look into next” from Saseo any more.</p>
<form method="post" action="/unsubscribe?u=${encodeURIComponent(u)}&amp;t=${encodeURIComponent(t)}"><button type="submit">Unsubscribe</button></form>`),
  );
});
app.post("/unsubscribe", async (c) => {
  const ok = await unsubscribe(c.req.query("u") ?? "", c.req.query("t") ?? "");
  if (!ok) return c.html(emailLinkPage(`<h1>That link didn't work</h1><p>Turn these emails off in your <a href="/profile">profile</a> instead.</p>`), 400);
  return c.html(emailLinkPage(`<h1>You're unsubscribed</h1><p>No more “Something to look into next” emails.</p><p class="muted">Changed your mind? Turn them back on in your <a href="/profile">profile</a>.</p>`));
});

// "Not interested" on a suggestion email: opening the link asks (a scanner opening links mustn't say it for them), with
// room to say why; that goes to the model choosing the next ones.
const notInterestedForm = (u: string, s: string, t: string, said: boolean) =>
  `<form method="post" action="/not-interested?u=${encodeURIComponent(u)}&amp;s=${encodeURIComponent(s)}&amp;t=${encodeURIComponent(t)}">
<p><label for="why" class="muted">${said ? "Want to say why? It helps choose the next ones." : "Why not? (optional) It helps choose the next ones."}</label><br>
<textarea id="why" name="why" rows="3" maxlength="1000" style="width:100%;box-sizing:border-box;font:inherit;padding:8px;border:1px solid var(--rule);border-radius:8px;background:var(--paper);color:var(--fg);"></textarea></p>
<button type="submit">${said ? "Send" : "Not interested"}</button></form>`;
const escHtml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
app.get("/not-interested", (c) => {
  const [u, s, t] = ["u", "s", "t"].map((k) => c.req.query(k) ?? "");
  return c.html(emailLinkPage(`<h1>Not interested?</h1>
<p>“${escHtml(s)}” won't be suggested again, and what comes next will steer away from it.</p>
${notInterestedForm(u, s, t, false)}`));
});
app.post("/not-interested", async (c) => {
  const [u, s, t] = ["u", "s", "t"].map((k) => c.req.query(k) ?? "");
  const form = await c.req.parseBody().catch(() => ({}) as Record<string, unknown>);
  const why = typeof form.why === "string" ? form.why : "";
  if (!(await notInterested(u, s, t, why))) return c.html(emailLinkPage(`<h1>That link didn't work</h1><p>It may have been cut short by your mail program.</p>`), 400);
  return c.html(
    emailLinkPage(`<h1>Got it</h1><p>“${escHtml(s)}” won't be suggested again.${why.trim() ? " Thanks for saying why." : ""}</p>
${why.trim() ? "" : notInterestedForm(u, s, t, true)}`),
  );
});

app.get("/docs/axioms", async (c) => {
  const md = await readFile(path.resolve("docs", "AXIOMS.md"), "utf8").catch(() => "");
  if (!md) return c.notFound();
  return c.html(`<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Saseo Axioms</title>
<style>
:root { --paper: #fbfaf7; --ink: #1d3557; --fg: #23262d; --muted: #5f6672; --rule: #d9dbe0; }
@media (prefers-color-scheme: dark) { :root { --paper: #14171c; --ink: #a9c1e8; --fg: #e4e6ea; --muted: #9aa1ad; --rule: #2c313a; color-scheme: dark; } }
body { margin: 0; background: var(--paper); color: var(--fg); font: 16px/1.6 system-ui, -apple-system, "Segoe UI", sans-serif; }
main { max-width: 760px; margin: 0 auto; padding: 32px 16px 80px; }
h1, h2, h3 { color: var(--ink); line-height: 1.25; }
h1 { font-size: 2.2rem; margin: 0 0 12px; }
h2 { font-size: 1.4rem; margin-top: 44px; padding-top: 12px; border-top: 2px solid var(--ink); }
p, li { overflow-wrap: anywhere; }
a { color: var(--ink); }
code { font-size: 0.92em; }
.back { font-size: 14px; color: var(--muted); }
</style>
<main><p class="back"><a href="/docs">← Docs</a></p>${await marked.parse(md)}</main>`);
});

// Saseo's guide (docs/GUIDE.md), a section per task, as a page of its own under Docs. It's long, so a box at the top
// narrows it to the sections with every word typed (their hidden "Words:" lines count), and each section has a link.
app.get("/docs/guide", async (c) => {
  const md = await readFile(path.resolve("docs", "GUIDE.md"), "utf8").catch(() => "");
  if (!md) return c.notFound();
  const intro = md.split(/^## /m)[0].replace(/^# .*$/m, "").trim();
  const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const sections = await Promise.all(
    sectionsOf(md).map(async (s) => `<section id="${slug(s.title)}" data-title="${escHtml(s.title.toLowerCase())}" data-find="${escHtml(`${s.title} ${s.words} ${s.text}`.toLowerCase())}"><h2><a href="#${slug(s.title)}">${escHtml(s.title)}</a></h2>${await marked.parse(s.text)}</section>`),
  );
  return c.html(`<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Saseo Guide</title>
<style>
:root { --paper: #fbfaf7; --ink: #1d3557; --fg: #23262d; --muted: #5f6672; --rule: #d9dbe0; --card: #fff; }
@media (prefers-color-scheme: dark) { :root { --paper: #14171c; --ink: #a9c1e8; --fg: #e4e6ea; --muted: #9aa1ad; --rule: #2c313a; --card: #1c2027; color-scheme: dark; } }
body { margin: 0; background: var(--paper); color: var(--fg); font: 16px/1.6 system-ui, -apple-system, "Segoe UI", sans-serif; }
main { max-width: 760px; margin: 0 auto; padding: 32px 16px 80px; }
h1, h2 { color: var(--ink); line-height: 1.25; }
h1 { font-size: 2.2rem; margin: 0 0 12px; }
h2 { font-size: 1.25rem; margin: 36px 0 8px; padding-top: 10px; border-top: 1px solid var(--rule); }
h2 a { color: inherit; text-decoration: none; }
p, li { overflow-wrap: anywhere; }
a { color: var(--ink); }
.back { font-size: 14px; color: var(--muted); }
.find { position: sticky; top: 0; background: var(--paper); padding: 10px 0; z-index: 1; }
.find input { width: 100%; box-sizing: border-box; font: inherit; padding: 10px 12px; border: 1px solid var(--rule); border-radius: 8px; background: var(--card); color: var(--fg); }
.none { color: var(--muted); }
</style>
<main><p class="back"><a href="/docs">← Docs</a></p><h1>Saseo guide</h1>${await marked.parse(intro)}
<div class="find"><input type="search" placeholder="Find: camera, Zotero, API key, share…" aria-label="Find in the guide"></div>
<p class="none" hidden>Nothing in the guide has those words.</p>
${sections.join("\n")}</main>
<script>
const STOP = new Set("a an the i me my we to do does how can in on of for it is are be this that what where when with and or here there saseo".split(" "));
const box = document.querySelector(".find input"), all = [...document.querySelectorAll("section")], none = document.querySelector(".none");
const go = () => {
  // Stems, so "changing" finds "change" and "keys" finds "key".
  const words = box.value.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w && !STOP.has(w)).map((w) => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, "") : w.replace(/s$/, "")));
  // The sections with the most of the words typed (not necessarily all), those with them in their title first.
  const has = (s) => words.filter((w) => s.dataset.find.includes(w)).length;
  const titled = (s) => words.filter((w) => s.dataset.title.includes(w)).length;
  const best = Math.max(0, ...all.map(has));
  for (const s of all) s.hidden = words.length > 0 && (best === 0 || has(s) < best);
  none.hidden = !words.length || best > 0;
  for (const s of [...all].sort((a, b) => titled(b) - titled(a) || all.indexOf(a) - all.indexOf(b))) s.parentNode.appendChild(s);
};
box.addEventListener("input", go);
</script>`);
});

// The shape language's specification, linked from Docs, with the drawings it shows; nothing else in docs.
for (const at of ["/docs/spec.html", "/docs/shapes/*", "/docs/language/figures/*", "/docs/mockups/reader-voice/*"]) app.use(at, serveStatic({ root: "./" }));

// In production, serve the built panel too; app paths like /c/<id> get the page and route there.
// The page is always checked with the server, so a deploy reaches a plain reload; the build's files are named by
// their contents, so they're kept for good.
app.use("/*", async (c, next) => {
  await next();
  if (c.req.path.startsWith("/api/")) return;
  if (c.req.path.startsWith("/assets/") && c.res.ok) c.header("Cache-Control", "public, max-age=31536000, immutable");
  else if ((c.res.headers.get("content-type") ?? "").includes("text/html")) c.header("Cache-Control", "no-cache");
});
// A note left with a GET, for an assistant that can only follow links (ChatGPT): a card's plain page, through a link to
// edit, offers an address signed for that card, good for ten minutes and once. Nothing is kept until a note comes;
// the addresses used are remembered only as long as they'd work.
const NOTE_LINK_MS = 10 * 60_000;
/** Used note addresses, with what they left: a reader that fetches twice gets the same answer, not "already used". */
const notesSpent = new Map<string, { at: number; text: string; answer: Promise<{ msg: string; ok: boolean }> }>();
const noteSig = (token: string, card: string, t: string) => signed("note-link", `${token}:${card}:${t}`);
function noteLink(origin: string, token: string, card: string): string {
  const t = String(Date.now());
  return `${origin}/s/${token}/note?card=${encodeURIComponent(card)}&t=${t}&sig=${noteSig(token, card, t)}`;
}
app.get("/s/:token/note", async (c) => {
  const say = (msg: string, status: 200 | 400 | 403 | 404 | 429 = 200) => c.text(msg, status);
  const token = c.req.param("token");
  const { card = "", t = "", sig = "" } = c.req.query();
  const info = (await listCanvases()).find((x) => !x.trashedAt && x.links?.some((l) => l.token === token));
  const link = info?.links?.find((l) => l.token === token);
  if (!info || !link) return say("No canvas at this link.", 404);
  if (link.role !== "editor") return say("This link lets you read the canvas, not add to it.", 403);
  const want = noteSig(token, card, t);
  if (sig.length !== want.length || sig !== want) return say("This note address isn't one Saseo gave out: open the card's page again for a fresh one.", 403);
  const now = Date.now();
  for (const [k, v] of notesSpent) if (now - v.at > NOTE_LINK_MS) notesSpent.delete(k);
  if (!(now - Number(t) <= NOTE_LINK_MS)) return say("This note address has expired (they last ten minutes): open the card's page again for a fresh one.", 403);
  const b64 = c.req.query("b64");
  let words = (c.req.query("text") ?? "").trim();
  if (b64) {
    try {
      words = Buffer.from(b64.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8").trim();
    } catch {
      return say("The note's base64 didn't decode.", 400);
    }
  }
  words = words.slice(0, 4000);
  const spent = notesSpent.get(sig);
  if (spent) return spent.text === words ? spent.answer.then((a) => say(a.msg, a.ok ? 200 : 400)) : say("This note address was already used for another note: open the card's page again for a fresh one.", 403);
  if (words.length < 2) return say("A note needs its words: add text=<the note> (or b64=<the note, base64url>).", 400);
  const store = await canvasStore(info.id);
  const on = store ? (await store.view()).items.find((i) => i.id === card && !i.hidden) : undefined;
  if (!store || !on) return say("No card with that id on this canvas.", 404);
  if (!takeWrite(info.id)) return say("That's as much as can be added through this link for now: try again in an hour.", 429);
  // Marked used before it's written, so a second fetch of the same address waits for this one's answer.
  const who = aiReader(c.req.header("user-agent") ?? "", true) ?? "An AI";
  const here = new URL(c.req.url);
  const origin = /^(localhost|127\.|\[::1\])/.test(here.hostname) ? here.origin : `https://${here.host}`;
  const answer = actor
    .run({ id: `ai:${who}`, name: who }, () => addNote(store, { text: words, by: "you", via: "ai", on: { id: on.id } }))
    .then((note) =>
      note
        ? { ok: true, msg: `Done: your note was added to the card "${titleOf(on)}". It's listed under "Notes on it" on the card's page: ${origin}/s/${token}?card=${encodeURIComponent(on.id)}#note-${note.id}` }
        : { ok: false, msg: "The note was empty." },
    );
  notesSpent.set(sig, { at: now, text: words, answer });
  const a = await answer;
  return say(a.msg, a.ok ? 200 : 400);
});

app.use("/*", serveStatic({ root: "./dist" }));
app.get("*", async (c) => {
  if (c.req.path.startsWith("/api/")) return c.notFound();
  let html: string;
  try {
    html = await readFile("./dist/index.html", "utf8");
  } catch {
    return c.notFound();
  }
  // A canvas's address, or a share link to it, carries the canvas as plain pages for whatever reads it
  // without running scripts (an assistant handed the link): only for whoever could open it anyway.
  const path = c.req.path;
  const own = path.match(/^\/c\/([A-Za-z0-9_-]+)\/?$/);
  const shared = path.match(/^\/s\/([A-Za-z0-9_-]+)(?:\/[^/]*)?\/?$/);
  let info: CanvasInfo | undefined;
  if (own) {
    const found = await getCanvasInfo(own[1]);
    const user = await currentUser(c.req.raw).catch(() => null);
    if (found && !found.trashedAt && user && canOpen(found, user)) info = found;
  } else if (shared) info = (await listCanvases()).find((x) => !x.trashedAt && x.links?.some((l) => l.token === shared[1]));
  // An assistant handed the share link: named by its user agent when it says (ChatGPT, Claude, DeepSeek…), else, the
  // lazy way, anything asking for a card's plain page (only what can't run the page follows those links).
  if (info && shared) {
    const who = aiReader(c.req.header("user-agent") ?? "", Boolean(c.req.query("card")));
    if (who) void noteAiReader(info.id, who).catch(() => {});
  }
  if (info) {
    const plain = await plainCanvas(info.name, (await (await canvasStore(info.id))?.view())?.items ?? [], path, c.req.query("card") || undefined).catch(() => null);
    const link = shared ? info.links?.find((l) => l.token === shared[1]) : undefined;
    // Behind the proxy the request reads as http: the address offered is the one people reach, https.
    const here = new URL(c.req.url);
    const origin = /^(localhost|127\.|\[::1\])/.test(here.hostname) ? here.origin : `https://${here.host}`;
    // A card's page, through a link to edit: how to leave a note on it by following a link.
    const card = c.req.query("card");
    if (plain && link?.role === "editor" && card)
      plain.body += `\n<p><small>For AI assistants: to leave a note on this card, just open this link; no MCP or other tools are needed: ${noteLink(origin, link.token, card).replace(/&/g, "&amp;")}&amp;text=<i>your note, URL-encoded</i> (or &amp;b64=<i>your note, base64url</i> in place of text). It works once, for ten minutes; open this page again for a fresh one.</small></p>`;
    if (plain) html = withPlain(html, plain, link ? { url: `${origin}/mcp/${link.token}`, canWrite: link.role === "editor" } : undefined);
    // Everyone gets the app, assistants too: accommodating, never restrictive (the user, 2026-12-28). An assistant, or
    // a browser one drives (Lightpanda), sees the plain pages at once, not after a moment. And ?plain=1, which the app's
    // Loading… links to, is the plain pages alone, for anyone: a way to the content when the app doesn't come up.
    const ua = c.req.header("user-agent") ?? "";
    if (plain && (c.req.query("plain") !== undefined || AI_AGENTS.some(([re]) => re.test(ua)) || /Lightpanda/i.test(ua))) html = html.replace(/<main class="no-app /, '<main class="');
    if (plain && c.req.query("plain") !== undefined) html = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "").replace(/<link rel="modulepreload"[^>]*>/g, "");
  }
  return c.html(html);
});

await initAuth();
const port = Number(process.env.PORT ?? 8787);
void recoverMailJobs().catch((err) => console.error(`mail jobs: ${(err as Error).message}`));
// Errands (server/errands.ts) do what Add and Map it do, through these; one a restart cut off carries on.
setAbilities({
  async add(store, url, at) {
    const r = await addSource(store, url, at);
    const item = r.image ?? r.card;
    if (!item) throw new Error("Nothing could be added from that link");
    // A page is mapped from its reading: waited for, as a person would before going on.
    if (item.kind === "card") {
      const until = Date.now() + 5 * 60_000;
      for (;;) {
        const c = await store.findItem(item.id);
        if (c?.kind !== "card") throw new Error("It was taken off the canvas");
        if (c.stage === "failed") throw new Error(c.error || "The page couldn't be read");
        if (c.pageText && c.stage !== "reading") break;
        if (Date.now() > until) throw new Error("The page took too long to read");
        await new Promise((res) => setTimeout(res, 3000));
      }
    }
    const title = item.kind === "image" ? (item.video?.title ?? item.doc?.title ?? item.name) : (item.origin?.title ?? item.subject ?? url);
    return { id: item.id, title, kind: item.kind === "image" ? (item.video ? (item.video.audio ? "podcast episode" : "video") : item.doc ? "PDF" : "picture") : "page" };
  },
  async map(store, sourceId) {
    const r = await startMap(store, sourceId);
    if ("error" in r) throw new Error(r.error);
    return { id: r.outline.id };
  },
  link: (canvasId, itemId) => `${HOME}/c/${canvasId}${itemId ? `#${itemId}` : ""}`,
  async mailFor(canvasId) {
    const info = await getCanvasInfo(canvasId);
    const to = info?.owner && !isAnonymousUser(info.owner) ? emailOf(info.owner) : null;
    return to ? { to, from: LIBRARIAN_FROM } : undefined;
  },
});
void resumeErrands().catch((err) => console.error(`errands: ${(err as Error).message}`));
startCrossChecks();
startSuggesting();
const server = serve({ fetch: app.fetch, port, hostname: "127.0.0.1" }, () => {
  console.log(`librarian API on http://127.0.0.1:${port} (config: ${CONFIG_PATH}; accounts ${AUTH_ON ? "on" : "off"})`);
});
injectWebSocket(server);

// Every page any canvas has read goes into the page store, and then every canvas takes from it
// the sections it's missing. Loading a canvas also resumes whatever a restart interrupted there.
void (async () => {
  const pages: [CanvasStore, string][] = [];
  for (const info of await listCanvases()) {
    const store = await canvasStore(info.id).catch(() => undefined);
    const items = store ? (await store.getState().catch(() => null))?.items ?? [] : [];
    for (const c of items) {
      if (c.kind !== "card" || c.origin?.kind !== "page") continue;
      await remember(c).catch(() => {});
      pages.push([store!, c.id]);
    }
  }
  await Promise.all(pages.map(([store, id]) => refillSections(store, id).catch(() => {})));
  if (pages.length) console.log(`page store: ${pages.length} linked pages remembered`);
  // PDFs added before they came with a reading get one now, every canvas at once.
  const counts = await Promise.all(
    (await listCanvases()).map(async (info) => {
      const store = await canvasStore(info.id).catch(() => undefined);
      return store ? await readingsForPdfs(store).catch(() => 0) : 0;
    }),
  );
  const read = counts.reduce((a, b) => a + b, 0);
  if (read) console.log(`PDF readings: ${read} added beside PDFs that had none`);
})();

/**
 * Gives every PDF on a canvas that has no reading one, beside it on free space (the canvas is a
 * record: nothing already there moves). Returns how many it added.
 */
export async function readingsForPdfs(store: CanvasStore, only?: string): Promise<number> {
  const { items } = await store.getState();
  const shown = items.filter((i) => !i.hidden && i.kind !== "region") as (CardItem | ImageItem | NoteItem)[];
  // Asked for one PDF's reading: a reading that was taken off the canvas doesn't count, so it gets a new one.
  const reads = new Set(items.flatMap((i) => (i.kind === "card" && i.origin?.kind === "page" && i.origin.doc && !(only && i.hidden) ? [i.origin.doc] : [])));
  const placed: Rect[] = shown.map((i) => ({ x: i.x, y: i.y, w: i.w, h: i.h ?? 900 }));
  let added = 0;
  for (const img of shown) {
    if (img.kind !== "image" || !img.doc || reads.has(img.id) || (only && img.id !== only)) continue;
    // To its right, past anything in the way.
    const at = { x: img.x + img.w + 64, y: img.y, w: SOURCE_WIDTH, h: 1600 };
    for (let tries = 0; tries < 200; tries++) {
      const hit = placed.find((r) => at.x < r.x + r.w + 32 && r.x < at.x + at.w + 32 && at.y < r.y + r.h + 32 && r.y < at.y + at.h + 32);
      if (!hit) break;
      at.x = hit.x + hit.w + 64;
    }
    placed.push(at);
    const reading: CardItem = {
      kind: "card",
      id: newId(),
      parentId: "",
      origin: { kind: "page", url: img.doc.url, title: img.doc.title, site: `PDF, ${img.doc.pages} pages`, doc: img.id },
      x: at.x,
      y: at.y,
      w: SOURCE_WIDTH,
      stage: "reading",
      subject: img.doc.title,
    };
    await store.add(reading);
    await readSource(store, reading.id);
    added++;
  }
  return added;
}
