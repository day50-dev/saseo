// A paper mapped in passes that each leave a file, so the map can be traced back to the paper:
//   1-units.json      the paper cut into addressed units (paragraphs, with section, page, statement)
//   2-roles.json      what each unit does (motivation, definition, claim, step, proof, …) and its topic
//   3-groups.json     units grouped into ideas (the map's parts), checked against embeddings and sections
//   4-group-checks.json  each group's passages, picked out among all groups by several votes
//   5-merged.json     groups whose passages are taken for another group, merged into it and renamed
//   6-relations.json  relations between the merged groups, each citing the paper's sentences as evidence
//   7-checked.json    each relation checked against its sentences by several votes; unsupported ones cut
//   trace.html        the whole trace (map.mts draws the map from these files)
// Run: node --import tsx docs/mockups/paper-trace/trace.mts <pdftext.json> <title> <outdir>
// A pass whose file exists is read back, not run again: delete a file to redo that pass and the ones after.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { headingOf, paragraphs } from "../../../shared/canvas.ts";
import { loadConfig } from "../../../server/config.ts";
import { chatJson } from "../../../server/llm.ts";
import { embed } from "../../../server/passages.ts";
import { namedIn, statementsOf } from "../../../server/paperLogic.ts";

const [, , SRC, TITLE, OUT] = process.argv;
mkdirSync(OUT, { recursive: true });
const d = JSON.parse(readFileSync(SRC, "utf8")) as { text: string; pageOf: number[] };
const paras = paragraphs(d.text);
// One call here can read the whole paper's sentences: it gets longer than the app's limit for a reply.
const llm = { ...(await loadConfig()).llm, timeoutSeconds: 1800 };
// Calls at once on the server: TRACE_N, 15 by default. Results keep the input's order.
const N = Number(process.env.TRACE_N) || 15;
async function pool<T, R>(items: T[], fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(N, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  }));
  return out;
}
const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function pass<T>(file: string, run: () => Promise<T>): Promise<T> {
  const f = path.join(OUT, file);
  if (existsSync(f)) return JSON.parse(readFileSync(f, "utf8")) as T;
  const t0 = Date.now();
  const v = await run();
  writeFileSync(f, JSON.stringify(v, null, 1));
  log(file, `${Math.round((Date.now() - t0) / 1000)} s`);
  return v;
}
const str = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");

// ---- 1. Units: each paragraph with its address. A formula on its own line goes with the words before it.
interface Unit { id: string; paras: number[]; section: string; page: number; statement?: string; proofOf?: string; text: string; names: string[] }
const units = await pass<Unit[]>("1-units.json", async () => {
  const st = statementsOf(paras);
  const inStatement = new Map<number, string>();
  const inProof = new Map<number, string>();
  for (const s of st) {
    s.paras.forEach((p) => inStatement.set(p, s.label));
    s.proofs.forEach((pr) => pr.paras.forEach((p) => inProof.set(p, s.label)));
  }
  const out: Unit[] = [];
  const trail: string[] = [];
  const pageOf = (i: number) => {
    for (let k = i; k >= 0; k--) if (d.pageOf[k]) return d.pageOf[k];
    return 0; // a web page has no pages
  };
  for (let i = 0; i < paras.length; i++) {
    const p = paras[i];
    const h = headingOf(p);
    if (h && !inStatement.has(i) && !inProof.has(i)) {
      if (/^(references|bibliography)\b/i.test(h.text)) break;
      trail.length = Math.max(0, h.level - 2);
      trail.push(h.text);
      continue;
    }
    const text = (h ? h.text : p).trim();
    const stmt = inStatement.get(i);
    const proof = inProof.get(i);
    const last = out.at(-1);
    // A formula on its own goes with the words before it; a statement's or proof's body joins its heading.
    const formula = /^(\\\[|\\\(|\(\d+\)\s*\\\()/.test(text) && text.length < 400;
    const sameStatement = !h && last && ((stmt && last.statement === stmt) || (proof && last.proofOf === proof));
    if (last && (formula || sameStatement)) {
      last.paras.push(i);
      last.text += `\n${text}`;
      continue;
    }
    out.push({
      id: `u${out.length + 1}`,
      paras: [i],
      section: trail.filter(Boolean).join(" › "),
      page: pageOf(i),
      ...(inStatement.has(i) ? { statement: inStatement.get(i) } : {}),
      ...(inProof.has(i) ? { proofOf: inProof.get(i) } : {}),
      text,
      names: [],
    });
  }
  for (const u of out) u.names = [...new Set(namedIn(u.text).map((n) => n.label))].filter((l) => l !== u.statement && l !== u.proofOf);
  return out;
});
log("units", units.length);
const unitById = new Map(units.map((u) => [u.id, u]));
const brief = (u: Unit, n = 500) => u.text.replace(/\s+/g, " ").slice(0, n);

// ---- 2. Roles: what each unit does, and its topic in a few plain words.
const ROLES = ["motivation", "background", "related work", "overview", "definition", "claim", "step", "proof", "evidence", "story", "example", "remark", "acknowledgment"];
interface Role { id: string; role: string; about: string }
const roles = await pass<Role[]>("2-roles.json", async () => {
  const out: Role[] = [];
  const batches = Array.from({ length: Math.ceil(units.length / 20) }, (_, i) => units.slice(i * 20, i * 20 + 20));
  const answers = await pool(batches, async (batch) => {
    const r = await chatJson<{ units?: { id?: string; role?: string; about?: string }[] }>(llm, [
      {
        role: "system",
        content: `Each item below is a unit of a piece of writing (a paragraph, a statement, a proof), with its section. Say what each unit
does in the piece, and what it's about in at most 8 plain words a newcomer could read (no symbols).
roles: ${ROLES.join(", ")}.
Return JSON only: {"units": [{"id": "u1", "role": "...", "about": "..."}, ...]}, one per unit, in order.`,
      },
      { role: "user", content: batch.map((u) => `${u.id} [${u.section || "opening"}]${u.statement ? ` (${u.statement})` : u.proofOf ? ` (proof of ${u.proofOf})` : ""}: ${brief(u)}`).join("\n\n") },
    ]);
    log("roles: a batch of", batch.length);
    return r;
  });
  batches.forEach((batch, b) => {
    const got = new Map((answers[b].units ?? []).map((x) => [str(x.id, 10), x]));
    for (const u of batch) {
      const x = got.get(u.id);
      out.push({ id: u.id, role: ROLES.includes(str(x?.role, 30)) ? str(x?.role, 30) : "remark", about: str(x?.about, 80) });
    }
  });
  return out;
});
const roleOf = new Map(roles.map((r) => [r.id, r]));

// ---- 3. Groups: units into the paper's ideas. The model groups; embeddings and sections check it.
interface Group { id: string; name: string; says: string; members: string[]; around?: boolean }
interface Grouping { groups: Group[]; unassigned: string[]; audit: { agree: number; of: number; disagree: { unit: string; in: string; nearer: string }[]; sectionsPerGroup: Record<string, string[]> } }
const firstGrouping = await pass<Grouping>("3-groups.json", async () => {
  const lines = units.map((u) => {
    const r = roleOf.get(u.id)!;
    return `${u.id} [${u.section || "opening"}] (${r.role}${u.statement ? `, ${u.statement}` : u.proofOf ? `, proof of ${u.proofOf}` : ""}) ${r.about}${u.names.length ? ` — names ${u.names.join(", ")}` : ""}`;
  });
  const r = await chatJson<{ groups?: { name?: string; says?: string; members?: string[]; around?: boolean }[] }>(llm, [
    {
      role: "system",
      content: `Below is every unit of a piece of writing: its address, section, what it does, and what it's about. Group the units into
the piece's ideas: the handful of parts a newcomer would name if asked "what are the parts of this, and how do they connect?".
Not its sections, and not its paragraphs one by one: a part is an idea, and its units are whatever in the piece is about that
idea, wherever they sit (its definition, the evidence for it, the overview's sentences about it).
Follow the argument: each step the piece takes to get to its point is a part of its own, in the piece's order; each separate
account, route or proof of the same thing is a part of its own, and holds everything about it (its overview and its body).

Return JSON only:
{"groups": [{"name": "2 to 6 plain words", "says": "at most 16 plain words: what this part is", "members": ["u1", ...], "around": false}]}
- 5 to 9 groups for the piece's own argument, plus groups with "around": true for what sits beside it (related work,
  acknowledgments, how it was made, links and notes).
- Every unit in exactly one group.`,
    },
    { role: "user", content: `Title: ${TITLE}\n\n${lines.join("\n")}` },
  ]);
  const seen = new Set<string>();
  const groups: Group[] = (r.groups ?? []).map((g, i) => ({
    id: `g${i + 1}`,
    name: str(g.name, 60),
    says: str(g.says, 160),
    members: (g.members ?? []).map((m) => str(m, 10)).filter((m) => unitById.has(m) && !seen.has(m) && seen.add(m)),
    ...(g.around ? { around: true } : {}),
  })).filter((g) => g.name && g.members.length);
  const unassigned = units.map((u) => u.id).filter((id) => !seen.has(id));
  return { groups, unassigned, audit: await audit(groups) };
});

// The grouping's check by embeddings: each unit's embedding, each group's centroid; a unit nearer another group's centroid disagrees.
async function audit(groups: Group[]): Promise<Grouping["audit"]> {
  // The check: each unit's embedding, each group's centroid; a unit nearer another group's centroid disagrees.
  const vf = path.join(OUT, "3-embeddings.json");
  const vec = new Map<string, number[]>(existsSync(vf) ? Object.entries(JSON.parse(readFileSync(vf, "utf8")) as Record<string, number[]>) : []);
  await pool(units.filter((u) => !vec.has(u.id)), async (u) => {
    const v = await embed(`${u.section}\n\n${brief(u, 1500)}`);
    if (v) vec.set(u.id, v);
    if (vec.size % 40 === 0) log("embedded", vec.size, "of", units.length);
  });
  writeFileSync(vf, JSON.stringify(Object.fromEntries(vec)));
  const norm = (v: number[]) => {
    const n = Math.sqrt(v.reduce((a, x) => a + x * x, 0)) || 1;
    return v.map((x) => x / n);
  };
  const cent = new Map(groups.map((g) => {
    const vs = g.members.map((m) => vec.get(m)).filter((v): v is number[] => !!v).map(norm);
    return [g.id, norm(vs[0].map((_, k) => vs.reduce((a, v) => a + v[k], 0)))];
  }));
  const dot = (a: number[], b: number[]) => a.reduce((s, x, k) => s + x * b[k], 0);
  const disagree: Grouping["audit"]["disagree"] = [];
  let agree = 0;
  for (const g of groups)
    for (const m of g.members) {
      const v = vec.get(m);
      if (!v) continue;
      const n = norm(v);
      const best = [...cent.entries()].sort((a, b) => dot(n, b[1]) - dot(n, a[1]))[0][0];
      if (best === g.id) agree++;
      else disagree.push({ unit: m, in: g.id, nearer: best });
    }
  const sectionsPerGroup = Object.fromEntries(groups.map((g) => [g.id, [...new Set(g.members.map((m) => unitById.get(m)!.section.split(" › ")[0] || "opening"))]]));
  return { agree, of: agree + disagree.length, disagree, sectionsPerGroup };
}

// ---- 4. Each group checked, as a choice: its passages, among all the groups, must be picked out as it. Several votes.
// A check that can be swayed by one reading isn't a check: K votes each, the most-picked part is the answer.
const K = Number(process.env.TRACE_VOTES) || 5;
interface Verdict { ok: boolean; quote: string; answer?: string; votes?: string[] }
const majority = (xs: string[]) => {
  const n = new Map<string, number>();
  for (const x of xs) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
};
const groupChecks = await pass<Record<string, Verdict>>("4-group-checks.json", async () => {
  const gs = firstGrouping.groups;
  const listing = gs.map((g) => `${g.id}: ${g.name}: ${g.says}`).join("\n");
  const asks = gs.flatMap((g) => Array.from({ length: K }, (_, k) => ({ g, k })));
  const got = await pool(asks, async ({ g, k }) => {
    // Each vote reads a different handful of the group's passages, so the vote is about the group, not one sample.
    const step = Math.max(1, Math.floor(g.members.length / K));
    const sample = Array.from({ length: Math.min(5, g.members.length) }, (_, i) => g.members[(k * step + i * Math.max(1, Math.floor(g.members.length / 5))) % g.members.length]);
    const r = await chatJson<{ part?: string; quote?: string }>(llm, [
      { role: "system", content: `Below are the parts of a piece of writing, then some passages from it. Which one part are the passages about? Return JSON only: {"part": "g1", "quote": "the deciding words, at most 25, copied exactly"}` },
      { role: "user", content: `Parts:\n${listing}\n\nPassages:\n${[...new Set(sample)].map((m) => brief(unitById.get(m)!, 600)).join("\n\n")}` },
    ]).catch(() => ({ part: "", quote: "" }));
    return { g: g.id, part: str(r.part, 8), quote: str(r.quote, 300) };
  });
  const out: Record<string, Verdict> = {};
  for (const g of gs) {
    const mine = got.filter((x) => x.g === g.id);
    const answer = majority(mine.map((x) => x.part));
    out[g.id] = { ok: answer === g.id, answer, votes: mine.map((x) => x.part), quote: mine.find((x) => x.part === answer)?.quote ?? "" };
  }
  log("group checks", Object.values(out).filter((v) => v.ok).length, "of", gs.length);
  return out;
});

// ---- 5. Merged: a group the votes take for another is the same idea seen twice (an overview and its body, two halves of
// a proof). It joins that group, and the joined group is named again from what it now holds.
interface Merged extends Grouping { from: Record<string, string[]> }
const grouping = await pass<Merged>("5-merged.json", async () => {
  const gs = firstGrouping.groups;
  const byId = new Map(gs.map((g) => [g.id, g]));
  const root = new Map(gs.map((g) => [g.id, g.id]));
  const find = (x: string): string => (root.get(x) === x ? x : find(root.get(x)!));
  // Two groups whose passages are taken for each other in 2 or more votes, either way round, are one idea.
  const crossed = new Map<string, number>();
  for (const g of gs)
    for (const v of groupChecks[g.id]?.votes ?? [])
      if (v !== g.id && byId.has(v)) {
        const k = [g.id, v].sort().join(" ");
        crossed.set(k, (crossed.get(k) ?? 0) + 1);
      }
  for (const [k, n] of crossed) {
    const [a, b] = k.split(" ").map((x) => byId.get(x)!);
    if (n >= 2 && !a.around && !b.around) root.set(find(a.id), find(b.id));
  }
  const sets = new Map<string, Group[]>();
  for (const g of gs) sets.set(find(g.id), [...(sets.get(find(g.id)) ?? []), g]);
  const order = new Map(units.map((u, i) => [u.id, i]));
  const joined = await pool([...sets.values()], async (parts) => {
    const members = parts.flatMap((g) => g.members).sort((a, b) => order.get(a)! - order.get(b)!);
    if (parts.length === 1) return { ...parts[0], members, was: [parts[0].id] };
    const r = await chatJson<{ name?: string; says?: string }>(llm, [
      { role: "system", content: `These parts of a piece of writing are one idea. Name it as a newcomer would. Return JSON only: {"name": "2 to 6 plain words", "says": "at most 16 plain words: what this part is"}` },
      { role: "user", content: parts.map((g) => `${g.name}: ${g.says}`).join("\n") },
    ]).catch(() => ({ name: "", says: "" }));
    return { id: "", name: str(r.name, 60) || parts[0].name, says: str(r.says, 160) || parts[0].says, members, was: parts.map((g) => g.id) };
  });
  joined.sort((a, b) => Number(!!a.around) - Number(!!b.around) || order.get(a.members[0])! - order.get(b.members[0])!);
  const groups: Group[] = joined.map(({ was: _, ...g }, i) => ({ ...g, id: `g${i + 1}` }));
  const from = Object.fromEntries(joined.map((g, i) => [`g${i + 1}`, g.was]));
  log("merged", gs.length, "groups into", groups.length);
  return { groups, unassigned: firstGrouping.unassigned, audit: await audit(groups), from };
});
const groupOf = new Map<string, string>();
for (const g of grouping.groups) for (const m of g.members) groupOf.set(m, g.id);
const gById = new Map(grouping.groups.map((g) => [g.id, g]));
log("groups", grouping.groups.map((g) => `${g.id} ${g.name} (${g.members.length})`).join(" | "));
log("embedding agreement", `${grouping.audit.agree}/${grouping.audit.of}`);

// ---- 4. Relations: only between groups, only from the paper's own sentences.
interface Sentence { id: string; unit: string; group: string; text: string }
interface Relation { from: string; to: string; type: string; ways?: string[]; evidence: string[] }
interface Relating { sentences: Sentence[]; what: string; why: string[]; lands: string; relations: Relation[] }
const CUE = /\b(reduc|equivalen|amounts to|so the|thus|therefore|hence|implies|follows from|because|based on|builds? on|we use|using|by (Lemma|Theorem|Corollary|Claim)|two (proofs|ways|approaches|constructions)|second proof|first proof|alternative|instead|in contrast|unlike|special case|generaliz|key|main result|our main|however|but in fact|actually|contrary|the reason|led to|result(ed)? in|came from|origin|myth|true story|the real)/i;
const relating = await pass<Relating>("6-relations.json", async () => {
  const numbered = units.some((u) => u.statement);
  const sentences: Sentence[] = [];
  const home = new Map<string, string>();
  for (const u of units) if (u.statement && !home.has(u.statement)) home.set(u.statement, groupOf.get(u.id) ?? "");
  for (const u of units) {
    const g = groupOf.get(u.id);
    if (!g) continue;
    const parts = u.text.replace(/\s+/g, " ").split(/(?<=[.!?])\s+(?=[A-Z(\\])/);
    parts.forEach((t, k) => {
      const crosses = namedIn(t).some((n) => home.get(n.label) && home.get(n.label) !== g);
      const overview = ["overview", "motivation", "claim"].includes(roleOf.get(u.id)!.role);
      if ((crosses || (overview && CUE.test(t)) || CUE.test(t) && (!numbered || /\b(Theorem|Lemma|proof|construction)/.test(t))) && t.length > 30)
        sentences.push({ id: `${u.id}.${k + 1}`, unit: u.id, group: g, text: t.slice(0, 400) });
    });
  }
  const keep = sentences.slice(0, 220);
  const r = await chatJson<Record<string, unknown>>(llm, [
    {
      role: "system",
      content: `Below are the parts of a piece of writing (groups of its units), and sentences from it, each with an id and the part it sits in.
Say how the parts connect, citing the sentences that say so. Use only what the sentences state.

Return JSON only:
{"what": "the part that is the piece's main claim", "why": ["parts that hold the question the piece answers"], "lands": "the part whose result the argument finishes on, or \\"\\"",
 "relations": [{"from": "g1", "to": "g2", "type": "leads to" | "built from" | "two ways" | "case of" | "contrasts", "ways": ["g3", "g4"], "evidence": ["u12.2", ...]}]}
- "leads to": the piece's argument goes from one part to the next ("this reduces to", "so the question becomes", "is equivalent to").
- "built from": "from" is used to build or prove "to" ("by Lemma 3", "using the construction").
- "two ways": "ways" are separate routes the piece takes to the same "to" ("we give two proofs", "there are two stories"); set "from" to the part they start from.
- "case of", "contrasts": as said.
- "why" is the question or gap the piece takes up, not a step of its argument. When the argument finishes by proving the
  main claim, "lands" is the main claim's part.
- Every relation cites at least one sentence id that states it. No sentence, no relation.`,
    },
    {
      role: "user",
      content: `Title: ${TITLE}\n\nParts:\n${grouping.groups.map((g) => `${g.id} ${g.name}: ${g.says}${g.around ? " (beside the argument)" : ""}`).join("\n")}\n\nSentences:\n${keep.map((s) => `${s.id} [${s.group}] ${s.text}`).join("\n")}`,
    },
  ]);
  const gid = (v: unknown) => (gById.has(str(v, 8)) ? str(v, 8) : "");
  const ids = new Set(keep.map((s) => s.id));
  const relations: Relation[] = (Array.isArray(r.relations) ? r.relations : [])
    .map((x) => (x && typeof x === "object" ? (x as Record<string, unknown>) : {}))
    .map((x) => ({
      from: gid(x.from),
      to: gid(x.to),
      type: str(x.type, 20),
      ...(Array.isArray(x.ways) ? { ways: x.ways.map(gid).filter(Boolean) } : {}),
      evidence: (Array.isArray(x.evidence) ? x.evidence : []).map((e) => str(e, 12)).filter((e) => ids.has(e)),
    }))
    .filter((x) => x.to && (x.from || x.ways?.length) && x.evidence.length);
  return { sentences: keep, what: gid(r.what), why: (Array.isArray(r.why) ? r.why : []).map(gid).filter(Boolean), lands: gid(r.lands), relations };
});
log("relations", relating.relations.length, "what", relating.what, "lands", relating.lands);
const sById = new Map(relating.sentences.map((s) => [s.id, s]));

// ---- 7. Each relation checked, as a choice (a model asked "is this supported?" says no to nearly everything; asked to
// choose, it reads): do its sentences state it? K votes each, the most-chosen answer stands.
interface Checked { relations: Verdict[] }
const checked = await pass<Checked>("7-checked.json", async () => {
  const asks = relating.relations.flatMap((x, i) => Array.from({ length: K }, () => ({ x, i })));
  const votes = await pool(asks, async ({ x, i }) => {
    const parts = [...new Set([x.from, x.to, ...(x.ways ?? [])].filter(Boolean))];
    const a =
      x.type === "two ways" ? `${(x.ways ?? []).join(" and ")} are separate ways to ${x.to}`
      : x.type === "leads to" ? `the argument goes from ${x.from} to ${x.to}`
      : x.type === "built from" ? `${x.from} is used to build or prove ${x.to}`
      : x.type === "case of" ? `${x.from} is a special case of ${x.to}`
      : `${x.from} is set against ${x.to}`;
    const r = await chatJson<{ answer?: string; quote?: string }>(llm, [
      {
        role: "system",
        content: `Below are some parts of a piece of writing (each with what it is) and sentences from it. Which of these do the sentences state, read together?
A: ${a}
B: they connect these parts some other way
C: they don't connect these parts
Return JSON only: {"answer": "A" | "B" | "C", "quote": "the deciding words, at most 25, copied exactly"}`,
      },
      { role: "user", content: `Parts:\n${parts.map((p) => `${p}: ${gById.get(p)!.name}: ${gById.get(p)!.says}`).join("\n")}\n\nSentences:\n${x.evidence.map((e) => sById.get(e)!.text).join("\n")}` },
    ]).catch(() => ({ answer: "", quote: "" }));
    const ans = str(r.answer, 2).toUpperCase();
    return { i, ans, quote: str(r.quote, 300) };
  });
  const relations: Verdict[] = relating.relations.map((_, i) => {
    const mine = votes.filter((v) => v.i === i);
    const answer = majority(mine.map((v) => v.ans));
    return { ok: answer === "A", answer, votes: mine.map((v) => v.ans), quote: mine.find((v) => v.ans === answer)?.quote ?? "" };
  });
  log("checked", relations.filter((v) => v.ok).length, "of", relations.length, "relations");
  return { relations };
});

// ---- 6. The map from what survived, and the whole trace under it.
const keptRel = relating.relations.filter((_, i) => checked.relations[i]?.ok);
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const gname = (g: string) => esc(gById.get(g)?.name ?? g);
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Paper trace</title><style>
body{margin:0;background:#f6f4ef;font:14px/1.5 system-ui,sans-serif;color:#1d1d1b}main{max-width:1200px;margin:0 auto;padding:20px}
h2{margin:28px 0 8px}.g{background:#fff;border:1px solid #bdb9ad;border-radius:4px;padding:10px 12px;margin:8px 0}
.bad{border-color:#c0392b;background:#fdf0ee}.muted{color:#6b6a64}.u{font-size:12.5px;margin:2px 0 2px 12px}.q{font-style:italic;color:#2f5fb3}
table{border-collapse:collapse}td{padding:3px 8px;vertical-align:top;border-top:1px solid #e3e0d7}</style></head><body><main>
<h1>${esc(TITLE)}: the trace</h1>
<p class="muted">${units.length} units · ${grouping.groups.length} groups · embeddings agree with the grouping on ${grouping.audit.agree} of ${grouping.audit.of} units · ${keptRel.length} of ${relating.relations.length} relations survived the check</p>
<h2>The map</h2>
<p><b>Why:</b> ${relating.why.map(gname).join(", ") || "—"} &nbsp; <b>What:</b> ${gname(relating.what)} &nbsp; <b>Lands:</b> ${relating.lands ? gname(relating.lands) : "—"}</p>
<table>${keptRel.map((r) => `<tr><td>${r.type === "two ways" ? `${(r.ways ?? []).map(gname).join(" | ")}` : gname(r.from)}</td><td><b>${esc(r.type)}</b></td><td>${gname(r.to)}</td><td class="muted">${r.evidence.join(", ")}</td></tr>`).join("")}</table>
<h2>Groups, with their units</h2>
${grouping.groups.map((g) => `<div class="g"><b>${g.id} ${esc(g.name)}</b>${g.around ? " <span class=muted>(around)</span>" : ""} — ${esc(g.says)}
<div class="muted">sections: ${esc(grouping.audit.sectionsPerGroup[g.id].join(" · "))} · from: ${(grouping.from[g.id] ?? []).map((o) => `${o} ${esc(firstGrouping.groups.find((x) => x.id === o)?.name ?? "")} (votes: ${(groupChecks[o]?.votes ?? []).join(" ")})`).join(" + ")}</div>
${g.members.map((m) => { const u = unitById.get(m)!; const r = roleOf.get(m)!; const dis = grouping.audit.disagree.find((x) => x.unit === m); return `<div class="u">${m} p.${u.page} <b>${esc(r.role)}</b>${u.statement ? ` ${esc(u.statement)}` : u.proofOf ? ` proof of ${esc(u.proofOf)}` : ""} — ${esc(r.about)}${dis ? ` <span style="color:#c0392b">(embedding: nearer ${dis.nearer})</span>` : ""}</div>`; }).join("")}</div>`).join("")}
${grouping.unassigned.length ? `<p class="bad">Unassigned: ${grouping.unassigned.join(", ")}</p>` : ""}
<h2>Relations, with their evidence</h2>
${relating.relations.map((r, i) => `<div class="g ${checked.relations[i]?.ok ? "" : "bad"}"><b>${r.type === "two ways" ? (r.ways ?? []).map(gname).join(" and ") : gname(r.from)} — ${esc(r.type)} — ${gname(r.to)}</b> · votes ${(checked.relations[i]?.votes ?? []).join(" ")} · ${checked.relations[i]?.ok ? "stated" : checked.relations[i]?.answer === "B" ? "connected, but not this way: not drawn" : "not stated: cut"}
${r.evidence.map((e) => `<div class="u">${e}: ${esc(sById.get(e)?.text ?? "")}</div>`).join("")}<div class="u q">${esc(checked.relations[i]?.quote ?? "")}</div></div>`).join("")}
</main></body></html>`;
writeFileSync(path.join(OUT, "trace.html"), html);
log("wrote", path.join(OUT, "trace.html"));
