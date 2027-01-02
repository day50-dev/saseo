// The page itself, in headless Chrome against the real server (built client, fake model): the home
// page, each kind of card drawing and responding to the mouse, removing and Undo, a card's
// conversation, and a call that numbers things on screen and takes a pick.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { after, before, describe, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright-core";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { explained, objectCard, seed } from "../helpers/seed.ts";
import { konigsberg, logistic, quadratic } from "../helpers/playgrounds.ts";
import { makeParagraphPdf, makePdf } from "../helpers/pdf.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import { problemText } from "../../shared/problem.ts";
import type { CanvasState, CardItem, ImageItem, InkItem, NoteItem, OutlineItem, RegionItem } from "../../shared/canvas.ts";

const CHROME = process.env.CHROME ?? "/usr/bin/google-chrome";
const llm = await fakeLlm();
const env = testEnv(llm.url, { LIBRARIAN_HF_BASE: llm.url, LIBRARIAN_RESUME_MAPS: "off" }); // maps seeded mid-way stay so
let s: TestServer;
let browser: Browser;

const sem = explained("eig", "Eigenvectors", 0, 0);
before(async () => {
  seed(env.LIBRARIAN_DATA, [
    { id: "diag0001", name: "Diagram", items: [sem] },
    { id: "hgt00001", name: "Heights", items: [explained("hg", "Eigenvectors", 0, 0)] },
    { id: "catf0001", name: "Kinds far out", items: [0, 1, 2, 3, 4, 5].map((k) => explained(`cf${k}`, `Thing ${k}`, (k % 2) * 900, Math.floor(k / 2) * 500)) },
    { id: "spd00001", name: "Speed hack", items: [explained("sn", "Near", 0, 0), explained("sf", "Far", 0, 6000)] },
    // A brief answer whose expansion was in flight when the server stopped.
    { id: "expd0001", name: "Cut off", items: [explained("ex", "Pass@k", 0, 0, { expanding: true, sem: { shape: "brief", why: [], what: { gist: "The chance that at least one of k tries works.", details: [] }, parts: [], together: "", here: [], name: "" } })] },
    {
      id: "rean0001",
      name: "Answer again",
      items: [explained("ra", "Monads", 0, 0, { selection: "monads", clarify: { question: "What are you after?", options: ["Using them in code", "The category theory"], answer: "Using them in code" } })],
    },
    {
      id: "qual0001",
      name: "How it reads",
      items: [explained("ql", "Hidden positives", 0, 0, { levels: { technical: 3, formal: 3, specific: 4, long: 2 }, levelsWas: { technical: 3, formal: 2, specific: 4, long: 3 }, clarify: { question: "Why?", options: [], answer: "I'm taking a course" } })],
    },
    { id: "name0001", name: "Named", items: [explained("nm", "Characteristic polynomial", 0, 0, { sem: { why: ["People needed a test for eigenvalues"], what: { gist: "A polynomial whose roots are the eigenvalues", details: [] }, parts: [], together: "", here: ["Where it is used"], name: "Characteristic here means identifying: the polynomial identifies the matrix by its eigenvalues." } })] },
    { id: "prep0001", name: "Prepared", items: [explained("p0", "Nothing else read", 0, 0, { prepared: { status: "done", why: "No question accompanied the link, so I'll ask what they want.", read: [] } }), explained("p1", "Two pages read", 0, 700, { prepared: { status: "done", why: "These define the terms it leans on.", read: [{ title: "Linear map", url: "https://en.wikipedia.org/wiki/Linear_map" }, { title: "Matrix", url: "https://en.wikipedia.org/wiki/Matrix_(mathematics)" }] } })] },
    { id: "brif0001", name: "Brief", items: [explained("br", "Abelian group", 0, 0, { sources: [{ n: 1, url: "https://en.wikipedia.org/wiki/Abelian_group", title: "Abelian group", snippet: "", searcher: "web" }], sem: { shape: "brief", why: [], what: { gist: "A group in which the order you combine things doesn't matter.\n- It's still a group: closure, grouping, identity, inverses.", details: [] }, parts: [], together: "", here: [], name: "" } }), explained("bx", "Abelian group", 0, 600, { sem: { shape: "kind", brief: "A group in which the order you combine things doesn't matter.", why: [], what: { gist: "Swapping any two members never changes the result.", details: [] }, parts: [{ symbol: "Group", meaning: "order may matter", note: "invertible matrices" }, { symbol: "Ring", meaning: "two operations", note: "the integers" }], together: "", here: [], examples: { is: ["ℤ under addition"], isnt: ["invertible matrices"] }, tell: ["Swap two members."], name: "" } })] },
    {
      id: "xchk0001",
      name: "Cross-checked",
      items: [
        explained("xc", "Bridges", 0, 0, {
          checks: [{ id: "k1", at: "why-0", problem: "The need came later than it says.", evidence: "The source dates it to 1820 [1].", fix: ["Bridges of this kind were first needed around 1820."], status: "open", when: "2026-12-14T00:00:00Z" }],
          checked: ["why-0"],
        }),
      ],
    },
    { id: "clus0001", name: "Cluster", items: [objectCard("cl", { type: "cluster", title: "Projects", placed: "meaning", groups: [{ name: "Games", note: "Things to play" }, { name: "Tools for building things", note: "Made for makers" }, { name: "Health", note: "For the body" }], items: [{ name: "Thing 0", what: "something made", group: 0, x: 0.150, y: 0.300 }, { name: "Thing 1", what: "something made", group: 1, x: 0.500, y: 0.700 }, { name: "Thing 2", what: "something made", group: 2, x: 0.870, y: 0.320 }, { name: "(unnamed) machine-building game about unreliable components and other long words", what: "something made", group: 0, x: 0.180, y: 0.330 }, { name: "Thing 4", what: "a browser tool", group: 1, x: 0.540, y: 0.740 }, { name: "Thing 5", what: "something made", group: 2, x: 0.850, y: 0.350 }, { name: "Thing 6", what: "something made", group: 0, x: 0.160, y: 0.360 }, { name: "Tidepool 7", what: "something made", group: 1, x: 0.520, y: 0.700, url: "https://example.org/t7" }, { name: "Thing 8", what: "something made", group: 2, x: 0.880, y: 0.310 }, { name: "Thing 9", what: "something made", group: 0, x: 0.190, y: 0.320 }, { name: "Thing 10", what: "something made", group: 1, x: 0.500, y: 0.730 }, { name: "Thing 11", what: "something made", group: 2, x: 0.860, y: 0.340 }, { name: "Thing 12", what: "something made", group: 0, x: 0.170, y: 0.350 }, { name: "Thing 13", what: "a browser tool", group: 1, x: 0.530, y: 0.760 }, { name: "Thing 14", what: "something made", group: 2, x: 0.890, y: 0.300 }, { name: "Thing 15", what: "something made", group: 0, x: 0.150, y: 0.310 }, { name: "Thing 16", what: "something made", group: 1, x: 0.510, y: 0.720 }, { name: "Thing 17", what: "something made", group: 2, x: 0.870, y: 0.330 }, { name: "Thing 18", what: "something made", group: 0, x: 0.180, y: 0.340 }, { name: "Thing 19", what: "something made", group: 1, x: 0.540, y: 0.750 }, { name: "Thing 20", what: "something made", group: 2, x: 0.850, y: 0.360 }, { name: "Thing 21", what: "something made", group: 0, x: 0.160, y: 0.300 }, { name: "Thing 22", what: "something made", group: 1, x: 0.520, y: 0.710 }, { name: "Thing 23", what: "something made", group: 2, x: 0.880, y: 0.320 }, { name: "Thing 24", what: "something made", group: 0, x: 0.190, y: 0.330 }, { name: "Thing 25", what: "something made", group: 1, x: 0.500, y: 0.740 }, { name: "Thing 26", what: "something made", group: 2, x: 0.860, y: 0.350 }, { name: "Thing 27", what: "something made", group: 0, x: 0.170, y: 0.360 }, { name: "Thing 28", what: "something made", group: 1, x: 0.530, y: 0.700 }, { name: "Thing 29", what: "something made", group: 2, x: 0.890, y: 0.310 }], splits: { "2": { groups: [{ name: "Running", note: "" }, { name: "Sleep", note: "" }], of: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1] }, "2.0": { groups: [{ name: "Trail", note: "" }, { name: "Road", note: "" }], of: [0, 1, 0, 1, 0] } } })] },
    { id: "plot0001", name: "Plot", items: [objectCard("p", { type: "plot", title: "Sine", plot: { x: { min: -6, max: 6 }, y: {}, series: [{ label: "sin", fn: "sin(x)" }, { label: "1/x", fn: "1/x" }], marks: [{ x: 0, y: 0, label: "origin" }] } })] },
    { id: "tabl0001", name: "Table", items: [objectCard("t", { type: "table", title: "Populations", columns: ["year", "people"], rows: [[1900, 5], [1950, 9], [2000, 14]], sources: [{ title: "Census", url: "https://example.org/census" }] })] },
    {
      id: "nbmd0001",
      name: "Notebook text",
      items: [
        objectCard("nm", {
          type: "notebook",
          title: "Wigner functions",
          cells: [{ id: "m1", kind: "markdown", source: "They are labelled by $n \\ge 0$, with <a href=https://en.wikipedia.org/wiki/Quantum_harmonic_oscillator>wavefunctions</a> $\\psi_n(x)$, in <a href=\"https://en.wikipedia.org/wiki/Bra–ket_notation\">Dirac notation</a>, H<sub>2</sub>O and <b>bold</b>; <a href=javascript:alert(1)>not a link</a>." }],
        }),
      ],
    },
    { id: "nbok0001", name: "Notebook", items: [objectCard("nb", { type: "notebook", title: "Circuits", cells: [{ id: "c1", kind: "code", source: "import networkx as nx\n# a comment\nG = nx.DiGraph()" }] })] },
    { id: "size0001", name: "Resize", items: [explained("r1", "Width", 0, 0)] },
    {
      id: "pptr0001",
      name: "Pointers in a PDF",
      items: [{ kind: "image", id: "ldoc", x: 0, y: 0, w: 600, h: 776, naturalW: 612, naturalH: 792, asset: "0123456789abcde1.png", name: "Cranes", doc: { file: "0123456789abcdf0.pdf", pages: 3, url: "https://example.org/cranes.pdf", title: "Cranes" } } as ImageItem],
    },
    {
      // Another paper, on another canvas, that cites one of Cranes' references too.
      id: "alsc0001",
      name: "Folding papers",
      items: [{ kind: "image", id: "adoc", x: 0, y: 0, w: 600, h: 776, naturalW: 612, naturalH: 792, asset: "0123456789abcde1.png", name: "Paper folding, again", doc: { file: "0123456789abcdf9.pdf", pages: 1, url: "https://example.org/again.pdf", title: "Paper folding, again" } } as ImageItem],
    },
    {
      id: "pweb0001",
      name: "A link in a PDF",
      items: [{ kind: "image", id: "kdoc", x: 0, y: 0, w: 600, h: 776, naturalW: 612, naturalH: 792, asset: "0123456789abcde1.png", name: "Linked", doc: { file: "0123456789abcdf1.pdf", pages: 2, url: "https://example.org/linked.pdf", title: "Linked" } } as ImageItem],
    },
    {
      id: "pexp0001",
      name: "Explain in a PDF",
      items: [{ kind: "image", id: "edoc", x: 0, y: 0, w: 600, h: 776, naturalW: 612, naturalH: 792, asset: "0123456789abcde1.png", name: "Folding", doc: { file: "0123456789abcde0.pdf", pages: 3, url: "https://example.org/folding.pdf", title: "Folding by the numbers" } } as ImageItem],
    },
    {
      id: "phil0001",
      name: "Highlights in a PDF",
      items: [{ kind: "image", id: "hdoc", x: 0, y: 0, w: 600, h: 776, naturalW: 612, naturalH: 792, asset: "0123456789abcde1.png", name: "Folding", doc: { file: "0123456789abcde0.pdf", pages: 3, url: "https://example.org/folding.pdf", title: "Folding by the numbers" } } as ImageItem],
    },
    {
      id: "omap0001",
      name: "A paper to map",
      items: [
        { kind: "image", id: "mdoc", x: 0, y: 0, w: 600, h: 776, naturalW: 612, naturalH: 792, asset: "0123456789abcde1.png", name: "Folding", doc: { file: "0123456789abcde0.pdf", pages: 3, url: "https://example.org/folding.pdf", title: "Folding by the numbers" } } as ImageItem,
        { kind: "image", id: "mpg2", x: 0, y: 900, w: 400, h: 517, naturalW: 612, naturalH: 792, asset: "0123456789abcde1.png", name: "page 2", pdf: { asset: "0123456789abcde0.pdf", page: 2, pages: 3, url: "https://example.org/folding.pdf", title: "Folding by the numbers", doc: "mdoc" } } as ImageItem,
        { kind: "region", id: "mreg", imageId: "mpg2", rect: { x: 0.1, y: 0.1, w: 0.5, h: 0.1 } } as RegionItem,
        explained("mcard", "Huzita axioms", 500, 900, { parentId: "mreg" }),
      ],
    },
    {
      id: "chnk0001",
      name: "A page in chunks",
      items: [
        explained("pg", "Ocean gyre", 0, 0, {
          origin: { kind: "page", url: "https://example.org/gyre", site: "example.org", title: "Ocean gyre" },
          pageText: "Gyres are big circles of current.\n\n## Formation\n\nWind twists the surface and pumps water down.\n\nSverdrup balance gives a slow interior flow.\n\n## Plastic\n\nCurrents gather plastic in the middle of a gyre.\n\nTen countries emit most of it.",
        }),
        explained("pc", "Plastic gathering", 0, 1400, { parentId: "pg", selection: "gather plastic in the middle" }),
      ],
    },
    { id: "ink00001", name: "Ink", items: [explained("k1", "Drawn on", 0, 0)] },
    {
      id: "spot0001",
      name: "Source spots",
      items: [
        explained("s1", "Zeta", 0, 0),
        explained("s2", "Use", 1000, 500, { parentId: "s1", selection: "Zeta is used", mark: { piece: "here-0", text: "Zeta is used" } }),
        explained("s3", "Need", 1000, -700, { parentId: "s1", selection: "People needed", mark: { piece: "why-0", text: "People needed" } }),
      ],
    },
    {
      id: "mimg0001",
      name: "A page collapsed as an icon",
      items: [
        { kind: "image", id: "mip", x: 0, y: 40, w: 400, h: 517, naturalW: 612, naturalH: 792, asset: "0123456789abcde1.png", name: "page 2", pdf: { asset: "0123456789abcde0.pdf", page: 2, pages: 3, url: "https://example.org/folding.pdf", title: "Folding by the numbers" } } as ImageItem,
        { kind: "region", id: "mir", imageId: "mip", rect: { x: 0.1, y: 0.1, w: 0.5, h: 0.1 } } as RegionItem,
        explained("mic", "Huzita axioms", 500, 40, { parentId: "mir" }),
      ],
    },
    {
      id: "mini0001",
      name: "Collapsed as an icon",
      items: [
        explained("mi1", "Why the zeros of the Riemann zeta function matter for counting the primes", 0, 0),
        explained("mi2", "Use", 1000, 500, { parentId: "mi1", selection: "Zeta is used", tint: "green" }),
        explained("mi3", "Need", 1000, -700, { parentId: "mi1", selection: "People needed" }),
      ],
    },
    { id: "grph0001", name: "Graph", items: [objectCard("g", { type: "graph", title: "A tree", directed: true, nodes: [{ id: "r", label: "root" }, { id: "a", label: "left" }, { id: "b", label: "right" }], edges: [{ from: "r", to: "a" }, { from: "r", to: "b" }] })] },
    { id: "map00001", name: "Map", items: [objectCard("m", { type: "map", title: "Lagrange", route: true, places: [{ name: "Turin", lat: 45.07, lon: 7.69, note: "born" }, { name: "Berlin", lat: 52.52, lon: 13.4 }, { name: "Paris", lat: 48.86, lon: 2.35, approximate: true }] })] },
    {
      id: "read0001",
      name: "A PDF and its reading",
      items: [
        { kind: "image", id: "rdoc", x: 0, y: 0, w: 600, h: 776, naturalW: 612, naturalH: 792, asset: "0123456789abcde1.png", name: "Folding", doc: { file: "0123456789abcde0.pdf", pages: 3, url: "https://example.org/folding.pdf", title: "Folding by the numbers" } } as ImageItem,
        explained("rcard", "Folding by the numbers", 700, 0, { origin: { kind: "page", url: "https://example.org/folding.pdf", title: "Folding by the numbers", site: "PDF, 3 pages", doc: "rdoc" } }),
      ],
    },
    { id: "snap0001", name: "Snapping", items: [explained("sn1", "Lined up", 37, 51)] },
    {
      id: "mout0001",
      name: "Many papers",
      items: [
        explained("mo1", "Squeezed light", 0, 0),
        explained("mo2", "Homodyne detection", 900, 0, { parentId: "mo1", selection: "homodyne" }),
        explained("mo3", "Something else entirely", 0, 1600),
        // Found by mo1 (a page it found), not hanging off it: it belongs to it, so it moves too.
        explained("mo4", "A page it found", 900, 700, { foundBy: "mo1" }),
      ],
    },
    {
      id: "mvsl0001",
      name: "A selection",
      items: [explained("ms1", "The root", 0, 0), explained("ms2", "Picked one", 900, 0, { parentId: "ms1", selection: "one" }), explained("ms3", "Picked two", 900, 900, { parentId: "ms1", selection: "two" })],
    },
    { id: "undo0001", name: "Undo", items: [explained("u1", "Keep me", 0, 0), explained("u2", "Remove me", 800, 0)] },
    { id: "padd0001", name: "Pad", items: [explained("pc", "Middle", 800, 800), explained("pr", "Right of it", 1700, 850, { parentId: "pc" }), explained("pu", "Above it", 820, 0), explained("pd", "Below it", 780, 1700, { parentId: "pc" }), explained("pf", "Far right, up", 2600, 0), explained("ph", "Hidden, to the left", 0, 800, { hidden: true })] },
    { id: "fold0002", name: "Folded", items: [explained("fa", "Folded up", 0, 0, { collapsed: true }), explained("fb", "Under it", 0, 900, { parentId: "fa" })] },
    // Pages found on a few sites, to group by site.
    { id: "site0001", name: "By site", items: [explained("st1", "Venice Beach", 0, 0, { sources: ["b.org/1", "a.org/1", "c.org/1", "a.org/2", "b.org/2", "d.org/1", "a.org/3"].map((u, i) => ({ n: i + 1, url: `https://${u}`, title: `Page ${i + 1}`, snippet: "", searcher: "web" })) })] },
    // A long list of pages found: past what a tap reads at once.
    { id: "hdng0001", name: "Headed", items: [explained("hd1", "Washington Boulevard", 0, 0, { sources: Array.from({ length: 40 }, (_, i) => ({ n: i + 1, url: `https://example.org/page${i}`, title: `Washington Boulevard, a long page title number ${i + 1} about the road`, snippet: "", searcher: "web" })) })] },
    { id: "mark0001", name: "Marks", items: [explained("m1", "Reconciliation", 0, 0, { sources: [{ n: 1, url: "https://example.org/rec", title: "A reconciliation", snippet: "", searcher: "keenable" }] })] },
    { id: "phot0001", name: "Photo", items: [] },
    { id: "turn0001", name: "Turned", items: [] },
    { id: "drop0001", name: "Dropped", items: [] },
    {
      id: "grow0001",
      name: "Grow",
      items: (() => {
        const tall = { why: Array.from({ length: 4 }, (_, i) => `A long reason number ${i + 1}, which takes up a line of its own on the card.`), what: { gist: "Something that takes room.", details: ["More.", "And more."] }, parts: [], together: "", here: ["Used here.", "And here."], name: "" };
        return [
          explained("g1", "Tall, placed by the machine", 0, 0, { sem: tall }),
          // Placed under it by the machine, before it grew: in its way now.
          explained("g2", "Below, placed by the machine", 0, 150),
          explained("g3", "Tall too", 900, 0, { sem: tall }),
          // Put here by the reader: it stays, even overlapped.
          explained("g4", "Below, placed by you", 900, 150, { held: true }),
        ];
      })(),
    },
    {
      id: "edit0001",
      name: "Edit",
      items: [
        explained("e1", "Eigenvalues", 0, 0, {
          chat: [
            { role: "user", text: "Why does it stretch?", at: "2026-12-01T00:00:00Z" },
            { role: "assistant", text: "Because of the matrix.", at: "2026-12-01T00:00:01Z" },
          ],
        }),
      ],
    },
    { id: "far00001", name: "Far", items: [explained("f1", "One", 0, 0, { h: 600 }), explained("f2", "Two", 900, 0, { h: 600 }), explained("f3", "Three", 1800, 0, { h: 600 })] },
    { id: "far00002", name: "Far group", items: [explained("g1", "One", 0, 0, { h: 600 }), explained("g2", "Two", 900, 0, { h: 600 }), explained("g3", "Stays", 1800, 0, { h: 600 })] },
    { id: "pick0001", name: "Pick", items: [explained("k1", "Keep this", 0, 0), explained("k2", "Delete this", 900, 0), explained("k3", "And this", 1700, 0)] },
    { id: "pick0002", name: "Pick all", items: [explained("a1", "One", 0, 0), explained("a2", "Two", 900, 0)] },
    { id: "chat0001", name: "Chat", items: [explained("c1", "Eigenvalues", 0, 0)] },
    { id: "rfar0001", name: "Far tap", items: [explained("eig", "Eigenvectors", 0, 0)] },
    {
      id: "spne0001",
      name: "A paper's spine",
      items: [
        { kind: "image", id: "sdoc", x: 0, y: 0, w: 600, h: 776, naturalW: 612, naturalH: 792, asset: "0123456789abcde1.png", name: "Two layers", doc: { file: "0123456789abcde0.pdf", pages: 3, url: "https://example.org/two.pdf", title: "Two layers" } } as ImageItem,
        {
          kind: "outline",
          id: "smap",
          sourceId: "sdoc",
          unit: "para",
          span: { from: 0, to: 6, atFrom: 1 },
          title: "Two layers",
          x: 700,
          y: 0,
          w: 1500,
          outlineState: "done",
          at: "2026-12-06T00:00:00.000Z",
          chunked: {
            what: { name: "Two layers suffice", words: "Every network is simulated by two layers" },
            paper: true,
            main: "Theorem 1",
            routes: [{ name: "homological proof", via: "Theorem 14" }, { name: "direct proof", via: "Theorem 22" }],
            threads: [],
            chunks: [
              { id: "Theorem 1", label: "Theorem 1", title: "Theorem 1", gist: "Two layers are enough", kind: "theorem", role: "main", paras: [0], section: "", page: 1, proofs: [] },
              { id: "Theorem 14", label: "Theorem 14", title: "Theorem 14", gist: "The simplex is in the group", kind: "theorem", role: "route", paras: [1], section: "", page: 1, proofs: [1] },
              { id: "Theorem 22", label: "Theorem 22", title: "Theorem 22", gist: "A support function identity", kind: "theorem", role: "route", paras: [2], section: "", page: 2, proofs: [2] },
              { id: "Lemma 3", label: "Lemma 3", title: "Lemma 3", gist: "The top map is one-to-one", kind: "lemma", role: "step", paras: [3], section: "", page: 2, proofs: [2, 3] },
              { id: "Lemma 9", label: "Lemma 9", title: "Lemma 9", gist: "A map is well defined", kind: "lemma", role: "step", paras: [4], section: "", page: 3, proofs: [3] },
              { id: "x1", title: "Statement of AI use", gist: "How AI helped", kind: "context", role: "context", paras: [5], section: "", page: 3 },
            ],
            links: [
              { from: "Theorem 1", to: "Theorem 14", kind: "depends on", why: "homological proof" },
              { from: "Theorem 1", to: "Theorem 22", kind: "depends on", why: "direct proof" },
              { from: "Theorem 14", to: "Lemma 3", kind: "depends on", why: "By Lemma 3, this means" },
            ],
          },
        } as OutlineItem,
        explained("under", "Under the map", 900, 40),
      ],
    },
    { id: "ntfy0001", name: "Slow work", items: [] },
    {
      id: "rtry0001",
      name: "A failed section",
      items: [
        explained("rpg", "A paper", 0, 0, {
          origin: { kind: "page", url: "https://example.org/rtry", title: "A paper" },
          pageText: "## Introduction\n\nThe introduction says a thing.",
          sections: [{ title: "Introduction", start: 1, end: 1, level: 2, status: "failed", error: "The operation was aborted due to timeout", blocks: [{ id: "kw", at: "sec-0", shape: "facts", status: "done", label: "As written", from: [1], items: ["The introduction says a thing."] }] }],
        } as Partial<CardItem>),
      ],
    },
    {
      id: "boxs0001",
      name: "A box of things",
      items: [
        explained("bx", "A paper", 0, 0, {
          origin: { kind: "page", url: "https://example.org/boxs", title: "A paper" },
          pageText: "## Authors\n\nA Smith, B Jones, C Clark.",
          sections: [{ title: "Authors", start: 1, end: 1, level: 2, status: "done", blocks: [{ id: "au", at: "sec-0", shape: "box", status: "done", label: "Authors", from: [1], items: ["A Smith", "B Jones", "C Clark"] }] }],
        } as Partial<CardItem>),
      ],
    },
    {
      id: "figb0001",
      name: "A figure in a map",
      items: [
        explained("fg", "Adders", 0, 0, {
          origin: { kind: "page", url: "https://example.org/adders", title: "Adders" },
          pageText: "## Carry trees\n\nCarries are computed in a tree.\n\n![Computation of the carries using a tree.](/api/assets/f19be0000000beef.png)",
          sections: [{ title: "Carry trees", start: 1, end: 2, level: 2, status: "done", blocks: [{ id: "ct", at: "sec-0", shape: "facts", status: "done", label: "As written", from: [1], items: ["Carries are computed in a tree."] }] }],
        } as Partial<CardItem>),
      ],
    },
    {
      id: "fndl0001",
      name: "Found",
      items: [explained("fa", "Closure phases", 0, 0), explained("fb", "Van Cittert–Zernike theorem", 1000, 0, { foundBy: "fa" })],
    },
    {
      id: "pgsh0001",
      name: "Page shapes",
      items: [
        explained("ps", "A paper", 0, 0, {
          origin: { kind: "page", title: "A paper", url: "https://example.org/paper" },
          pageText: "Why the paper was written, in its own words.\n\nWhat it shows.",
          anchors: { "why-0": [0] },
        }),
      ],
    },
    {
      id: "nlng0001",
      name: "WorkX: A Privacy-first and Efficient Harness for On-Device Agents",
      items: [explained("nm", "A paper", 0, 0)],
    },
    {
      id: "spin0001",
      name: "Spinning",
      items: [
        explained("sp", "A paper", 0, 0, {
          origin: { kind: "page", title: "A paper", url: "https://example.org/paper" },
          pageText: "Some words.",
          sections: [{ title: "2 Related Work; 3 WorkX Framework; 3.1 Harness Design; 3.1.1 WorkX Capabilities; 3.1.2 On-Device and Cloud Harnesses", start: 0, end: 0, status: "working", blocks: [] }],
        }),
      ],
    },
    {
      // A map whose boxes stand in a column, and a card asking how the top one and another card relate.
      id: "rcol0001",
      name: "A column of boxes",
      items: [
        {
          kind: "outline",
          id: "cm1",
          sourceId: "gone",
          unit: "para",
          span: { from: 0, to: -1, atFrom: 0 },
          title: "Three stages",
          x: 0,
          y: 0,
          w: 640,
          outlineState: "done",
          at: "2026-12-07T10:00:00Z",
          spelled: {
            nodes: [
              { id: "n1", name: "Mid-training", says: "Broad skills first" },
              { id: "n2", name: "Fine-tuning", says: "Then supervised turns" },
              { id: "n3", name: "Annealing", says: "Then safety" },
            ],
            letters: [{ letter: "story", from: "n1", to: "n2" }, { letter: "story", from: "n2", to: "n3" }],
          },
        } as never,
        explained("cx", "Replay", 900, -300),
        { ...explained("cr", "Replay keeps the skills", 900, 500), parentId: "cx", relates: ["cm1~n1", "cx"] } as never,
      ],
    },
    {
      // Parts that together make one thing, said in a sentence under them.
      id: "togr0001",
      name: "Parts together",
      items: [explained("tg1", "A benchmark", 0, 0, { sem: { why: [], what: { gist: "A benchmark in one line", details: [] }, parts: [{ symbol: "reference website", meaning: "a replica to explore", note: "" }, { symbol: "hidden tests", meaning: "offline tests", note: "" }], together: "Agents explore the reference and hidden tests score it", here: [], name: "", terms: [] } })],
    },
    {
      id: "blks0001",
      name: "Page blocks",
      items: [
        explained("pb", "A proof", 0, 0, {
          origin: { kind: "page", title: "A proof", url: "https://example.org/proof" },
          pageText: "We first explain why the conditions are necessary, at some length.\n\nThen we show they are enough.",
          sections: [
            {
              title: "The proof",
              start: 0,
              end: 1,
              status: "done",
              blocks: [
                { id: "b1", at: "page", shape: "steps", status: "done", label: "Boundary map \\(d\\) for \\(k\\geq 1\\)", items: ["Assume they fail.", "Show it breaks."], from: [0] },
                { id: "b2", at: "page", shape: "steps", status: "done", items: ["Assume they hold.", "Show it works."], from: [1] },
                { id: "b9", at: "page", shape: "then", status: "done", label: "Early history", items: ["The method was proposed.", "Ebbinghaus drew the forgetting curve.", "It was tested on students.", "It is also called expanding rehearsal.", "Repetition was shown to widen.", "It helped people with memory disorders."], from: [0] },
                { id: "b3", at: "page", shape: "parts", status: "done", label: "Seven parts", parts: ["a", "b", "c", "d", "e", "f", "g"].map((n) => ({ name: n, note: `part ${n}` })), together: "all of them", from: [1] },
                {
                  id: "b4",
                  at: "page",
                  shape: "parts",
                  status: "done",
                  label: "Special cases of \\(\\mathrm{ReLU}_{n,k}\\)",
                  parts: [
                    { name: "Integers", note: "proved over the integers: \\[k < \\lceil \\log_2(n) \\rceil \\quad\\Rightarrow\\quad \\mathrm{MAX}_n \\notin \\mathrm{ReLU}_{n,k}(\\mathbb{Z}).\\]" },
                    { name: "Rings", note: "extended to rings: \\[k < \\lceil \\log_p(n) \\rceil \\quad\\Rightarrow\\quad \\mathrm{MAX}_n \\notin \\mathrm{ReLU}_{n,k}(\\mathbb{Z}[1/N]).\\]" },
                    { name: "Input convex networks", note: "[valerdi2024minimal] proved the conjecture for input convex neural networks" },
                    { name: "Singularities-respecting networks", note: "[grillo2025depth] proved a lower bound" },
                  ],
                  together: "A series of works validated it in special cases.",
                  from: [1],
                },
              ],
            },
          ],
        }),
      ],
    },
    {
      id: "plnk0001",
      name: "Paper links",
      items: [
        explained("pl", "ManyUp", 0, 0, {
          origin: { kind: "page", title: "ManyUp", url: "https://arxiv.org/abs/2512.01234" },
          pageText: "## Introduction\n\nAnyUp [2] and NAF [1] upsample each view alone (Fig. 1).\n\nFigure 1: Independent upsampling.\n\n## References\n\n[1] A. Author. NAF. 2024. [2] B. Author. AnyUp. arXiv:2510.01234, 2025.",
          paraPages: [1, 1, 2, 3, 3],
          sections: [
            {
              title: "Introduction",
              start: 0,
              end: 2,
              status: "done",
              blocks: [{ id: "pl1", at: "page", shape: "facts", status: "done", items: ["AnyUp [2] and NAF [1] upsample each view alone (Fig. 1).", "On \\([0, 1]\\) it's an interval, not a reference."], from: [1] }],
            },
          ],
        }),
      ],
    },
    { id: "arrv0001", name: "Arrivals", items: [explained("a1", "Here", 0, 0)] },
    {
      id: "outl0002",
      name: "Nested page",
      items: [
        explained("wp", "Eigenvalues", 0, 0, {
          origin: { kind: "page", title: "Eigenvalues", url: "https://en.wikipedia.org/wiki/Eigenvalues_and_eigenvectors" },
          pageText: "The lead.",
          sections: [
            { title: "Eigenvalues", start: 0, end: 0, status: "done", blocks: [] },
            { title: "History", level: 2, start: 0, end: 0, status: "done", blocks: [{ id: "h1", at: "page", shape: "facts", status: "done", label: "Early work", items: ["Euler first."], from: [0] }] },
            { title: "Matrix examples", level: 2, start: 1, end: 0, status: "done", blocks: [] },
            { title: "Two-dimensional matrix example", level: 3, start: 0, end: 0, status: "done", blocks: [{ id: "m2", at: "page", shape: "facts", status: "done", label: "A 2×2 case", items: ["Two eigenvalues."], from: [0] }] },
            { title: "Diagonal matrix example", level: 3, start: 0, end: 0, status: "done", blocks: [{ id: "md", at: "page", shape: "facts", status: "done", label: "The diagonal case", items: ["Read them off."], from: [0] }] },
            { title: "Applications", level: 2, start: 0, end: 0, status: "done", blocks: [] },
            { title: "Graphs", level: 3, start: 0, end: 0, status: "done", blocks: [{ id: "g1", at: "page", shape: "facts", status: "done", label: "Spectra", items: ["Eigenvalues of graphs."], from: [0] }] },
          ],
        }),
      ],
    },
    {
      id: "outl0001",
      name: "Outline",
      items: [
        explained("op", "A paper", 0, 0, {
          origin: { kind: "page", title: "A paper", url: "https://example.org/paper" },
          pageText: "One paragraph.",
          sections: [
            { title: "arXiv 1: A paper", start: 0, end: 0, status: "done", blocks: [] },
            { title: "Abstract.", start: 0, end: 0, status: "done", blocks: [{ id: "ab", at: "page", shape: "facts", status: "done", label: "Main result", items: ["We prove it."], from: [0] }] },
            { title: "1. Introduction", start: 0, end: 0, status: "done", blocks: [{ id: "in", at: "page", shape: "facts", status: "done", label: "Why it matters", items: ["It matters."], from: [0] }] },
            { title: "Theorem 1.1.", start: 0, end: 0, status: "done", name: "Every x is y", blocks: [{ id: "t1", at: "page", shape: "facts", status: "done", label: "Theorem 1.1 statement", items: ["Every x is y."], from: [0] }] },
            { title: "2. Tools", start: 0, end: 0, status: "done", blocks: [] },
            { title: "2.1. Counting", start: 0, end: 0, status: "done", blocks: [{ id: "c1", at: "page", shape: "facts", status: "done", label: "Counting setup", items: ["Count them."], from: [0] }] },
            { title: "Lemma 2.1.", start: 0, end: 0, status: "done", blocks: [{ id: "l1", at: "page", shape: "facts", status: "done", label: "Lemma 2.1", items: ["A bound."], from: [0] }] },
            { title: "Proof.", start: 0, end: 0, status: "done", blocks: [{ id: "p1", at: "page", shape: "facts", status: "done", label: "Two cases", items: ["First case."], from: [0] }] },
            { title: "3. The proof", start: 0, end: 0, status: "done", blocks: [] },
            { title: "Proof of Theorem 1.1.", start: 0, end: 0, status: "done", blocks: [{ id: "p2", at: "page", shape: "facts", status: "done", label: "Main step", items: ["It follows."], from: [0] }] },
            { title: "Acknowledgements", start: 0, end: 0, status: "done", blocks: [{ id: "ak", at: "page", shape: "facts", status: "done", label: "Thanks", items: ["Thanks."], from: [0] }] },
          ],
        }),
explained("op2", "Another paper", 1200, 0, {
          sem: undefined,
          origin: { kind: "page", title: "A paper", url: "https://example.org/paper" },
          pageText: "One paragraph.",
          sections: [
            { title: "arXiv 1: A paper", start: 0, end: 0, status: "done", blocks: [] },
            { title: "Abstract.", start: 0, end: 0, status: "done", blocks: [{ id: "ab", at: "page", shape: "facts", status: "done", label: "Main result", items: ["We prove it."], from: [0] }] },
            { title: "1. Introduction", start: 0, end: 0, status: "done", blocks: [{ id: "in", at: "page", shape: "facts", status: "done", label: "Why it matters", items: ["It matters."], from: [0] }] },
            { title: "Theorem 1.1.", start: 0, end: 0, status: "done", name: "Every x is y", blocks: [{ id: "t1", at: "page", shape: "facts", status: "done", label: "Theorem 1.1 statement", items: ["Every x is y."], from: [0] }] },
            { title: "2. Tools", start: 0, end: 0, status: "done", blocks: [] },
            { title: "2.1. Counting", start: 0, end: 0, status: "done", blocks: [{ id: "c1", at: "page", shape: "facts", status: "done", label: "Counting setup", items: ["Count them."], from: [0] }] },
            { title: "Lemma 2.1.", start: 0, end: 0, status: "done", blocks: [{ id: "l1", at: "page", shape: "facts", status: "done", label: "Lemma 2.1", items: ["A bound."], from: [0] }] },
            { title: "Proof.", start: 0, end: 0, status: "done", blocks: [{ id: "p1", at: "page", shape: "facts", status: "done", label: "Two cases", items: ["First case."], from: [0] }] },
            { title: "3. The proof", start: 0, end: 0, status: "done", blocks: [] },
            { title: "Proof of Theorem 1.1.", start: 0, end: 0, status: "done", blocks: [{ id: "p2", at: "page", shape: "facts", status: "done", label: "Main step", items: ["It follows."], from: [0] }] },
            { title: "Acknowledgements", start: 0, end: 0, status: "done", blocks: [{ id: "ak", at: "page", shape: "facts", status: "done", label: "Thanks", items: ["Thanks."], from: [0] }] },
          ],
        }),
      ],
    },
    {
      id: "shap0001",
      name: "Shapes",
      items: [
        explained("w1", "Solving 3y² + 2y + 7 = 0", 0, 0, {
          sem: {
            shape: "worked",
            sections: [
              { title: "What this is", kind: "list", items: ["The quadratic formula, with a = 3, b = 2 and c = 7."] },
              { title: "Working it through", kind: "steps", items: ["Under the root: 4 − 84 = −80.", "A negative number has no real square root."] },
              { title: "The formula", kind: "math", items: ["x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}"] },
            ],
            why: [], what: { gist: "", details: [] }, parts: [], together: "", here: [], name: "",
          },
        }),
        explained("w2", "Real roots", 900, 0, { parentId: "w1", selection: "no real square root", mark: { piece: "s1-1", text: "no real square root" } }),
        explained("k1", "holomorphic", 0, 1400, {
          sem: {
            shape: "kind",
            why: [], what: { gist: "A function with a complex derivative at every point around each point where it's defined.", details: ["Near each point it's a power series."] },
            parts: [{ symbol: "Entire", meaning: "holomorphic on the whole plane", note: "e^z" }, { symbol: "Meromorphic", meaning: "holomorphic except at isolated poles", note: "1/z" }],
            together: "", here: [], name: "",
            examples: { is: ["z² + c", "e^z", "1/z, everywhere but 0"], isnt: ["the conjugate z̄", "|z|²"] },
            tell: ["Write f as u + iv.", "Check the Cauchy–Riemann equations.", "If they hold, it's holomorphic there."],
          },
        }),
      ],
    },
    { id: "play0001", name: "Quadratic", items: [objectCard("q", { type: "playground", ...quadratic })] },
    { id: "play0002", name: "Logistic", items: [objectCard("l", { type: "playground", ...logistic })] },
    { id: "play0003", name: "Bridges", items: [objectCard("k", { type: "playground", ...konigsberg })] },
    {
      id: "play0008",
      name: "Wider than its box",
      items: [
        objectCard("wide", {
          type: "playground",
          title: "A row of cells",
          caption: "Laid out wider than the box it was given.",
          knobs: [],
          views: [{ id: "row", height: 120, script: `const svg = kit.svg();
for (let i = 0; i < 16; i++) svg.append("rect").attr("x", 10 + i * 70).attr("y", 20).attr("width", 50).attr("height", 50).attr("fill", kit.color.accent);` }],
        }),
      ],
    },
    // A picture that writes a segment's settings among its points, as models often do.
    { id: "play0006", name: "Mended", items: [objectCard("seg", { type: "playground", title: "A dashed line", knobs: [{ id: "x", label: "x", type: "range", min: 0, max: 1, step: 0.1, value: 0.5 }], views: [{ id: "v1", height: 160, script: "const b = kit.board({ boundingbox: [-1, 1, 1, -1] }); const s = b.create('segment', [[0, 0], [() => k.x, 1], { dash: 2, strokeColor: kit.color.muted, name: '' }]); kit.say('dashed', s.visProp.dash); const t = b.create('text', () => [0.1, 0.5, 'x is ' + k.x]); kit.say('label', t.plaintext); const f = (x) => 2 * x; const g = b.create('functiongraph', [() => f]); kit.say('graph', g.Y(0.5));" }] })] },
    { id: "play0005", name: "Repair", items: [objectCard("fix", { type: "playground", title: "Needs a fix", knobs: [{ id: "r", label: "r", type: "range", min: 0, max: 4, step: 0.1, value: 2 }], views: [{ id: "v1", height: 160, script: "const board = kit.board(); board.setAttr({});" }] })] },
    {
      id: "play0004",
      name: "Misbehaving",
      items: [
        objectCard("bad", {
          type: "playground",
          title: "Misbehaving",
          knobs: [{ id: "n", label: "n", type: "range", min: 0, max: 10, step: 1, value: 1 }],
          views: [
            { id: "net", height: 160, script: "fetch('http://127.0.0.1:9/from-the-box').catch(() => {}); kit.say('Drew', 'yes');" },
            { id: "spin", height: 160, script: "if (k.n > 5) { while (true) {} } kit.say('Spun', 'no');" },
          ],
        }),
      ],
    },
    {
      id: "link0001",
      name: "Links",
      items: [
        explained("p1", "Tsunamis", 0, 0, { sem: { why: ["The quake left geological traces inland"], what: { gist: "Tsunamis in one line", details: ["A detail about waves"] }, parts: [], together: "", here: ["Tsunamis in one line, again"], name: "" } }),
        // Made with its words recorded: named differently from them.
        explained("p2", "Paleo-tsunami geology", 900, 0, { parentId: "p1", branch: "part", selection: "Paleo-tsunami geology", mark: { piece: "why-0", text: "geological traces" } }),
        // An older card: only what was selected, matched in the text.
        explained("p3", "Waves", 900, 700, { parentId: "p1", selection: "about waves" }),
      ],
    },
    { id: "link0003", name: "Connect here", items: [explained("h1", "Primes", 0, 0)] },
    { id: "link0005", name: "LittleBit: Ultra Low-Bit Quantization via Latent Factorization of Weights in Very Large Language Models", items: [] },
    { id: "mtit0001", name: "Math in a title", items: [explained("mt1", "the \\(1/\\sqrt{d_k}\\) scaling factor", 0, 0)] },
    {
      id: "rdnv0001",
      name: "Sections on a phone",
      items: [
        explained("rn1", "Just-in-time worlds", 0, 0, {
          sem: {
            why: [0, 1, 2].map((i) => `Why ${i}: a world that is not authored in advance but grows wherever the user goes, made before the user reaches each new region, and kept consistent with what was there, so that what the user did, and what the characters did, still holds when they come back to it later.`),
            what: { gist: "What: a world model that grows where you go, out of boxes an agent writes and a video model fills in, region by region.", details: [0, 1].map((i) => `What ${i}: the boxes say where an entity is and how large it is, and the video model draws what is inside them, frame by frame, as the user moves, so the picture stays faithful to the boxes and the boxes stay faithful to the world the agent keeps.`) },
            parts: [],
            together: "",
            here: [0, 1, 2].map((i) => `Here ${i}: a game that is never authored in full, a simulator that extends itself, or a tour of a place that is built a step ahead of the visitor, each place made only when someone is about to arrive, and kept once it has been made.`),
            name: "",
          },
        }),
      ],
    },
    {
      id: "rdpa0001",
      name: "A path on a phone",
      items: [
        explained("rp1", "Just-in-time worlds", 0, 0, {
          sem: {
            why: ["The page wants a world that is not authored in advance but grows wherever the user goes.", "Such a world must create new regions before the user reaches them.", "Video models lack explicit state, while coding agents can build it but not all detail in real time."],
            what: { gist: "A world model that grows where you go.", details: [] },
            parts: [],
            together: "",
            here: [],
            name: "",
          },
        }),
      ],
    },
    {
      id: "rdfc0001",
      name: "Lines on a phone",
      items: [
        explained("rf1", "Video world models", 0, 0, {
          ext: [{ id: "fx1", at: "why-0", shape: "facts", label: "Video World Model Goals", items: ["Video world models offer a route to playable games.", "Recent advances make generated environments coherent.", "We aim for a world that grows wherever the user goes."], status: "done" }],
        }),
      ],
    },
    {
      id: "askd0001",
      name: "A typo in what was asked",
      items: [
        explained("ak1", "Saseo", 0, 0, {
          ext: [{ id: "ax1", at: "why-0", shape: "aside", ask: "is this better for graduate students or childm?", items: ["An aside, grown from the typo."], status: "done" }],
        }),
      ],
    },
    {
      id: "tidy0001",
      name: "Piled up",
      items: [
        { kind: "image", id: "tdoc", x: 0, y: 0, w: 600, h: 776, naturalW: 612, naturalH: 792, asset: "0123456789abcde1.png", name: "Folding", doc: { file: "0123456789abcde0.pdf", pages: 3, url: "https://example.org/folding.pdf", title: "Folding by the numbers" } } as ImageItem,
        explained("tc1", "Saseo", 200, 300),
        // Dragged there by hand: tidied all the same.
        explained("tc2", "Cranes", 300, 400, { held: true }),
      ],
    },
    ...(["askx0001", "redo0001"] as const).map((id) => ({
      id,
      name: id === "redo0001" ? "Made again" : "Taking a question away",
      items: [
        explained(id === "redo0001" ? "rd1" : "kx1", "Saseo", 0, 0, {
          ext: [{ id: `${id}-x`, at: "why-0", shape: "aside", ask: "is this better for graduate students?", items: ["An aside."], status: "done" }],
        }),
      ],
    })),
    {
      id: "mdch0001",
      name: "Markdown in a reply",
      items: [
        explained("md1", "Saseo", 0, 0, {
          chat: [
            { role: "user", text: "anything unusual?", at: "2026-12-16T00:00:00Z" },
            {
              role: "assistant",
              text: "Yes, **a few**: tagging each phrase *before* explaining it, and `docs/DESIGN.md`.\n\n- a checker for climbing\n- the _register_ of each phrase\n\n1. first\n2. then\n\nThe formula: \\(x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}\\), and d_k stays as typed. See [the repo](https://github.com/day50-dev/saseo).",
              at: "2026-12-16T00:00:01Z",
            },
          ],
        }),
      ],
    },
    {
      id: "emph0001",
      name: "Emphasis",
      items: [
        explained("em1", "Consideration", 0, 0, {
          emphasis: { for: "Pass the bar", marks: [{ at: "why-0", words: "People needed", why: "The bar tests whether a promise was bargained for." }], when: "2026-12-16T00:00:00Z" },
        }),
      ],
    },
    { id: "link0004", name: "Zeta things", items: [explained("y1", "Riemann zeta function", 0, 0), explained("y2", "Euler product", 0, 1200)] },
    {
      id: "crse0001",
      name: "Courses",
      items: [
        explained("k1", "Zeros", 0, 0, {
          taught: [
            { concept: "zeros", name: "zeros", institution: "University of Minnesota", code: "", title: "Modular Forms and L-functions", instructor: "Garrett", level: "graduate", role: "uses", url: "https://www-users.cse.umn.edu/~garrett/m/mfms", quote: "", at: "" },
            { concept: "zeros", name: "zeros", institution: "University of Minnesota", code: "", title: "Real Analysis", level: "graduate", role: "uses", url: "https://example.org/umn-real", quote: "", at: "" },
            { concept: "zeros", name: "zeros", institution: "Stanford University", code: "249A", title: "Analytic Number Theory", level: "graduate", role: "uses", url: "https://example.org/249a", quote: "", at: "" },
            { concept: "zeros", name: "zeros", institution: "MIT", code: "18.785", title: "Number theory I", level: "graduate", role: "introduces", url: "https://example.org/18785", quote: "", at: "" },
          ],
        }),
      ],
    },
    {
      id: "part0001",
      name: "Parts",
      items: [
        explained("z1", "Zeta", 0, 0, {
          w: 1100,
          sem: {
            why: ["Primes are irregular."],
            what: { gist: "Together they define it on its original domain.", details: [] },
            parts: ["\\zeta(s)", "\\sum", "n^{-s}", "\\Re(s)>1", "s"].map((symbol, i) => ({ symbol, meaning: `meaning ${i}`, note: `note ${i}` })),
            together: "Together they define the zeta function on its original domain.",
            here: [],
            name: "",
            terms: [],
            standIns: [{ phrase: "original domain", concept: "half-plane \\(\\Re(s)>1\\)" }],
          },
        }),
      ],
    },
    {
      // A word in the glossary, to pick again: what it's about is plain in the menu's circle.
      id: "glab0001",
      name: "About a defined word",
      items: [explained("ga1", "Tsunamis", 0, 0, { sem: { why: ["The wave height grows near shore"], what: { gist: "Tsunamis in one line", details: [] }, parts: [], together: "", here: ["Measure the wave height at the coast"], name: "" }, defined: [{ text: "coast", means: "The edge where land meets the sea.", piece: "here-0" }] })],
    },
    {
      id: "link0002",
      name: "Terms with cards",
      items: [
        explained("t1", "Tsunamis", 0, 0, { sem: { why: ["The wave height grows near shore"], what: { gist: "Tsunamis in one line", details: [] }, parts: [], together: "", here: ["Measure the wave height at the coast"], name: "", terms: ["wave height"] }, register: { text: "tsunami", register: "term", field: "oceanography", means: "A train of waves set off by moving the sea floor" } }),
        explained("t2", "Wave height", 900, 0, { parentId: "t1", selection: "wave height", mark: { piece: "why-0", text: "wave height" } }),
      ],
    },
    {
      // Cards to hold and move by touch (no other test moves them).
      id: "hold0001",
      name: "Held to move",
      items: [explained("t1", "Tsunamis", 0, 0), explained("t2", "Wave height", 900, 0, { parentId: "t1", selection: "wave height" })],
    },
    {
      id: "hold0002",
      name: "Held to move, close in",
      items: [explained("t1", "Tsunamis", 0, 0), explained("t2", "Wave height", 900, 0, { parentId: "t1", selection: "wave height" })],
    },
    {
      // Two cards to pick, for the selection bar's hint (no other test moves them).
      id: "pkhn0001",
      name: "Picked, hinted",
      items: [explained("ms2", "Tsunamis", 0, 0), explained("ms3", "Wave height", 0, 700)],
    },
    {
      id: "tapt0001",
      name: "A term to tap",
      items: [explained("t1", "Tsunamis", 0, 0, { sem: { why: ["The wave height grows near shore"], what: { gist: "Tsunamis in one line", details: [] }, parts: [], together: "", here: [], name: "", terms: ["wave height"] } })],
    },
    {
      // A page's card (Why it exists, What it is, its parts, Where the page goes), read in the phone's reader.
      id: "pgrd0001",
      name: "A page read on a phone",
      items: [explained("pg1", "A benchmark paper", 0, 0, { origin: { kind: "page", url: "https://example.org/bench", title: "A benchmark paper" }, sem: { why: ["Coding agents can now build games from plain descriptions", "Users change requirements across many turns"], what: { gist: "A benchmark of 65 games built over many turns, where requirement lifecycle and each test's expectation are tracked", details: ["529 user requests across 65 games", "25 agent configurations evaluated"] }, parts: [{ symbol: "Task definition", meaning: "The agent edits one workspace over 5 to 11 turns", note: "" }, { symbol: "Requirement versions", meaning: "Rules tracked from introduction through revision", note: "" }], together: "The history picks which tests apply at each build", here: ["Introduces the problem", "Defines the task suite"], name: "", terms: [], standIns: [{ phrase: "requirement lifecycle", concept: "requirement version history" }] } } as never)],
    },
    {
      // A word in the glossary, to tap in the phone's reader.
      id: "glrd0001",
      name: "A defined word",
      items: [explained("gl1", "Tsunamis", 0, 0, { sem: { why: ["The wave grows near the shore"], what: { gist: "Tsunamis in one line", details: [] }, parts: [], together: "", here: [], name: "", terms: [] }, defined: [{ text: "shore", means: "Where a wave reaches land." }] } as never)],
    },
    {
      id: "hili0001",
      name: "Highlights",
      items: [explained("h1", "Tsunamis", 0, 0, { sem: { why: ["The wave height grows near shore"], what: { gist: "Tsunamis in one line", details: [] }, parts: [], together: "", here: ["Measure the wave height at the coast"], name: "", terms: [] } })],
    },
    {
      id: "catq0001",
      name: "Sorted, then a card arrives",
      items: [explained("q1", "Tsunamis", 0, 0), explained("q2", "Wave height", 900, 0)],
    },
    {
      id: "kind0001",
      name: "Kinds with links",
      items: [explained("t1", "Tsunamis", 0, 0), explained("t2", "Wave height", 900, 0, { parentId: "t1", selection: "wave height" })],
    },
    {
      id: "kind0002",
      name: "Kinds on a phone",
      items: [explained("t1", "Tsunamis", 0, 0), explained("t2", "Wave height", 900, 0, { parentId: "t1", selection: "wave height" })],
    },
    {
      id: "set00001",
      name: "Set",
      items: [
        objectCard("s1", { type: "set", title: "Post-punk", caption: "The bands.", entries: ["Joy Division", "The Fall", "Siouxsie and the Banshees", "Wire", "Gang of Four", "Magazine"].map((t, i) => ({ title: t, subtitle: "band", note: `Reason ${i + 1}`, url: `https://en.wikipedia.org/wiki/${t.replace(/ /g, "_")}`, ...(i === 5 ? { unverified: true, url: undefined } : {}) })) }, 0, 0, { w: 960 }),
      ],
    },
    { id: "srcs0001", name: "Sources", items: [explained("w1", "The Smiths", 0, 0, { sources: [{ n: 1, url: "http://127.0.0.1:9/no-such-page", title: "The Smiths", snippet: "", searcher: "keenable" }] })] },
    {
      id: "vids0001",
      name: "Videos",
      items: [
        explained("h1", "Hamiltonian", 0, 0, { h: 400 }),
        objectCard("vs", { type: "videos", videos: [{ url: "https://www.youtube.com/watch?v=AAAAAAAAAAA", videoId: "AAAAAAAAAAA", title: "Lecture one", snippet: "", channel: "MIT" }, { url: "https://www.youtube.com/watch?v=BBBBBBBBBBB", videoId: "BBBBBBBBBBB", title: "Lecture two", snippet: "", channel: "Stanford" }] }, 800, 0, { h: 500 }),
      ],
    },
    {
      id: "diag0002",
      name: "Clipped diagram",
      items: [objectCard("d1", { type: "diagram", caption: "A label past the edge", svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200" width="400" height="200"><line x1="10" y1="100" x2="390" y2="100" stroke="black"/><text x="370" y="95" font-size="20">Position (q)</text></svg>' }, 0, 0)],
    },
    { id: "note0001", name: "Notes", items: [explained("n1", "Bialgebras", 0, 0)] },
    {
      id: "hsty0001",
      name: "History",
      items: [
        explained("hy", "Eigenvectors", 0, 0, {
          versions: [{ at: "2026-12-27T10:00:00Z", asked: "less formal", subject: "Eigenvectors", sem: { why: ["The old why"], what: { gist: "The old gist, before the rewrite", details: [] }, parts: [], together: "", here: [], name: "" } }],
        }),
      ],
    },
    { id: "grwn0001", name: "Grown", items: [explained("gw1", "Tides", 0, 0, { ext: [{ id: "x1", at: "here-0", shape: "facts", ask: "Why twice a day?", status: "done", items: ["The moon pulls both sides"] }] } as never)] },
    {
      id: "surv0001",
      name: "Survey",
      items: [
        explained("q1", "Past CO2", 0, 0, { h: 400 }),
        explained("m1", "Ice cores", 820, 96, { parentId: "q1", branch: "method", selection: "Ice cores", h: 500 }),
        explained("m2", "Leaf stomata", 1590, 96, { parentId: "q1", branch: "method", h: 500 }),
        explained("s1", "The composite record", 1205, 900, { parentId: "q1", branch: "sum", selection: "The composite record", h: 300 }),
      ],
    },
    { id: "camr0001", name: "Camera", items: [explained("c1", "Algebra", 0, 0)] },
    { id: "slde0001", name: "Slide", items: [explained("sl", "Pass@k", 0, 0, { transcription: "Reasoning-based metrics\nPass@k = \"Probability that at least 1 of k attempts succeeds\"\nSpecial case\nPass@1 = \\frac{c}{n}" })] },
    { id: "livb0001", name: "Two devices", items: [explained("l1", "Algebra", 0, 0)] },
    {
      id: "time0001",
      name: "Timeline",
      items: [explained("t1", "First thing", 0, 0), explained("t2", "Second thing", 900, 0), explained("t3", "Third thing", 1800, 0)],
    },
    {
      id: "surv0002",
      name: "Survey moved left",
      items: [
        explained("q1", "Past quakes", 2000, 0, { h: 400 }),
        explained("m1", "Trenching", 0, 700, { parentId: "q1", branch: "method", h: 300 }),
        explained("m2", "Tsunami sand", 800, 700, { parentId: "q1", branch: "method", h: 300 }),
      ],
    },
    {
      // A video's frame to box by a finger, with the box button.
      id: "mbox0001",
      name: "Moment, boxed by a finger",
      items: [
        { kind: "image", id: "fb1", asset: "", name: "24:22 · A lecture", x: 0, y: 0, w: 640, h: 360, naturalW: 1280, naturalH: 720, topic: "A lecture", moment: { videoImageId: "v0", videoId: "AAAAAAAAAAA", t: 1462, title: "A lecture" }, transcript: "[23:37–24:32] pass at k is one minus the chance all k attempts fail" },
      ],
    },
    {
      id: "mome0001",
      name: "Moment",
      items: [
        { kind: "image", id: "fr1", asset: "", name: "24:22 · A lecture", x: 0, y: 0, w: 640, h: 360, naturalW: 1280, naturalH: 720, topic: "A lecture", moment: { videoImageId: "v0", videoId: "AAAAAAAAAAA", t: 1462, title: "A lecture" }, transcript: "[23:37–24:32] pass at k is one minus the chance all k attempts fail" },
        { kind: "card", id: "said1", parentId: "fr1", origin: { kind: "note", title: "pass at k" }, x: 0, y: 408, w: 640, stage: "done", subject: "What was said at 24:22", pageText: "pass at k is one minus the chance all k attempts fail" },
      ],
    },
    {
      id: "look0001",
      name: "Look",
      items: [
        { kind: "image", id: "fr2", asset: "", name: "45:45 · A lecture", x: 0, y: 0, w: 640, h: 360, naturalW: 1920, naturalH: 1080, topic: "A lecture" },
        explained("lk1", "Position bias", 720, 0, { parentId: "fr2", lookImage: "fr2", looking: "done", looks: { "what-0": { x: 75, y: 25, w: 431, h: 84 }, "here-0": { x: 100, y: 200, w: 1700, h: 400 } } }),
      ],
    },
    {
      id: "cnot0001",
      name: "Call notes",
      items: [
        explained("q1", "Solitons", 0, 0),
        { kind: "note", id: "bps1", text: "Bogomol'nyi–Prasad–Sommerfield bound", by: "you", at: "2026-11-24T10:00:00Z", x: 900, y: 0, w: 340, context: { via: "canvas", seq: 1 } },
      ],
    },
    {
      id: "ownv0001",
      name: "Own videos",
      items: [{ kind: "image", id: "ov1", asset: "poster.jpg", name: "Understanding a term", x: 0, y: 0, w: 640, h: 360, naturalW: 320, naturalH: 180, video: { videoId: "saseo-tst01", title: "Understanding a term", channel: "Saseo", duration: 60, embeddable: false, hosted: "ready" } }],
    },
    {
      // A card asking how two relate, to see zoomed out.
      id: "relp0001",
      name: "Far titles",
      items: [explained("ra", "Alpha", 0, 0), explained("rb", "Beta", 1200, 0), { ...explained("rc1", "Replay preserves broad skills", 400, 900), parentId: "ra", relates: ["ra", "rb"], subject: "Replay preserves broad skills" } as never],
    },
    {
      // A finished map in the shape letters, to select words in by touch.
      id: "tmap0001",
      name: "Touch a map",
      items: [
        explained("tmc", "Interferometry", 1200, 0),
        {
          kind: "outline",
          id: "tm1",
          sourceId: "gone",
          unit: "para",
          span: { from: 0, to: -1, atFrom: 0 },
          title: "Closure phase",
          x: 0,
          y: 0,
          w: 640,
          outlineState: "done",
          at: "2026-12-07T10:00:00Z",
          spelled: {
            nodes: [
              { id: "n1", name: "Piston noise", says: "Atmospheric fluctuations add random phases" },
              { id: "n2", name: "Closure phase", says: "Summing three baseline phases removes them" },
              { id: "n3", name: "Bispectrum", says: "The product of three visibilities" },
              { id: "n4", name: "Three photons", says: "The fewest a joint measurement needs" },
              { id: "n5", name: "Pareto frontier", says: "Cost against accuracy" },
            ],
            letters: [{ letter: "fork", from: "n1", to: ["n2", "n3", "n4", "n5"] }],
            glance: "",
            carry: [],
          },
        },
      ],
    },
    {
      // A finished map in the shape letters, to select words in by touch.
      id: "tmap0002",
      name: "Touch a map, its source here",
      items: [
        explained("tmc", "Interferometry", 1200, 0),
        {
          kind: "outline",
          id: "tm1",
          sourceId: "tmc",
          unit: "para",
          span: { from: 0, to: -1, atFrom: 0 },
          title: "Closure phase",
          x: 0,
          y: 0,
          w: 640,
          outlineState: "done",
          at: "2026-12-07T10:00:00Z",
          spelled: {
            nodes: [
              { id: "n1", name: "Piston noise", says: "Atmospheric fluctuations add random phases" },
              { id: "n2", name: "Closure phase", says: "Summing three baseline phases removes them" },
              { id: "n3", name: "Bispectrum", says: "The product of three visibilities" },
              { id: "n4", name: "Three photons", says: "The fewest a joint measurement needs" },
              { id: "n5", name: "Pareto frontier", says: "Cost against accuracy" },
            ],
            letters: [{ letter: "fork", from: "n1", to: ["n2", "n3", "n4", "n5"] }],
            glance: "",
            carry: [],
          },
        },
      ],
    },
    {
      // An errand on its card, partway: two steps done, one going, one waiting (F-ERRAND-CARD).
      id: "errc0001",
      name: "An errand",
      items: [
        {
          kind: "card",
          id: "er1",
          parentId: "",
          x: 0,
          y: 0,
          w: 720,
          stage: "done",
          subject: "Find episodes on attention and tell me which is worth it",
          errand: {
            ask: "Find episodes on attention and tell me which is worth it",
            state: "working",
            started: "2027-01-01T00:00:00.000Z",
            steps: [
              { do: "episodes", why: "find episodes on attention", state: "done", found: "12 episodes for “attention”" },
              { do: "add", why: "put the three likeliest on the canvas", state: "done", found: "Added “Is Attention the Essence of Intelligence?”" },
              { do: "map", why: "listen to each and map it", state: "doing" },
              { do: "email", why: "tell them which is worth it", state: "waiting" },
            ],
          },
        },
      ],
    },
    {
      // A card asked for from two places (the second found the same by the model), and two cards joined (F-SAME-DRAWN).
      id: "samd0001",
      name: "Asked twice",
      items: [
        explained("sd-bench", "Benchmark", 0, 0),
        explained("sd-eval", "Evaluation scoring protocol", 0, 700),
        explained("sd-pk", "Pass@k metric", 1100, 500, { parentId: "sd-bench", selection: "Benchmark", alsoFrom: [{ parentId: "sd-eval", mark: { text: "Evaluation" } }] }),
        explained("sd-est", "Pass@k estimator", 2200, 0, { joined: ["sd-pk"] }),
      ],
    },
    {
      // A card waiting on the reader's answer to a question, far off screen.
      id: "askq0001",
      name: "A question waiting",
      items: [
        explained("aq0", "Closure phase", 0, 0),
        explained("aq1", "complex visibility", 0, 6000, { stage: "asking", selection: "complex visibility", parentId: "aq0", clarify: { question: "Are you trying to understand what these recovery numbers mean for your own work, or just get a general sense of what checkpoint recovery in RL training involves?", options: ["I'm working on RL training and want to apply these ideas","I'm reading a paper and want to understand the results","I'm curious about the general concept","I'm evaluating whether to trust these benchmarks"] } }),
      ],
    },
    {
      // A photo with a phone's long file name, narrow on the canvas.
      id: "lnam0001",
      name: "Long name",
      items: [
        { kind: "image", id: "ln1", asset: "poster.jpg", name: "f65cd634-b67c-4d78-9bb0-7d8128cf2964-1_all_35252.jpg", x: 0, y: 40, w: 300, h: 400, naturalW: 300, naturalH: 400 },
        // A page taken out of a PDF with a long title: its header is "↩ p.1" and the title.
        { kind: "image", id: "lndoc", x: 1000, y: 40, w: 600, h: 776, naturalW: 612, naturalH: 792, asset: "0123456789abcde1.png", name: "Paper", doc: { file: "0123456789abcde0.pdf", pages: 3, url: "https://example.org/q.pdf", title: "arXiv 2610.06786: Quantum-optimized phase closure for robust interferometric imaging" } },
        { kind: "image", id: "ln2", x: 400, y: 40, w: 300, h: 388, naturalW: 612, naturalH: 792, asset: "0123456789abcde1.png", name: "page 1", pdf: { asset: "0123456789abcde0.pdf", page: 1, pages: 3, url: "https://example.org/q.pdf", title: "arXiv 2610.06786: Quantum-optimized phase closure for robust interferometric imaging", doc: "lndoc" } },
      ],
    },
    {
      // A map halfway made: two readings in, with what they've found (F-MAP-PROGRESS).
      id: "mprg0001",
      name: "Map in progress",
      items: [
        {
          kind: "outline",
          id: "mp1",
          sourceId: "gone",
          unit: "para",
          span: { from: 0, to: -1, atFrom: 0 },
          title: "Ocean gyres",
          x: 0,
          y: 0,
          w: 640,
          outlineState: "mapping",
          at: new Date().toISOString(),
          mapProgress: {
            done: 2,
            of: 4,
            at: new Date().toISOString(),
            started: new Date(Date.now() - 95_000).toISOString(),
            words: 12400,
            found: [
              { main: ["Wind stress", "Ekman pumping"], why: ["One cause splits into two currents."] },
              { main: ["Wind stress", "Ekman pumping", "Sverdrup flow"], why: ["One cause splits into two currents."] },
              { main: [], why: [] },
            ],
          },
        },
        {
          kind: "outline",
          id: "mp2",
          sourceId: "gone",
          unit: "para",
          span: { from: 0, to: -1, atFrom: 0 },
          title: "A long paper, read part by part",
          x: 0,
          y: 700,
          w: 1000,
          outlineState: "mapping",
          at: new Date().toISOString(),
          mapProgress: {
            done: 0,
            of: 1,
            at: new Date().toISOString(),
            started: new Date(Date.now() - 20_000).toISOString(),
            words: 20226,
            phase: "notes",
            parts: [
              { title: "Abstract; 1 Introduction; 2 Related work", done: true, notes: ["Sparse aerial views", "Masked voxels"] },
              ...["3 Method", "3.4 Masked Voxel Completion; 3.5 Inference", "4 Experiments", "A.1 Additional quantitative results", "A.2 Effect of depth errors"].map((title) => ({ title, done: false, notes: [] })),
            ],
          },
        },
      ],
    },
    {
      // A card whose own model's address was a website: the problem in plain words, a way to fix it, the technicals folded.
      id: "prob0001",
      name: "Problem",
      items: [
        explained("pr1", "Gradients", 0, 0, {
          stage: "failed",
          error: problemText({
            plain: "Your own language model didn't answer. That address is a website, not a model's API, so the address is likely wrong.",
            details: "Asked: https://example.com/11434/chat/completions\nModel: boogabooga\nAnswer: HTTP 405, a web page titled “Example Domain”",
            fix: { href: "/profile#models", label: "Fix it in your models" },
          }),
        }),
      ],
    },
    {
      // A lecture whose picture is only the lecturer: what's said is under it, to select and ask about.
      id: "said0001",
      name: "Said",
      items: [{ kind: "image", id: "sv1", asset: "", name: "Flashlight review", x: 0, y: 0, w: 640, h: 360, naturalW: 320, naturalH: 180, video: { videoId: "Flashlight1", title: "Flashlight review", channel: "Lumen Lab", duration: 60, embeddable: false, hosted: "ready" } }],
    },
    {
      id: "vcal0001",
      name: "Flashlights",
      items: [{ kind: "image", id: "fv1", asset: "", name: "Flashlight review", x: 0, y: 0, w: 640, h: 360, naturalW: 320, naturalH: 180, video: { videoId: "Flashlight1", title: "Flashlight review", channel: "Lumen Lab", duration: 60, embeddable: false, hosted: "ready" } }],
    },
    {
      id: "call0001",
      name: "Call",
      items: [
        explained("k0", "Graphs", 0, 0, { h: 500 }),
        objectCard("k1", { type: "graph", title: "K4", nodes: [{ id: "a", label: "A" }, { id: "b", label: "B" }], edges: [{ from: "a", to: "b" }] }, 800, 0),
        objectCard("k2", { type: "graph", title: "Petersen", nodes: [{ id: "a", label: "A" }, { id: "b", label: "B" }], edges: [{ from: "a", to: "b" }] }, 1600, 0),
      ],
    },
  ]);
  // A minute of video, our own copy, and what was heard of it (F-CALL-12).
  const videos = path.join(env.LIBRARIAN_DATA, "videos");
  mkdirSync(videos, { recursive: true });
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=320x180:rate=10", "-f", "lavfi", "-i", "sine=frequency=440", "-t", "60", "-pix_fmt", "yuv420p", "-c:v", "libx264", "-c:a", "aac", "-movflags", "+faststart", path.join(videos, "Flashlight1.mp4")]);
  const heard = [
    { t: 0, text: "Today we look at three lights and how they throw their beams" },
    { t: 10, text: "beam patterns come up later so hold that thought for a minute" },
    { t: 20, text: "the reflector shapes the hotspot into a tight beam for long throw" },
    { t: 40, text: "at low output the beam pattern turns into a soft wide flood" },
  ];
  copyFileSync(path.join(videos, "Flashlight1.mp4"), path.join(videos, "saseo-tst01.mp4"));
  // Another paper's reference list, already read: it cites Huzita too, in another style.
  mkdirSync(path.join(env.LIBRARIAN_DATA, "pdftext"), { recursive: true });
  writeFileSync(
    path.join(env.LIBRARIAN_DATA, "pdftext", "0123456789abcdf9.pdf.refs.v6.json"),
    JSON.stringify({ 1: "Humiaki Huzita. Axiomatic development of origami geometry. In Proceedings of the First International Meeting of Origami Science and Technology, 1989.", 2: "Robert Lang. Origami design secrets. A K Peters, 2003." }),
  );
  // A small real PDF to map: three pages, two paragraphs each.
  mkdirSync(path.join(env.LIBRARIAN_DATA, "assets"), { recursive: true });
  writeFileSync(
    path.join(env.LIBRARIAN_DATA, "assets", "0123456789abcde0.pdf"),
    makeParagraphPdf([
      [["Folding has long been done by hand, crease by crease."], ["This paper shows how a crease pattern decides the shape."]],
      [["First we place each fold with the Huzita axioms."], ["Then we check the folds can be made in order."]],
      [["Last we fold a crane from one square."], ["So any flat shape has a crease pattern."]],
    ]),
  );
  writeFileSync(path.join(env.LIBRARIAN_DATA, "assets", "f19be0000000beef.png"), whitePng(400, 240));
  writeFileSync(path.join(env.LIBRARIAN_DATA, "assets", "0123456789abcdf1.pdf"), makePdf(["See https://arxiv.org/abs/2609.19969", "Page two"], { 0: "https://arxiv.org/abs/2609.19969" }));
  writeFileSync(
    path.join(env.LIBRARIAN_DATA, "assets", "0123456789abcdf0.pdf"),
    makeParagraphPdf([
      [["Cranes were folded long before the axioms [1]."], ["As Table 1 shows, a crane takes forty folds."]],
      [["Table 1: Folds for each model."], ["Crane forty, frog sixty."]],
      [["References"], ["[1] Huzita, H. Axiomatic development of origami geometry. 1989."]],
    ]),
  );
  writeFileSync(path.join(videos, "Flashlight1.heard.json"), JSON.stringify({ upTo: 60, done: true, caps: heard }));
  s = await startServer(env);
  browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
});
after(async () => {
  await browser?.close();
  await s?.stop();
  await llm.close();
});

async function open(path: string, width = 1600, height = 1000, opts: { touch?: boolean; view?: { x: number; y: number; scale: number } } = {}): Promise<Page> {
  // A phone, when asked: a touch screen, so the page sees a coarse pointer.
  const ctx = await browser.newContext({ viewport: { width, height }, ...(opts.touch ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write", "microphone"], { origin: s.url });
  // Headless Chrome has no speech service: the test speaks for the reader, and the voice is silent.
  await ctx.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    w.webkitSpeechRecognition = w.SpeechRecognition = class {
      onstart: (() => void) | null = null;
      constructor() {
        w.__rec = this;
      }
      start() {
        setTimeout(() => this.onstart?.(), 0);
      }
      stop() {}
      abort() {}
    };
    speechSynthesis.speak = (u: SpeechSynthesisUtterance) => void setTimeout(() => u.onend?.(new Event("end") as SpeechSynthesisEvent), 300);
  });
  // Where the canvas is looked at from, when asked: as if left there last time.
  if (opts.view) await ctx.addInitScript(([key, v]) => localStorage.setItem(key, v), [`librarian.view.${path.replace(/^\/c\//, "").split(/[/?]/)[0]}`, JSON.stringify(opts.view)] as const);
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  (page as Page & { errors: string[] }).errors = errors;
  await page.goto(`${s.url}${path}`);
  return page;
}
/** Calls, and waits for its hello to be said (what's said over it isn't heard), as a person would. */
async function startCall(p: Page) {
  await p.click(".call-btn");
  await p.locator(".call-turn.librarian").first().waitFor({ timeout: 8000 });
  await p.locator(".call-mic.listening").waitFor({ timeout: 8000 });
}
const errorsOf = (p: Page) => (p as Page & { errors: string[] }).errors;
const cardSel = (id: string) => `.card-item[data-card-id="${id}"]`;
const state = async (cid: string) => ((await s.api("GET", `/api/canvases/${cid}`)).body as CanvasState).items;

describe("F-JSON-WHERE: a reply that should be data but is a web page says where it came from", () => {
  test("the error names the address and status, and the console has the details", async () => {
    const p = await open("/");
    const logged: string[] = [];
    p.on("console", (m) => m.type() === "error" && logged.push(m.text()));
    await p.route("**/api/not-data", (r) => r.fulfill({ status: 502, contentType: "text/html", body: "<!DOCTYPE html><html><body>Proxy Error</body></html>" }));
    const said = await p.evaluate(() => fetch("/api/not-data").then((r) => r.json()).then(() => "parsed", (e: Error) => e.message));
    assert.equal(said, "/api/not-data answered 502 with a web page instead of data");
    assert.ok(logged.some((l) => l.includes("/api/not-data") && l.includes("HTTP 502")), logged.join("\n"));
    await p.context().close();
  });
});

describe("what a box reads", () => {
  test("a slide read whole keeps its lines, and the bare formula in it is drawn", async () => {
    const p = await open("/c/slde0001");
    const read = p.locator(".asked-text").first();
    await read.waitFor();
    assert.equal(await read.locator(".katex").count(), 1, "the fraction is drawn");
    const text = (await read.innerText()).replace(/\s+$/, "");
    assert.match(text, /^Reasoning-based metrics\nPass@k = /, "line by line, as on the slide");
    assert.doesNotMatch(text, /\\frac/, "no raw LaTeX left");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("the home page", () => {
  test("lists your canvases, offers examples, and starts a blank canvas with one button", async () => {
    const p = await open("/");
    await p.locator(".home-canvases .canvas-row").first().waitFor();
    assert.match((await p.textContent("body")) ?? "", /eigenvectors/i, "the examples");
    assert.equal(await p.locator(".new-canvas input").count(), 0, "no name to make up first");
    await p.getByRole("button", { name: "Or start with an empty canvas" }).click();
    await p.waitForURL(/\/c\/[0-9a-f]{8}$/);
    // The canvas asks where to start; it's named after that later.
    await p.waitForSelector('[placeholder^="A link to read"], [placeholder^="Paste a link"]');
    const id = p.url().split("/").pop()!;
    assert.equal((await s.api("GET", `/api/canvases/${id}`)).body.name, "Untitled canvas");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });

  test("on a phone, a canvas's controls share the line under its title, pulled right", async () => {
    const p = await open("/", 390, 844, { touch: true });
    const row = p.locator(".home-canvases .canvas-row").first();
    await row.waitFor();
    const t = (await row.locator(".canvas-title").boundingBox())!;
    const m = (await row.locator(".canvas-main .muted.small").boundingBox())!;
    const a = (await row.locator(".canvas-actions").boundingBox())!;
    assert.ok(Math.abs(a.y + a.height / 2 - (m.y + m.height / 2)) < 8, "on the summary's line");
    assert.ok(a.x > m.x + m.width, "right of the summary");
    assert.ok(Math.abs(a.x + a.width - (t.x + Math.max(t.width, 0)) ) < 400 && a.x + a.width > 300, "pulled right");
    await p.context().close();
  });

  test("in the trash, a canvas has the same icons: restore it, or delete it for good", async () => {
    const { body } = await s.api("POST", "/api/canvases", { name: "Trashed for a moment" });
    await s.api("PATCH", `/api/canvases/${body.id}`, { trashed: true });
    const p = await open("/");
    try {
      await p.locator(".trash summary").click();
      const row = p.locator(".trash .canvas-row", { hasText: "Trashed for a moment" });
      await row.waitFor();
      assert.equal(await row.locator(".canvas-actions button.action-btn").count(), 2, "two icons, no words");
      await row.locator(".action-delete").waitFor();
      await row.getByRole("button", { name: "Restore it to your canvases" }).click();
      await until(async () => !(await s.api("GET", `/api/canvases/${body.id}`)).body.trashedAt || null, 5000, "restored");
    } finally {
      await p.context().close();
    }
  });

  test("on a phone, renaming a long title gives it the row's width and as many lines as it takes", async () => {
    const long = "Why Code Retrieval Benchmarks Underestimate Their Hidden Positives, and What It Costs";
    const { body } = await s.api("POST", "/api/canvases", { name: long });
    const p = await open("/", 390, 844, { touch: true });
    try {
      await p.locator(".canvas-find").fill("Hidden Positives");
      const row = p.locator(".home-canvases .canvas-row", { hasText: "Hidden Positives" });
      await row.getByRole("button", { name: "Rename" }).click();
      const box = row.locator(".canvas-rename");
      await box.waitFor();
      const [b, r] = [(await box.boundingBox())!, (await row.boundingBox())!];
      assert.ok(b.width > r.width - 4, `the row's width: ${b.width} of ${r.width}`);
      assert.ok(b.height > 40, `more than one line: ${b.height}`);
      assert.equal(await box.evaluate((e) => e.scrollHeight <= e.clientHeight + 2), true, "all of it shows");
      await box.fill("Hidden positives, renamed");
      await box.press("Enter");
      await until(async () => (await s.api("GET", `/api/canvases/${body.id}`)).body.name === "Hidden positives, renamed" || null, 5000, "renamed");
    } finally {
      await p.context().close();
    }
  });

  test("F-FIND-INSIDE: words in no canvas's name are looked for inside them, when asked; a place found opens there", async () => {
    const { body } = await s.api("POST", "/api/canvases", { name: "Algebra odds and ends" });
    await s.api("POST", `/api/canvases/${body.id}/notes`, { text: "A monoid is a set with an associative operation and an identity", x: 0, y: 0 });
    const p = await open("/");
    try {
      const find = p.locator(".canvas-find");
      await find.waitFor();
      await find.fill("monoid");
      await p.getByText("No canvas has “monoid” in its name.").waitFor();
      await p.getByRole("button", { name: "Look inside your canvases for “monoid”" }).click();
      const row = p.locator(".canvas-inside-row", { hasText: "Algebra odds and ends" });
      await row.waitFor({ timeout: 10000 });
      if (process.env.INSIDE_SHOT) await p.locator(".home-canvases").screenshot({ path: process.env.INSIDE_SHOT });
      assert.match(await row.innerText(), /changed (just now|\d)/, "when it last changed");
      const hit = row.locator(".canvas-inside-hit").first();
      assert.match(await hit.innerText(), /Notes ·[\s\S]*associative operation/);
      assert.equal((await hit.locator("mark").first().innerText()).toLowerCase(), "monoid", "the word marked");
      await hit.click();
      await p.waitForURL(new RegExp(`/c/${body.id}#`));
      // Another search puts it away.
      await p.goBack();
      await p.locator(".canvas-find").fill("zzzz nothing");
      await p.getByRole("button", { name: "Look inside your canvases for “zzzz nothing”" }).click();
      await p.getByText("“zzzz nothing” isn't on any of your canvases either.").waitFor({ timeout: 10000 });
      assert.deepEqual(errorsOf(p), []);
    } finally {
      await p.context().close();
    }
  });

  test("F-FIND-ELSEWHERE: from a canvas's own search, the search goes on into your other canvases, this one first", async () => {
    const other = (await s.api("POST", "/api/canvases", { name: "Semigroups and such" })).body;
    await s.api("POST", `/api/canvases/${other.id}/notes`, { text: "Every group is a monoid with inverses", x: 0, y: 0 });
    const here = (await s.api("POST", "/api/canvases", { name: "Rings" })).body;
    await s.api("POST", `/api/canvases/${here.id}/notes`, { text: "A ring's multiplication makes a monoid", x: 0, y: 0 });
    const p = await open(`/c/${here.id}`);
    try {
      await p.getByRole("button", { name: "Find on this canvas" }).click();
      const panel = p.locator(".find-panel");
      await panel.locator(".find-bar input").fill("monoid");
      // This canvas's own find, first.
      await panel.locator(".find-hit").first().waitFor({ timeout: 5000 });
      await panel.getByRole("button", { name: "Look inside your other canvases for “monoid”" }).click();
      const row = panel.locator(".canvas-inside-row", { hasText: "Semigroups and such" });
      await row.waitFor({ timeout: 10000 });
      assert.equal(await panel.locator(".canvas-inside-row", { hasText: "Rings" }).count(), 0, "not this one again");
      if (process.env.ELSEWHERE_SHOT) await panel.screenshot({ path: process.env.ELSEWHERE_SHOT });
      await row.locator(".canvas-inside-hit").first().click();
      await p.waitForURL(new RegExp(`/c/${other.id}#`));
      assert.deepEqual(errorsOf(p), []);
    } finally {
      await p.context().close();
    }
  });

  test("with many canvases, one is found by words in its name", async () => {
    const p = await open("/");
    const find = p.locator(".canvas-find");
    await find.waitFor();
    const all = await p.locator(".home-canvases .canvas-row").count();
    assert.ok(all > 6 && all <= 10, "ten at a time at most");
    if (all === 10) {
      // More than ten: the next ten are a page away.
      const first = await p.locator(".home-canvases .canvas-title").first().textContent();
      await p.getByRole("button", { name: "Older ›" }).click();
      await p.waitForFunction((t) => document.querySelector(".home-canvases .canvas-title")?.textContent !== t, first);
      assert.match((await p.locator(".canvas-pager").textContent()) ?? "", /^‹ Newer11–\d+ of \d+Older ›$/);
    }
    await find.fill("note book");
    await p.waitForFunction(() => document.querySelectorAll(".home-canvases .canvas-row").length < 4);
    const names = await p.locator(".home-canvases .canvas-title").allTextContents();
    assert.ok(names.length > 0 && names.every((n) => /note/i.test(n) && /book/i.test(n)), names.join(", "));
    await find.fill("zzzz nothing");
    await p.getByText("No canvas has “zzzz nothing” in its name.").waitFor();
    await find.press("Escape");
    await p.waitForFunction((n) => document.querySelectorAll(".home-canvases .canvas-row").length === n, all);
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });

  test("with no canvases, the list page says only that: no search, no “no canvas has” line", async () => {
    const p = await open("/");
    try {
      await p.route("**/api/canvases", (r) => (r.request().method() === "GET" ? r.fulfill({ json: [] }) : r.continue()));
      await p.goto(new URL("/canvases", p.url()).href);
      await p.getByText("No canvases yet.").waitFor();
      assert.equal(await p.getByText("in its name").count(), 0);
      assert.equal(await p.locator(".canvas-find").count(), 0);
      // Something to start from: today's popular papers (the user, 2026-12-31).
      await p.getByRole("link", { name: "popular papers" }).click();
      await p.waitForURL(/\/papers$/);
    } finally {
      await p.context().close();
    }
  });

  test("the privacy policy and terms are a click away at the foot of the page", async () => {
    const p = await open("/");
    await p.getByRole("link", { name: "Privacy policy" }).click();
    await p.waitForURL(/\/privacy$/);
    await p.getByRole("heading", { name: "Privacy policy" }).waitFor();
    assert.match(await p.locator(".legal-body").innerText(), /no analytics or tracking/);
    await p.getByRole("link", { name: "profile", exact: true }).click();
    await p.waitForURL(/\/profile$/);
    await p.getByRole("heading", { name: "Your profile" }).waitFor();
    await p.goBack();
    await p.getByRole("link", { name: "Terms of use" }).click();
    await p.waitForURL(/\/terms$/);
    await p.getByRole("heading", { name: "Terms of use" }).waitFor();
    assert.equal(await p.getByRole("link", { name: "Pricing" }).count(), 1, "at the foot, as on the home page");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });

  test("Canvases, in the header, is the list of your canvases alone", async () => {
    const p = await open("/");
    await p.locator(".home-links").getByRole("link", { name: "Canvases" }).click();
    await p.waitForURL(/\/canvases$/);
    await p.getByRole("heading", { name: "Your canvases" }).waitFor();
    assert.equal(await p.getByText("What's confusing you?").count(), 0, "no start box: just the list");
    // A new one starts from the top of the list.
    await p.locator(".home-canvases-head").getByRole("button", { name: "+ New canvas" }).click();
    await p.waitForURL(/\/c\/[^/]+$/);
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });

  test("Pricing says what it costs: nothing", async () => {
    const p = await open("/");
    await p.getByRole("link", { name: "Pricing" }).click();
    await p.waitForURL(/\/pricing$/);
    await p.getByText("Free. Unlimited. No signup needed.").waitFor();
    assert.equal(await p.getByRole("link", { name: "Pricing" }).count(), 1, "at the foot, as on the home page");
    // Your own Claude or OpenAI key, per account, is said, with the way to it.
    await p.getByText(/sign in and add your own API key/).waitFor();
    assert.equal(await p.locator(".pricing-more").getByRole("link", { name: "account page" }).getAttribute("href"), "/profile#models");
    await p.getByRole("link", { name: "Saseo", exact: true }).click();
    await p.waitForURL(/\/$/);
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });

  test("the box at the top starts a canvas with what was typed", async () => {
    const p = await open("/");
    const box = p.locator('.home-start input');
    await box.fill("What is a Hamiltonian?");
    await box.press("Enter");
    await p.waitForURL(/\/c\/[0-9a-f]{8}$/);
    const id = p.url().split("/").pop()!;
    await until(async () => ((await s.api("GET", `/api/canvases/${id}`)).body.items ?? []).length > 0);
    const items = (await s.api("GET", `/api/canvases/${id}`)).body.items as CardItem[];
    assert.ok(JSON.stringify(items).includes("Hamiltonian"), "the canvas started from the question");
    await p.context().close();
  });

  test("an unknown canvas says so", async () => {
    const p = await open("/c/zzzzzzzz");
    await p.waitForFunction(() => /not found|doesn't exist|no canvas|missing/i.test(document.body.innerText));
    await p.context().close();
  });
});

describe("F-SHAPES: an explanation drawn as a diagram", () => {
  test("its pieces are on the card, each with a + to grow it", async () => {
    const p = await open("/c/diag0001");
    const card = p.locator(cardSel("eig"));
    await card.waitFor();
    for (const t of ["People needed Eigenvectors", "Eigenvectors in one line", "A detail about Eigenvectors"]) assert.ok((await card.textContent())!.includes(t), t);
    assert.ok((await card.locator("button", { hasText: "+" }).count()) >= 2);
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-PROFILE-ASSUME: what Saseo assumes about you, on the profile page", () => {
  test("each with what it rests on; right is kept, not right goes", async () => {
    mkdirSync(path.join(env.LIBRARIAN_DATA, "profiles"), { recursive: true });
    const at = new Date().toISOString();
    // The server notes what other tests' canvases start in this profile as it goes, and a note written just as this
    // lands would put back what was there before: written until the server has it.
    const profileNow = async () => ((await (await fetch(`${s.url}/api/me/profile`)).json()) as { assumptions: unknown[] }).assumptions.length;
    for (let tries = 0; tries < 20 && (await profileNow()) !== 2; tries++) {
      writeFileSync(
        path.join(env.LIBRARIAN_DATA, "profiles", "local.json"),
        JSON.stringify({
          assumptions: [
            { id: "p1", text: "New to linear algebra", basis: "Asked what eigenvalue means on 3 canvases", status: "guess", at },
            { id: "p2", text: "Reading quantum optics, likely for research", basis: "Brought 4 arXiv papers", status: "guess", at },
          ],
          rejected: [],
          evidence: [{ at, kind: "asked", text: "eigenvalue" }],
          fresh: 0,
        }),
      );
      await new Promise((r) => setTimeout(r, 150));
    }
    const p = await open("/profile#about");
    try {
      const list = p.locator(".about-you-list li");
      await list.first().waitFor();
      assert.equal(await list.count(), 2);
      assert.match((await list.first().textContent()) ?? "", /New to linear algebra.*Asked what eigenvalue means/);
      if (process.env.MINI_SHOTS) await p.locator(".about-you").screenshot({ path: `${process.env.MINI_SHOTS}/about-you.png` });
      await list.first().getByRole("button", { name: "Right", exact: true }).click();
      // Confirmed, it moves under its own heading, above what isn't confirmed yet.
      const confirmed = p.locator(".about-you-part.confirmed");
      await confirmed.getByText("New to linear algebra").waitFor();
      assert.equal(await confirmed.locator("h4").textContent(), "Confirmed");
      assert.equal(await confirmed.getByRole("button", { name: "Right", exact: true }).getAttribute("aria-pressed"), "true", "the answer given, shown as given");
      assert.equal(await p.locator(".about-you-part.unconfirmed h4").textContent(), "Unconfirmed");
      if (process.env.ABOUT_SHOT) await p.locator(".about-you").screenshot({ path: process.env.ABOUT_SHOT });
      assert.ok((await confirmed.boundingBox())!.y < (await p.locator(".about-you-part.unconfirmed").boundingBox())!.y, "confirmed first");
      // Not right is confirmed too: it stays, under Confirmed, as said; and it can be taken back.
      await p.locator(".about-you-part.unconfirmed li").first().getByRole("button", { name: "Not right" }).click();
      await until(async () => (await p.locator(".about-you-part.unconfirmed").count()) === 0, 3000, "nothing unconfirmed");
      const optics = confirmed.locator("li", { hasText: "quantum optics" });
      assert.equal(await optics.getByRole("button", { name: "Not right" }).getAttribute("aria-pressed"), "true");
      await optics.getByRole("button", { name: "Right", exact: true }).click();
      await until(async () => (await optics.getByRole("button", { name: "Right", exact: true }).getAttribute("aria-pressed")) === "true", 3000, "right after all");
      assert.equal(await p.getByRole("link", { name: "Download it" }).getAttribute("href"), "/api/me/profile/download");
      // Above what's assumed, a paragraph in their own words: Save shows once it's changed, and it's kept.
      const box = p.getByLabel("In your own words");
      assert.ok((await box.boundingBox())!.y < (await p.getByRole("heading", { name: "What Saseo assumes about you" }).boundingBox())!.y, "above the assumptions");
      await box.fill("A high school student, good at algebra.");
      await p.locator(".about-you-said").getByRole("button", { name: "Save" }).click();
      await until(async () => (await p.locator(".about-you-said button").count()) === 0 || null, 3000, "saved");
      if (process.env.ABOUT_SHOT) await p.locator(".about-you").screenshot({ path: process.env.ABOUT_SHOT });
      await p.reload();
      await until(async () => (await p.getByLabel("In your own words").inputValue()) === "A high school student, good at algebra." || null, 5000, "kept");
      // F-PROFILE-GOALS: why they're here, between who they are and what's assumed (AXIOMS 41).
      const goalsHead = p.getByRole("heading", { name: "Your goals" });
      const y = async (l: typeof goalsHead) => (await l.boundingBox())!.y;
      assert.ok((await y(box)) < (await y(goalsHead)) && (await y(goalsHead)) < (await y(p.getByRole("heading", { name: "What Saseo assumes about you" }))), "between the two");
      await p.getByLabel("A goal of yours").fill("Pass linear algebra this spring");
      await p.locator(".your-goals-add").getByRole("button", { name: "Add" }).click();
      const mine = p.locator(".your-goals-list li", { hasText: "Pass linear algebra this spring" });
      await mine.waitFor();
      assert.equal(await p.getByLabel("A goal of yours").inputValue(), "");
      if (process.env.MINI_SHOTS) await p.locator(".about-you").screenshot({ path: `${process.env.MINI_SHOTS}/about-you-goals.png` });
      await p.reload();
      await mine.waitFor();
      await mine.getByRole("button", { name: "Remove" }).click();
      await until(async () => (await mine.count()) === 0 || null, 3000, "removed");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-PROFILE-TABS: the profile page in parts", () => {
  test("six tabs, one part at a time, Delete last; the part is kept in the address, so a link opens it", async () => {
    const p = await open("/profile");
    const tabs = p.locator(".profile-tabs").getByRole("tab");
    await tabs.first().waitFor();
    assert.deepEqual(await tabs.allTextContents(), ["Account", "About you", "Connections", "Preferences", "Models", "Delete"]);
    assert.equal(await p.getByRole("heading", { name: "Deleting" }).count(), 0, "Account first: who you are; deleting is its own tab, last");
    assert.equal(await p.getByRole("heading", { name: "Appearance" }).count(), 0);
    await p.locator(".profile-tabs").getByRole("tab", { name: "Preferences" }).click();
    await p.getByRole("heading", { name: "Appearance" }).waitFor();
    assert.equal(await p.getByRole("heading", { name: "Deleting" }).count(), 0);
    assert.match(p.url(), /#preferences$/);
    await p.reload();
    await p.getByRole("heading", { name: "Appearance" }).waitFor();
    await p.context().close();
  });
});

describe("F-THINKING-PICK: how hard it thinks, on the profile's Models tab", () => {
  test("Off to start; a level picked is kept", async () => {
    const p = await open("/profile#models");
    try {
      const pick = p.getByRole("radiogroup", { name: "How hard it thinks" });
      await pick.getByRole("radio", { name: "Off" }).and(p.locator('[aria-checked="true"]')).waitFor();
      if (process.env.SHOT_THINK) await p.screenshot({ path: process.env.SHOT_THINK });
      await pick.getByRole("radio", { name: "Medium" }).click();
      await until(async () => ((await s.api("GET", "/api/me/thinking")).body.thinking === "medium" ? true : undefined), 5000, "kept");
      await p.reload();
      await pick.getByRole("radio", { name: "Medium" }).and(p.locator('[aria-checked="true"]')).waitFor();
      await pick.getByRole("radio", { name: "Off" }).click();
      await until(async () => ((await s.api("GET", "/api/me/thinking")).body.thinking === "off" ? true : undefined), 5000, "back to off");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-OWN-MODEL: your own model, on the profile page", () => {
  test("is offered, says the default is in use, and refuses an address inside the server's own network", async () => {
    const p = await open("/profile#models");
    await p.locator(".own-model").first().waitFor();
    // Three, each its own tab: the language model, embeddings, decisions; one form shown at a time.
    assert.deepEqual(await p.locator(".own-models").getByRole("tab").allTextContents(), ["Language model", "Embeddings", "Decisions"]);
    assert.equal(await p.locator(".own-model").count(), 1);
    await p.getByRole("tab", { name: "Embeddings" }).click();
    await p.locator('.own-model[data-kind="embed"]').waitFor();
    assert.equal(await p.locator('.own-model[data-kind="embed"] select').count(), 0, "only the language model has a choice of API");
    await p.getByRole("tab", { name: "Language model" }).click();
    const llm = p.locator('.own-model[data-kind="llm"]');
    assert.match((await llm.locator(".own-model-now").textContent())!, /Saseo's default/);
    await llm.locator("input").nth(0).fill("https://localhost:4000/v1");
    await llm.getByPlaceholder("Any name the server knows").fill("some-model");
    // Nothing here is a sign-in for a password manager to fill: no password field, each marked to be left alone.
    assert.equal(await p.locator(".own-models input[type=password]").count(), 0, "no password field");
    assert.equal(await llm.locator("input:not([data-lpignore])").count(), 0, "every field marked for password managers to skip");
    assert.equal(await llm.locator("input.secret").evaluate((e) => getComputedStyle(e).getPropertyValue("-webkit-text-security")), "disc", "the key shown as dots");
    if (process.env.OWNMODEL_SHOT) await p.locator(".own-models").screenshot({ path: process.env.OWNMODEL_SHOT });
    await llm.locator("button[type=submit]").click();
    await until(async () => /private/.test((await llm.locator(".fail").textContent().catch(() => "")) ?? ""), 5000, "refused");
    assert.deepEqual(errorsOf(p).filter((e) => !/400/.test(e)), []);
    await p.context().close();
  });
});

describe("F-GO: saseo.app/go, from the trailer's QR code, on a phone", () => {
  test("opens a fresh canvas with three ways in; Add something goes to the start box", async () => {
    const p = await open("/go", 390, 844);
    await p.waitForURL(/\/c\/[A-Za-z0-9_-]+\?phone=1$/);
    await p.locator(".phone-start").waitFor();
    for (const t of ["Hop on a call", "Add something", "Open camera"]) assert.equal(await p.getByRole("button", { name: t }).count(), 1, t);
    if (process.env.GO_SHOT) await p.screenshot({ path: process.env.GO_SHOT });
    await p.getByRole("button", { name: "Add something" }).click();
    await p.locator(".empty .start-box input").waitFor();
    assert.equal(await p.locator(".phone-start").count(), 0);
    assert.doesNotMatch(p.url(), /phone=1/);
    await until(async () => p.evaluate(() => document.activeElement?.matches(".start-box input") ?? false), 3000, "the start box focused");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
  test("F-SUGGEST: a suggestion's link (go?start=) opens a fresh canvas that starts from it, not the phone's ways in", async () => {
    const p = await open(`/go?start=${encodeURIComponent("What is entropy")}`);
    await p.waitForURL(/\/c\/[A-Za-z0-9_-]+$/);
    await until(async () => llm.askedFor(/What is entropy/).length > 0, 8000, "started from it");
    assert.equal(await p.locator(".phone-start").count(), 0);
    await p.context().close();
  });
  test("F-SUGGEST: the profile offers suggestions by email, and says it needs an account when there's no address", async () => {
    const p = await open("/profile#preferences");
    const box = p.getByRole("checkbox", { name: "Email me something to look into next" });
    await box.waitFor();
    assert.equal(await box.isDisabled(), true);
    await p.getByText("it needs an account").waitFor();
    await p.context().close();
  });
  test("Hop on a call starts the call", async () => {
    const p = await open("/go", 390, 844);
    await p.getByRole("button", { name: "Hop on a call" }).click();
    await p.locator(".call-btn.on, .call-status").first().waitFor();
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-MINIMAP: the whole canvas, small", () => {
  test("shows every card and the part on screen; clicking it looks there, and nothing moves", async () => {
    const p = await open("/c/time0001");
    await p.locator(cardSel("t1")).waitFor();
    const map = p.locator(".minimap svg");
    await map.waitFor();
    assert.equal(await p.locator(".minimap .mm-card").count(), await p.locator(".card-item").count());
    // Solid: what's on the canvas under it never shows through.
    assert.equal(await p.locator(".minimap").evaluate((e) => /rgba\(.*, 0(\.\d+)?\)$|\/ 0?\.\d+\)$|transparent/.test(getComputedStyle(e).backgroundColor)), false, "an opaque background");
    if (process.env.MINIMAP_SHOT) await p.screenshot({ path: process.env.MINIMAP_SHOT });
    // The pointer on one shows its title just above the map, and leaving takes it away.
    const r = (await p.locator('.minimap rect[data-id="t1"]').boundingBox())!;
    await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    const label = p.locator(".minimap .mm-label");
    await label.waitFor();
    const t1 = ((await s.api("GET", "/api/canvases/time0001")).body as CanvasState).items.find((i) => i.id === "t1") as CardItem;
    assert.equal(await label.textContent(), t1.subject ?? t1.origin?.title ?? t1.selection);
    assert.ok((await label.boundingBox())!.y + (await label.boundingBox())!.height <= (await map.boundingBox())!.y, "above the map");
    await p.mouse.move(10, 10);
    await label.waitFor({ state: "detached" });
    const before = await p.locator(".world").getAttribute("style");
    const at = (await p.locator(cardSel("t1")).boundingBox())!;
    const box = (await map.boundingBox())!;
    await p.mouse.click(box.x + box.width - 8, box.y + box.height / 2);
    await until(async () => (await p.locator(".world").getAttribute("style")) !== before, 3000, "the view moved");
    const state = (await s.api("GET", "/api/canvases/time0001")).body as CanvasState;
    assert.equal((state.items.find((i) => i.id === "t1") as CardItem).x, 0, "the card itself stayed put");
    assert.notDeepEqual((await p.locator(cardSel("t1")).boundingBox())!.x, at.x);
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });

  test("on top of the side panel, even full screen", async () => {
    const p = await open("/c/time0001");
    await p.locator(cardSel("t1")).waitFor();
    await p.locator(cardSel("t1")).locator(".max-btn").click();
    await p.locator(".max-page").waitFor();
    // Its full-screen button fills the window with it.
    await p.locator(".max-page .full-btn").click();
    const vw = await p.evaluate(() => innerWidth);
    assert.ok(Math.abs((await p.locator(".max-page").boundingBox())!.width - vw) < 2, "fills the window");
    const m = (await p.locator(".minimap").boundingBox())!;
    const top = await p.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest(".minimap") !== null, [m.x + m.width / 2, m.y + m.height / 2]);
    assert.ok(top, "the map is over the panel");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-PDF-WEB-LINK: on a phone, a PDF's link to a web page offers to open it on the canvas", () => {
  test("a tap on the link (or just above it) offers it, added only when asked: beside the PDF, not in another tab", async () => {
    const p = await open("/c/pweb0001", 360, 760, { touch: true });
    try {
      await p.locator(".image-grip .grip-panel").first().click();
      // Zoomed in, as a reference list is read on a phone.
      await p.locator(".max-page .doc-head .zoom-drop > button").click();
      for (let k = 0; k < 5; k++) await p.getByRole("dialog", { name: "Zoom" }).getByRole("button", { name: "Zoom in" }).click();
      await p.keyboard.press("Escape");
      await p.waitForTimeout(1500);
      const link = p.locator(".max-page .annotationLayer a[href^='https://arxiv.org']").first();
      await link.waitFor({ state: "attached", timeout: 8000 });
      await link.scrollIntoViewIfNeeded();
      const b = (await link.boundingBox())!;
      // Just above the link, where a fingertip lands as often as on it.
      const x = Math.max(b.x, 0) + 30, y = b.y - 6;
      const tabs = p.context().pages().length;
      let added = 0;
      const adds = (r: { method: () => string; url: () => string; postData: () => string | null }) => r.method() === "POST" && !/\/references?\b|find/i.test(r.url()) && (r.postData() ?? "").includes("arxiv.org/abs/2609.19969");
      p.on("request", (r) => void (adds(r) && added++));
      // Tapped, and tapped again: offered, nothing added.
      await p.touchscreen.tap(x, y);
      const pop = p.locator(".pdf-ref-pop");
      await pop.waitFor({ timeout: 4000 });
      await p.touchscreen.tap(x, y);
      await p.waitForTimeout(800);
      assert.equal(added, 0, "a tap offers it; it doesn't add it");
      const asked = p.waitForRequest(adds, { timeout: 8000 });
      await pop.getByRole("button", { name: "+ Add" }).click();
      const req = await asked;
      assert.match(req.postData() ?? "", /"from":"kdoc"/, "started from the PDF, beside it");
      await p.waitForTimeout(500);
      assert.equal(p.context().pages().length, tabs, "no other tab");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-PDF-RELOAD: reloaded, a PDF read in the panel is as it was left", () => {
  test("the panel open, the same zoom, the same spot on the page", async () => {
    const p = await open("/c/pweb0001", 360, 760, { touch: true });
    try {
      await p.locator(".image-grip .grip-panel").first().click();
      // The zoom, in the panel's header as the canvas's is in its toolbar.
      const fitBtn = p.locator(".max-page .doc-head .zoom-drop > button");
      await fitBtn.waitFor();
      await fitBtn.click();
      for (let k = 0; k < 3; k++) await p.getByRole("dialog", { name: "Zoom" }).getByRole("button", { name: "Zoom in" }).click();
      await p.keyboard.press("Escape");
      const zoom = await fitBtn.innerText();
      const scroll = p.locator(".max-page .doc-scroll");
      await p.waitForTimeout(800);
      await scroll.evaluate((el) => { el.scrollTop = 300; el.scrollLeft = 120; });
      await p.waitForTimeout(800);
      const was = await scroll.evaluate((el) => [el.scrollTop, el.scrollLeft]);
      await p.reload();
      await fitBtn.waitFor({ timeout: 8000 });
      assert.equal(await fitBtn.innerText(), zoom, "the same zoom");
      await p.waitForTimeout(1500);
      const now = await scroll.evaluate((el) => [el.scrollTop, el.scrollLeft]);
      assert.ok(Math.abs(now[0] - was[0]) < 12 && Math.abs(now[1] - was[1]) < 12, `the same spot: ${was} then ${now}`);
      // Closed, it stays closed on the next reload.
      await p.locator(".max-page .close-btn").first().click();
      await p.locator(".max-page").waitFor({ state: "detached" });
      await p.reload();
      await p.locator(".image-grip .grip-panel").first().waitFor({ timeout: 8000 });
      await p.waitForTimeout(800);
      assert.equal(await p.locator(".max-page").count(), 0, "closed stays closed");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-SHEET-DRAG: on a phone the panel's head drags it taller or shorter", () => {
  test("a press on a PDF's head lights its edge; it follows the finger; let go, it settles taller, and drags back down", async () => {
    const p = await open("/c/pexp0001", 360, 760, { touch: true });
    try {
      await p.locator(".image-grip .grip-panel").first().click();
      const panel = p.locator(".max-page");
      const title = p.locator(".max-page .doc-head-title");
      await title.waitFor();
      // Its title on one line, slid along to read the rest.
      await title.evaluate((e) => (e.textContent = "A title much too long for one line on a phone, which slides along instead of wrapping"));
      const fit = await title.evaluate((e) => ({ one: e.getBoundingClientRect().height < 30, slides: e.scrollWidth > e.clientWidth && getComputedStyle(e).overflowX === "auto" }));
      assert.deepEqual(fit, { one: true, slides: true }, "the title on one line, sliding");
      const h0 = (await panel.boundingBox())!.height;
      const at = (await title.boundingBox())!;
      const x = at.x + 20, y = at.y + at.height / 2;
      const cdp = await p.context().newCDPSession(p);
      const touch = (type: "touchStart" | "touchMove" | "touchEnd", ty: number) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y: ty }] });
      await touch("touchStart", y);
      assert.ok(await panel.evaluate((e) => e.classList.contains("sheet-held")), "held: its edge lit");
      for (let k = 1; k <= 10; k++) await touch("touchMove", y - k * 20);
      const mid = (await panel.boundingBox())!.height;
      assert.ok(mid > h0 + 150, `follows the finger: ${h0} then ${mid}`);
      await touch("touchEnd", y - 200);
      await p.waitForTimeout(400);
      assert.ok(await panel.evaluate((e) => e.classList.contains("tall") && !e.classList.contains("sheet-held")), "settled taller");
      assert.ok(!(await panel.evaluate((e) => e.classList.contains("cover"))), "under the toolbar");
      // Up again: over the toolbar too, the whole screen; down, back under it.
      const u = (await title.boundingBox())!;
      await touch("touchStart", u.y + u.height / 2);
      for (let k = 1; k <= 3; k++) await touch("touchMove", u.y + u.height / 2 - k * 15);
      await touch("touchEnd", u.y - 40);
      await p.waitForTimeout(400);
      assert.ok(await panel.evaluate((e) => e.classList.contains("cover")), "over the toolbar");
      assert.ok((await panel.boundingBox())!.y < 2, "the whole screen");
      const c = (await title.boundingBox())!;
      await touch("touchStart", c.y + c.height / 2);
      for (let k = 1; k <= 3; k++) await touch("touchMove", c.y + c.height / 2 + k * 15);
      await touch("touchEnd", c.y + 60);
      await p.waitForTimeout(400);
      assert.ok(await panel.evaluate((e) => e.classList.contains("tall") && !e.classList.contains("cover")), "back under the toolbar");
      const t = (await title.boundingBox())!;
      await touch("touchStart", t.y + t.height / 2);
      for (let k = 1; k <= 10; k++) await touch("touchMove", t.y + k * 20);
      await touch("touchEnd", t.y + 200);
      await p.waitForTimeout(400);
      assert.ok(await panel.evaluate((e) => !e.classList.contains("tall")), "back shorter");
      // Its full-screen button is full height on a phone, and back.
      await p.locator(".max-page .full-btn").click();
      assert.ok(await panel.evaluate((e) => e.classList.contains("tall")), "full screen: full height");
      await p.locator(".max-page .full-btn").click();
      assert.ok(await panel.evaluate((e) => !e.classList.contains("tall")), "and back");
      // Down from its shortest, it closes.
      await p.waitForTimeout(400); // settled
      const d = (await title.boundingBox())!;
      await touch("touchStart", d.y + d.height / 2);
      for (let k = 1; k <= 10; k++) await touch("touchMove", d.y + k * 20);
      await touch("touchEnd", d.y + 200);
      await panel.waitFor({ state: "detached", timeout: 3000 });
      // The finger let go over the canvas: that isn't a tap there, so nothing opens to read.
      await p.waitForTimeout(600);
      assert.equal(await p.locator(".reader").count(), 0, "no reader opened by the drag that closed it");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-BRIEF: a brief answer reads as a chat's does; Simple and Complete as tabs", () => {
  test("its words and a list, no shapes; In depth asks for the whole card", async () => {
    const p = await open("/c/brif0001");
    try {
      const card = p.locator(cardSel("br"));
      await card.locator(".brief-answer").waitFor();
      assert.match(await card.locator(".brief-body p").first().innerText(), /^A group in which/);
      assert.equal(await card.locator(".brief-body p.brief-item").count(), 1, "a list line as a list item");
      // The + ends the last line, not a line of its own.
      assert.equal(await card.locator(".brief-body > .grow").count(), 0, "no + on a line of its own");
      assert.equal(await card.locator(".brief-body p:last-of-type .grow-btn").count(), 1, "the + ends the last line");
      assert.equal(await card.locator(".sem-cat").count(), 0, "no shapes drawn");
      assert.equal(await card.locator(".found").isVisible(), false, "the pages found folded away on Simple");
      await card.locator(".simple-more > summary").click();
      assert.equal(await card.locator(".found").isVisible(), true, "and open on a click");
      const asked = p.waitForRequest((r) => r.url().endsWith("/cards/br/form") && r.method() === "POST");
      await card.getByRole("button", { name: "In depth" }).click();
      assert.equal((await asked).postDataJSON().form, "depth");
      // Expanded: two tabs, Simple shown first and kept; Complete is the shapes.
      const bx = p.locator(cardSel("bx"));
      await bx.getByRole("tab", { name: "Simple" }).waitFor();
      assert.equal(await bx.getByRole("tab", { name: "Simple" }).getAttribute("aria-selected"), "true", "Simple first");
      assert.match(await bx.locator(".brief-body p").first().innerText(), /^A group in which/);
      assert.equal(await bx.locator(".sem-cat").count(), 0, "the shapes not shown over it");
      await bx.getByRole("tab", { name: "Complete" }).click();
      await bx.locator(".sem-cat").first().waitFor();
      assert.equal(await bx.locator(".brief-answer").count(), 0, "Complete is the whole card");
      await bx.getByRole("tab", { name: "Simple" }).click();
      await bx.locator(".brief-answer").waitFor();
      assert.equal(await bx.getByRole("button", { name: "In depth" }).count(), 0, "already in depth");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-PANEL-FULL-KEPT: full screen is kept going from one thing to the next in the panel", () => {
  test("on a phone, full height; an arrow to the next card, still full height", async () => {
    const p = await open("/c/time0001", 360, 760, { touch: true });
    try {
      await p.locator(cardSel("t1")).locator(".max-btn").click();
      const panel = p.locator(".max-page");
      await panel.locator(".panel-pad").waitFor();
      await panel.locator(".full-btn").click();
      assert.ok(await panel.evaluate((e) => e.classList.contains("tall")), "full screen");
      const first = await panel.locator("[data-card-id]").first().getAttribute("data-card-id");
      const ways = [".pad-right", ".pad-down", ".pad-left", ".pad-up"];
      for (const w of ways) {
        const b = panel.locator(`.panel-pad ${w}`);
        if (await b.isEnabled()) {
          await b.click();
          break;
        }
      }
      await until(async () => (await p.locator(".max-page [data-card-id]").first().getAttribute("data-card-id")) !== first, 3000, "on to another card");
      assert.ok(await p.locator(".max-page").evaluate((e) => e.classList.contains("tall")), "still full screen");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-HEAD-MENU: on a phone a card's tools in the panel drop down from one button", () => {
  test("only the button, the arrows, full screen and × in the row; the tools open below it and close on a tap away", async () => {
    const p = await open("/c/time0001", 360, 760, { touch: true });
    try {
      await p.locator(cardSel("t1")).locator(".max-btn").click();
      const btn = p.locator(".max-page .head-menu-btn");
      await btn.waitFor();
      assert.equal(await p.locator(".max-page .bookmark-btn").isVisible(), false, "folded away");
      const [b, pad] = [(await btn.boundingBox())!, (await p.locator(".max-page .panel-pad").boundingBox())!];
      assert.ok(b.x + b.width < pad.x, "the button clear of the arrows");
      await btn.click();
      const bm = p.locator(".max-page .bookmark-btn");
      assert.ok(await bm.isVisible(), "dropped down");
      assert.ok((await bm.boundingBox())!.y > b.y + b.height, "below the button");
      // Its top-left corner under the button's: lined up with it, just below.
      const menu = (await p.locator(".max-page .head-menu.open").boundingBox())!;
      assert.ok(Math.abs(menu.x - b.x) <= 1 && menu.y - (b.y + b.height) >= 2 && menu.y - (b.y + b.height) <= 8, `the menu under the button: ${JSON.stringify({ menu, b })}`);
      // Every tool's icon in one column, and every word starting at one edge.
      const edges = await p.locator(".max-page .head-menu.open .menu-word").evaluateAll((ws) =>
        ws.filter((w) => (w as HTMLElement).offsetParent).map((w) => {
          const icon = (w.parentElement!.firstElementChild as HTMLElement).getBoundingClientRect();
          return { icon: Math.round(icon.left), word: Math.round(w.getBoundingClientRect().left) };
        }),
      );
      assert.ok(edges.length >= 4, "the tools have words");
      assert.equal(new Set(edges.map((e) => e.icon)).size, 1, `icons in one column: ${JSON.stringify(edges)}`);
      assert.equal(new Set(edges.map((e) => e.word)).size, 1, `words at one edge: ${JSON.stringify(edges)}`);
      if (process.env.MENU_SHOT) await p.screenshot({ path: process.env.MENU_SHOT });
      await p.mouse.click(200, 600);
      assert.equal(await bm.isVisible(), false, "closed on a tap away");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-PANEL-FOLDED: a collapsed card reads in full in the panel", () => {
  test("its body, not its miniature, and no Collapse there", async () => {
    const p = await open("/c/fold0002", 1400, 900);
    try {
      // Collapsed, its tools drop down from one button.
      await p.locator(cardSel("fa")).locator(".head-menu-btn").click();
      await p.locator(cardSel("fa")).locator(".max-btn").click();
      const page = p.locator(".max-page");
      await page.getByText("Folded up in one line").waitFor({ timeout: 5000 });
      assert.equal(await page.locator(".fold-btn").count(), 0, "no Collapse in the panel");
      assert.equal(await page.locator(".mini-frame, .folded-count").count(), 0, "no miniature in the panel");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-SHEET-FLICK: a map's panel flicked down on a phone closes, and nothing else opens", () => {
  test("a quick flick down from its shortest: the panel closes; no reader over the canvas", async () => {
    const p = await open("/c/spne0001", 360, 760, { touch: true });
    try {
      await p.locator(".outline-item .max-btn").first().waitFor();
      await p.locator(".outline-item .max-btn").first().evaluate((b) => (b as HTMLElement).click());
      const panel = p.locator(".max-page");
      await panel.waitFor();
      await p.waitForTimeout(500);
      const t = (await p.locator(".max-page .ol-title").first().boundingBox())!;
      const x = t.x + 30, y = t.y + t.height / 2;
      const cdp = await p.context().newCDPSession(p);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + 120 }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + 260 }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await panel.waitFor({ state: "detached", timeout: 3000 });
      await p.waitForTimeout(800);
      assert.equal(await p.locator(".reader").count(), 0, "no reader opened by the flick");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-PANEL-PAD-PLACE: the panel's arrows hold one place, whatever is read there", () => {
  test("a card's and a PDF's: the arrows, full screen and × in the same spot", async () => {
    const at = async (path: string, openIt: (p: Page) => Promise<void>) => {
      const p = await open(path, 1400, 1000);
      try {
        await openIt(p);
        const pad = p.locator(".max-page .panel-pad");
        await pad.waitFor();
        return { pad: (await pad.boundingBox())!, full: (await p.locator(".max-page .full-btn").boundingBox())!, close: (await p.locator(".max-page .close-btn").first().boundingBox())! };
      } finally {
        await p.context().close();
      }
    };
    const card = await at("/c/time0001", async (p) => {
      await p.locator(cardSel("t1")).locator(".max-btn").click();
      // What scrolls runs to the panel's edge, its scrollbar there, as a PDF's does.
      const [body, panel] = await Promise.all([p.locator(".max-page .card-body").boundingBox(), p.locator(".max-page").boundingBox()]);
      assert.ok(Math.abs(body!.x + body!.width - (panel!.x + panel!.width)) < 3, `the body to the edge: ${JSON.stringify(body)} in ${JSON.stringify(panel)}`);
    });
    const pdf = await at("/c/pexp0001", async (p) => p.locator(".image-grip .grip-panel").first().click());
    // Nothing in a PDF's head runs into the arrows.
    {
      const p = await open("/c/pexp0001", 1400, 1000);
      try {
        await p.locator(".image-grip .grip-panel").first().click();
        // Headed as a card is: a 22px row of buttons, then the title at 16px right under it.
        const head = (await p.locator(".max-page .doc-head").boundingBox())!;
        const title = p.locator(".max-page .doc-head-title");
        assert.equal(await title.evaluate((e) => getComputedStyle(e).fontSize), "16px");
        assert.ok((await title.boundingBox())!.y - head.y <= 14 + 22 + 6 + 2, `the title right under the buttons: ${(await title.boundingBox())!.y - head.y}px down`);
      } finally {
        await p.context().close();
      }
    }
    for (const k of ["pad", "full", "close"] as const)
      assert.ok(Math.abs(card[k].x - pdf[k].x) < 3 && Math.abs(card[k].y - pdf[k].y) < 3, `${k}: card ${JSON.stringify(card[k])} vs PDF ${JSON.stringify(pdf[k])}`);
  });
  test("on a phone too", async () => {
    const at = async (path: string, openIt: (p: Page) => Promise<void>) => {
      const p = await open(path, 360, 760, { touch: true });
      try {
        await openIt(p);
        const pad = p.locator(".max-page .panel-pad");
        await pad.waitFor();
        await p.waitForTimeout(400);
        return { pad: (await pad.boundingBox())!, full: (await p.locator(".max-page .full-btn").boundingBox())!, close: (await p.locator(".max-page .close-btn").first().boundingBox())!, panel: (await p.locator(".max-page").boundingBox())! };
      } finally {
        await p.context().close();
      }
    };
    const card = await at("/c/time0001", async (p) => {
      await p.locator(cardSel("t1")).waitFor();
      await p.locator(cardSel("t1")).locator(".max-btn").evaluate((b) => (b as HTMLElement).click());
    });
    const map = await at("/c/spne0001", async (p) => {
      await p.locator(".outline-item .max-btn").first().waitFor();
      await p.locator(".outline-item .max-btn").first().evaluate((b) => (b as HTMLElement).click());
      if (process.env.SHOT) {
        await p.waitForTimeout(500);
        await p.screenshot({ path: process.env.SHOT });
      }
    });
    const pdf = await at("/c/pexp0001", async (p) => p.locator(".image-grip .grip-panel").first().click());
    for (const [name, o] of [["card", card], ["map", map]] as const)
      for (const k of ["pad", "full", "close"] as const)
        assert.ok(Math.abs(o[k].x - pdf[k].x) < 3 && Math.abs(o[k].y - o.panel.y - (pdf[k].y - pdf.panel.y)) < 3, `${k}: ${name} ${JSON.stringify(o[k])} vs PDF ${JSON.stringify(pdf[k])}`);
  });
});

describe("F-TIMELINE: what happened, in order", () => {
  test("pointing at a step outlines what it touched and fades what came after it; clicking shows the canvas as it was, which can be put back", async () => {
    const p = await open("/c/time0001");
    await p.locator(cardSel("t3")).waitFor();
    await p.locator(".timeline-btn .tb-menu-toggle").click();
    await p.locator(".tl-toggle-list").click();
    const rows = p.locator(".tl-step");
    await until(async () => (await rows.count()) === 3, 5000, "three steps");
    assert.equal(await p.locator(".tl-toggle-list").count(), 0, "the menu closed once Timeline was picked");
    assert.match((await rows.nth(0).textContent())!, /Added\s*First thing/);
    // A day's heading stays at the top as the list scrolls: the steps' dots pass under it, not over it.
    const [day, dot] = await p.evaluate(() => [".tl-day", ".tl-dot"].map((q) => Number(getComputedStyle(document.querySelector(q)!).zIndex) || 0));
    assert.ok(day > dot, `the heading over the dots (${day} vs ${dot})`);
    // Removing one adds a step, and the panel follows.
    await p.locator(`${cardSel("t2")} .action-remove`).click();
    await until(async () => (await rows.count()) === 4, 5000, "the removal listed");
    assert.match((await rows.nth(3).textContent())!, /Removed\s*Second thing/);
    assert.match((await rows.nth(1).getAttribute("class"))!, /gone/, "its adding is marked removed since");
    // Point at the first: it's outlined, and what came later fades.
    await rows.nth(0).hover();
    await p.locator('.timeline-mark[data-for="t1"]').waitFor();
    const opacity = (id: string) => p.locator(cardSel(id)).evaluate((e) => Number(getComputedStyle(e).opacity));
    await until(async () => (await opacity("t3")) < 0.5, 3000, "the later card faded");
    assert.equal(await opacity("t1"), 1);
    // Away from the list, the canvas is whole again.
    await p.mouse.move(5, 400);
    await until(async () => (await opacity("t3")) === 1, 3000, "back");
    assert.equal(await p.locator(".timeline-mark").count(), 0);
    // Clicking a step shows the canvas as it was then.
    await rows.nth(2).click();
    await p.locator(".past-banner").waitFor();
    assert.match((await rows.nth(2).getAttribute("class"))!, /opened/);
    await p.locator(".past-banner button", { hasText: "Back to now" }).click();
    await until(async () => (await p.locator(".past-banner").count()) === 0, 3000, "back to now");
    // Clicking the removal shows the canvas just before it, the removed card there; it can be put back.
    assert.equal(await p.locator(cardSel("t2")).count(), 0);
    await rows.nth(3).click();
    await p.locator(cardSel("t2")).waitFor();
    await p.locator(".past-banner button", { hasText: "Put it back like this" }).click();
    await until(async () => (await p.locator(".past-banner").count()) === 0, 5000, "put back");
    await p.locator(cardSel("t2")).waitFor();
    await until(async () => ((await s.api("GET", "/api/canvases/time0001")).body as CanvasState).items.some((i) => i.id === "t2" && !i.hidden), 5000, "on the canvas again");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-ARRIVE: something added out of view while you're looking", () => {
  test("is marked at the edge it's past, saying what came; a click goes to it", async () => {
    const p = await open("/c/arrv0001");
    await p.locator(cardSel("a1")).waitFor();
    const add = (text: string, x: number, y: number) => p.request.post(`${s.url}/api/canvases/arrv0001/notes`, { data: { text, x, y }, headers: { origin: s.url } });
    // Where you're looking: no marker, it's in plain sight.
    await add("Close by", 40, 400);
    await p.getByText("Close by").waitFor();
    // Far to the right: a marker on the right edge says what came.
    const far = (await (await add("Far away", 6000, 0)).json()).note.id as string;
    const marker = p.locator(".offscreen.arrival");
    await marker.waitFor({ timeout: 8000 });
    assert.equal(await marker.locator(".offscreen-dir").textContent(), "→");
    assert.equal(await marker.locator(".offscreen-words").textContent(), "A note was added");
    assert.equal(await marker.count(), 1, "nothing for the one in view");
    const box = (await marker.boundingBox())!;
    assert.ok(box.x + box.width > 1600 - 40, "at the right edge");
    await marker.click();
    await until(async () => (await marker.count()) === 0, 3000, "the marker goes once it's seen");
    assert.match(p.url(), new RegExp(`#${far}$`), "gone to it, as a link would");
    assert.ok(await p.getByText("Far away").isVisible());
    // Three or more the same way are one marker.
    for (const [i, y] of [0, 300, 600].entries()) await add(`Left ${i}`, -6000, y);
    await until(async () => (await marker.count()) === 1 && /3 new things this way/.test((await marker.textContent()) ?? ""), 8000, "one marker for three");
    assert.match((await marker.textContent()) ?? "", /^←/);
  });
});

describe("F-SHAPE: an explanation in sections", () => {
  test("draws each section with its heading and connectors, sets formulas large, and links words in it", async () => {
    const p = await open("/c/shap0001");
    const card = p.locator(cardSel("w1"));
    await card.waitFor();
    assert.deepEqual(await card.locator(".sem-cat").allTextContents(), ["What this is", "Working it through", "The formula"]);
    assert.match((await card.locator('[data-a="s1-1"]').textContent()) ?? "", /^A negative number has no real square root\./);
    assert.equal(await card.locator(".sem-math .math-display").count(), 1, "a formula on its own line");
    assert.ok((await card.locator("path.sem-edge").count()) >= 3, "arrows into the pieces");
    if (process.env.SHAPE_SHOTS) await card.screenshot({ path: `${process.env.SHAPE_SHOTS}/worked.png` });
    await until(async () => (await p.evaluate(() => [...((CSS as unknown as { highlights: Map<string, Set<Range>> }).highlights.get("explained") ?? [])].map((r) => String(r)))).includes("no real square root"), 5000, "the words link to their card");
    await p.context().close();
  });
});

describe("F-KIND: a category card, for a kind of thing", () => {
  test("what makes one, examples, how to tell by numerals, its neighbors side by side (near-misses are OPEN-28)", async () => {
    // Looking at it: it's well down the canvas, and cards out of view are drawn empty.
    const p = await open("/c/shap0001", 1600, 1000, { view: { x: 40, y: -1360, scale: 1 } });
    const card = p.locator(cardSel("k1"));
    await card.waitFor();
    assert.deepEqual(await card.locator(".sem-cat").allTextContents(), ["What makes one", "Examples", "How to tell", "Its neighbors"]);
    assert.equal(await card.locator(".sem-label").count(), 0, "no labels: near-misses are OPEN-28");
    await until(async () => (await card.locator("path.sem-aside-bend").count()) === 3, 5000, "a dotted aside into each of the three examples");
    assert.equal(await card.locator(".sem-numeral").count(), 3, "a numeral per step");
    assert.equal(await card.locator('[data-a^="part-"]').count(), 2, "its neighbors");
    assert.notEqual(await card.locator("path.sem-aside-bend").first().evaluate((e) => getComputedStyle(e).strokeDasharray), "none", "asides are dotted");
    assert.equal(await card.getByRole("button", { name: "Make it an idea card instead" }).count(), 1, "it can be switched, said plainly");
    assert.equal(await p.locator(cardSel("w1")).getByRole("button", { name: /Make it an? (idea|category) card/ }).count(), 0, "a worked example isn't switched");
    if (process.env.SHAPE_SHOTS) await card.screenshot({ path: `${process.env.SHAPE_SHOTS}/kind.png` });
    await p.context().close();
  });
});

describe("F-PLAY: a playground's picture follows its knobs, in a locked box", () => {
  const SHOT = process.env.PLAY_SHOTS; // a folder, to look at them
  const shot = async (p: Page, name: string) => {
    if (SHOT) await p.locator(".card-item").first().screenshot({ path: `${SHOT}/${name}.png` });
  };
  const readout = (p: Page, label: string) => p.locator(".play-readouts > div").filter({ has: p.locator("dt", { hasText: label }) }).locator("dd");
  test("the quadratic: its answers move with c, and go when the curve never reaches zero", async () => {
    const p = await open("/c/play0001");
    await until(async () => (await readout(p, "Answers").textContent()) === "−1 and 3", 8000, "the picture's own answers");
    assert.equal(await readout(p, "Discriminant").textContent(), "16", "worked out from the knobs");
    await shot(p, "quadratic");
    assert.equal(await p.locator(".play-view iframe").getAttribute("sandbox"), "allow-scripts", "scripts only: no same-origin");
    await p.getByLabel("c value").fill("5");
    await until(async () => /^none/.test((await readout(p, "Answers").textContent()) ?? ""), 5000, "no answers");
    assert.equal(await readout(p, "Discriminant").textContent(), "−16");
    await p.getByRole("button", { name: "Reset" }).click();
    await until(async () => (await readout(p, "Answers").textContent()) === "−1 and 3", 5000, "back as it was");
    // Ctrl+scroll over the picture zooms the canvas, as anywhere else: the picture's frame passes it up.
    const zoom = () => p.locator(".zoom-drop > button").textContent();
    const before = await zoom();
    const box = (await p.locator(".play-view iframe").first().boundingBox())!;
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await p.keyboard.down("Control");
    await p.mouse.wheel(0, -200);
    await p.keyboard.up("Control");
    await until(async () => (await zoom()) !== before, 5000, "the canvas zoomed");
    await p.context().close();
  });
  test("a picture written with common slips (settings among points, a label as one function, a formula wrapped twice) still draws, and needs no fix", async () => {
    const p = await open("/c/play0006");
    await until(async () => (await readout(p, "dashed").textContent()) === "2", 8000, "drawn with its settings");
    assert.equal(await readout(p, "label").textContent(), "x is 0.5", "a label whose place and words came as one function");
    assert.equal(await readout(p, "graph").textContent(), "1", "a formula wrapped in one function too many");
    await new Promise((r) => setTimeout(r, 800));
    assert.equal(await p.locator(".play-view .fail, .play-fixing").count(), 0, "no error and no repair");
    await p.context().close();
  });

  test("a drawing laid out wider than its box is shown whole, scaled to fit, not cut off", async () => {
    const p = await open("/c/play0008");
    try {
      await p.locator(".play-view iframe").waitFor();
      const box = async () => {
        for (const f of p.frames()) {
          const v = await f.evaluate(() => document.querySelector("#pic > svg")?.getAttribute("viewBox") ?? null).catch(() => null);
          if (v) return v.split(" ").map(Number);
        }
        return null;
      };
      const v = (await until(async () => {
        const b = await box();
        return b && b[2] > 1100 ? b : undefined;
      }, 8000, "the drawing's whole width in view")) as number[];
      assert.ok(v[0] <= 10 && v[0] + v[2] >= 10 + 15 * 70 + 50, `all sixteen cells in view: ${v}`);
    } finally {
      await p.context().close();
    }
  });
  test("the logistic map settles, then splits in two", async () => {
    const p = await open("/c/play0002");
    await until(async () => /^settles at 0\.642/.test((await readout(p, "Where it ends up").textContent()) ?? ""), 8000, "one value");
    await p.getByLabel("r value").fill("3.2");
    await until(async () => (await readout(p, "Where it ends up").textContent()) === "repeats 2 values", 5000, "two values");
    assert.equal(await p.locator(".play-view iframe").count(), 2, "time series and cobweb");
    await shot(p, "logistic");
    await p.context().close();
  });
  test("Königsberg: clicking a bridge in the picture takes it away, and the walk becomes possible", async () => {
    const p = await open("/c/play0003");
    await until(async () => (await readout(p, "odd number").textContent()) === "4", 8000, "four odd land masses");
    assert.match((await readout(p, "every bridge").textContent()) ?? "", /^no/);
    const box = (await p.locator(".play-view iframe").boundingBox())!;
    await p.mouse.click(box.x + box.width * 0.65, box.y + box.height * 0.5);
    await until(async () => (await readout(p, "odd number").textContent()) === "2", 5000, "bridge g gone");
    assert.match((await readout(p, "every bridge").textContent()) ?? "", /^yes, starting at/);
    assert.equal(await p.getByRole("checkbox").nth(6).isChecked(), false, "its switch follows");
    await shot(p, "konigsberg");
    await p.context().close();
  });
  test("a picture that fails asks for a fix, and the fixed one takes its place", async () => {
    llm.on(/failed with this error/, { script: "kit.board({ boundingbox: [-1, 1, 1, -1] }); kit.say('Fixed', 'yes');" });
    const asked = llm.asked.length;
    const p = await open("/c/play0005");
    // The repair can be quick enough that "Fixing this picture" is gone before it's looked for: what counts is that
    // the fix was asked for, with the error, and the fixed picture took the place of the broken one.
    await until(async () => (await readout(p, "Fixed").count()) === 1, 15000, "the fixed picture");
    assert.ok(llm.asked.slice(asked).some((a) => /failed with this error/.test(`${a.system}\n${a.user}`)), "a fix was asked for");
    assert.equal(await p.getByText("went wrong").count(), 0, "the error is gone");
    await p.context().close();
  });

  test("a script can't reach the network, and one that never ends is stopped without freezing the page", async () => {
    // A model that can't fix anything, so the stuck pictures stay stopped until Try again.
    llm.on(/failed with this error/, {});
    const p = await open("/c/play0004");
    const asked: string[] = [];
    p.on("request", (r) => asked.push(r.url()));
    await until(async () => (await readout(p, "Drew").textContent()) === "yes", 8000, "the first picture drew");
    await p.getByLabel("n value").fill("8");
    // Pictures on a page share a process apart from Saseo's: a stuck one stops them all, never the page.
    await p.getByText("took too long to draw").first().waitFor({ timeout: 6000 });
    await p.getByLabel("n value").fill("2");
    assert.equal(await p.getByLabel("n value").inputValue(), "2", "the page still answers");
    // Try again, with the knob back where it doesn't hang: it draws.
    // Each stopped picture first asks for a fix (this model has none to give), then offers Try again.
    await until(async () => (await p.getByRole("button", { name: "Try again" }).count()) === 2, 20000, "both pictures stopped");
    while (await p.getByRole("button", { name: "Try again" }).count()) await p.getByRole("button", { name: "Try again" }).first().click();
    await until(async () => (await readout(p, "Spun").count()) === 1 && (await p.getByText("took too long to draw").count()) === 0, 8000, "drawn again");
    assert.ok(!asked.some((u) => u.includes("from-the-box")), "nothing left the box");
    await p.context().close();
  });
});

describe("F-LINK: words that have a card of their own", () => {
  test("are marked where the card says they are, and lead to it; newly picked words record their piece", async () => {
    // A fresh page for each step: going to a card moves the view, and the view is remembered.
    let p = await open("/c/link0001");
    await p.locator(cardSel("p3")).waitFor();
    const marked = () => p.evaluate(() => [...((CSS as unknown as { highlights: Map<string, Set<Range>> }).highlights.get("explained") ?? [])].map((r) => String(r).replace(/\s+/g, " ")));
    await until(async () => (await marked()).length === 2, 5000, "two marks");
    assert.deepEqual((await marked()).sort(), ["about waves", "geological traces"], "the recorded words, and the older card's selection");
    // Where a marked word is on the screen.
    const at = (words: string) =>
      p.evaluate((w) => {
        const r = [...((CSS as unknown as { highlights: Map<string, Set<Range>> }).highlights.get("explained") ?? [])].find((x) => String(x).replace(/\s+/g, " ") === w)!;
        const b = r.getClientRects()[0];
        return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
      }, words);
    // Over it, the pointer says it leads somewhere; a click goes to its card.
    const g = await at("geological traces");
    const before = (await p.locator(cardSel("p1")).boundingBox())!;
    await p.mouse.move(g.x, g.y);
    await until(async () => /on-link/.test((await p.locator(cardSel("p1")).getAttribute("class")) ?? ""), 3000, "the pointer");
    await p.mouse.click(g.x, g.y);
    await until(async () => /selected/.test((await p.locator(cardSel("p2")).getAttribute("class")) ?? ""), 3000, "went to its card");
    assert.match(p.url(), /\/c\/link0001#p2$/, "the address names the card, as an anchor link would");
    // Back returns to where you were looking; Forward goes to the card again.
    await p.goBack();
    await until(async () => Math.abs((await p.locator(cardSel("p1")).boundingBox())!.x - before.x) < 1, 3000, "back where it was");
    assert.doesNotMatch((await p.locator(cardSel("p2")).getAttribute("class")) ?? "", /selected/);
    assert.match(p.url(), /\/c\/link0001$/, "still on the canvas");
    await p.goForward();
    await until(async () => /selected/.test((await p.locator(cardSel("p2")).getAttribute("class")) ?? ""), 3000, "forward to the card again");
    assert.match(p.url(), /#p2$/);
    // An address with the card in it opens there.
    await p.context().close();
    p = await open("/c/link0001#p3");
    await until(async () => /selected/.test((await p.locator(cardSel("p3")).getAttribute("class")) ?? ""), 5000, "opened at the card");
    const b3 = (await p.locator(cardSel("p3")).boundingBox())!;
    assert.ok(b3.y >= 0 && b3.y < 400, `the card in view (${b3.y})`);
    // Moved off it and reloaded, the address still ends in #p3: the view stays where it was left, not taken back there.
    await p.mouse.move(700, 500);
    await p.mouse.wheel(0, 300);
    await p.waitForTimeout(800);
    const panned = (await p.locator(cardSel("p3")).boundingBox())!;
    await p.reload();
    await p.locator(cardSel("p3")).waitFor();
    await p.waitForTimeout(1500);
    const after = (await p.locator(cardSel("p3")).boundingBox())!;
    assert.ok(Math.abs(after.y - panned.y) < 2 && Math.abs(after.x - panned.x) < 2, `kept where it was left on reload (${panned.y} then ${after.y})`);
    // An older card's mark leads to it too.
    await p.context().close();
    p = await open("/c/link0001");
    await until(async () => (await marked()).length === 2, 5000, "two marks again");
    const w = await at("about waves");
    await p.mouse.click(w.x, w.y);
    await until(async () => /selected/.test((await p.locator(cardSel("p3")).getAttribute("class")) ?? ""), 3000, "went to the older card");
    // Words picked now record the piece they were picked in.
    await p.context().close();
    p = await open("/c/link0001");
    await until(async () => (await marked()).length === 2, 5000, "the marks drawn");
    const word = await p.evaluate(() => {
      const el = document.querySelector('[data-card-id="p1"] [data-a="what-0"]')!;
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const i = n.textContent!.indexOf("line");
        if (i < 0) continue;
        const r = document.createRange();
        r.setStart(n, i);
        r.setEnd(n, i + 4);
        const b = r.getBoundingClientRect();
        return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
      }
      return null;
    });
    await p.mouse.dblclick(word!.x, word!.y);
    await p.locator(cardSel("p1")).getByRole("menuitem", { name: "Explain" }).click();
    const made = await until(async () => (await state("link0001")).find((i) => i.kind === "card" && i.parentId === "p1" && (i as CardItem).selection === "line") as CardItem | undefined, 5000, "the new card");
    assert.deepEqual(made.mark, { piece: "what-0", text: "line" }, "the piece it was picked in, not the first place the word appears");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-GROW: the + after a piece", () => {
  test("never takes a line of its own, at any width", async () => {
    const p = await open("/c/link0002");
    const card = p.locator(cardSel("t1"));
    await card.locator(".grow").first().waitFor({ state: "attached" });
    // Each piece as tall with its + as without it, as the card narrows word by word.
    const taller = await card.evaluate(async (el: HTMLElement) => {
      const bad: string[] = [];
      for (let w = 260; w <= 720; w += 3) {
        el.style.width = `${w}px`;
        for (const piece of el.querySelectorAll<HTMLElement>(".sem-step, .sem-desc")) {
          const g = piece.querySelector<HTMLElement>(":scope > .grow");
          if (!g) continue;
          const h = piece.getBoundingClientRect().height;
          g.style.display = "none";
          const bare = piece.getBoundingClientRect().height;
          g.style.display = "";
          if (h > bare + 1) bad.push(`${w}px: ${piece.textContent}`);
        }
      }
      return bad;
    });
    assert.deepEqual(taller, []);
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });

  test("opens as a row under its line, pushing what follows down; a shape picked is kept as the words it stands for", async () => {
    const p = await open("/c/chat0001");
    const card = p.locator(cardSel("c1"));
    const line = card.locator(".sem-step").first();
    await line.waitFor();
    const next = card.locator(".sem-desc").first();
    const before = (await next.boundingBox())!;
    await line.hover();
    await line.locator(":scope > .grow .grow-btn").click();
    const row = card.locator(".grow-row");
    await row.waitFor();
    const r = (await row.boundingBox())!;
    const l = (await line.boundingBox())!;
    assert.ok(r.y >= l.y, "under the line, not over it");
    assert.ok((await next.boundingBox())!.y > before.y, "what follows moved down");
    assert.equal(await row.locator("textarea.grow-say").evaluate((e) => e === document.activeElement), true, "ready to type");
    const shapes = (await row.locator(".grow-shapes").boundingBox())!;
    const say = (await row.locator("textarea.grow-say").boundingBox())!;
    const add = row.locator("button", { hasText: "Add" });
    assert.ok(shapes.y < say.y, "the shapes on top, the box under them");
    const a = (await add.boundingBox())!;
    assert.ok(a.x >= say.x && a.x + a.width <= say.x + say.width && a.y >= say.y && a.y + a.height <= say.y + say.height, "Add inside the box");
    assert.equal(await row.locator("textarea.grow-say").getAttribute("placeholder"), "Your own question");
    assert.equal(await add.isDisabled(), true, "nothing to add yet");
    await row.locator("button", { hasText: "Why?" }).click();
    await card.locator(".grown-ask", { hasText: "Why?" }).waitFor();
    assert.equal(await card.locator(".grow-row").count(), 0, "the row goes once used");
    await p.context().close();
  });

  test("a pan elsewhere keeps the row open; a tap elsewhere closes it (the user, 2026-12-30)", async () => {
    const p = await open("/c/chat0001");
    const card = p.locator(cardSel("c1"));
    const line = card.locator(".sem-step").first();
    await line.waitFor();
    await line.hover();
    await line.locator(":scope > .grow .grow-btn").click();
    const row = card.locator(".grow-row");
    await row.waitFor();
    const b = (await card.boundingBox())!;
    // Dragged across the canvas, outside the card: a pan.
    await p.mouse.move(b.x + b.width + 60, b.y + 40);
    await p.mouse.down();
    await p.mouse.move(b.x + b.width + 140, b.y + 120, { steps: 6 });
    await p.mouse.up();
    await p.waitForTimeout(200);
    assert.equal(await row.count(), 1, "still open after a pan");
    await p.mouse.click(b.x + b.width + 60, b.y + 40);
    await until(async () => (await card.locator(".grow-row").count()) === 0 || null, 3000, "closed by a tap");
    await p.context().close();
  });
});

describe("F-OWN-VIDEO: Saseo's own videos", () => {
  test("show their first frame (their title card) before playing, not a still from later on", async () => {
    const p = await open("/c/ownv0001");
    const v = p.locator(".video-own");
    await v.waitFor();
    assert.equal(await v.getAttribute("poster"), null, "no stand-in picture");
    assert.match((await v.getAttribute("src"))!, /saseo-tst01\.mp4#t=0\.001$/);
    await until(async () => (await v.evaluate((el: HTMLVideoElement) => el.readyState)) >= 2, 8000, "its first frame drawn");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-GROW-REASK: what you asked can be corrected", () => {
  test("clicked, it opens in the ordinary font with your words; corrected, it's asked again in its place, the old growth replaced", async () => {
    const p = await open("/c/askd0001");
    const card = p.locator(cardSel("ak1"));
    const asked = card.locator(".grown-ask");
    await asked.waitFor();
    await asked.click();
    const box = card.locator(".grown-ask-edit textarea");
    await box.waitFor();
    assert.equal(await box.inputValue(), "is this better for graduate students or childm?");
    assert.equal(await card.locator(".grown-ask-edit button", { hasText: "Ask again" }).isDisabled(), true, "nothing changed yet");
    await box.press("Backspace");
    await box.press("Backspace");
    await box.type("ren?");
    await box.press("Enter");
    await card.locator(".grown-ask", { hasText: "is this better for graduate students or children?" }).waitFor();
    await until(async () => ((await card.locator("text=An aside, grown from the typo.").count()) === 0 ? true : null), 5000, "the old growth gone");
    assert.equal(await card.locator(".grown-ask").count(), 1, "one question, the corrected one");
    await p.context().close();
  });
});

describe("F-GROW-REASK: the × beside what you asked still takes it away", () => {
  test("a click on the × removes the growth; it doesn't open the question for editing", async () => {
    const p = await open("/c/askx0001");
    const card = p.locator(cardSel("kx1"));
    const grown = card.locator(".grown", { has: p.locator(".grown-ask") }).first();
    await grown.hover();
    const x = grown.locator(":scope > .grown-remove");
    const b = (await x.boundingBox())!;
    const top = await p.evaluate(([cx, cy]) => (document.elementFromPoint(cx, cy)?.closest("button") as HTMLElement | null)?.className ?? "", [b.x + b.width / 2, b.y + b.height / 2]);
    assert.match(top, /grown-remove/, "the × is what's under the pointer there");
    await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    assert.equal(await card.locator(".grown-ask-edit").count(), 0, "not opened for editing");
    await until(async () => ((await card.locator(".grown-ask").count()) === 0 ? true : null), 5000, "the question and its growth gone");
    await p.context().close();
  });
});

describe("F-UPDATED: an open tab says when Saseo has been updated", () => {
  test("a newer build served: a note with Reload; the same build: nothing", async () => {
    const p = await open("/c/askx0001");
    try {
      await p.locator(cardSel("kx1")).waitFor();
      // The site's event stream says the build on connecting: the same one, nothing.
      await p.waitForTimeout(800);
      assert.equal(await p.locator(".updated-note").count(), 0, "the same build: nothing said");
      // After a deploy it reconnects and hears a newer one.
      await p.route("**/api/events", (r) => r.fulfill({ status: 200, contentType: "text/event-stream", body: `event: version\ndata: ${JSON.stringify({ build: "/assets/index-NEWER.js" })}\n\n` }));
      await p.reload();
      await p.locator(cardSel("kx1")).waitFor();
      const note = p.locator(".updated-note");
      await note.waitFor({ timeout: 3000 });
      assert.match(await note.innerText(), /Saseo was updated/);
      assert.equal(await note.getByRole("button", { name: "Reload" }).count(), 1);
      await note.getByRole("button", { name: "Not now" }).click();
      await note.waitFor({ state: "detached" });
    } finally {
      await p.context().close();
    }
  });
});

describe("F-UNTANGLE: Tidy up is never silent", () => {
  test("a PDF and cards piled on each other, one dragged there by hand: each pushed down past what's above it, and undo puts them back", async () => {
    const p = await open("/c/tidy0001");
    try {
      await p.locator(cardSel("tc2")).waitFor();
      await p.locator('.world [data-image-id="tdoc"]').first().waitFor();
      await p.getByRole("button", { name: "Arrange" }).click();
      await p.getByRole("menuitem", { name: "Tidy up" }).click();
      const boxes = async () => Object.fromEntries(await Promise.all(["tc1", "tc2"].map(async (id) => [id, (await p.locator(cardSel(id)).boundingBox())!] as const)));
      const pdf = async () => (await p.locator('.world [data-image-id="tdoc"]').first().boundingBox())!;
      await until(async () => (await boxes()).tc1.y > (await pdf()).y + (await pdf()).height, 5000, "the card below the PDF");
      const b = await boxes();
      assert.ok(b.tc2.y >= b.tc1.y + b.tc1.height, "the second card below the first");
      await p.keyboard.press("Control+z");
      await until(async () => (await boxes()).tc1.y < (await pdf()).y + (await pdf()).height, 5000, "undone");
    } finally {
      await p.context().close();
    }
  });

  test("with nothing overlapping, it says nothing moved", async () => {
    const p = await open("/c/askx0001");
    try {
      await p.locator(cardSel("kx1")).waitFor();
      await p.getByRole("button", { name: "Arrange" }).click();
      await p.getByRole("menuitem", { name: "Tidy up" }).click();
      await p.getByRole("status").filter({ hasText: "Everything is already in its place, so nothing moved." }).waitFor({ timeout: 3000 });
    } finally {
      await p.context().close();
    }
  });
});

describe("F-REDO: a card rewritten the way the reader says", () => {
  test("Redo asks how; Cancel leaves it be; Rewrite sends what they typed, and what grew from it goes", async () => {
    const p = await open("/c/redo0001");
    const card = p.locator(cardSel("rd1"));
    await card.locator(".grown-ask").first().waitFor();
    const redos: { how?: string; asks?: string[] }[] = [];
    p.on("request", (r) => r.url().endsWith("/redo") && redos.push(r.postDataJSON()));
    await card.getByRole("button", { name: "Redo", exact: true }).click();
    const ask = card.getByRole("dialog", { name: "Rewrite this card" });
    await ask.waitFor();
    assert.match((await ask.getByLabel("How should this be rewritten?").getAttribute("placeholder")) ?? "", /Less jargon, more succinct, without assuming/);
    await ask.getByRole("button", { name: "Cancel" }).click();
    assert.equal(await ask.count(), 0, "the question closes");
    assert.equal(redos.length, 0, "nothing redone on Cancel");
    assert.ok((await card.locator(".grown-ask").count()) > 0, "the card as it was");
    await card.getByRole("button", { name: "Redo", exact: true }).click();
    await ask.getByLabel("How should this be rewritten?").fill("less jargon");
    await ask.getByRole("button", { name: "Rewrite" }).click();
    await until(async () => (redos.length === 1 ? true : null), 5000, "asked to redo");
    assert.equal(redos[0].how, "less jargon", "what they typed goes with it");
    await until(async () => ((await card.locator(".grown-ask").count()) === 0 ? true : null), 8000, "what grew from it gone");
    await p.context().close();
  });
});

describe("F-QUALITIES: how a card reads, shown when the reader would rewrite it (AXIOMS 34)", () => {
  test("small bars beside redo open the rewrite box; its meters stack asks into one rewrite", async () => {
    const p = await open("/c/qual0001");
    const card = p.locator(cardSel("ql"));
    const glyph = card.locator("button.quality-glyph");
    await glyph.waitFor();
    // The rewrite box in miniature: its four meters, then Thinking, the fifth bar, as one glyph (not a mark beside it).
    assert.equal(await glyph.locator(".quality-glyph-track").count(), 5, "five, in order");
    assert.equal(await glyph.locator(".quality-glyph-track:last-child.thinking-track").count(), 1, "Thinking last");
    assert.equal(await card.locator(".quality-glyph").count(), 1, "one glyph");
    const box = (await glyph.boundingBox())!;
    assert.ok(Math.abs(box.width - 60) < 1 && Math.abs(box.height - 23) < 1, `60 by 23: ${box.width} by ${box.height}`);
    assert.match((await glyph.getAttribute("title")) ?? "", /Technical 3 of 4 · Formal 3 of 4 · Specific 4 of 4 · Long 2 of 4 · Thinking: not recorded/);
    assert.equal(await card.locator(".quality-meters").count(), 0, "no meters on the card itself");
    const redos: { how?: string }[] = [];
    p.on("request", (r) => r.url().endsWith("/redo") && redos.push(r.postDataJSON()));
    await glyph.click();
    const ask = card.getByRole("dialog", { name: "Rewrite this card" });
    const meters = ask.locator(".quality-meters:not(.thinking-meter) .quality-meter");
    assert.equal(await meters.count(), 4);
    // How hard it thinks for this rewrite: where the account has it (off), raised for this one.
    const think = ask.locator(".thinking-meter");
    assert.match(await think.innerText(), /Thinking\s+Off/i);
    assert.ok(await ask.getByRole("button", { name: "Think less" }).isDisabled());
    await ask.getByRole("button", { name: "Think more" }).click();
    await ask.getByRole("button", { name: "Think more" }).click();
    assert.match(await think.innerText(), /Thinking\s+Medium/i);
    // Said in So far too, as any meter is.
    await ask.getByText("So far: thinking harder").waitFor({ timeout: 2000 });
    assert.equal(await think.locator(".quality-steps i").count(), 4, "four steps like the others, Off the first");
    assert.equal(await think.locator(".quality-steps i.on").count(), 1, "the account's Off lit");
    assert.equal(await think.locator(".quality-steps i").nth(2).getAttribute("class"), " to", "Medium marked as where it goes");
    assert.equal(await meters.nth(1).locator(".quality-steps i.on").count(), 3, "filled to its level");
    assert.equal(await meters.nth(1).locator(".quality-steps i.was").count(), 1, "where it was before the last rewrite, marked");
    assert.doesNotMatch(await ask.innerText(), /worked examples|figures and numbers/, "the levels' names stay internal");
    assert.ok(await ask.getByRole("button", { name: "Ask for more: Specific" }).isDisabled(), "no level past the last");
    await ask.getByRole("button", { name: "Ask for less: Formal" }).click();
    await ask.getByRole("button", { name: "Ask for less: Specific" }).click();
    await ask.getByRole("button", { name: "Ask for less: Specific" }).click();
    await ask.getByText("So far: less formal, much less specific, thinking harder").waitFor();
    const below = await ask.evaluate((f) => {
      const t = f.querySelector(".thinking-meter")!.getBoundingClientRect();
      const so = f.querySelector(".quality-so-far")!.getBoundingClientRect();
      return so.top >= t.bottom - 1;
    });
    assert.ok(below, "So far under Thinking, under every meter");
    assert.equal(await meters.nth(2).locator(".quality-steps i.to").count(), 1, "the level asked for, outlined");
    if (process.env.QUAL_SHOT) await card.screenshot({ path: process.env.QUAL_SHOT });
    await ask.getByLabel("How should this be rewritten?").fill("without assuming calculus");
    await ask.getByRole("button", { name: "Rewrite" }).click();
    await until(async () => (redos.length === 1 ? true : null), 5000, "asked to redo");
    assert.equal(redos[0].how, "Formal: worked examples (it's step-by-step argument now); Specific: the idea, with an example (it's figures and numbers now); without assuming calculus");
    assert.equal((redos[0] as { said?: string }).said, "less formal, much less specific; without assuming calculus");
    assert.equal((redos[0] as { thinking?: string }).thinking, "medium", "this rewrite thinks at what was chosen");
    // The card says what the reader did, in their terms; not an answer from before, nor what the model was told.
    await card.getByText("You asked for it: less formal, much less specific; without assuming calculus").waitFor({ timeout: 8000 });
    assert.deepEqual((redos[0] as { asks?: string[] }).asks, ["less formal", "much less specific", "without assuming calculus"], "each thing asked, apart");
    assert.equal(await card.getByText("You told the librarian").count(), 0);
    // Once the rewrite's changes are noted, each thing asked that has some is a link; it opens what changed, in boxes.
    await p.route(/\/api\/canvases\/qual0001$/, async (r) => {
      const res = await r.fetch();
      const body = await res.json();
      for (const i of body.items)
        if (i.id === "ql")
          Object.assign(i, {
            stage: "done",
            rewriteAsks: ["less formal", "much less specific", "without assuming calculus"],
            changes: [{ asked: "much less specific", notes: ["The example changed from a table of figures to one case in words.", "The numbers were taken out."] }],
          });
      await r.fulfill({ response: res, json: body });
    });
    await p.reload();
    const told = card.locator(".told");
    await told.getByRole("button", { name: "much less specific" }).waitFor();
    assert.equal(await told.getByRole("button").count(), 1, "only what has changes noted links");
    assert.equal((await told.innerText()).trim(), "You asked for it: less formal, much less specific; without assuming calculus");
    await told.getByRole("button", { name: "much less specific" }).click();
    assert.deepEqual(await card.locator(".rewrite-changes li").allTextContents(), ["The example changed from a table of figures to one case in words.", "The numbers were taken out."]);
    await told.getByRole("button", { name: "much less specific" }).click();
    assert.equal(await card.locator(".rewrite-changes").count(), 0, "and closes again");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-REANSWER: what you told the librarian, tapped, asks again", () => {
  test("\"You told the librarian\" opens the question; a new answer has the card written again from it, the old one kept", async () => {
    const p = await open("/c/rean0001");
    try {
      const sent: { answer: string; again?: boolean }[] = [];
      p.on("request", (r) => {
        if (r.method() === "POST" && r.url().endsWith("/cards/ra/answer")) sent.push(r.postDataJSON());
      });
      const card = p.locator(cardSel("ra"));
      await card.getByRole("button", { name: "You told the librarian: Using them in code" }).click();
      await card.getByText("What are you after?").waitFor();
      await card.getByRole("button", { name: "Keep my answer" }).click();
      await card.getByText("What are you after?").waitFor({ state: "detached" });
      await card.getByRole("button", { name: "You told the librarian: Using them in code" }).click();
      await card.locator(".ask-again").getByRole("button", { name: "Close" }).click();
      await card.getByText("What are you after?").waitFor({ state: "detached" });
      await card.getByRole("button", { name: "You told the librarian: Using them in code" }).click();
      await card.getByRole("button", { name: "The category theory" }).click();
      await until(async () => (sent.length === 1 ? true : undefined), 5000, "the new answer sent");
      assert.deepEqual(sent[0], { answer: "The category theory", again: true });
      const c = await until(async () => {
        const x = (await state("rean0001")).find((i) => i.id === "ra") as CardItem;
        return x.clarify?.answer === "The category theory" ? x : undefined;
      }, 5000, "the new answer kept");
      assert.equal(c.versions?.at(-1)?.asked, "Answered: Using them in code", "what it held before, in its history");
      assert.deepEqual(errorsOf(p), []);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-QUALITIES-WORKING: while a card is rewritten, its small bars stay and breathe", () => {
  test("the readings it had, animated, unavailable, titled Rewriting…", async () => {
    const p = await open("/c/qual0001");
    await p.route(/\/api\/canvases\/qual0001$/, async (r) => {
      const res = await r.fetch();
      const body = await res.json();
      for (const i of body.items) if (i.id === "ql") Object.assign(i, { stage: "writing", levels: undefined });
      await r.fulfill({ response: res, json: body });
    });
    await p.reload();
    const glyph = p.locator(cardSel("ql")).locator("button.quality-glyph");
    await glyph.waitFor();
    assert.ok(await glyph.isDisabled());
    assert.equal(await glyph.getAttribute("title"), "Rewriting…");
    assert.match(await glyph.locator("i").first().evaluate((e) => getComputedStyle(e).animationName), /quality-breathe/);
    await p.context().close();
  });
});

describe("F-QUALITIES-WAITING: a card not yet measured says so, rather than show Thinking alone", () => {
  test("four empty bars breathe above Thinking; the box says it's measuring, with Thinking under it", async () => {
    const p = await open("/c/qual0001");
    await p.route(/\/api\/canvases\/qual0001$/, async (r) => {
      const res = await r.fetch();
      const body = await res.json();
      for (const i of body.items) if (i.id === "ql") Object.assign(i, { measuring: true, levels: undefined, levelsWas: undefined });
      await r.fulfill({ response: res, json: body });
    });
    await p.reload();
    const card = p.locator(cardSel("ql"));
    const glyph = card.locator("button.quality-glyph");
    await glyph.waitFor();
    assert.equal(await glyph.locator(".quality-glyph-track").count(), 5, "four waiting, then Thinking");
    assert.ok(!(await glyph.isDisabled()), "the box still opens");
    assert.match(await glyph.locator(".quality-glyph-track i").first().evaluate((e) => getComputedStyle(e).animationName), /quality-breathe/);
    assert.equal(await glyph.locator(".thinking-track i").evaluate((e) => getComputedStyle(e).animationName), "none", "Thinking is known: it doesn't breathe");
    await glyph.click();
    const box = card.getByRole("dialog", { name: "Rewrite this card" });
    await box.getByText("Measuring how it reads…").waitFor();
    assert.equal(await box.locator(".thinking-meter").count(), 1, "and Thinking");
    await p.context().close();
  });
});

describe("F-CARD-HISTORY: a card's earlier versions", () => {
  test("listed newest first with what replaced each; Bring it back restores one", async () => {
    const p = await open("/c/hsty0001");
    const card = p.locator(cardSel("hy"));
    // One clock in the header for every change to it (the user, 2027-01-01: "a unified button in the header").
    const toggle = card.locator(".card-head").getByRole("button", { name: "Earlier versions", exact: true });
    await toggle.waitFor();
    assert.equal(await toggle.getAttribute("title"), "Earlier versions (1)");
    assert.equal(await card.locator(".card-body .card-history").count(), 0, "not in the body");
    await toggle.click();
    assert.match(await card.locator(".card-history-list li").first().innerText(), /before “less formal”/);
    if (process.env.SHOTS) await card.screenshot({ path: `${process.env.SHOTS}/history.png` });
    await card.getByRole("button", { name: "Bring it back" }).click();
    await card.getByText("The old gist, before the rewrite").waitFor({ timeout: 5000 });
    await until(async () => (await toggle.getAttribute("title")) === "Earlier versions (1)" || null, 5000, "what it held, kept in its place");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-EXPAND-CUT: an expansion cut off by a restart doesn't say it's still being written", () => {
  test("the brief answer stands, with In depth to ask for the whole card", async () => {
    const p = await open("/c/expd0001");
    const card = p.locator(cardSel("ex"));
    await card.getByRole("button", { name: "In depth" }).waitFor({ timeout: 5000 });
    assert.equal(await card.getByText("Writing it…").count(), 0);
    await p.context().close();
  });
});

describe("F-PATH-ARROW: a path's story arrow lands on its first line", () => {
  test("the arrow's tip is over the first line's opening words, not the gap before them", async (t) => {
    const p = await open("/c/askd0001");
    const card = p.locator(cardSel("ak1"));
    const first = card.locator('.sem-step[data-a="why-0"]');
    await first.waitFor();
    const arrow = (await card.locator("polygon.sem-story").first().boundingBox())!;
    const line = (await first.boundingBox())!;
    const tip = arrow.x + arrow.width / 2;
    t.diagnostic(`tip ${tip}, line starts ${line.x}`);
    assert.ok(tip >= line.x + 2 && tip <= line.x + 24, `over the opening words: tip at ${tip}, the line from ${line.x}`);
    await p.context().close();
  });
});

describe("F-PANEL-NOT-BY-BORDER: close in, a card's border doesn't open the panel", () => {
  test("a click on its border or title leaves the panel shut; its panel button opens it", async () => {
    const p = await open("/c/askd0001");
    const card = p.locator(cardSel("ak1"));
    await card.locator(".sem-title").waitFor();
    const b = (await card.boundingBox())!;
    await p.mouse.click(b.x + 3, b.y + b.height / 2);
    await card.locator(".sem-title").click();
    await p.waitForTimeout(500);
    assert.equal(await p.locator(".max-page").count(), 0, "the panel stays shut");
    await card.locator(".max-btn").click();
    await p.locator(".max-page").waitFor();
    await p.context().close();
  });
});

describe("F-DOCS: the docs, from the foot of the page", () => {
  test("Docs at the foot opens the spec, the axioms and the videos; the header no longer carries the spec", async () => {
    const p = await open("/");
    await p.locator(".home-foot").getByRole("link", { name: "Docs" }).click();
    await p.waitForURL(/\/docs$/);
    assert.equal(await p.locator('.home-links a[href="/docs/spec.html"]').count(), 0, "not in the header");
    assert.equal(await p.locator('.docs-list a[href="/docs/spec.html"]').count(), 1);
    assert.equal(await p.locator('.docs-list a[href="/docs/axioms"]').count(), 1);
    assert.equal(await p.locator('.docs-videos video[src="/explainer.mp4"]').count(), 1, "the explainer");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-ASK-MARKDOWN: a reply reads as Markdown", () => {
  test("emphasis, bold, code, lists and links drawn, not shown as marks; math typeset; an underscore inside a word left alone", async () => {
    const p = await open("/c/mdch0001");
    const reply = p.locator(`${cardSel("md1")} .chat-text.md`);
    await reply.waitFor();
    assert.equal(await reply.locator("em").first().textContent(), "before");
    assert.equal(await reply.locator("strong").first().textContent(), "a few");
    assert.equal(await reply.locator("code").first().textContent(), "docs/DESIGN.md");
    assert.deepEqual(await reply.locator("ul > li").allTextContents(), ["a checker for climbing", "the register of each phrase"]);
    assert.deepEqual(await reply.locator("ol > li").allTextContents(), ["first", "then"]);
    assert.equal(await reply.locator(".katex").count(), 1, "the formula typeset");
    assert.equal(await reply.locator('a[href="https://github.com/day50-dev/saseo"]').textContent(), "the repo");
    const text = (await reply.textContent())!;
    assert.ok(!/\*before\*|\*\*|`/.test(text), `no marks left showing: ${text}`);
    assert.match(text, /d_k stays as typed/);
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-EMPHASIS: what matters for this reader, drawn", () => {
  test("highlighted where its words are, the words drawn as ever, and why when pointed at", async () => {
    const p = await open("/c/emph0001");
    const mark = p.locator(`${cardSel("em1")} mark.emph`);
    await mark.waitFor();
    assert.equal(await mark.count(), 1);
    assert.equal((await mark.textContent())?.trim(), "People needed");
    assert.match((await mark.getAttribute("title"))!, /bargained for/);
    assert.match((await p.locator(`${cardSel("em1")}`).textContent())!, /People needed Consideration/, "the words unchanged");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("Math in a card's title", () => {
  test("A title with LaTeX in it draws the formula, not its source", async () => {
    const p = await open("/c/mtit0001");
    const title = p.locator(`${cardSel("mt1")} .sem-title`);
    await title.waitFor();
    assert.equal(await title.locator(".katex").count(), 1, "the formula drawn");
    assert.doesNotMatch((await title.innerText())!, /\\\(|\\sqrt/, "no LaTeX showing");
    assert.match((await title.innerText())!, /scaling factor/);
  });
});

describe("F-CANVAS-LINK: another canvas, put on this one", () => {
  test("Add, Another canvas: pick one, and a card stands for it, with what's on it and the way there", async () => {
    const p = await open("/c/link0003");
    await p.locator(cardSel("h1")).waitFor();
    await p.locator(".add-menu .tb-menu-toggle").click();
    // Every item in Add alike, Photo (a label, for the file picker) too.
    const looks = await p.locator(".tb-menu-list .tb-item").evaluateAll((els) =>
      els.map((e) => [getComputedStyle(e).fontSize, getComputedStyle(e).paddingLeft, Math.round(e.querySelector("svg")!.getBoundingClientRect().x)].join(" ")),
    );
    assert.equal(new Set(looks).size, 1, looks.join(" / "));
    await p.locator(".canvas-add-btn").click();
    const pick = p.locator(".canvas-pick-list button", { hasText: "Zeta things" });
    await pick.waitFor();
    // A long name wraps: nothing scrolls sideways.
    assert.ok(await p.locator(".canvas-picker").evaluate((el) => [el, ...el.querySelectorAll("*")].every((e) => e.scrollWidth <= e.clientWidth + 1)), "no sideways scroll");
    assert.equal(await p.locator(".canvas-pick-list button", { hasText: "Connect here" }).count(), 0, "not this one");
    await pick.click();
    await p.locator(".canvas-picker").waitFor({ state: "detached" });
    const card = p.locator(".card-item", { has: p.locator(".canvas-link") });
    await card.waitFor();
    assert.match((await card.locator(".canvas-link").textContent())!, /2 cards.*Riemann zeta function.*Euler product/s);
    assert.equal(await card.locator(".canvas-link-open").getAttribute("href"), "/c/link0004");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-INK: drawing by hand", () => {
  test("a tap offers Draw or Pan; drawing on a card stays with it, and five seconds idle goes back to panning", async () => {
    const ctx = await browser.newContext({ viewport: { width: 900, height: 900 }, hasTouch: true });
    const p = await ctx.newPage();
    await p.goto(`${s.url}/c/ink00001`);
    const card = p.locator(cardSel("k1"));
    await card.waitFor();
    const cdp = await ctx.newCDPSession(p);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", x: number, y: number) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
    const tap = async (x: number, y: number) => {
      await touch("touchStart", x, y);
      await touch("touchEnd", x, y);
    };
    const b = (await card.boundingBox())!;
    const empty = { x: 700, y: 700 };
    // Pan just goes away, and a drag pans as before.
    await tap(empty.x, empty.y);
    await p.locator(".tap-ask").waitFor();
    await p.locator(".tap-pan").tap();
    await p.locator(".tap-ask").waitFor({ state: "detached" });
    // Draw: a stroke that starts on the card.
    await tap(empty.x, empty.y);
    await p.locator(".tap-draw").tap();
    await p.locator(".ink-hud").waitFor();
    const from = { x: b.x + 40, y: b.y + 60 };
    await touch("touchStart", from.x, from.y);
    for (let i = 1; i <= 10; i++) await touch("touchMove", from.x + i * 12, from.y + (i % 2) * 15);
    await touch("touchEnd", from.x + 120, from.y);
    assert.ok(Math.abs((await card.boundingBox())!.x - b.x) < 1, "drawing doesn't pan");
    await p.locator(".ink-draft").waitFor();
    // Left alone, it goes back to panning and keeps the drawing.
    await p.locator(".ink-hud").waitFor({ state: "detached", timeout: 8000 });
    const ink = p.locator(".ink-item[data-ink-id]");
    await ink.waitFor();
    const kept = (await state("ink00001")).find((i) => i.kind === "ink") as InkItem;
    assert.equal(kept.on?.id, "k1", "drawn on the card");
    assert.equal(kept.strokes.length, 1);
    // The card moves; the drawing goes with it.
    const i0 = (await ink.boundingBox())!;
    await s.api("POST", "/api/canvases/ink00001/move", { moves: [{ id: "k1", x: 200, y: 100 }] });
    await p.reload();
    await ink.waitFor();
    const i1 = (await ink.boundingBox())!;
    const c1 = (await card.boundingBox())!;
    assert.ok(Math.abs(i1.x - c1.x - (i0.x - b.x)) < 2 && Math.abs(i1.y - c1.y - (i0.y - b.y)) < 2, "same place on the card");
    // A drag on empty canvas pans again.
    await touch("touchStart", empty.x, empty.y);
    for (let i = 1; i <= 8; i++) await touch("touchMove", empty.x - i * 10, empty.y);
    await touch("touchEnd", empty.x - 80, empty.y);
    await p.waitForTimeout(200);
    assert.ok(Math.abs((await card.boundingBox())!.x - (c1.x - 80)) < 3, "panned");
    assert.equal((await state("ink00001")).filter((i) => i.kind === "ink").length, 1, "nothing more drawn");
    await ctx.close();
  });
});

describe("F-SOURCE-SPOT: zoomed out, where on its source a card came from", () => {
  test("each card's line starts at a patch over the words it was asked from; close up, the plain line", async () => {
    const p = await open("/c/spot0001", 1200, 900);
    await p.evaluate(() => localStorage.setItem("librarian.view.spot0001", JSON.stringify({ x: 300, y: 300, scale: 0.5 })));
    await p.reload();
    const spot = (id: string) => p.locator(`.source-spot[data-spot="${id}"]`);
    await spot("s2").waitFor({ state: "attached" });
    await spot("s3").waitFor({ state: "attached" });
    // Each patch sits over its words on the source card.
    for (const [id, words] of [["s2", "Zeta is used"], ["s3", "People needed"]] as const) {
      const box = (await spot(id).boundingBox())!;
      const w = await p.evaluate((words) => {
        const el = [...document.querySelectorAll(`[data-card-id="s1"] *`)].find((e) => e.childElementCount === 0 && e.textContent?.includes(words))!;
        const r = el.getBoundingClientRect();
        return { y: r.top + r.height / 2 };
      }, words);
      assert.ok(w.y >= box.y - 1 && w.y <= box.y + box.height + 1, `${id}: patch on its words`);
    }
    // The one asked lower on the card starts lower.
    assert.ok((await spot("s2").boundingBox())!.y > (await spot("s3").boundingBox())!.y);
    assert.equal(await p.locator(".connector.from-spot").count(), 2);
    // Arrows at its thirds point from the source to the card it led to.
    const arrows = await p.locator('.source-arrow[data-arrow="s2"]').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().x));
    assert.equal(arrows.length, 2);
    assert.ok(arrows[0] < arrows[1], "toward the card it led to");
    // Drawn with the line, on its layer: where a card covers the line, it covers the arrows too.
    assert.ok(await p.evaluate(() => document.querySelector('.source-arrow[data-arrow="s2"]')!.closest("svg") === document.querySelector('.connector.from-spot[data-card="s2"]')!.closest("svg")), "arrows on the line's layer");
    // Close up, the words show where: no patches.
    await p.evaluate(() => localStorage.setItem("librarian.view.spot0001", JSON.stringify({ x: 0, y: 0, scale: 1 })));
    await p.reload();
    await p.locator(cardSel("s1")).waitFor();
    await p.waitForTimeout(300);
    assert.equal(await p.locator(".source-spot").count(), 0);
    if (process.env.SHOT) {
      await p.evaluate(() => localStorage.setItem("librarian.view.spot0001", JSON.stringify({ x: 300, y: 300, scale: 0.5 })));
      await p.reload();
      await spot("s2").waitFor({ state: "attached" });
      await p.waitForTimeout(300);
      await p.screenshot({ path: process.env.SHOT });
    }
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-MAP-SHAPES: Map it spells a PDF in the shape letters", () => {
  test("notes part by part, then what carries it; the spelling is drawn with the letters, math as math; what has no shape yet is said", async () => {
    llm.on(/taking notes on one part/, { notes: [{ name: "What a crease pattern decides", says: "what it says", quote: "", para: 0 }], relations: [] });
    llm.on(/Which one or two of these letters carry this piece/, { carry: [{ letter: "fork", over: ["by hand", "by axioms"], why: "two ways to one shape" }], main: [{ name: "Crease patterns decide shapes", says: "Any flat shape has one" }] });
    llm.on(
      /You'll spell a piece of writing in a small visual language/,
      `<map><glance>One question forks into two ways that meet at the theorem.</glance>
      <narrative purpose="Two ways to fold any flat shape">
        <box id="n1" name="What a crease pattern decides">the shape, for any flat \\(n\\)-gon</box>
        <box id="n2" name="Fold by hand">crease by crease</box>
        <box id="n3" name="Place folds by axioms">the Huzita axioms</box>
        <box id="n4" name="Any flat shape folds">so a pattern exists</box>
        <box id="n5" name="A crane">from one square</box>
        <fork from="n1" to="n2 n3"></fork><y from="n2 n3" to="n4"></y><aside of="n4" by="n5"></aside><return from="n4" to="n1"></return>
      </narrative>
      <narrative purpose="Where the axioms come from">
        <box id="a" name="Huzita">listed six</box><box id="b" name="Hatori">added a seventh</box>
        <story from="a" to="b"></story><return from="b" to="a">${"and the seventh, once it was listed, sent people back to check the first six all over again, ".repeat(3)}</return>
      </narrative></map>`,
    );
    const p = await open("/c/omap0001", 1600, 1000);
    // Map it is an icon button in the PDF's own bar, the only one: no taking the page out; the bar's icons are a font.
    const mapBtn = p.locator(".doc-map");
    assert.equal(await mapBtn.getAttribute("aria-label"), "Map it");
    assert.equal(await p.locator(".doc-take").count(), 0);
    assert.equal(await mapBtn.locator("i.bi").evaluate((i) => getComputedStyle(i, "::before").fontFamily.includes("bootstrap-icons")), true);
    await mapBtn.click();
    const map = p.locator(".outline-item.chunk-map").first();
    await map.locator(".sp-node").nth(3).waitFor({ timeout: 20000 });
    assert.equal(await map.locator(".sp-node").count(), 4, "four boxes; the crane is said beside its theorem");
    assert.match((await map.locator(".sp-line").textContent())!, /A crane/);
    // A map has a card's controls, the same row: fold, bookmark, link, copy and color.
    for (const c of [".fold-btn", ".bookmark-btn", ".link-btn", ".copy-btn", ".swatch-btn"]) assert.equal(await map.locator(`.ol-head ${c}`).count(), 1, `the map has ${c}`);
    await map.locator(".ol-head .fold-btn").click();
    for (let k = 0; k < 50 && (await map.locator(".sp-node").count()); k++) await p.waitForTimeout(100);
    assert.equal(await map.locator(".sp-node").count(), 0, "folded: only its head shows");
    await map.locator(".ol-head .fold-btn").click();
    await map.locator(".sp-node").first().waitFor();
    await map.locator(".ol-head .bookmark-btn").click();
    await p.locator(".bookmarks > button", { hasText: "Bookmarks · 1" }).waitFor();
    // An aside is no hanging label: it has a box's circle and +, and its arrow is dotted, leaving clear of the circle.
    assert.equal(await map.locator('.sp-line[data-line="n5"] .sp-port').count(), 1);
    assert.equal(await map.locator('.sp-line[data-line="n5"] .grow-btn').count(), 1);
    // Not left hanging over the lines: it has the map's ground.
    assert.notEqual(await map.locator('.sp-line[data-line="n5"]').evaluate((e) => getComputedStyle(e).backgroundColor), "rgba(0, 0, 0, 0)", "an aside has a background");
    assert.ok((await map.locator(".sp-strokes path.sp-rung").count()) >= 1, "the aside's arrow is dotted");
    {
      const n4 = (await map.locator('.sp-node[data-node="n4"]').boundingBox())!;
      const port = (await map.locator('.sp-node[data-node="n4"] .sp-port').boundingBox())!;
      const leaves = await map.locator(".sp-strokes path.sp-rung").first().evaluate((el) => {
        const g = el as SVGPathElement;
        const pt = g.getPointAtLength(0);
        const m = g.getScreenCTM()!;
        return { x: pt.x * m.a + m.e, y: pt.y * m.d + m.f };
      });
      assert.ok(Math.abs(leaves.x - (n4.x + n4.width)) < 3, "out of its thing's right edge");
      assert.ok(leaves.y > port.y + port.height + 4, `below the circle: ${leaves.y} vs ${port.y + port.height}`);
    }
    // The two ways sit side by side, under the question, over where they meet.
    const box = async (id: string) => (await map.locator(`.sp-node[data-node="${id}"]`).boundingBox())!;
    const [q, a, b, t] = [await box("n1"), await box("n2"), await box("n3"), await box("n4")];
    assert.ok(Math.abs(a.y - b.y) < 2 && a.y > q.y && t.y > a.y, "question, two ways side by side, then where they meet");
    assert.ok((await map.locator(".sp-strokes path").count()) >= 5, "the fork and the Y drawn");
    // Math drawn as math; the loop back, which has no shape yet, is said in words.
    // A box from the notes has a bookmark to where it's said; it goes to the PDF.
    const at = map.locator('.sp-node[data-node="n1"] .sp-at');
    assert.match((await at.textContent()) ?? "", /^\[\d+\]$/, "just the page, in brackets");
    assert.equal(await map.locator('.sp-node[data-node="n1"] .sp-name .sp-at').count(), 1, "on the name's line, not a row of its own");
    // Never on a line by itself: it stays with the name's last word (one line together).
    const end = (await map.locator('.sp-node[data-node="n1"] .sp-name-end').boundingBox())!;
    assert.ok(end.height < 30, `the last word and its page on one line: ${end.height}`);
    if (process.env.MAPAT_SHOT) await map.locator('.sp-node[data-node="n1"]').screenshot({ path: process.env.MAPAT_SHOT });
    assert.equal(await map.locator('.sp-node[data-node="n2"] .sp-at').count(), 0, "no bookmark where none was found");
    assert.equal(await map.locator('.sp-node[data-node="n1"] .katex').count(), 1);
    assert.match((await map.locator(".sp-notdrawn").textContent())!, /comes back round/);
    assert.match((await map.locator(".sp-glance").textContent())!, /forks into two ways/);
    const outline = (await state("omap0001")).find((i) => i.kind === "outline")!;
    assert.deepEqual((outline as { spelled?: { carry: string[] } }).spelled?.carry, ["fork"]);
    // Each narrative is its own card, headed by its purpose: the second beside the first.
    assert.match((await map.locator(".sp-purpose").textContent())!, /Two ways to fold any flat shape/);
    const facet = (await state("omap0001")).find((i) => i.kind === "outline" && (i as { facetOf?: string }).facetOf === outline.id) as { x: number; spelled: { purpose: string } } | undefined;
    assert.equal(facet?.spelled.purpose, "Where the axioms come from");
    assert.ok(facet!.x > (outline as { x: number }).x, "beside the first");
    await p.locator(".sp-purpose", { hasText: "Where the axioms come from" }).waitFor();
    // What one Map it made is one category: its cards in a row, named by their purposes, reached from the PDF by one bus.
    const second = (await state("omap0001")).find((i) => i.kind === "outline" && (i as { facetOf?: string }).facetOf === outline.id) as { id: string; title: string; x: number; y: number };
    assert.equal(second.title, "Where the axioms come from");
    const first = outline as { x: number; y: number };
    assert.equal(second.y, first.y, "in a row");
    assert.equal(await p.locator("path[data-bus]").count(), 1, "one bus, not a line each");
    assert.equal(await p.locator(`path[data-bus-to="${outline.id}"]`).count(), 1);
    assert.equal(await p.locator(`path[data-bus-to="${second.id}"]`).count(), 1);
    // Into the middle of each map as it's drawn.
    for (const id of [outline.id, second.id]) {
      const card = (await p.locator(`[data-outline-id="${id}"]`).boundingBox())!;
      const end = await p.locator(`path[data-bus-to="${id}"]`).evaluate((el) => {
        const g = el as SVGPathElement;
        const pt = g.getPointAtLength(0);
        const m = g.getScreenCTM()!;
        return pt.x * m.a + m.e;
      });
      assert.ok(Math.abs(end - (card.x + card.width / 2)) < 3, `into the middle of ${id}: ${end} vs ${card.x + card.width / 2}`);
    }
    assert.equal(await p.locator("path.outline-line:not([data-reading])").count(), 0, "no dashed line from the PDF to any of them");
    // A narrow drawing makes a narrow map: a long line of words (what's not drawn) wraps, and doesn't widen it.
    {
      const el = p.locator(`[data-outline-id="${second.id}"]`);
      await el.locator(".sp-notdrawn").waitFor();
      const [map, drawing] = [(await el.boundingBox())!, (await el.locator(".sp-drawing").boundingBox())!];
      assert.ok(map.width <= Math.max(420, drawing.width + 40), `as wide as its drawing: ${map.width} for ${drawing.width}`);
    }
    // Its size as drawn is kept on it, so zoomed out its footprint is the size it is open.
    {
      const el = p.locator(`[data-outline-id="${outline.id}"]`);
      const drawn = await el.evaluate((e) => ({ w: (e as HTMLElement).offsetWidth, h: (e as HTMLElement).offsetHeight }));
      const kept = await until(async () => {
        const o = (await state("omap0001")).find((i) => i.id === outline.id) as { w: number; h?: number };
        return o.h && Math.abs(o.h - drawn.h) <= 4 && Math.abs(o.w - drawn.w) <= 4 ? o : undefined;
      }, 8000, "its drawn size kept");
      assert.ok(kept);
    }
    await p.locator(".doc-map.on").waitFor();
    assert.equal(await p.locator(".doc-map").getAttribute("aria-label"), "Its map");
    // Its page bookmark goes to the page in the PDF (last: the view goes there, and the maps leave it).
    await at.click();
    await p.locator(".doc-item.selected").waitFor({ timeout: 5000 });
    assert.deepEqual(errorsOf(p), []);
    if (process.env.BUS_SHOT) {
      await p.mouse.move(800, 300);
      await p.keyboard.down("Control");
      for (let k = 0; k < 6; k++) await p.mouse.wheel(0, 300);
      await p.keyboard.up("Control");
      await p.waitForTimeout(600);
      await p.screenshot({ path: process.env.BUS_SHOT });
    }
    await p.context().close();
  });
});

describe("F-MAP-SPINE: a paper's main result, the ways to it, opened a result at a time, in shapes", () => {
  test("a fork from the main result into a column per way; a way opens onto what it's built from; the rest apart", async () => {
    const p = await open("/c/spne0001", 1600, 1000);
    const map = p.locator('[data-outline-id="smap"]');
    await map.locator(".pm-fork").waitFor();
    assert.equal(await map.locator(".pm-fork > .pm-chunk .cm-title").textContent(), "Theorem 1");
    assert.equal(await map.locator(".pm-fork .pm-forkline path").count(), 2, "a fork reaching each way");
    assert.deepEqual(await map.locator(".pm-way > .grown-branch-head").allTextContents(), ["homological proof", "direct proof"]);
    assert.deepEqual(await map.locator(".pm-way > .pm-node > .pm-chunk .cm-title").allTextContents(), ["Theorem 14", "Theorem 22"]);
    assert.equal(await map.locator(".pm-word, .pm-line").count(), 0, "no line says what it means");
    // What a way is built from starts folded; opened, one part comes in on a story arrow, from above.
    assert.equal(await map.locator('[data-chunk="Lemma 3"]').count(), 0);
    await map.locator('[data-chunk="Theorem 14"] .pm-open', { hasText: "Built from 1" }).click();
    const t14 = map.locator('[data-node="Theorem 14"]');
    await t14.locator(":scope > .grown-story").waitFor();
    assert.ok((await map.locator('[data-chunk="Lemma 3"]').boundingBox())!.y < (await map.locator('[data-chunk="Theorem 14"]').boundingBox())!.y);
    assert.match((await map.locator('[data-chunk="Lemma 3"] .cm-from').textContent())!, /proved 2 ways/);
    // A card the machine placed where the map is drawn moves down past it, and again as the map grows.
    const clear = async () => {
      const m = (await map.boundingBox())!;
      assert.ok(m.width > 900, `wide enough to show it (${Math.round(m.width)})`);
      const c = (await p.locator(cardSel("under")).boundingBox())!;
      return c.y >= m.y + m.height;
    };
    await until(clear, 5000, "the card moved down past the opened map");
    await map.locator('[data-chunk="Theorem 14"] .pm-open', { hasText: "Fold" }).click();
    await until(async () => (await map.locator('[data-chunk="Lemma 3"]').count()) === 0, 3000, "folded again");
    // The prose around it, and what the paper doesn't tie to the main result, as facts under their tags.
    assert.deepEqual(await map.locator(".facet-why .grown-fact .cm-title").allTextContents(), ["Statement of AI use"]);
    assert.match((await map.locator(".pm-off > summary").textContent())!, /Also in the paper: 1/);
    if (process.env.SHOT) {
      await map.locator('[data-chunk="Theorem 14"] .pm-open').click();
      await p.evaluate(() => localStorage.setItem("librarian.view.spne0001", JSON.stringify({ x: -380, y: 0, scale: 0.7 })));
      await p.reload();
      await p.locator(".pm-fork").waitFor();
      await p.waitForTimeout(500);
      await p.screenshot({ path: process.env.SHOT });
    }
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-PAPER-LINKS: a paper's [n] and Fig. n in its reading go to the reference and the figure", () => {
  test("[2] to its arXiv page, [1] to a search for it, Fig. 1 to the PDF's page; never inside math", async () => {
    const p = await open("/c/plnk0001", 1400, 900);
    try {
      const card = p.locator(cardSel("pl"));
      await card.locator(".paper-ref").first().waitFor({ timeout: 8000 });
      const refs = await card.locator(".paper-ref").evaluateAll((as) => as.map((a) => [a.textContent, (a as HTMLAnchorElement).href, (a as HTMLAnchorElement).title]));
      assert.equal(refs.length, 2, JSON.stringify(refs));
      assert.deepEqual(refs[0].slice(0, 2), ["2", "https://arxiv.org/abs/2510.01234"]);
      assert.match(refs[0][2]!, /AnyUp/, "the entry on hover");
      assert.match(refs[1][1]!, /^https:\/\/scholar\.google\.com\/scholar\?q=/);
      // Clicked, it says what 2 is first, with the way to it.
      await card.locator(".paper-ref").first().click();
      const pop = p.getByRole("dialog", { name: "Reference 2" });
      await pop.waitFor();
      // Its title first, in bold; its author and where and when under it.
      assert.equal(await pop.locator(".ref-title").textContent(), "AnyUp");
      assert.match((await pop.locator(".ref-meta").textContent())!, /^B\. Author · arXiv:2510\.01234, 2025\./);
      const look = await pop.evaluate((d) => {
        const t = d.querySelector(".ref-title")!, m = d.querySelector(".ref-meta")!;
        return { weight: Number(getComputedStyle(t).fontWeight), below: m.getBoundingClientRect().top >= t.getBoundingClientRect().bottom - 1 };
      });
      assert.ok(look.weight >= 600 && look.below, `the title bold, the rest on a line under it: ${JSON.stringify(look)}`);
      assert.equal(await pop.getByRole("link", { name: /Open it/ }).getAttribute("href"), "https://arxiv.org/abs/2510.01234");
      assert.equal(await pop.getByRole("button", { name: "+ Add" }).count(), 1);
      // A long "Found:" line is cut short inside the popup, not run out past it.
      const spill = await pop.evaluate((d) => {
        const f = document.createElement("span");
        f.className = "muted ref-found";
        f.textContent = "Found: " + "A very long title of another copy of the paper ".repeat(6);
        d.querySelector(".ref-way")!.appendChild(f);
        const out = f.getBoundingClientRect().right - d.getBoundingClientRect().right;
        f.remove();
        return out;
      });
      assert.ok(spill <= 0, `the Found line stays in the popup: ${spill}px past it`);
      await pop.getByRole("button", { name: "Close" }).click();
      const fig = card.locator(".paper-fig");
      assert.equal(await fig.count(), 1);
      assert.equal(await fig.textContent(), "Fig. 1");
      assert.equal(await fig.getAttribute("href"), "https://arxiv.org/pdf/2512.01234#page=2");
      assert.ok((await card.textContent())!.includes("it's an interval"));
      assert.deepEqual(errorsOf(p), []);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-GRIP-LINK: an image's bar is its grip, words and all; the icon opens where it's from", () => {
  test("a PDF: the icon links to the document; dragging its title moves it", async () => {
    const p = await open("/c/omap0001", 1200, 900);
    try {
      const grip = p.locator('.image-grip[data-image-id="mdoc"]');
      await grip.waitFor({ timeout: 8000 });
      assert.equal(await grip.locator(".grip-link").getAttribute("href"), "https://example.org/folding.pdf");
      assert.equal(await grip.locator("a").count(), 1, "the title isn't a link");
      const name = (await grip.locator(".image-name").boundingBox())!;
      const was = ((await s.api("GET", "/api/canvases/omap0001")).body.items as ImageItem[]).find((i) => i.id === "mdoc")!;
      await p.mouse.move(name.x + 20, name.y + name.height / 2);
      await p.mouse.down();
      await p.mouse.move(name.x + 120, name.y + name.height / 2 + 60, { steps: 8 });
      await p.mouse.up();
      const now = await until(async () => {
        const i = ((await s.api("GET", "/api/canvases/omap0001")).body.items as ImageItem[]).find((x) => x.id === "mdoc")!;
        return i.x !== was.x ? i : undefined;
      }, 5000, "moved");
      assert.ok(now.x > was.x && now.y > was.y);
      // Put back, for the tests after.
      await s.api("POST", "/api/canvases/omap0001/move", { moves: [{ id: "mdoc", x: was.x, y: was.y }] });
    } finally {
      await p.context().close();
    }
  });
});

describe("F-COLLAPSE-MINI: a collapsed card is an icon of what it folds", () => {
  test("collapsed, it shows the card and the cards below it at an eighth of their size, with its controls; expanded, they're back", async () => {
    const p = await open("/c/mini0001", 1400, 900);
    const shots = process.env.MINI_SHOTS;
    try {
      const card = p.locator(cardSel("mi1"));
      await card.waitFor({ timeout: 8000 });
      const child = p.locator(cardSel("mi2"));
      await child.waitFor({ timeout: 8000 });
      const span = await p.evaluate(() => {
        const els = ["mi1", "mi2", "mi3"].map((id) => document.querySelector<HTMLElement>(`[data-card-id="${id}"]`)!);
        const x0 = Math.min(...els.map((e) => e.offsetLeft));
        const x1 = Math.max(...els.map((e) => e.offsetLeft + e.offsetWidth));
        const y0 = Math.min(...els.map((e) => e.offsetTop));
        const y1 = Math.max(...els.map((e) => e.offsetTop + e.offsetHeight));
        return { w: x1 - x0, h: y1 - y0 };
      });
      await card.locator(":scope > .card-head .fold-btn").click();
      const mini = card.locator(".mini-frame .mini");
      await mini.waitFor({ timeout: 3000 });
      await until(async () => (await mini.locator(".card-item").count()) === 3, 3000, "the card and both below it, drawn small");
      assert.equal(((await mini.textContent()) ?? "").trim(), "", "boxes, no words");
      const size = await mini.evaluate((e) => ({ w: (e as HTMLElement).offsetWidth, h: (e as HTMLElement).offsetHeight }));
      assert.ok(Math.abs(size.w - span.w / 8) <= 2 && Math.abs(size.h - span.h / 8) <= 2, `an eighth of the span: ${JSON.stringify({ size, span })}`);
      // Zoomed out, once its picture is taken, what it folds isn't on the page at all: that's what lets
      // dozens of cards be on screen. The picture stays.
      await until(async () => (await p.locator(cardSel("mi2")).count()) === 0, 5000, "the folded cards left the page");
      assert.equal(await p.locator(".mini-source").count(), 0);
      assert.equal(await mini.locator(".card-item").count(), 3);
      assert.equal(await p.locator(cardSel("mi1")).count(), 1);
      // It keeps the collapsed card's controls.
      assert.equal(await card.locator(":scope > .card-head .fold-btn").getAttribute("aria-expanded"), "false");
      assert.ok(await card.locator(":scope > .card-head .action-remove").isVisible());
      const title = await card.locator(":scope > .card-head h3").evaluate((e) => (e as HTMLElement).offsetHeight);
      assert.ok(title <= 26, `the title is one row (${title}px)`);
      // Too narrow for its tools in a row: they drop down from one button, as in a phone's panel. Expand stays beside
      // it, and the × on the same row; nothing spills out past its edge.
      const fit = await card.evaluate((c) => {
        const r = c.getBoundingClientRect();
        const head = c.querySelector(":scope > .card-head")!;
        const bs = [...head.querySelectorAll(".head-menu-btn, .head-menu > *, .action-remove")].map((b) => b.getBoundingClientRect()).filter((b) => b.width > 0);
        return { out: bs.filter((b) => b.right > r.right + 1 || b.left < r.left - 1).length, rows: new Set(bs.map((b) => Math.round(b.top / 10))).size, n: bs.length };
      });
      assert.deepEqual(fit, { out: 0, rows: 1, n: 3 }, "the tools button, Expand and the ×, on one row inside it");
      await card.locator(":scope > .card-head .head-menu-btn").click();
      const menu = card.locator(":scope > .card-head .head-menu.open");
      await menu.waitFor({ timeout: 3000 });
      for (const name of ["Bookmark", "Link to it", "Copy text", "Color", "Redo"]) assert.ok(await menu.getByText(name, { exact: true }).isVisible(), `${name} in the menu`);
      assert.equal(await menu.locator(".quality-glyph").isVisible(), false, "no bars in the menu: Redo opens the same box");
      await card.locator(":scope > .card-head .head-menu-btn").click();
      // At this size it's boxes only: nothing inside the cards is on the page.
      assert.equal(await mini.locator(".card-item *").count(), 0);
      assert.equal(await mini.locator('.card-item[data-tint="green"]').count(), 1, "a box keeps its card's tint");
      // Pointed at, a box is named where the collapsed card's title is; left, the title comes back.
      const head = card.locator(":scope > .card-head h3");
      await mini.locator('[data-label="Use"]').hover();
      await until(async () => (await head.textContent()) === "Use", 3000, "the box pointed at is named in the title");
      await p.mouse.move(5, 5);
      await until(async () => /Riemann/.test((await head.textContent()) ?? ""), 3000, "the title back");
      assert.equal(await mini.locator(".connector").count() > 0, true);
      if (shots) await p.screenshot({ path: `${shots}/mini.png` });
      // Zoomed in past 100%, what's in the cards is shown: drawn live again, out of sight, words and all.
      const zoomed = await open("/c/mini0001", 1400, 900, { view: { x: 0, y: 0, scale: 2 } });
      try {
        const big = zoomed.locator(`${cardSel("mi1")} .mini`);
        await big.waitFor({ timeout: 8000 });
        // The folded cards themselves, scaled into the rectangle, to work in: not a copy.
        const inner = zoomed.locator(cardSel("mi2"));
        await until(async () => (await inner.count()) === 1 && (await inner.isVisible()), 5000, "the folded card shown in the rectangle");
        await until(async () => {
          const [f, i] = await Promise.all([big.boundingBox(), inner.boundingBox()]);
          return !!f && !!i && i.x >= f.x - 2 && i.y >= f.y - 2 && i.x + i.width <= f.x + f.width + 2 && i.y + i.height <= f.y + f.height + 2;
        }, 5000, "inside the rectangle");
        if (shots) await zoomed.screenshot({ path: `${shots}/mini-zoomed.png` });
        // It's the real card: what's under the pointer is it.
        const hit = await inner.evaluate((e) => {
          const r = e.getBoundingClientRect();
          return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest("[data-card-id]")?.getAttribute("data-card-id");
        });
        assert.equal(hit, "mi2");
      } finally {
        await zoomed.context().close();
      }
      await card.locator(":scope > .card-head .fold-btn").click();
      await child.waitFor({ state: "visible", timeout: 3000 });
      assert.equal(await card.locator(".mini").count(), 0);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-COLLAPSE-MINI: a collapsed PDF page is an icon too", () => {
  test("collapsed, the page, its box and its card are drawn small under its bar; expanded, they're back", async () => {
    const p = await open("/c/mimg0001", 1400, 900, { view: { x: 40, y: 40, scale: 1 } });
    try {
      const grip = p.locator('.image-grip[data-image-id="mip"]');
      await grip.waitFor({ timeout: 8000 });
      await p.locator(cardSel("mic")).waitFor({ timeout: 8000 });
      await p.waitForTimeout(800); // the page drawn
      await grip.locator(".fold-btn").click();
      const mini = p.locator(".image-mini .mini");
      await mini.waitFor({ timeout: 3000 });
      await until(async () => (await mini.locator(".card-item").count()) === 1 && (await mini.locator(".region").count()) === 1, 5000, "the box and its card, small");
      const size = await mini.evaluate((e) => ({ w: (e as HTMLElement).offsetWidth, h: (e as HTMLElement).offsetHeight }));
      assert.ok(size.w > 80 && size.w < 160 && size.h > 50 && size.h < 120, `an eighth of the page and its card: ${JSON.stringify(size)}`);
      // The page itself is in it, as a picture (a canvas copies blank).
      assert.equal(await mini.locator("canvas").count(), 0);
      // Like a collapsed card: a rectangle at the canvas's scale, the bar inside it, the miniature under the bar.
      const frame = (await p.locator(".image-folded").boundingBox())!;
      const bar = (await grip.boundingBox())!;
      const pic = (await mini.boundingBox())!;
      assert.ok(bar.x >= frame.x && bar.x + bar.width <= frame.x + frame.width + 1 && bar.y >= frame.y, "the bar is inside the rectangle");
      assert.ok(pic.y >= bar.y + bar.height - 2 && pic.y + pic.height <= frame.y + frame.height + 1, "the miniature is under the bar, inside");
      if (process.env.MINI_SHOTS) await p.screenshot({ path: `${process.env.MINI_SHOTS}/page-mini.png` });
      // Zoomed out, once its picture is taken, the folded card leaves the page.
      await until(async () => (await p.locator(cardSel("mic")).count()) === 0, 5000, "the folded card left the page");
      await grip.locator(".fold-btn").click();
      await p.locator(cardSel("mic")).waitFor({ state: "visible", timeout: 3000 });
      assert.equal(await p.locator(".image-mini").count(), 0);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-PDF-PAGE-FAR: zoomed out, a page taken out is its picture alone", () => {
  test("below 100% no pdf.js page is drawn, the picture shows; at 100% the page is drawn with its words", async () => {
    for (const [scale, live] of [[0.5, false], [1, true]] as const) {
      const p = await open("/c/omap0001", 1200, 900, { view: { x: 40, y: -800 * scale, scale } });
      try {
        await p.locator('img.source-image[data-image-id="mpg2"]').waitFor({ state: "attached", timeout: 8000 });
        const page = p.locator('.pdf-page[data-image-id="mpg2"]');
        await page.waitFor({ state: "attached", timeout: 8000 });
        if (live) await until(async () => (await page.locator("canvas").count()) > 0, 8000, "drawn by pdf.js");
        else {
          await p.waitForTimeout(1500);
          assert.equal(await page.locator("canvas").count(), 0);
          assert.equal(await page.locator(".textLayer").count(), 0);
          assert.ok(await p.locator('img.source-image[data-image-id="mpg2"]').isVisible());
        }
      } finally {
        await p.context().close();
      }
    }
  });
});

describe("F-PAGE-BACK: a page taken out says where it's from, briefly when zoomed out", () => {
  test("at 100% it reads ↩ p.2; zoomed out, the page icon alone; either takes the PDF back to the page", async () => {
    for (const [scale, words] of [[1, true], [0.5, false]] as const) {
      const p = await open("/c/omap0001", 1200, 900, { view: { x: 40, y: 40, scale } });
      try {
        const back = p.locator('.image-grip[data-image-id="mpg2"] .resume-btn');
        await back.waitFor({ timeout: 8000 });
        assert.equal(await back.getAttribute("aria-label"), "Back to the PDF, open at page 2");
        if (words) assert.match((await back.textContent())!, /↩ p\.2/);
        else {
          assert.equal((await back.textContent())!.trim(), "");
          assert.equal(await back.locator("i.bi-file-earmark-break").count(), 1);
        }
      } finally {
        await p.context().close();
      }
    }
  });
});

describe("F-READER-LINK: on a phone, a link in the reader does what it does on the card", () => {
  test("a tap on the copy's link is the card's own link's click (the canvas's handling, say the PDF on the canvas), not its bare address; the reader closes", async () => {
    const p = await open("/c/diag0001", 390, 844, { touch: true });
    try {
      const card = p.locator(cardSel("eig"));
      await card.waitFor({ timeout: 8000 });
      // Its first passage, whatever an earlier test marked in it.
      const line = card.locator(".card-explanation > *").first();
      // The card's link, with the canvas's kind of handling: it keeps the page where it is.
      await line.evaluate((el) => {
        const a = document.createElement("a");
        a.href = "https://example.com/elsewhere.pdf";
        a.textContent = "Figure 4";
        a.addEventListener("click", (e) => { e.preventDefault(); (window as unknown as { handled: number }).handled = ((window as unknown as { handled: number }).handled ?? 0) + 1; });
        el.append(" (", a, ")");
      });
      await line.tap();
      const reader = p.getByRole("dialog", { name: "Reading" });
      await reader.waitFor({ timeout: 3000 });
      await p.waitForTimeout(600);
      await reader.locator(".reader-body a", { hasText: "Figure 4" }).tap();
      await reader.waitFor({ state: "detached", timeout: 3000 });
      assert.equal(await p.evaluate(() => (window as unknown as { handled?: number }).handled), 1, "the card's own link handled it");
      assert.match(p.url(), /\/c\/diag0001/, "not off to the bare address");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-READER: on a phone, a tap on text opens it to read at a comfortable size", () => {
  test("far out, where the words aren't drawn, a tap on a card or the canvas opens nothing to read", async () => {
    const p = await open("/c/diag0001", 390, 844, { touch: true, view: { x: 40, y: 80, scale: 0.1 } });
    try {
      const card = p.locator(cardSel("eig"));
      await card.waitFor({ timeout: 8000 });
      const b = (await card.boundingBox())!;
      await p.touchscreen.tap(b.x + b.width / 2, b.y + b.height * 0.8);
      await p.touchscreen.tap(380, 700);
      await p.waitForTimeout(600);
      assert.equal(await p.getByRole("dialog", { name: "Reading" }).count(), 0, "no reading box far out");
    } finally {
      await p.context().close();
    }
  });

  test("the passage tapped, laid out to the screen; the canvas stays as it was; closing puts it away", async () => {
    const p = await open("/c/diag0001", 390, 844, { touch: true });
    try {
      const card = p.locator(cardSel("eig"));
      await card.waitFor({ timeout: 8000 });
      const view = await p.locator(".stage").evaluate((el) => el.innerHTML.length);
      const line = card.getByText("A detail about Eigenvectors").first();
      await line.tap();
      const reader = p.getByRole("dialog", { name: "Reading" });
      await reader.waitFor({ timeout: 3000 });
      assert.match((await reader.textContent())!, /A detail about Eigenvectors/);
      const box = (await reader.boundingBox())!;
      assert.ok(box.width <= 390 && box.x >= 0, "within the screen's width");
      const size = await reader.getByText("A detail about Eigenvectors").first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      assert.ok(size >= 17, `a comfortable size: ${size}px`);
      if (process.env.READER_SHOT) await p.screenshot({ path: process.env.READER_SHOT });
      await reader.getByRole("button", { name: "Close" }).tap();
      await reader.waitFor({ state: "detached", timeout: 3000 });
      assert.ok(Math.abs((await p.locator(".stage").evaluate((el) => el.innerHTML.length)) - view) < 50, "the canvas as it was");
      // Words selected in the reader are offered Explain; it makes the card on the canvas as usual.
      await line.tap();
      await reader.waitFor({ timeout: 3000 });
      await reader.locator(".reader-body").getByText("A detail about Eigenvectors").first().evaluate((el) => {
        const t = el.firstChild!;
        const r = document.createRange();
        r.setStart(t, 2);
        r.setEnd(t, 8);
        window.getSelection()!.removeAllRanges();
        window.getSelection()!.addRange(r);
      });
      const explain = reader.getByRole("button", { name: /^Explain “detail”/ });
      await explain.waitFor({ timeout: 3000 });
      const before = (await s.api("GET", "/api/canvases/diag0001")).body.items.length;
      await explain.tap();
      await reader.waitFor({ state: "detached", timeout: 3000 });
      const made = await until(async () => {
        const items = (await s.api("GET", "/api/canvases/diag0001")).body.items as CardItem[];
        return items.length > before ? items.find((i) => i.kind === "card" && i.selection === "detail") : undefined;
      }, 8000, "a card for the words");
      assert.ok(made);
      // A button is a button, not a tap to read.
      await card.locator("button").first().tap();
      await p.waitForTimeout(300);
      assert.equal(await reader.count(), 0);
      assert.deepEqual(errorsOf(p), []);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-READER-PATH-LABEL: in the reader, a path's heading lines up with a block of facts' heading, off its line", () => {
  test("both headings at the same edge, left of the side line", async () => {
    const p = await open("/c/cnot0001", 390, 844, { touch: true });
    try {
      const got = await p.evaluate(() => {
        const d = document.createElement("div");
        d.className = "reader-body";
        d.style.cssText = "position:fixed;left:20px;top:0;width:340px";
        d.innerHTML = '<div class="grown grown-shape-facts"><div class="grown-facts"><div class="grown-label">Facts</div><div class="sem-kids"><div class="sem-step">One</div></div></div></div>' +
          '<div class="grown grown-shape-then"><div class="grown-path"><div class="grown-label">Then</div><div class="grown-path-step">Two</div></div></div>';
        document.body.append(d);
        const line = d.querySelector(".grown-path")!.getBoundingClientRect().left;
        const out = { facts: d.querySelector(".grown-shape-facts .grown-label")!.getBoundingClientRect().left, then: d.querySelector(".grown-shape-then .grown-label")!.getBoundingClientRect().left, line };
        d.remove();
        return out;
      });
      assert.ok(Math.abs(got.then - got.facts) <= 1, `same edge: ${JSON.stringify(got)}`);
      assert.ok(got.then < got.line, "left of the line");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-READER-FOUND-LABEL: in the reader, Found by the librarian is a small label, as Taught in is", () => {
  test("its heading is 11px there, not the reader's 20px headings", async () => {
    const p = await open("/c/cnot0001", 390, 844, { touch: true });
    try {
      const size = await p.evaluate(() => {
        const d = document.createElement("div");
        d.className = "reader-body";
        d.innerHTML = '<section class="found"><h4>Found by the librarian</h4></section>';
        document.body.append(d);
        const px = parseFloat(getComputedStyle(d.querySelector("h4")!).fontSize);
        d.remove();
        return px;
      });
      assert.equal(size, 11);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-READER-PAGE: on a phone, a page's card read in the reader: its terms open their menu, and up is never empty", () => {
  test("a tapped term shows its menu; up shows what the passage is part of, in words", async () => {
    const p = await open("/c/pgrd0001", 390, 844, { touch: true, view: { x: 10, y: 60, scale: 0.54 } });
    try {
      const card = p.locator(cardSel("pg1"));
      await card.waitFor({ timeout: 8000 });
      await p.waitForTimeout(1500);
      await card.locator(".sem-standin").first().waitFor({ timeout: 8000 });
      const line = card.locator(".sem-standin").first().locator("xpath=ancestor::*[self::p or self::li or contains(@class,'sem-')][1]");
      const box = (await line.boundingBox())!;
      await p.touchscreen.tap(box.x + 6, box.y + box.height / 2);
      const reader = p.getByRole("dialog", { name: "Reading" });
      const term = reader.locator(".reader-body .sem-standin").first();
      await term.waitFor({ timeout: 3000 });
      await p.waitForTimeout(600);
      await term.tap();
      await reader.locator(".descend-wrap").waitFor({ timeout: 3000 });
      await p.keyboard.press("Escape");
      if (!(await reader.count())) {
        await p.touchscreen.tap(box.x + 6, box.y + box.height / 2);
        await reader.waitFor({ timeout: 3000 });
      }
      const up = reader.getByRole("button", { name: "What it's part of" });
      for (let i = 0; i < 6 && !(await up.isDisabled()); i++) {
        await up.tap();
        await p.waitForTimeout(300);
        const words = (await reader.locator(".reader-body").innerText()).trim();
        const shown = await reader.locator(".reader-body").evaluate((b) => b.getBoundingClientRect().height);
        assert.ok(words.length > 0 && shown > 40, `up ${i + 1} shows words: ${JSON.stringify(words.slice(0, 80))}, ${shown}px`);
      }
      // A tap among the card's own buttons at its top, where there are no words, opens no empty reader.
      await reader.getByRole("button", { name: "Close" }).tap();
      await reader.waitFor({ state: "detached", timeout: 3000 });
      const spot = await card.evaluate((c) => {
        // The row of the card's buttons, past them, where nothing is written.
        const row = c.querySelector<HTMLElement>(".card-tools")!.getBoundingClientRect();
        return { x: Math.min(row.right - 4, innerWidth - 8), y: row.top + row.height / 2 };
      });
      assert.ok(spot, "the card's head buttons");
      await p.touchscreen.tap(spot!.x, spot!.y);
      await p.waitForTimeout(800);
      assert.equal(await reader.count(), 0, "no reader for a tap with no words under it");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-READER-TOP: on a phone, the reader's buttons stay at its top as its words scroll", () => {
  test("scrolled to the bottom, × and the arrows are still at the top", async () => {
    const p = await open("/c/cnot0001", 390, 844, { touch: true, view: { x: -880, y: 100, scale: 1 } });
    try {
      await p.locator('[data-note-id="bps1"] .note-info').tap();
      const reader = p.getByRole("dialog", { name: "Reading" });
      await reader.locator(".reader-body").waitFor({ timeout: 3000 });
      // Long enough to scroll, whatever the note says.
      await reader.locator(".reader-body").evaluate((b) => b.append(...Array.from({ length: 40 }, () => Object.assign(document.createElement("p"), { textContent: "More words to scroll past." }))));
      const top = (await reader.boundingBox())!.y;
      await reader.evaluate((r) => (r.scrollTop = r.scrollHeight));
      assert.ok((await reader.evaluate((r) => r.scrollTop)) > 300, "scrolled down");
      const x = (await reader.locator(".reader-close").boundingBox())!;
      assert.ok(Math.abs(x.y - top) < 20, `× at the top: ${x.y} vs ${top}`);
      const up = (await reader.getByRole("button", { name: "What it's part of" }).boundingBox())!;
      assert.ok(Math.abs(up.y - top) < 20, "the arrows at the top");
      await reader.locator(".reader-close").tap();
      await reader.waitFor({ state: "detached", timeout: 3000 });
    } finally {
      await p.context().close();
    }
  });
});

describe("F-READER-NOTE: on a phone, a tap anywhere on a note reads its words, never just who left it and when", () => {
  test("a tap on its byline opens the note's words", async () => {
    const p = await open("/c/cnot0001", 390, 844, { touch: true, view: { x: -880, y: 100, scale: 1 } });
    try {
      const meta = p.locator('[data-note-id="bps1"] .note-info');
      await meta.waitFor({ timeout: 8000 });
      await meta.tap();
      const body = p.getByRole("dialog", { name: "Reading" }).locator(".reader-body");
      await body.waitFor({ timeout: 3000 });
      assert.match(await body.innerText(), /Sommerfield bound/, "the note's words");
      assert.doesNotMatch(await body.innerText(), /^You\b/, "not its byline");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-READER-FAR: zoomed out on a phone, a title opens the panel and words open the reader, never both", () => {
  test("at 50%, a tap on a card's title opens the panel only; on its words, the reader only", async () => {
    const p = await open("/c/rfar0001", 390, 844, { touch: true });
    try {
      const card = p.locator(cardSel("eig"));
      await card.waitFor({ timeout: 8000 });
      await p.locator(".zoom-drop > button").click();
      // From where the canvas starts, whatever an earlier visit left it at.
      await p.getByRole("dialog", { name: "Zoom" }).getByRole("button", { name: "Reset" }).click();
      await p.getByRole("dialog", { name: "Zoom" }).getByRole("slider", { name: "Zoom" }).fill(String(Math.log(0.5)));
      await p.mouse.click(5, 300);
      await card.getByText("A detail about Eigenvectors").first().waitFor({ timeout: 5000 });
      await p.getByRole("dialog", { name: "Zoom" }).waitFor({ state: "detached" });
      await p.waitForTimeout(400);
      // A tap on its words opens them to read, and not the panel too.
      await card.getByText("A detail about Eigenvectors").first().tap();
      const reader = p.getByRole("dialog", { name: "Reading" });
      await reader.waitFor({ timeout: 3000 });
      await p.waitForTimeout(400);
      assert.equal(await p.locator(".max-page").count(), 0, "no panel under it");
      // Its × is the panel's: the same square close.
      const [rc, cls] = await p.locator(".reader-close").evaluate((b) => [getComputedStyle(b).borderRadius, b.className]);
      assert.ok(rc === "6px" && /close-btn/.test(cls), `the one close: ${rc} ${cls}`);
      await p.locator(".reader-close").tap();
      await reader.waitFor({ state: "detached" });
      await p.waitForTimeout(600);
      // A tap on its title opens it in the panel, and not the reader too.
      await card.locator(".card-head").first().tap();
      await p.locator(".max-page").waitFor({ timeout: 3000 });
      await p.waitForTimeout(500);
      assert.equal(await p.locator(".reader").count(), 0, "no reader over it");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-HEAD-TAP: close in on a phone, a tap on a card's or a map's head opens it in the panel", () => {
  test("at 100%, a tap beside its head buttons opens the panel", async () => {
    const p = await open("/c/rfar0001", 390, 844, { touch: true });
    try {
      const card = p.locator(cardSel("eig"));
      await card.waitFor({ timeout: 8000 });
      await p.locator(".zoom-drop > button").click();
      await p.getByRole("dialog", { name: "Zoom" }).getByRole("button", { name: "Reset" }).click();
      await p.mouse.click(5, 300);
      await p.getByRole("dialog", { name: "Zoom" }).waitFor({ state: "detached" });
      await p.waitForTimeout(400);
      const head = (await card.locator(".card-head").first().boundingBox())!;
      const tools = (await card.locator(".card-tools").first().boundingBox())!;
      const last = await card.locator(".card-tools button").evaluateAll((bs) => Math.max(...bs.map((b) => b.getBoundingClientRect().right)));
      const x = last + 30;
      assert.ok(x < Math.min(head.x + head.width, 390) - 40, `an empty spot beside the buttons: ${x}`);
      await p.touchscreen.tap(x, tools.y + tools.height / 2);
      await p.locator(".max-page").waitFor({ timeout: 3000 });
    } finally {
      await p.context().close();
    }
  });
  test("a tap on a map's title opens the map in the panel, not its title alone in the reader", async () => {
    const p = await open("/c/tmap0001", 390, 844, { touch: true, view: { x: 10, y: 120, scale: 1 } });
    try {
      const title = p.locator('.outline-item[data-outline-id="tm1"] .ol-head .ol-title');
      await title.waitFor({ timeout: 8000 });
      const b = (await title.boundingBox())!;
      await p.touchscreen.tap(b.x + Math.min(b.width, 200) / 2, b.y + b.height / 2);
      await p.locator(".max-page").waitFor({ timeout: 3000 });
      assert.equal(await p.getByRole("dialog", { name: "Reading" }).count(), 0, "not read alone");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-READER-OL-OPEN: on a phone, a paper's closed section opened in the reader shows what's in it", () => {
  test("tapped, the section opens on the card too, and its contents fill in the reader", async () => {
    const p = await open("/c/outl0001", 390, 844, { touch: true, view: { x: 10, y: 60, scale: 0.6 } });
    try {
      const card = p.locator(cardSel("op"));
      await card.locator(".ol-sec").first().waitFor({ timeout: 8000 });
      // Read words in the first section (open on the card), then up to the paper's whole outline.
      const words = card.locator(".ol > .ol-sec[open] > .ol-body").first();
      const wb = (await words.boundingBox())!;
      await p.touchscreen.tap(wb.x + 20, wb.y + 12);
      const reader = p.getByRole("dialog", { name: "Reading" });
      await reader.waitFor({ timeout: 3000 });
      const up = reader.getByRole("button", { name: "What it's part of" });
      for (let i = 0; i < 6 && (await reader.locator(".reader-body .ol > .ol-sec:not([open])").count()) === 0 && !(await up.isDisabled()); i++) await up.tap();
      const closed = reader.locator(".reader-body .ol > .ol-sec:not([open])").first();
      await closed.waitFor({ timeout: 3000 });
      const name = (await closed.locator("summary .ol-title").innerText()).trim();
      await p.waitForTimeout(600);
      await closed.locator("summary").tap();
      // Found again by its name: the copy is made again as the card's section fills in.
      const opened = reader.locator(".reader-body .ol > .ol-sec[open]").filter({ has: p.locator("summary .ol-title", { hasText: name }) });
      await until(async () => ((await opened.locator(".ol-body").innerText().catch(() => "")).trim().length > 0 ? true : undefined), 5000, `"${name}" shows what's in it`);
      assert.equal(await card.locator(".ol > .ol-sec[open]").filter({ has: p.locator("summary .ol-title", { hasText: name }) }).count(), 1, "open on the card too");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-PANEL-OL-WRAP: on a phone, a paper's long section names wrap in the panel", () => {
  test("the panel doesn't scroll sideways", async () => {
    const p = await open("/c/outl0001", 390, 844, { touch: true });
    try {
      const card = p.locator(cardSel("op"));
      await card.waitFor({ timeout: 8000 });
      await p.locator(".zoom-drop > button").click();
      await p.getByRole("dialog", { name: "Zoom" }).getByRole("button", { name: "Reset" }).click();
      await p.getByRole("dialog", { name: "Zoom" }).getByRole("slider", { name: "Zoom" }).fill(String(Math.log(0.5)));
      await p.mouse.click(5, 300);
      await p.getByRole("dialog", { name: "Zoom" }).waitFor({ state: "detached" });
      await p.waitForTimeout(400);
      await card.locator(".max-btn").first().tap();
      const body = p.locator(".max-page .card-body");
      await body.locator(".ol-sec .ol-title").first().waitFor({ timeout: 5000 });
      const [sw, cw] = await body.evaluate((b) => {
        const t = b.querySelector(".ol-sec .ol-title")!;
        t.append(" Harness Engine: Evolving Execution Strategies for Efficient Task Completion");
        return [b.scrollWidth, b.clientWidth];
      });
      assert.ok(sw <= cw + 1, `no sideways scroll: ${sw} wide in ${cw}`);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-READER-LINES: on a phone, a shape's lines are each set apart", () => {
  test("flattened for the phone, the lines of a block don't run together", async () => {
    const p = await open("/c/rdfc0001", 390, 844, { touch: true });
    try {
      const card = p.locator(cardSel("rf1"));
      await card.waitFor({ timeout: 8000 });
      await card.getByText("Video world models offer a route to playable games.").tap();
      const reader = p.getByRole("dialog", { name: "Reading" });
      await reader.waitFor({ timeout: 3000 });
      const lines = reader.locator(".grown-fact");
      assert.ok((await lines.count()) >= 2, "the block's lines are in the reader");
      const [a, b] = [(await lines.nth(0).boundingBox())!, (await lines.nth(1).boundingBox())!];
      const gap = b.y - (a.y + a.height);
      assert.ok(gap >= 8, `set apart: ${Math.round(gap)}px between them`);
      // Each line's arrow is drawn into it, its words clear of the line down the side.
      const inset = await lines.nth(0).evaluate((f) => {
        const col = f.parentElement!.getBoundingClientRect().left;
        const words = f.querySelector(".grown-piece")!.getBoundingClientRect().left;
        return [words - col, f.querySelector(".grown-fact-arrow")!.getBoundingClientRect().width];
      });
      assert.ok(inset[0] >= 18 && inset[1] >= 12, `words ${Math.round(inset[0])}px clear, arrow ${inset[1]}px`);
      // A numbered step's numeral sits above its words: the next one starts well clear of the last one's words.
      const stepGap = await reader.evaluate((r) => {
        const body = r.querySelector(".reader-body")!;
        const box = document.createElement("div");
        box.className = "grown-steps";
        box.innerHTML = '<div class="grown-step"><span class="grown-numeral">1</span><span>One</span></div><div class="grown-step"><span class="grown-numeral">2</span><span>Two</span></div>';
        body.append(box);
        const [a, b] = [...box.children].map((c) => c.getBoundingClientRect());
        return b.top - a.bottom;
      });
      assert.ok(stepGap >= 20, `steps set apart: ${Math.round(stepGap)}px`);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-READER-EDGE: on a phone, what's read starts at the reader's edge", () => {
  test("a block of parts isn't indented as it is on its card", async () => {
    const p = await open("/c/blks0001", 390, 844, { touch: true });
    try {
      const card = p.locator(cardSel("pb"));
      await card.waitFor({ timeout: 8000 });
      await card.getByText("part a").first().tap();
      const reader = p.getByRole("dialog", { name: "Reading" });
      await reader.waitFor({ timeout: 3000 });
      const [edge, part] = await reader.evaluate((r) => {
        const body = r.querySelector(".reader-body")!.getBoundingClientRect().left;
        const el = r.querySelector(".grown-parts-row") ?? r.querySelector(".grown-part");
        return [body, el!.getBoundingClientRect().left];
      });
      assert.ok(part - edge < 4, `the parts at the edge: ${Math.round(part - edge)}px in`);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-READER-TOGETHER: on a phone, what the parts make together keeps clear of the line down the side", () => {
  test("its words start past the line, an arrow into them like the lines around it", async () => {
    const p = await open("/c/togr0001", 390, 844, { touch: true, view: { x: 10, y: 60, scale: 0.9 } });
    try {
      const card = p.locator(cardSel("tg1"));
      await card.locator(".sem-together").waitFor({ timeout: 8000 });
      await card.locator(".sem-together").tap();
      const reader = p.getByRole("dialog", { name: "Reading" });
      await reader.waitFor({ timeout: 3000 });
      const r = await reader.evaluate((el) => {
        const t = el.querySelector(".reader-body .sem-together") as HTMLElement | null;
        if (!t) return null;
        const kids = t.parentElement!.getBoundingClientRect().left;
        const range = document.createRange();
        range.selectNodeContents(t);
        return { gap: range.getClientRects()[0].left - kids, arrow: getComputedStyle(t, "::after").content !== "none", kids: t.parentElement!.className };
      });
      assert.ok(r, "the sentence is in what's read");
      assert.ok(r!.gap >= 18, `clear of the line: ${JSON.stringify(r)}`);
      assert.ok(r!.arrow, "an arrow into it");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-READER-PATH: on a phone, a path is a compact line, not a staircase", () => {
  test("its steps at one indent down one line, close under the heading", async () => {
    const p = await open("/c/rdpa0001", 390, 844, { touch: true });
    try {
      const card = p.locator(cardSel("rp1"));
      await card.waitFor({ timeout: 8000 });
      await card.getByText("Such a world must create new regions before the user reaches them.").tap();
      const reader = p.getByRole("dialog", { name: "Reading" });
      await reader.waitFor({ timeout: 3000 });
      if (process.env.READER_SHOT) await reader.screenshot({ path: process.env.READER_SHOT });
      const steps = reader.locator(".sem-step");
      assert.equal(await steps.count(), 3);
      const xs = await Promise.all([0, 1, 2].map(async (i) => Math.round((await steps.nth(i).boundingBox())!.x)));
      assert.ok(Math.max(...xs) - Math.min(...xs) <= 1, `one indent, not a staircase: ${xs}`);
      const head = (await reader.locator(".sem-cat").first().boundingBox())!;
      const first = (await steps.nth(0).boundingBox())!;
      assert.ok(first.y - (head.y + head.height) <= 24, `close under the heading: ${Math.round(first.y - (head.y + head.height))}px`);
      assert.equal(await reader.locator(".sem-kids").first().evaluate((e) => getComputedStyle(e).borderLeftWidth), "2px", "the line down the side");
      // Each arrow at the middle of its line's first line, not its baseline.
      const off = await steps.nth(0).evaluate((el) => {
        const lh = parseFloat(getComputedStyle(el).lineHeight);
        const a = getComputedStyle(el, "::before");
        return { mid: parseFloat(a.top) + parseFloat(a.height) / 2, half: lh / 2 };
      });
      assert.ok(Math.abs(off.mid - off.half) <= 1.5, `the arrow at the first line's middle: ${off.mid.toFixed(1)} vs ${off.half.toFixed(1)}`);
      const title = (await reader.locator(".sem-title").boundingBox())!;
      assert.ok(Math.abs(head.x - title.x) <= 1, `sections start at the title's edge: ${Math.round(head.x)} vs ${Math.round(title.x)}`);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-READER-GROW: on a phone, a tap on a line is its +", () => {
  test("tapped in the reader, a line opens the +'s row under it; a shape picked grows on the card, from that line", async () => {
    const p = await open("/c/rdpa0001", 390, 844, { touch: true });
    try {
      const card = p.locator(cardSel("rp1"));
      await card.waitFor({ timeout: 8000 });
      await card.getByText("Such a world must create new regions before the user reaches them.").tap();
      const reader = p.getByRole("dialog", { name: "Reading" });
      await reader.waitFor({ timeout: 3000 });
      await p.waitForTimeout(600);
      assert.equal(await reader.locator(".grow-row").count(), 0, "not opened by the tap that opened the reader");
      const line = reader.locator('.sem-step[data-a="why-1"]');
      await line.tap();
      const row = line.locator(".grow-row");
      await row.waitFor({ timeout: 3000 });
      assert.ok(await row.locator("textarea.grow-say").isVisible(), "the box for their own question");
      if (process.env.READER_SHOT) await reader.screenshot({ path: process.env.READER_SHOT });
      // Opened by mistake: Cancel closes just the row, the reader stays.
      await row.getByRole("button", { name: "Cancel" }).tap();
      await row.waitFor({ state: "detached", timeout: 3000 });
      assert.ok(await reader.isVisible(), "the reader still open");
      await line.tap();
      await row.waitFor({ timeout: 3000 });
      // A heading has no + of its own: a tap there opens nothing.
      await reader.locator(".sem-cat").first().tap();
      await row.locator("button", { hasText: "Why?" }).tap();
      await until(async () => {
        const c = ((await s.api("GET", "/api/canvases/rdpa0001")).body as CanvasState).items.find((i): i is CardItem => i.id === "rp1")!;
        return c.ext?.find((e) => e.at === "why-1" && e.said === "Why?") ?? null;
      }, 8000, "grown on the card from that line");
      assert.equal(await reader.locator(".grow-row").count(), 0, "the row goes once used");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-READER-NAV: on a phone, the reader goes to the section before or after", () => {
  test("its arrows step through the card's sections in order, greyed at either end", async () => {
    const p = await open("/c/rdnv0001", 390, 844, { touch: true });
    try {
      const card = p.locator(cardSel("rn1"));
      await card.waitFor({ timeout: 8000 });
      await card.getByText(/^Why 1:/).tap();
      const reader = p.getByRole("dialog", { name: "Reading" });
      await reader.waitFor({ timeout: 3000 });
      const shows = async () => (await reader.locator(".reader-body").innerText()).replace(/\s+/g, " ");
      const prev = reader.getByRole("button", { name: "Previous section" });
      const next = reader.getByRole("button", { name: "Next section" });
      assert.match(await shows(), /Why it exists/);
      assert.doesNotMatch(await shows(), /What it is/, "one section, not the card");
      assert.equal(await prev.isDisabled(), true, "nothing before the first");
      await next.tap();
      await until(async () => (/What it is/.test(await shows()) ? true : null), 3000, "the next section");
      await next.tap();
      await until(async () => (/How it's used here/.test(await shows()) ? true : null), 3000, "the one after");
      assert.equal(await next.isDisabled(), true, "nothing after the last");
      await prev.tap();
      await until(async () => (/What it is/.test(await shows()) ? true : null), 3000, "back one");
      // Up to what it's part of: the sections together, then no further than the card.
      const up = reader.getByRole("button", { name: "What it's part of" });
      for (let i = 0; i < 6 && !(await up.isDisabled()); i++) await up.tap();
      assert.match(await shows(), /Why it exists.*What it is.*How it's used here/, "the whole of it");
      assert.equal(await up.isDisabled(), true, "nothing above the card");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-READER-PICTURE: on a phone, a tap on a picture in a card opens it as a tap on text does", () => {
  test("the figure, with its caption, at the screen's width", async () => {
    const p = await open("/c/diag0001", 390, 844, { touch: true });
    try {
      const card = p.locator(cardSel("eig"));
      await card.waitFor({ timeout: 8000 });
      // A figure as a page's sections show one: a picture and its caption, in the card.
      await card.evaluate((el) => {
        const f = document.createElement("figure");
        f.className = "look-figure page-figure";
        f.innerHTML = `<img alt="Same task, different outcomes" width="300" height="150" src="data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="150"><rect width="300" height="150" fill="teal"/></svg>')}"><figcaption>Same task, different outcomes</figcaption>`;
        (el.querySelector(".card-explanation") ?? el).appendChild(f);
      });
      await card.locator("figure img").tap();
      const reader = p.getByRole("dialog", { name: "Reading" });
      await reader.waitFor({ timeout: 3000 });
      assert.equal(await reader.locator(".reader-body img").count(), 1, "the picture");
      assert.match((await reader.textContent())!, /Same task, different outcomes/);
      assert.doesNotMatch((await reader.textContent())!, /A detail about Eigenvectors/, "the figure alone, not the text around it");
      const w = (await reader.locator(".reader-body img").boundingBox())!.width;
      assert.ok(w > 300, `at the screen's width: ${w}px`);
      assert.deepEqual(errorsOf(p), []);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-TOUCH-MAP: on a phone, a finger dragged on a map pans the canvas, as on a card", () => {
  test("a drag on one of its boxes moves the view, not the map", async () => {
    const p = await open("/c/tmap0002", 390, 844, { touch: true });
    try {
      const node = p.locator('.sp-node[data-node="n2"]');
      await node.waitFor({ timeout: 8000 });
      const b = (await node.boundingBox())!;
      const cdp = await p.context().newCDPSession(p);
      const touch = (type: "touchStart" | "touchMove" | "touchEnd", x: number, y: number) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
      const x = b.x + b.width / 2, y = b.y + b.height / 2;
      await touch("touchStart", x, y);
      for (let i = 1; i <= 8; i++) await touch("touchMove", x, y - i * 15);
      await touch("touchEnd", x, y - 120);
      await p.waitForTimeout(300);
      const a = (await node.boundingBox())!;
      assert.ok(Math.abs(a.y - (b.y - 120)) < 4, `the canvas panned: ${b.y} to ${a.y}`);
      const map = (await state("tmap0002")).find((i) => i.kind === "outline")!;
      assert.ok(map, "the map");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-READER-MAP: Explain from the phone's reader works on a map's box too", () => {
  test("a box opened in the reader, words selected, Explain makes the card from the map", async () => {
    const p = await open("/c/tmap0002", 390, 844, { touch: true });
    try {
      const says = p.locator('.sp-node[data-node="n2"] .sp-says');
      await says.waitFor({ timeout: 8000 });
      const words = await says.evaluate((el) => {
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let t = walk.nextNode(); t; t = walk.nextNode()) {
          const w = (t.textContent ?? "").match(/[A-Za-z]{4,}/)?.[0];
          if (w) return w;
        }
        return "";
      });
      await says.tap();
      const reader = p.getByRole("dialog", { name: "Reading" });
      await reader.waitFor({ timeout: 3000 });
      await reader.locator('.reader-body .sp-node[data-node="n2"] .sp-says').evaluate((el, w) => {
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let t = walk.nextNode()!;
        while (t && !(t.textContent ?? "").includes(w)) t = walk.nextNode()!;
        const at = (t.textContent ?? "").indexOf(w);
        const r = document.createRange();
        r.setStart(t, at);
        r.setEnd(t, at + w.length);
        window.getSelection()!.removeAllRanges();
        window.getSelection()!.addRange(r);
      }, words);
      const before = (await s.api("GET", "/api/canvases/tmap0002")).body.items.length;
      await reader.getByRole("button", { name: /^Explain/ }).tap();
      await reader.waitFor({ state: "detached", timeout: 3000 });
      const made = await until(async () => ((await s.api("GET", "/api/canvases/tmap0002")).body.items as CardItem[]).find((i) => i.kind === "card" && i.mapAt?.node === "n2"), 8000, "a card from the map's box");
      assert.ok(made && (await s.api("GET", "/api/canvases/tmap0002")).body.items.length > before);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-TOUCH-EXPLAIN: on a touch screen, words selected by a long press are offered Explain", () => {
  test("on a map's box and on a card, with no mouse-up: once the selection settles", async () => {
    const p = await open("/c/omap0001", 420, 860, { touch: true });
    try {
      // The card in this canvas: select words the way a long press does, with no mouse involved.
      const card = p.locator('.card-item[data-card-id="mcard"]');
      await card.waitFor({ timeout: 8000 });
      await card.locator(".sem-step, .sem-part, .sem-desc, p").first().evaluate((el) => {
        const r = document.createRange();
        const t = el.querySelector("*")?.firstChild ?? el.firstChild!;
        r.setStart(t, 0);
        r.setEnd(t, Math.min(6, (t.textContent ?? "").length));
        const s = window.getSelection()!;
        s.removeAllRanges();
        s.addRange(r);
      });
      // In a piece that can grow, the words open its menu, a card of their own among it.
      await card.locator(".descend, .descend-wrap .grow-menu").first().waitFor({ timeout: 3000 });
    } finally {
      await p.context().close();
    }
    const m = await open("/c/tmap0001", 420, 860, { touch: true });
    try {
      const says = m.locator('.sp-node[data-node="n2"] .sp-says');
      await says.waitFor({ timeout: 8000 });
      await says.evaluate((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        const s = window.getSelection()!;
        s.removeAllRanges();
        s.addRange(r);
      });
      const btn = m.locator(".sp-explain");
      await btn.waitFor({ timeout: 3000 });
      assert.match(await btn.innerText(), /Explain “Summing three baseline phases/);
    } finally {
      await m.context().close();
    }
  });
});

describe("F-REVISE: a finished map has a Redo that revises it", () => {
  test("the button is on its head; it opens a box with how hard it thinks, and Revise asks for a revision", async () => {
    const p = await open("/c/tmap0001", 1800, 1000);
    try {
      const btn = p.locator('[data-outline-id="tm1"] .map-revise-btn');
      await btn.waitFor({ timeout: 8000 });
      assert.match((await btn.getAttribute("title"))!, /^Revise this map/);
      let posted = false;
      p.on("request", (r) => r.url().endsWith("/outlines/tm1/revise") && (posted = true));
      await btn.click();
      const box = p.getByRole("dialog", { name: "Revise this map" });
      await box.waitFor({ timeout: 3000 });
      assert.ok(!posted, "nothing asked until Revise");
      assert.equal(await btn.locator("i").evaluate((i) => getComputedStyle(i).animationName), "none", "not spinning: nothing asked yet");
      // Beside Revise from the start: made before levels were recorded, it says so.
      assert.match((await p.locator('[data-outline-id="tm1"] .quality-glyph').getAttribute("aria-label"))!, /^Rewrite this · Thinking: not recorded \(made before it was\)/);
      assert.match(await box.locator(".thinking-meter").innerText(), /Thinking\s+Off/i);
      await box.getByRole("button", { name: "Think more" }).click();
      const asked = p.waitForRequest((r) => r.url().endsWith("/outlines/tm1/revise") && r.method() === "POST");
      await box.getByRole("button", { name: "Revise", exact: true }).click();
      assert.equal((await asked).postDataJSON().thinking, "low");
      // Beside Revise: how hard it thought for what it holds now.
      await p.locator('[data-outline-id="tm1"] .quality-glyph[aria-label^="Rewrite this · Thinking: Low"]').waitFor({ timeout: 5000 });
      assert.equal(await p.locator('[data-outline-id="tm1"] .quality-glyph .thinking-track i').evaluate((i) => i.style.width), "50%", "filled halfway: Low");
      // The glyph's one bar here (a map has no readings), centered on the Revise icon.
      const [icon, track] = [(await btn.locator("i").boundingBox())!, (await p.locator('[data-outline-id="tm1"] .quality-glyph .thinking-track').boundingBox())!];
      assert.ok(Math.abs(icon.y + icon.height / 2 - (track.y + track.height / 2)) <= 1, `centered: icon ${icon.y + icon.height / 2}, track ${track.y + track.height / 2}`);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-MAP-RELATE: a map is a card, with the card's circle", () => {
  test("its circle, dragged to a card, asks how the two are related; so does a box's, to another box", async () => {
    const p = await open("/c/tmap0001", 1800, 1000);
    try {
      const map = p.locator('[data-outline-id="tm1"]');
      await map.waitFor({ timeout: 8000 });
      // A card's look: a solid surface, not the canvas showing through.
      assert.notEqual(await map.evaluate((e) => getComputedStyle(e).backgroundColor), "rgba(0, 0, 0, 0)");
      // Its Ask box spans it, as a card's does, not stopping partway across.
      const m = (await map.boundingBox())!;
      const ask = (await map.locator(".sp-chat .chat-input").boundingBox())!;
      assert.ok(m.x + m.width - (ask.x + ask.width) < 60, `the Ask box reaches across the map (${Math.round(ask.width)} of ${Math.round(m.width)})`);
      await map.hover();
      const port = map.locator(":scope > .port");
      const a = (await port.boundingBox())!;
      const b = (await p.locator('.card-item[data-card-id="tmc"]').boundingBox())!;
      await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
      await p.mouse.down();
      await p.mouse.move(b.x + 60, b.y + 60, { steps: 8 });
      await p.mouse.up();
      // What to ask about them, from the menu where it was dropped.
      await p.locator(".relation-menu button").first().click();
      const rel = await until(async () => (await state("tmap0001")).find((i) => i.kind === "card" && (i as CardItem).relates) as CardItem | undefined, 8000, "the card asking how they relate");
      assert.deepEqual(rel.relates, ["tm1", "tmc"]);
      assert.match(rel.subject ?? "", /Closure phase/);
      // Each box in it has the circle too: box to box asks how those two relate.
      const n2 = map.locator('.sp-node[data-node="n2"]');
      await n2.hover();
      const a2 = (await n2.locator(".sp-port").boundingBox())!;
      // Placed as on a card: the circle near the top of the right edge, the + at the bottom.
      const nb = (await n2.boundingBox())!;
      const plus = (await n2.locator(".sp-grow").boundingBox())!;
      // Pointed at, the box shows its + (and its circle), as a card's piece does.
      await p.waitForTimeout(400);
      assert.equal(await n2.locator(".grow-btn").evaluate((e) => getComputedStyle(e).opacity), "1", "its + shows");
      assert.equal(await n2.locator(".sp-port").evaluate((e) => getComputedStyle(e).opacity), "1", "its circle shows");
      assert.ok(a2.y + a2.height / 2 < nb.y + nb.height / 2, "the circle in the top half");
      assert.ok(plus.y + plus.height / 2 > nb.y + nb.height / 2, "the + in the bottom half");
      const b3 = (await map.locator('.sp-node[data-node="n3"]').boundingBox())!;
      await p.mouse.move(a2.x + a2.width / 2, a2.y + a2.height / 2);
      await p.mouse.down();
      await p.mouse.move(b3.x + b3.width / 2, b3.y + b3.height / 2, { steps: 8 });
      await p.mouse.up();
      await p.locator(".relation-menu button").first().click();
      const boxes = await until(async () => (await state("tmap0001")).find((i) => i.kind === "card" && (i as CardItem).relates?.[0] === "tm1~n2") as CardItem | undefined, 8000, "the card asking how the two boxes relate");
      assert.deepEqual(boxes.relates, ["tm1~n2", "tm1~n3"]);
      // Placed off the map, not on it.
      {
        const card = p.locator(`[data-card-id="${boxes.id}"]`);
        await card.waitFor();
        const [cb, mb] = [(await card.boundingBox())!, (await map.boundingBox())!];
        const on = cb.x < mb.x + mb.width && mb.x < cb.x + cb.width && cb.y < mb.y + mb.height && mb.y < cb.y + cb.height;
        assert.ok(!on, `the card is off the map: ${JSON.stringify(cb)} vs ${JSON.stringify(mb)}`);
      }
      // Its lines run to the two boxes themselves.
      await until(async () => ((await p.locator(`path.relation[data-card="${boxes.id}"]`).count()) >= 2 ? true : undefined), 5000, "a line from each box");
      // Seen where it reaches the box: drawn over the map, not hidden under its card.
      const seen = await p.locator(`path.relation[data-card="${boxes.id}"]`).first().evaluate((el) => {
        const g = el as SVGPathElement;
        const m = g.getScreenCTM()!;
        const pt = g.getPointAtLength(0);
        const x = pt.x * m.a + m.e;
        const y = pt.y * m.d + m.f;
        // Lines can't be pointed at; let this one be, to see what's on top where it starts.
        g.style.pointerEvents = "stroke";
        (g.ownerSVGElement as SVGSVGElement).style.pointerEvents = "auto";
        const top = document.elementFromPoint(x, y);
        g.style.pointerEvents = "";
        (g.ownerSVGElement as SVGSVGElement).style.pointerEvents = "";
        return { inMap: !!document.elementsFromPoint(x, y).find((e) => e.closest?.("[data-outline-id]")), line: top === g };
      });
      assert.ok(seen.inMap, "the line starts inside the map");
      // Out of each box the way that runs over none of the map's other boxes.
      {
        const over = await p.evaluate((id) => {
          const ends = ["n2", "n3"];
          const others = [...document.querySelectorAll<HTMLElement>('[data-outline-id="tm1"] [data-node]')].filter((n) => !ends.includes(n.dataset.node!)).map((n) => [n.dataset.node, n.getBoundingClientRect()] as const);
          const hit: string[] = [];
          for (const el of document.querySelectorAll<SVGPathElement>(`path.relation[data-card="${id}"]`)) {
            const m = el.getScreenCTM()!;
            for (let l = 0; l < el.getTotalLength(); l += 3) {
              const pt = el.getPointAtLength(l);
              const x = pt.x * m.a + m.e;
              const y = pt.y * m.d + m.f;
              for (const [n, r] of others) if (x > r.left + 2 && x < r.right - 2 && y > r.top + 2 && y < r.bottom - 2 && !hit.includes(n!)) hit.push(n!);
            }
          }
          return hit;
        }, boxes.id);
        assert.deepEqual(over, [], "no line runs over another box of the map");
      }
      if (process.env.SHOT_REL) await p.screenshot({ path: process.env.SHOT_REL });
      assert.ok(seen.line, "and is drawn on top there");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-LOADING-PLAIN: a canvas's Loading… offers it as plain text", () => {
  test("stuck at Loading…, a link there opens the canvas as plain text, with no app", async () => {
    const q = await browser.newPage();
    try {
      // A browser that runs the app only part way: who you are never comes back, so it stays at Loading….
      await q.route("**/api/me", () => {});
      await q.goto(`${s.url}/c/relp0001`);
      const link = q.getByRole("link", { name: "Read it as plain text" });
      await link.waitFor({ timeout: 10000 });
      assert.match((await q.locator("#root").innerText()), /^Loading…/);
      await link.click();
      await q.waitForURL(/[?&]plain=1/);
      await q.locator(".plain-canvas").waitFor({ timeout: 10000 });
      assert.ok(await q.locator(".plain-canvas").isVisible(), "shown at once");
      assert.equal(await q.locator("script").count(), 0, "no app");
    } finally {
      await q.context().close();
    }
  });
});

describe("F-ICONIC-35: under 35% a PDF is its footprint and its name", () => {
  test("at 34% the PDF isn't built: its page as a picture, its title on it", async () => {
    const p = await open("/c/omap0001", 1400, 1000);
    try {
      await p.evaluate(() => localStorage.setItem("librarian.view.omap0001", JSON.stringify({ x: 40, y: 80, scale: 0.34 })));
      await p.reload();
      await p.locator(".footprint[data-image-id] .far-title").first().waitFor({ timeout: 10000 });
      assert.equal(await p.locator(".doc-item .doc-turn").count(), 0, "not built");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-ICONIC-SAID: under 35% a video's transcript isn't shown", () => {
  test("at 33% what's said is hidden, like a card's words; at 100% it's there", async () => {
    const p = await open("/c/said0001", 1000, 700, { view: { x: 40, y: 40, scale: 0.33 } });
    try {
      const said = p.locator(".video-said");
      await said.waitFor({ state: "attached", timeout: 8000 });
      assert.equal(await said.evaluate((e) => getComputedStyle(e).visibility), "hidden");
    } finally {
      await p.context().close();
    }
    const q = await open("/c/said0001", 1000, 700, { view: { x: 40, y: 40, scale: 1 } });
    try {
      await q.locator(".video-said").waitFor({ timeout: 8000 });
      assert.equal(await q.locator(".video-said").evaluate((e) => getComputedStyle(e).visibility), "visible");
    } finally {
      await q.context().close();
    }
  });
});

describe("F-PROBLEM: something gone wrong is said plainly, with a way to fix it and the technicals folded away", () => {
  test("a failed card: plain words, a link to where it's fixed, Details closed until tapped", async () => {
    const p = await open("/c/prob0001", 1200, 900);
    try {
      const err = p.locator(`${cardSel("pr1")} .card-error`);
      await err.waitFor();
      assert.match((await err.textContent()) ?? "", /^Your own language model didn't answer\. That address is a website/);
      assert.equal(await err.locator("a.problem-fix").getAttribute("href"), "/profile#models");
      assert.equal(await err.locator("a.problem-fix").textContent(), "Fix it in your models");
      const details = err.locator("details.problem-details");
      assert.equal(await details.evaluate((d) => (d as HTMLDetailsElement).open), false, "folded away");
      assert.equal(await details.locator("pre").isVisible(), false);
      await details.locator("summary").click();
      assert.match((await details.locator("pre").textContent()) ?? "", /Asked: https:\/\/example\.com\/11434\/chat\/completions\nModel: boogabooga\nAnswer: HTTP 405/);
      if (process.env.PROBLEM_SHOT) await err.screenshot({ path: process.env.PROBLEM_SHOT });
    } finally {
      await p.context().close();
    }
  });
});

describe("F-FAR-TITLE: zoomed out, a card's title shows without pointing at it", () => {
  test("the title's words are seen off hover; only Move and Select text wait for it", async () => {
    const p = await open("/c/relp0001", 1000, 700, { view: { x: 40, y: 40, scale: 0.33 } });
    try {
      await p.locator('[data-card-id="rc1"] .far-title').waitFor();
      await p.mouse.move(5, 650);
      await p.waitForTimeout(300);
      const seen = await p.locator('[data-card-id="rc1"] .far-title span').first().evaluate((e) => getComputedStyle(e).visibility);
      assert.equal(seen, "visible", "the title's words");
      assert.equal(await p.locator('[data-card-id="rc1"] .far-move > span').evaluate((e) => getComputedStyle(e).visibility), "hidden", "Move waits for a hover");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-REL-OUT: a line from a box inside a map leaves it clear of the map's other boxes", () => {
  test("from a box with others under it, it leaves by its side, not down over them", async () => {
    const p = await open("/c/rcol0001", 1600, 1000, { view: { x: 40, y: 360, scale: 0.8 } });
    try {
      await p.locator('[data-outline-id="cm1"] [data-node="n3"]').waitFor({ timeout: 8000 });
      await until(async () => ((await p.locator('path.relation[data-card="cr"]').count()) >= 2 ? true : undefined), 5000, "the lines");
      await p.waitForTimeout(300);
      const r = await p.evaluate(() => {
        const nodes = [...document.querySelectorAll<HTMLElement>('[data-outline-id="cm1"] [data-node]')].map((n) => [n.dataset.node, n.getBoundingClientRect()] as const);
        const others = nodes.filter(([n]) => n !== "n1");
        const hit: string[] = [];
        for (const el of document.querySelectorAll<SVGPathElement>('path.relation[data-card="cr"]')) {
          const m = el.getScreenCTM()!;
          for (let l = 0; l < el.getTotalLength(); l += 3) {
            const pt = el.getPointAtLength(l);
            const x = pt.x * m.a + m.e;
            const y = pt.y * m.d + m.f;
            for (const [n, b] of others) if (x > b.left + 2 && x < b.right - 2 && y > b.top + 2 && y < b.bottom - 2 && !hit.includes(n!)) hit.push(n!);
          }
        }
        const at = nodes.map(([n, b]) => `${n}:${Math.round(b.left)},${Math.round(b.top)}`);
        return { hit, at };
      });
      // Out of the middle of its side.
      const start = await p.locator('path.relation[data-card="cr"]').first().evaluate((el) => {
        const g = el as SVGPathElement;
        const m = g.getScreenCTM()!;
        const pt = g.getPointAtLength(0);
        return pt.y * m.d + m.f;
      });
      const n1 = (await p.locator('[data-outline-id="cm1"] [data-node="n1"]').boundingBox())!;
      assert.ok(Math.abs(start - (n1.y + n1.height / 2)) < 2, `from the middle of its side: ${start} vs ${n1.y + n1.height / 2}`);
      if (process.env.SHOT_COL) await p.screenshot({ path: process.env.SHOT_COL });
      assert.deepEqual(r.hit, [], `no line over another box: ${JSON.stringify(r)}`);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-BAR-SIZE: a PDF's bar keeps one size on screen at any zoom, like a header, and narrows to what fits", () => {
  test("zoomed out, its bar is as tall on screen as at full size, and still spans the PDF", async () => {
    const heights: number[] = [];
    for (const scale of [1, 0.4]) {
      const p = await open("/c/omap0001", 1400, 1000);
      try {
        await p.evaluate((sc) => localStorage.setItem("librarian.view.omap0001", JSON.stringify({ x: 40, y: 80, scale: sc })), scale);
        await p.reload();
        const bar = p.locator('.doc-item .doc-bar').first();
        await bar.waitFor();
        const b = (await bar.boundingBox())!;
        const d = (await p.locator(".doc-item").first().boundingBox())!;
        heights.push(b.height);
        assert.ok(Math.abs(b.width - d.width) < 3, `at ${scale}, the bar spans the PDF (${b.width} vs ${d.width})`);
        assert.ok(Math.abs(b.x - d.x) < 3);
        // Whatever's shown fits inside it: back, forward and Map it always.
        for (const sel of [".doc-turn >> nth=0", ".doc-turn >> nth=1", ".doc-map"]) {
          const e = (await bar.locator(sel).boundingBox())!;
          assert.ok(e && e.x >= b.x - 1 && e.x + e.width <= b.x + b.width + 1, `at ${scale}, ${sel} is inside the bar`);
        }
        const shown = async (sel: string) => bar.locator(sel).isVisible();
        if (scale === 1) assert.ok((await shown(".doc-find")) && (await shown(".doc-pageno")), "at full size, Find and the page number too");
        if (scale === 1) {
          // Pressed, a page turn fills in, as the switcher's and zoom's buttons do when open.
          const next = bar.locator(".doc-turn").nth(1);
          const nb = (await next.boundingBox())!;
          await p.mouse.move(nb.x + nb.width / 2, nb.y + nb.height / 2);
          await p.mouse.down();
          assert.equal(await next.evaluate((e) => getComputedStyle(e).color), "rgb(255, 255, 255)", "pressed, it fills in");
          await p.mouse.up();
        }
        else assert.ok(!(await shown(".doc-find")) && !(await shown(".doc-pageno")), "zoomed out, just back, forward and the icons");
      } finally {
        await p.context().close();
      }
    }
    assert.ok(Math.abs(heights[0] - heights[1]) < 2, `the same height on screen: ${heights.join(" vs ")}`);
  });
  test("under 25%, no page arrows: the page is too small to turn through; the icons stay", async () => {
    const p = await open("/c/omap0001", 1400, 1000);
    try {
      await p.evaluate(() => localStorage.setItem("librarian.view.omap0001", JSON.stringify({ x: 40, y: 80, scale: 0.2 })));
      await p.reload();
      // Under 35% a PDF isn't built at all: its footprint, its page as a picture, and its name.
      const fp = p.locator('.footprint[data-image-id]').first();
      await fp.waitFor();
      assert.equal(await p.locator(".doc-item .doc-turn").count(), 0);
      assert.equal(await fp.locator("img").count(), 1);
      assert.ok((await fp.locator(".far-title").innerText()).length > 0);
      // Over the picture of its page, the name is on a plate, not bare on the page's print.
      const plate = await fp.locator(".far-title").evaluate((e) => getComputedStyle(e).backgroundColor);
      assert.ok(!/rgba\(0, 0, 0, 0\)|transparent/.test(plate), `the PDF's name has a plate: ${plate}`);
    } finally {
      await p.context().close();
    }
  });
  test("past 150% it grows with the PDF: at 300%, twice as tall on screen as at 150%", async () => {
    const heights: number[] = [];
    for (const scale of [1.5, 3]) {
      const p = await open("/c/omap0001", 1400, 1000);
      try {
        await p.evaluate((sc) => localStorage.setItem("librarian.view.omap0001", JSON.stringify({ x: 40, y: 80, scale: sc })), scale);
        await p.reload();
        const bar = p.locator(".doc-item .doc-bar").first();
        await bar.waitFor();
        heights.push((await bar.boundingBox())!.height);
      } finally {
        await p.context().close();
      }
    }
    assert.ok(Math.abs(heights[1] / heights[0] - 2) < 0.1, `twice as tall: ${heights.join(" vs ")}`);
  });
});

describe("F-MENU-AWAY: a tap anywhere else closes an open menu, the document included", () => {
  test("Add's menu and the zoom's slider close on a tap on a PDF's page", async () => {
    const p = await open("/c/pexp0001", 1400, 1000);
    try {
      const frame = p.locator('.doc-item[data-image-id="edoc"] .doc-frame');
      await frame.waitFor();
      const f = (await frame.boundingBox())!;
      await p.locator(".tb-menu-toggle", { hasText: "Add" }).click();
      await p.locator(".tb-menu-list").waitFor();
      await p.mouse.click(f.x + f.width / 2, f.y + f.height / 2);
      await p.locator(".tb-menu-list").waitFor({ state: "detached", timeout: 2000 });
      await p.locator(".zoom-drop > button").click();
      await p.locator(".zoom-drop-pop").waitFor();
      await p.mouse.click(f.x + f.width / 2, f.y + f.height / 2);
      await p.locator(".zoom-drop-pop").waitFor({ state: "detached", timeout: 2000 });
    } finally {
      await p.context().close();
    }
  });
});

describe("F-PDF-WHEEL: the wheel over a PDF always moves the canvas, never its pages", () => {
  test("before and after a click into it, the wheel pans the canvas and the page stays; the arrow keys still turn it", async () => {
    const p = await open("/c/pexp0001", 1400, 1000);
    try {
      const frame = p.locator('.doc-item[data-image-id="edoc"] .doc-frame');
      await frame.waitFor();
      const page = () => p.locator('.doc-item[data-image-id="edoc"] .doc-pageno input').inputValue();
      const at = async () => (await frame.boundingBox())!.y;
      const f = (await frame.boundingBox())!;
      await p.mouse.move(f.x + f.width / 2, f.y + f.height / 2);
      const before = await at();
      await p.mouse.wheel(0, 200);
      await p.waitForTimeout(500);
      assert.equal(await page(), "1", "still on page 1");
      assert.ok((await at()) < before - 50, "the canvas moved under the wheel");
      // Clicked into: the wheel is still the canvas's.
      const g = (await frame.boundingBox())!;
      await p.mouse.click(g.x + g.width / 2, Math.max(g.y, 150) + 40);
      await p.mouse.move(g.x + g.width / 2, Math.max(g.y, 150) + 40);
      const there = await at();
      await p.mouse.wheel(0, 200);
      await p.waitForTimeout(500);
      assert.equal(await page(), "1", "its page stays");
      assert.ok((await at()) < there - 50, "the canvas moves");
      // The keys still turn it.
      await p.keyboard.press("ArrowRight");
      await until(async () => ((await page()) === "2" ? true : undefined), 3000, "page 2 by the arrow key");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-PDF-PANEL-SEL: words selected in a PDF in the panel are offered Explain, Highlight and Note", () => {
  test("a drag over its words, as with a mouse, shows the menu beside them", async () => {
    const p = await open("/c/pexp0001", 1400, 1000);
    try {
      await p.locator(".image-grip .grip-panel").first().click();
      const panel = p.locator(".max-page");
      const word = panel.locator(".doc-scroll-page .textLayer span").first();
      await word.waitFor({ timeout: 15000 });
      const b = (await word.boundingBox())!;
      await p.mouse.move(b.x + 2, b.y + b.height / 2);
      await p.mouse.down();
      await p.mouse.move(b.x + b.width - 2, b.y + b.height / 2, { steps: 8 });
      await p.mouse.up();
      const menu = p.locator(".pdf-sel");
      await menu.waitFor({ timeout: 3000 });
      for (const name of [/Explain/, /Highlight/, /Note/]) assert.equal(await menu.getByRole("button", { name }).count() > 0, true, `offers ${name}`);
      // In the card menu's order, Highlight and Note side by side.
      const order = (await menu.locator("button").allTextContents()).map((t) => t.trim().split(/\s/)[0]);
      assert.deepEqual(order.filter((t) => ["Explain", "Define", "Highlight", "Note", "Find"].includes(t)), ["Explain", "Define", "Highlight", "Note", "Find"], order.join(", "));
      // Each icon centered in its button and drawn in the button's own color, as in the card menu.
      for (const name of ["Define", "Highlight", "Note", "Find it"]) {
        const look = await menu.locator("button", { hasText: name }).first().evaluate((b) => {
          const i = b.querySelector("svg, i")!;
          const br = b.getBoundingClientRect();
          const ir = i.getBoundingClientRect();
          const cs = getComputedStyle(i);
          const t = Array.from(b.childNodes).find((n) => n.nodeType === 3 && n.textContent!.trim())!;
          const rr = document.createRange();
          rr.selectNodeContents(t);
          const tr = rr.getBoundingClientRect();
          return { off: Math.abs((ir.top + ir.bottom) / 2 - (tr.top + tr.bottom) / 2), color: getComputedStyle(b).color, ink: i.tagName === "svg" ? cs.stroke : cs.color, box: Math.abs((br.top + br.bottom) / 2 - (tr.top + tr.bottom) / 2) };
        });
        assert.ok(look.off <= 2, `${name}: icon level with its words (${look.off.toFixed(1)}px off)`);
        assert.equal(look.ink, look.color, `${name}: icon in the button's color`);
      }
      const m = (await menu.boundingBox())!;
      assert.ok(m.y > b.y && m.y - (b.y + b.height) < 40, `under the words: ${JSON.stringify(m)} vs ${JSON.stringify(b)}`);
      const eb = (await menu.getByRole("button", { name: /Explain/ }).boundingBox())!;
      const top = await p.evaluate(([x, y]) => (document.elementFromPoint(x, y) as HTMLElement | null)?.closest(".pdf-sel") !== null, [eb.x + eb.width / 2, eb.y + eb.height / 2]);
      assert.ok(top, "in front of the panel");
      // Solid, every one of them: the page's words mustn't show through.
      for (const name of [/Highlight/, /Note/]) {
        const bg = await menu.getByRole("button", { name }).first().evaluate((e) => getComputedStyle(e).backgroundColor);
        assert.ok(!/rgba\(0, 0, 0, 0\)|transparent/.test(bg), `${name} has a background: ${bg}`);
      }
      // A drag on the canvas pans it, which leaves the words selected: the menu goes all the same.
      await p.mouse.move(120, 600);
      await p.mouse.down();
      await p.mouse.move(200, 640, { steps: 6 });
      await p.mouse.up();
      await until(async () => (await menu.count()) === 0 || undefined, 3000, "the menu gone on a press outside it");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-PDF-TOUCH-SEL: on a phone, words long-pressed in a PDF are offered the menu, which steps aside while the selection is changed", () => {
  test("a selection with no mouse-up after it, as a long press and its handles make, shows the menu once it settles", async () => {
    const p = await open("/c/pexp0001", 1400, 1000, { touch: true });
    try {
      await p.locator(".image-grip .grip-panel").first().click();
      const word = p.locator(".max-page .doc-scroll-page .textLayer span").first();
      await word.waitFor({ timeout: 15000 });
      await word.evaluate((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        const sel = window.getSelection()!;
        sel.removeAllRanges();
        sel.addRange(r);
      });
      const menu = p.locator(".pdf-sel");
      await menu.waitFor({ timeout: 3000 });
      assert.equal(await menu.getByRole("button", { name: /Explain/ }).count(), 1);
      // Its handles dragged wider: the page sees only the selection changing. The menu steps out of the way meanwhile,
      // and comes back once it settles.
      const shown = () => menu.evaluate((e) => getComputedStyle(e).visibility !== "hidden");
      const widen = (n: number) =>
        word.evaluate((el, n) => {
          const sel = window.getSelection()!;
          sel.removeAllRanges();
          const r = document.createRange();
          r.setStart(el.firstChild!, 0);
          r.setEnd(el.firstChild!, Math.max(1, (el.textContent ?? "").length - n));
          sel.addRange(r);
        }, n);
      await widen(2);
      assert.equal(await shown(), false, "hidden while the selection changes");
      await new Promise((r) => setTimeout(r, 200));
      await widen(1);
      assert.equal(await shown(), false, "still hidden as it keeps changing");
      await until(async () => ((await shown()) ? true : undefined), 3000, "back once it settles");
      // Typing a question in it moves no selection the reader made: it stays.
      await menu.locator(".grow-ask input").click();
      await p.keyboard.type("why");
      await new Promise((r) => setTimeout(r, 300));
      assert.equal(await shown(), true, "shown while typing in it");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-GRIPLESS: under 15%, a PDF's bar isn't drawn: kept the same size on screen, it would dwarf the PDF", () => {
  test("at 15% the bar is there; at 14% it isn't", async () => {
    for (const [scale, n] of [[0.15, 1], [0.14, 0]] as const) {
      const p = await open("/c/pexp0001", 1400, 1000, { view: { x: 200, y: 200, scale } });
      try {
        await p.locator(".image-item, .doc-sheet, .far-box").first().waitFor({ timeout: 15000 });
        await new Promise((r) => setTimeout(r, 500));
        assert.equal(await p.locator(".image-grip").count() > 0 ? 1 : 0, n, `at ${scale * 100}%`);
      } finally {
        await p.context().close();
      }
    }
  });
});

describe("F-PDF-BAR: under a PDF, the page turns, then Find, then its map and references at the far end", () => {
  test("Find sits between the page turns and the icons, so a slip off the arrows doesn't go to the map", async () => {
    const p = await open("/c/pexp0001", 1400, 1000);
    try {
      await p.locator(".image-grip .grip-panel").first().click();
      const bar = p.locator(".max-page .doc-bar");
      await bar.locator(".doc-find").waitFor({ timeout: 15000 });
      const xs = await bar.evaluate((b) => {
        const turns = b.querySelectorAll(".doc-turn");
        const at = [".doc-find", ".doc-map", ".doc-refs-btn"].map((q) => b.querySelector(q)?.getBoundingClientRect().left ?? null);
        return { next: turns[turns.length - 1]?.getBoundingClientRect().left ?? null, find: at[0], icons: at.slice(1).filter((v) => v !== null) as number[] };
      });
      assert.ok(xs.icons.length > 0 && xs.next !== null, `an arrow and an icon to check: ${JSON.stringify(xs)}`);
      assert.ok(xs.next! < xs.find!, `Find after the page turns: ${JSON.stringify(xs)}`);
      for (const i of xs.icons) assert.ok(i > xs.find!, `the icons after Find: ${JSON.stringify(xs)}`);
      // This PDF has no reference list: its icon is still there, greyed out, never missing.
      const refs = bar.locator(".doc-refs-btn");
      await until(async () => ((await refs.getAttribute("title")) === "No reference list found in this PDF" ? true : undefined), 10000, "read as having none");
      assert.ok(await refs.isDisabled(), "greyed out");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-PDF-BAR-NARROW: with no room for Find, the PDF's icons stay at the right end", () => {
  test("on a narrow screen Find is hidden and the map and references icons sit at the far right", async () => {
    const p = await open("/c/pexp0001", 300, 800, { touch: true });
    try {
      await p.locator(".image-grip .grip-panel").first().click();
      const bar = p.locator(".max-page .doc-bar");
      await bar.locator(".doc-refs-btn").waitFor({ timeout: 15000 });
      const r = await bar.evaluate((b) => {
        const cs = getComputedStyle(b);
        return { find: getComputedStyle(b.querySelector(".doc-find")!).display, last: b.querySelector(".doc-refs-btn")!.getBoundingClientRect().right, end: b.getBoundingClientRect().right - parseFloat(cs.paddingRight) };
      });
      assert.equal(r.find, "none", "Find hidden");
      assert.ok(Math.abs(r.end - r.last) <= 1, `the icons at the right end: ${JSON.stringify(r)}`);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-PDF-SEL-ONSCREEN: a PDF's selection menu is all on the screen, wherever the words are", () => {
  test("words near the window's edge on a narrow phone: the whole menu inside the window", async () => {
    const p = await open("/c/pexp0001", 420, 900, { touch: true });
    try {
      await p.locator(".image-grip .grip-panel").first().click();
      const words = p.locator(".max-page .doc-scroll-page .textLayer span");
      await words.first().waitFor({ timeout: 15000 });
      // The word furthest right on the screen.
      const far = await words.evaluateAll((els) => {
        let best = -1, at = 0;
        els.forEach((e, i) => {
          const r = e.getBoundingClientRect();
          if (r.width > 4 && r.top > 0 && r.bottom < innerHeight - 200 && r.left < innerWidth && r.left > best) (best = r.left), (at = i);
        });
        return at;
      });
      await words.nth(far).evaluate((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        const sel = window.getSelection()!;
        sel.removeAllRanges();
        sel.addRange(r);
      });
      const menu = p.locator(".pdf-sel");
      await menu.waitFor({ timeout: 3000 });
      await until(async () => {
        const m = (await menu.boundingBox())!;
        return m.x >= 0 && m.x + m.width <= 420 ? true : undefined;
      }, 3000, "the whole menu inside the window");
      // The lowest words on the screen: no room under them, so it goes above them, still all on the screen.
      await p.setViewportSize({ width: 420, height: 600 });
      await new Promise((r) => setTimeout(r, 300));
      const low = await words.evaluateAll((els) => {
        let best = -1, at = 0;
        els.forEach((e, i) => {
          const r = e.getBoundingClientRect();
          if (r.width > 4 && r.left >= 0 && r.right <= innerWidth && r.bottom < innerHeight && r.top > best) (best = r.top), (at = i);
        });
        return at;
      });
      await words.nth(low).evaluate((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        const sel = window.getSelection()!;
        sel.removeAllRanges();
        sel.addRange(r);
      });
      const selected = () => p.evaluate(() => {
        const r = window.getSelection()!.getRangeAt(0).getBoundingClientRect();
        return { top: r.top, bottom: r.bottom };
      });
      // The screen ends just under the words: no room there.
      await menu.waitFor();
      const H = Math.round((await selected()).bottom + 90);
      await p.setViewportSize({ width: 420, height: H });
      await words.nth(low).evaluate((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        const sel = window.getSelection()!;
        sel.removeAllRanges();
        sel.addRange(r);
      });
      await new Promise((r) => setTimeout(r, 800));
      await until(async () => {
        const m = await menu.boundingBox();
        const w = await selected();
        return m && m.y >= 0 && m.y + m.height <= H && (m.y + m.height <= w.top || m.y >= w.bottom) ? true : undefined;
      }, 3000, `the menu on the screen, off the words (words ${JSON.stringify(await selected())}, menu ${JSON.stringify(await menu.boundingBox())})`);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-VIDEO-PANEL-HEAD: a video's head in the panel lines up with the video, as a card's does with its text", () => {
  test("its first button starts at the video's left edge; its × is at the panel's edge, as every panel's is", async () => {
    const p = await open("/c/ownv0001", 1400, 1000);
    try {
      await p.locator(".video-item .grip-panel, .image-grip .grip-panel").first().click();
      const v = p.locator(".max-page .video-item.in-panel");
      await v.waitFor({ timeout: 5000 });
      const frame = (await v.locator(".video-frame").boundingBox())!;
      const first = (await v.locator(".doc-head-tools > :first-child").boundingBox())!;
      const close = (await v.locator(".doc-head .close-btn").boundingBox())!;
      assert.ok(Math.abs(first.x - frame.x) < 4, `first button at ${first.x}, video at ${frame.x}`);
      // × 8px from the panel's edge, as the Find panel's (the user, 2026-12-30), not at the video's edge.
      const panel = (await p.locator(".max-page").first().boundingBox())!;
      assert.ok(Math.abs(panel.x + panel.width - (close.x + close.width) - 8) <= 1, `× ends at ${close.x + close.width}, panel at ${panel.x + panel.width}`);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-FIGURE-BOX: a paper's figure shown in a map can be asked about", () => {
  test("a tap offers it explained whole; Box part of it, then a drag, explains just that part", async () => {
    const p = await open("/c/figb0001", 1400, 1000);
    try {
      const sent: { figure?: string; rect: { x: number; y: number; w: number; h: number }; crop: string }[] = [];
      p.on("request", (r) => {
        if (r.method() === "POST" && r.url().endsWith("/regions")) sent.push(r.postDataJSON());
      });
      const fig = p.locator('.card-item[data-card-id="fg"] .box-figure img');
      await fig.waitFor({ timeout: 10000 });
      const tap = async () => {
        const b = (await fig.boundingBox())!;
        await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
      };
      await tap();
      // Tapped, it's outlined: plain which picture the menu is for.
      assert.notEqual(await fig.evaluate((e) => getComputedStyle(e).outlineStyle), "none", "the tapped figure outlined");
      await p.getByRole("menuitem", { name: "Explain this figure" }).click();
      assert.equal(await fig.evaluate((e) => getComputedStyle(e).outlineStyle), "none", "the outline gone with its menu");
      await until(async () => (sent.length === 1 ? true : undefined), 5000, "the whole figure sent");
      assert.equal(sent[0].figure, "/api/assets/f19be0000000beef.png");
      assert.deepEqual(sent[0].rect, { x: 0, y: 0, w: 1, h: 1 });
      assert.match(sent[0].crop, /^data:image\/png/);
      await until(async () => ((await state("figb0001")).some((i) => i.kind === "region" && (i as RegionItem).figure) ? true : undefined), 5000, "its box kept on the map");
      await tap();
      await p.getByRole("menuitem", { name: /Box part of it/ }).click();
      const b = (await fig.boundingBox())!;
      await p.mouse.move(b.x + b.width * 0.1, b.y + b.height * 0.2);
      await p.mouse.down();
      await p.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.7, { steps: 6 });
      await p.mouse.up();
      await p.getByRole("menuitem", { name: "Explain this part" }).click();
      await until(async () => (sent.length === 2 ? true : undefined), 5000, "the part sent");
      const r = sent[1].rect;
      assert.ok(Math.abs(r.x - 0.1) < 0.03 && Math.abs(r.w - 0.4) < 0.03 && Math.abs(r.h - 0.5) < 0.03, JSON.stringify(r));
      // Or a question of their own about it, as about any box.
      await tap();
      // Every button inside the menu's border.
      const spill = await p.locator(".box-figure-menu .grow-menu").evaluate((m) => {
        const r = m.getBoundingClientRect();
        return [...m.querySelectorAll("button")].filter((b) => b.getBoundingClientRect().right > r.right - 1).map((b) => b.textContent);
      });
      assert.deepEqual(spill, [], "no button past the menu's edge");
      await p.getByPlaceholder("Or ask about it…").fill("Can you draw a more helpful version of this diagram?");
      await p.getByPlaceholder("Or ask about it…").press("Enter");
      await until(async () => (sent.length === 3 ? true : undefined), 5000, "the question sent");
      assert.equal((sent[2] as unknown as { ask: string }).ask, "Can you draw a more helpful version of this diagram?");
      assert.deepEqual(errorsOf(p), []);
    } finally {
      await p.context().close();
    }
  });
  test("in the side panel too, a tap on it offers it explained", async () => {
    const p = await open("/c/figb0001", 1400, 1000);
    try {
      const sent: { figure?: string }[] = [];
      p.on("request", (r) => {
        if (r.method() === "POST" && r.url().endsWith("/regions")) sent.push(r.postDataJSON());
      });
      await p.locator(cardSel("fg")).locator(".max-btn").click();
      const fig = p.locator(".max-page .box-figure img");
      await fig.waitFor({ timeout: 10000 });
      const b = (await fig.boundingBox())!;
      await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
      await p.getByRole("menuitem", { name: "Explain this figure" }).click();
      await until(async () => (sent.length === 1 && sent[0].figure ? true : undefined), 5000, "the figure sent from the panel");
      assert.deepEqual(errorsOf(p), []);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-PDF-PANEL: a PDF reads in the panel like a PDF viewer", () => {
  test("its top-bar button opens it there; its pages scroll, the page number following; it zooms; Esc closes; a click on its title bar opens it again", async () => {
    const p = await open("/c/pexp0001", 1400, 1000);
    try {
      await p.locator(".image-grip .grip-panel").first().click();
      const panel = p.locator(".max-page");
      const pages = panel.locator(".doc-scroll-page");
      await until(async () => ((await pages.count()) >= 2 ? true : undefined), 10000, "every page, one under the next");
      const pb = (await panel.boundingBox())!;
      const first = (await pages.first().boundingBox())!;
      assert.ok(pb.x < 1 && pb.width >= 380 && pb.width <= 640, `docked left: ${JSON.stringify(pb)}`);
      assert.ok(Math.abs(first.width - (pb.width - 24)) < 20, `a page fills the panel: ${first.width} of ${pb.width}`);
      assert.equal(await p.locator(".stage .panel-spot").count(), 1, "its place on the canvas marked");
      assert.equal(await p.locator('.stage .doc-item[data-image-id="edoc"]').count(), 0, "not drawn twice");
      // Its spot on the canvas drags it, the panel staying open.
      const spot = p.locator(".stage .panel-spot");
      // Once the canvas has finished making room for it beside the panel.
      let s0 = (await spot.boundingBox())!;
      await until(async () => {
        await p.waitForTimeout(150);
        const s = (await spot.boundingBox())!;
        const still = Math.abs(s.x - s0.x) < 0.5 && Math.abs(s.y - s0.y) < 0.5;
        s0 = s;
        return still ? true : undefined;
      }, 5000, "the canvas settled");
      // By what the panel leaves showing of it.
      const gx = (pb.x + pb.width + s0.x + s0.width) / 2;
      await p.mouse.move(gx, s0.y + s0.height / 2);
      await p.mouse.down();
      await p.mouse.move(gx + 120, s0.y + s0.height / 2 + 40, { steps: 6 });
      await p.mouse.up();
      await until(async () => {
        const s1 = (await spot.boundingBox())!;
        return Math.abs(s1.x - s0.x - 120) < 4 && Math.abs(s1.y - s0.y - 40) < 4 ? true : undefined;
      }, 3000, "the spot moved with the pointer");
      assert.equal(await panel.count(), 1, "the panel still open");
      // Scrolled to the second page, the page number follows.
      await panel.locator(".doc-scroll").evaluate((el) => (el.scrollTop = (el.querySelector('[data-page="2"]') as HTMLElement).offsetTop));
      await until(async () => ((await panel.locator(".doc-pageno input").inputValue()) === "2" ? true : undefined), 5000, "page 2 as it's scrolled to");
      // Zoomed in, the pages are wider than the panel.
      // Its zoom is in the header, off the pages: the same control as the canvas's.
      assert.equal(await panel.locator(".doc-scroll-wrap button").count(), 0, "nothing over the pages");
      await panel.locator(".doc-head .zoom-drop > button").click();
      await p.getByRole("dialog", { name: "Zoom" }).getByRole("button", { name: "Zoom in" }).click();
      await p.keyboard.press("Escape");
      assert.equal(await panel.locator(".doc-head .zoom-drop > button").innerText(), "125%");
      assert.equal(await p.getByRole("dialog", { name: "Zoom" }).count(), 0, "Esc closed the slider");
      assert.equal(await panel.count(), 1, "and only the slider: the panel still open");
      assert.ok((await pages.first().boundingBox())!.width > first.width * 1.2, "zoomed in");
      // Two fingers pinched apart on the pages zoom them, not the whole window.
      assert.equal(await panel.locator(".doc-scroll").evaluate((el) => getComputedStyle(el).touchAction), "pan-x pan-y", "the browser's own pinch is off here");
      // Where in its page the middle of the view is, in the page's own pixels at 100%.
      const spotAt = () =>
        panel.locator(".doc-scroll").evaluate((el) => {
          const r = el.getBoundingClientRect();
          const pg = document.elementsFromPoint(r.x + r.width / 2, r.y + r.height / 2).find((e) => e.matches(".doc-scroll-page"))!;
          const b = pg.getBoundingClientRect();
          return Number((pg as HTMLElement).dataset.page) * 10000 + ((r.y + r.height / 2 - b.top) / b.height) * 1000 + ((r.x + r.width / 2 - b.left) / b.width) * 1000;
        });
      const spotBefore = await spotAt();
      await panel.locator(".doc-scroll").evaluate((el) => {
        const r = el.getBoundingClientRect();
        const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
        for (const [type, d] of [["touchstart", 50], ["touchmove", 65], ["touchmove", 80], ["touchend", 0]] as const) {
          const t = d ? [new Touch({ identifier: 1, target: el, clientX: cx - d, clientY: cy }), new Touch({ identifier: 2, target: el, clientX: cx + d, clientY: cy })] : [];
          el.dispatchEvent(new TouchEvent(type, { touches: t, targetTouches: t, changedTouches: t, bubbles: true, cancelable: true }));
        }
      });
      const spotAfter = await spotAt();
      assert.equal(await panel.locator(".doc-head .zoom-drop > button").innerText(), "200%", "pinched apart 1.6 times");
      assert.ok(Math.abs(spotAfter - spotBefore) < 4, `the spot between the fingers stays under them: ${spotBefore} then ${spotAfter}`);
      // Find is in the bar under the page, as on the canvas, and Ctrl+F goes to it.
      await p.keyboard.press("Control+f");
      assert.equal(await panel.locator(".doc-head .doc-find").count(), 0, "not at the top");
      assert.ok(await panel.locator(".doc-bar .doc-find input").evaluate((el) => el === document.activeElement), "Ctrl+F is the PDF's Find");
      // Its right edge drags it wider; the pages follow, and the top of the view stays on the same line of the page.
      const topAt = () =>
        panel.locator(".doc-scroll").evaluate((el) => {
          const p2 = el.querySelector('[data-page="2"]') as HTMLElement;
          return (el.scrollTop - p2.offsetTop) / p2.offsetHeight;
        });
      await panel.locator(".doc-scroll").evaluate((el) => {
        const p2 = el.querySelector('[data-page="2"]') as HTMLElement;
        el.scrollTop = p2.offsetTop + 0.3 * p2.offsetHeight;
      });
      await p.waitForTimeout(200);
      const before = await topAt();
      const edge = (await panel.locator(".panel-resize").boundingBox())!;
      await p.mouse.move(edge.x + 4, 400);
      await p.mouse.down();
      await p.mouse.move(edge.x + 204, 400, { steps: 5 });
      await p.mouse.up();
      assert.ok(Math.abs((await panel.boundingBox())!.width - (pb.width + 200)) < 6, "dragged 200px wider");
      const after = await topAt();
      assert.ok(Math.abs(after - before) < 0.02, `the same line at the top: ${before} then ${after}`);
      await p.locator(".panel-resize").dblclick();
      assert.ok(Math.abs((await panel.boundingBox())!.width - pb.width) < 2, "double-click: its usual width again");
      // Esc in Find clears it and leaves it; Esc again closes the panel.
      await panel.locator(".doc-find input").focus();
      await p.keyboard.press("Escape");
      await p.keyboard.press("Escape");
      await panel.waitFor({ state: "detached", timeout: 3000 });
      assert.equal(await p.locator('.stage .doc-item[data-image-id="edoc"] .doc-pageno input').inputValue(), "2", "the canvas keeps the page read");
      await p.locator(".image-name", { hasText: /pages/ }).first().click();
      await panel.locator(".doc-item").waitFor({ timeout: 5000 });
    } finally {
      await p.context().close();
    }
  });
});

describe("F-PDF-INNER-LINK: a link inside a PDF turns its pages, never the address", () => {
  test("a click on a \"#subsection\" link leaves the address alone; an address naming nothing here is passed over", async () => {
    const p = await open("/c/pexp0001", 1400, 1000);
    try {
      await p.locator(".doc-sheet .page").first().waitFor({ timeout: 15000 });
      const before = await p.evaluate(() => location.hash);
      await p.locator(".doc-sheet .page").first().evaluate((page) => {
        const a = document.createElement("a");
        a.href = "#subsection.5.1";
        a.textContent = "5.1";
        a.className = "inner-test-link";
        a.style.cssText = "position:absolute;left:10px;top:10px;z-index:99";
        page.appendChild(a);
      });
      await p.locator(".inner-test-link").evaluate((a) => (a as HTMLElement).click());
      assert.equal(await p.evaluate(() => location.hash), before, "the address unchanged");
      // Back to an address that names nothing on the canvas: nothing opens, nothing moves.
      const view = await p.locator(".zoom-drop > button").textContent();
      await p.evaluate(() => {
        history.pushState(null, "", "#subsection.5.1");
        dispatchEvent(new PopStateEvent("popstate", { state: null }));
      });
      await p.waitForTimeout(500);
      assert.equal(await p.locator(".max-page, .reader").count(), 0, "nothing opened");
      assert.equal(await p.locator(".zoom-drop > button").textContent(), view, "the view as it was");
      assert.deepEqual(errorsOf(p), []);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-PDF-POINTERS: a PDF's own pointers on its pages are links", () => {
  test("\"[1]\" says what it cites, with the way to it; \"Table 1\" turns to the page its caption is on", async () => {
    const p = await open("/c/pptr0001", 1400, 1000);
    try {
      const links = p.locator(".doc-sheet .textLayer a.pdf-pointer");
      await until(async () => ((await links.count()) === 2 ? true : undefined), 15000, "two pointers made links");
      await links.filter({ hasText: "1" }).first().click();
      await p.locator(".pdf-ref-pop").waitFor({ timeout: 5000 });
      // As written, or (once the model has read it) its title, then who wrote it.
      const said = await p.locator(".pdf-ref-pop .paper-ref-entry").innerText();
      assert.match(said, /Axiomatic development/);
      assert.match(said, /Huzita, H\./);
      await p.locator('.pdf-ref-pop button[aria-label="Close"]').click();
      await links.filter({ hasText: "Table 1" }).click();
      await until(async () => ((await p.locator(".doc-pageno input").inputValue()) === "2" ? true : undefined), 5000, "turned to page 2");
    } finally {
      await p.context().close();
    }
  });
  test("a tap anywhere on an entry in its reference list, on a phone too, offers that entry with no selecting", async () => {
    const p = await open("/c/pptr0001", 1400, 1000, { touch: true });
    try {
      await p.locator(".doc-sheet .textLayer a.pdf-pointer").first().waitFor({ timeout: 15000 });
      await p.locator(".doc-pageno input").fill("3");
      await p.locator(".doc-pageno input").press("Enter");
      const line = p.locator(".doc-sheet .textLayer span", { hasText: "Axiomatic development" }).first();
      await line.waitFor({ timeout: 10000 });
      const b = (await line.boundingBox())!;
      await p.touchscreen.tap(b.x + b.width - 30, b.y + b.height / 2);
      await p.locator(".pdf-ref-pop").waitFor({ timeout: 5000 });
      // As written, or (once the model has read it) its title, then who wrote it.
      const said = await p.locator(".pdf-ref-pop .paper-ref-entry").innerText();
      assert.match(said, /Axiomatic development/);
      assert.match(said, /Huzita, H\./);
    } finally {
      await p.context().close();
    }
  });
  test("an entry the patterns can't split is read by the model, with a schema: its title in bold, its authors under it", async () => {
    llm.on(/one entry from a paper's reference list/, { title: "Axiomatic development of origami geometry", authors: "Huzita, H.", rest: "1989." });
    const p = await open("/c/pptr0001", 1400, 1000);
    try {
      await p.locator(".doc-sheet .textLayer a.pdf-pointer").first().waitFor({ timeout: 15000 });
      await p.locator(".doc-refs-btn").click();
      const row = p.locator(".doc-refs .doc-refs-entry").first();
      await row.locator(".ref-title").waitFor({ timeout: 8000 });
      assert.equal(await row.locator(".ref-title").innerText(), "Axiomatic development of origami geometry");
      assert.match(await row.locator(".ref-meta").innerText(), /^Huzita, H\./);
      const q = llm.asked.find((x) => /one entry from a paper's reference list/.test(x.system));
      assert.ok(q?.tool, "asked through answer(), with the schema");
    } finally {
      await p.context().close();
    }
  });
  test("a button under the page lists all its references; a tap on one shows the ways to it", async () => {
    llm.on(/one entry from a paper's reference list/, { title: "Axiomatic development of origami geometry", authors: "Huzita, H.", rest: "1989." });
    const p = await open("/c/pptr0001", 1400, 1000, { touch: true });
    try {
      await p.locator(".doc-sheet .textLayer a.pdf-pointer").first().waitFor({ timeout: 15000 });
      await p.locator(".doc-refs-btn").click();
      const list = p.locator(".doc-refs");
      await list.waitFor({ timeout: 3000 });
      const rows = list.locator(".doc-refs-entry");
      assert.equal(await rows.count(), 1);
      // Its title first (read by the model: the patterns can't split this one), then who wrote it.
      // Another of the reader's papers, on another canvas, cites it too (in another style): named under it, a link to it.
      const also = list.locator(".doc-refs-also").first();
      await also.waitFor({ timeout: 8000 });
      // Set apart from the entry, a cross-reference: its own box, one paper a line.
      assert.equal(await also.locator(".doc-refs-also-head").textContent(), "Also cited by");
      // Closed at first; a tap on it opens it.
      assert.ok(!(await also.locator("a").isVisible()), "closed at first");
      await also.locator(".doc-refs-also-head").click();
      await also.locator("a").waitFor();
      // Each its own boxed row: how many reads at a glance.
      assert.notEqual(await also.locator("a").evaluate((e) => getComputedStyle(e).borderTopStyle), "none");
      assert.equal(await also.locator("a").innerText(), "Paper folding, again");
      assert.notEqual(await also.evaluate((e) => getComputedStyle(e).borderLeftStyle), "none");
      assert.equal(await also.locator("a").getAttribute("href"), "/c/alsc0001#adoc");
      // No number before it (the user, 2026-12-29: "why do I care if it's 55 or 23"): its title first, then who wrote it.
      assert.match(await rows.first().innerText(), /^Axiomatic development[^]*Huzita, H\./);
      assert.equal(await rows.first().locator(".doc-refs-n").count(), 0);
      // Searched: each word, in any order and case, or nothing listed.
      const find = list.getByRole("searchbox", { name: "Search the references" });
      await find.fill("origami HUZITA");
      assert.equal(await rows.count(), 1, "found");
      await find.fill("origami tessellation");
      assert.equal(await rows.count(), 0, "not found");
      await find.fill("");
      assert.equal(await rows.count(), 1, "all again");
      // A long entry wraps inside the list, never cut off at its right edge (the list made narrow, so this one is long).
      await p.addStyleTag({ content: ".doc-refs { right: auto !important; width: 180px !important; }" });
      const [sw, cw] = await rows.first().evaluate((e) => [e.scrollWidth, e.clientWidth]);
      assert.ok(sw <= cw + 1, `the entry fits its row: ${sw} > ${cw}`);
      await rows.first().click();
      await list.locator(".paper-ref-actions").waitFor({ timeout: 3000 });
      await list.locator('button[aria-label="Close"]').first().click();
      await until(async () => ((await list.count()) === 0 ? true : undefined), 3000, "closed");
    } finally {
      await p.context().close();
    }
  });
  test("several references open at once: one needn't be closed, or done, before the next (the user, 2026-12-29)", async () => {
    const p = await open("/c/alsc0001", 1400, 1000);
    try {
      await p.locator(".doc-refs-btn").click();
      const list = p.locator(".doc-refs");
      const rows = list.locator(".doc-refs-entry");
      await until(async () => ((await rows.count()) === 2 ? true : undefined), 8000, "both listed");
      await rows.nth(0).click();
      await rows.nth(1).click();
      await until(async () => ((await list.locator(".paper-ref-actions").count()) === 2 ? true : undefined), 3000, "both open");
      await rows.nth(0).click();
      assert.equal(await list.locator(".paper-ref-actions").count(), 1, "a tap closes just that one");
    } finally {
      await p.context().close();
    }
  });
  test("in the panel, zoomed in, \"[1]\" near the right edge opens its popup all on screen", async () => {
    const p = await open("/c/pptr0001", 1400, 1000);
    try {
      await p.locator(".doc-sheet .textLayer a.pdf-pointer").first().waitFor({ timeout: 15000 });
      await p.locator(".image-name").first().click();
      const scroll = p.locator(".doc-scroll").first();
      await scroll.waitFor({ timeout: 5000 });
      // Zoomed in by the zoom in the panel's header.
      await p.locator(".max-page .doc-head .zoom-drop > button").click();
      for (let i = 0; i < 4; i++) await p.getByRole("dialog", { name: "Zoom" }).getByRole("button", { name: "Zoom in" }).click();
      await p.keyboard.press("Escape");
      const link = scroll.locator("a.pdf-pointer", { hasText: "1" }).first();
      await link.waitFor({ timeout: 10000 });
      // The pointer brought to the view's right edge.
      await scroll.evaluate((el) => {
        const a = [...el.querySelectorAll<HTMLElement>("a.pdf-pointer")].find((x) => /1/.test(x.textContent ?? ""))!;
        const v = el.getBoundingClientRect(), r = a.getBoundingClientRect();
        el.scrollLeft += r.right - (v.right - 30);
        el.scrollTop += r.bottom - (v.bottom - 60);
      });
      await link.click();
      const pop = p.locator(".pdf-ref-pop");
      await pop.waitFor({ timeout: 5000 });
      const [v, r] = await Promise.all([scroll.boundingBox(), pop.boundingBox()]);
      assert.ok(r!.x >= v!.x - 1 && r!.x + r!.width <= v!.x + v!.width + 1, `inside left and right: ${JSON.stringify([v, r])}`);
      assert.ok(r!.y >= v!.y - 1 && r!.y + r!.height <= v!.y + v!.height + 1, `inside top and bottom: ${JSON.stringify([v, r])}`);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-PDF-BOX: shift-drag on a PDF's page boxes part of it, explained on the page taken out", () => {
  test("the box takes the page out and puts the box on it, and it stays on the same part of the page when the page is resized", async () => {
    const p = await open("/c/pexp0001", 1400, 1000);
    try {
      const sheet = p.locator('.doc-item[data-image-id="edoc"] .doc-sheet');
      await sheet.waitFor({ timeout: 15000 });
      const pages = () => p.locator("img.source-image").count();
      const before = await pages();
      const b = (await sheet.boundingBox())!;
      await p.keyboard.down("Shift");
      await p.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.2);
      await p.mouse.down();
      await p.mouse.move(b.x + b.width * 0.6, b.y + b.height * 0.4, { steps: 6 });
      await p.mouse.up();
      await p.keyboard.up("Shift");
      // On the canvas as in the panel: what to do with it is asked first, under the box; nothing is taken out yet.
      const menu = p.locator(".pdf-box-menu");
      await menu.waitFor({ timeout: 5000 });
      const m = (await menu.boundingBox())!;
      assert.ok(m.y > b.y + b.height * 0.4 && m.y < b.y + b.height * 0.4 + 40, `under the box: ${m.y}`);
      assert.equal(await pages(), before, "not explained before it's asked for");
      assert.equal(await p.locator(".pdf-box-held").count(), 1, "the box stays drawn while you choose");
      await menu.getByRole("menuitem", { name: "Explain" }).click();
      assert.equal(await p.locator(".pdf-box-held").count(), 0, "and goes once you have");
      await until(async () => ((await pages()) > before ? true : undefined), 15000, "the page taken out");
      await until(async () => ((await p.locator(".region").count()) > 0 ? true : undefined), 15000, "a box on it");
      // The page found room of its own: it overlaps no card, map, note or other picture.
      const clash = await p.evaluate(() => {
        const page = [...document.querySelectorAll<HTMLElement>("img.source-image")].at(-1)!.getBoundingClientRect();
        return [...document.querySelectorAll<HTMLElement>(".card-item, .outline-item, .note-item, .doc-item, img.source-image")]
          .filter((el) => el.getBoundingClientRect() !== page)
          .map((el) => ({ el, b: el.getBoundingClientRect() }))
          .filter(({ b }) => !(b.left === page.left && b.top === page.top) && b.left < page.right && page.left < b.right && b.top < page.bottom && page.top < b.bottom)
          .map(({ el }) => el.className);
      });
      assert.deepEqual(clash, [], "the page sits in empty space");
      if (process.env.GRIP_SHOT) {
        const g = (await p.locator(process.env.GRIP_SEL ?? ".image-grip").last().boundingBox())!;
        await p.screenshot({ path: process.env.GRIP_SHOT, clip: { x: Math.max(0, g.x - 20), y: Math.max(0, g.y - 20), width: Math.min(700, g.width + 40), height: 160 } });
      }
      // Resized from its corner grip, the box stays on the same part of the page.
      // Zoomed out so the whole page, and its grip, is on screen.
      await p.mouse.move(700, 500);
      await p.keyboard.down("Control");
      for (let i = 0; i < 4; i++) await p.mouse.wheel(0, 200);
      await p.keyboard.up("Control");
      await p.waitForTimeout(400);
      const pageImg = p.locator("img.source-image").last();
      const where = async () => {
        const i = (await pageImg.boundingBox())!;
        const r = (await p.locator(".region").first().boundingBox())!;
        return { x: (r.x - i.x) / i.width, y: (r.y - i.y) / i.height, w: r.width / i.width, i };
      };
      const was = await where();
      const grip = p.locator(".page-resize .video-resize-grip").last();
      const gb = (await grip.boundingBox())!;
      await p.mouse.move(gb.x + gb.width / 2, gb.y + gb.height / 2);
      await p.mouse.down();
      await p.mouse.move(gb.x + 200, gb.y + 100, { steps: 8 });
      await p.mouse.up();
      await until(async () => ((await where()).i.width > was.i.width + 50 ? true : undefined), 8000, "the page wider");
      await p.waitForTimeout(800);
      const now = await where();
      assert.ok(Math.abs(now.x - was.x) < 0.01 && Math.abs(now.y - was.y) < 0.01 && Math.abs(now.w - was.w) < 0.01, `the box stays put on the page: ${JSON.stringify({ was, now })}`);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-FOUND-BY: a page added from a card has a line back to it", () => {
  test("the line runs from the finding card's right side to the added card", async () => {
    const p = await open("/c/fndl0001", 1600, 1000);
    try {
      const line = p.locator('path[data-found="fb"]');
      await line.waitFor({ state: "attached", timeout: 10000 });
      const b = (await line.boundingBox())!;
      const fa = (await p.locator('[data-card-id="fa"]').boundingBox())!;
      const fb = (await p.locator('[data-card-id="fb"]').boundingBox())!;
      // The box takes in the line's stroke, a few pixels wide on screen.
      assert.ok(Math.abs(b.x - (fa.x + fa.width)) < 7, `starts at the finder's right side (${JSON.stringify({ b, fa, fb })})`);
      assert.ok(Math.abs(b.x + b.width - fb.x) < 7, "ends at the added card");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-HOME-HEAD-PHONE: on a phone the header's links never run over the name", () => {
  test("too narrow for one line, every link is clear of the name and inside the window", async () => {
    // The test server has no accounts (no Sign up | Sign in): narrower than any phone, so the links still overflow one line.
    const p = await open("/papers", 250, 812, { touch: true });
    try {
      await p.locator(".home-links a").first().waitFor({ timeout: 10000 });
      const r = await p.evaluate(() => {
        const name = document.querySelector(".home-head h1")!.getBoundingClientRect();
        return { name: name.right, links: [...document.querySelectorAll<HTMLElement>(".home-links a")].filter((a) => a.offsetWidth).map((a) => { const b = a.getBoundingClientRect(); return { t: a.textContent, l: b.left, r: b.right, top: b.top, bottom: b.bottom }; }), nameTop: name.top, nameBottom: name.bottom };
      });
      for (const l of r.links) {
        const beside = l.top < r.nameBottom && l.bottom > r.nameTop;
        assert.ok(!beside || l.l >= r.name, `${l.t} clear of the name: ${JSON.stringify(r)}`);
        assert.ok(l.r <= 250, `${l.t} inside the window`);
      }
    } finally {
      await p.context().close();
    }
  });
});

describe("F-PAPERS: the Papers page lists today's papers, each opening in Saseo", () => {
  test("most upvoted first, only arXiv papers, and a click anywhere on one opens it in a new canvas", async () => {
    const p = await open("/papers", 1200, 900);
    try {
      const rows = p.locator(".paper-row");
      await rows.first().waitFor({ timeout: 10000 });
      assert.deepEqual(await p.locator(".paper-name").allTextContents(), ["A Paper About Closure Phases", "A Smaller Paper"]);
      assert.equal((await rows.first().locator(".paper-who").textContent())?.trim(), "A Lab");
      assert.ok(!(await rows.first().textContent())?.includes("▲"), "no vote count");
      // Comments and the paper's page on a line of their own, under the lab, however long its name.
      assert.equal((await rows.first().locator(".paper-links").textContent())?.trim(), "2 comments · Hugging Face ↗");
      const [who, links] = await rows.first().evaluate((r) => [".paper-who", ".paper-links"].map((q) => r.querySelector(q)!.getBoundingClientRect().top));
      assert.ok(links > who, "the links on the second line");
      assert.equal(await rows.first().locator(".paper-summary").textContent(), "Phases that cancel the noise.");
      assert.equal(await rows.first().locator(".paper-open .bi-diagram-3").count(), 1);
      assert.match((await rows.first().locator("a.paper-comments").getAttribute("href")) ?? "", /^https:\/\/huggingface\.co\/papers\/.+#community$/);
      assert.match((await rows.first().locator("a.paper-source").getAttribute("href")) ?? "", /^https:\/\/huggingface\.co\/papers\/[^#]+$/);
      // Nearly all of the row opens it in Saseo (its thumbnail, title and summary); only the small links go elsewhere.
      const under = await rows.first().evaluate((row) =>
        [".paper-thumb", ".paper-name", ".paper-summary", ".paper-source", ".paper-comments"].map((q) => {
          const r = row.querySelector(q)!.getBoundingClientRect();
          return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest("a")?.className ?? "";
        }),
      );
      assert.deepEqual(under.map((c) => c.split(" ")[0]), ["paper-open", "paper-open", "paper-open", "paper-source", "paper-comments"]);
      // A link, so it opens in a new tab too: a fresh canvas, named for the paper, that reads and maps it.
      const href = new URL((await rows.first().locator("a.paper-open").getAttribute("href"))!, p.url());
      assert.equal(href.pathname, "/go");
      assert.equal(href.searchParams.get("map"), "1");
      assert.equal(href.searchParams.get("name"), "A Paper About Closure Phases");
      assert.match(href.searchParams.get("start") ?? "", /^https:\/\/arxiv\.org\/abs\//);
      // What the new canvas shows first, in order: never the empty canvas's prompt while the paper is on its way.
      await p.evaluate(() => {
        const seen: string[] = ((window as unknown as { __seen: string[] }).__seen = []);
        new MutationObserver(() => {
          const now = document.querySelector(".empty") ? (document.body.innerText.includes("Fetching") ? "both" : "empty") : document.body.innerText.includes("Fetching") ? "fetching" : "";
          if (now && seen.at(-1) !== now) seen.push(now);
        }).observe(document.body, { childList: true, subtree: true, characterData: true });
      });
      // A click on the title, as a first-time visitor would, opens it.
      const t = (await rows.first().locator(".paper-name").boundingBox())!;
      await p.mouse.click(t.x + t.width / 2, t.y + t.height / 2);
      await p.waitForURL(/\/c\/[a-z0-9]+/, { timeout: 10000 });
      await until(async () => ((await p.evaluate(() => (window as unknown as { __seen: string[] }).__seen)) ?? []).length > 0 || undefined, 8000, "something shown");
      const seen = await p.evaluate(() => (window as unknown as { __seen: string[] }).__seen);
      assert.equal(seen[0], "fetching", `the paper is shown arriving first: ${seen.join(", ")}`);
      assert.ok(!seen.includes("both"), `no prompt beside it: ${seen.join(", ")}`);
      const id = /\/c\/([a-z0-9]+)/.exec(p.url())![1];
      const name = await until(async () => ((await s.api("GET", `/api/canvases/${id}`)).body as { name?: string }).name || undefined, 8000, "the canvas named");
      assert.equal(name, "A Paper About Closure Phases");
      // Its map is made on its own once the reading is in; the view stays on the paper, not slid over to the map.
      await until(async () => ((await s.api("GET", `/api/canvases/${id}`)).body as { items: { kind: string }[] }).items.some((i) => i.kind === "outline") || undefined, 60000, "the map made");
      await p.waitForTimeout(2500);
      const doc = (await p.locator(".doc-item").first().boundingBox())!;
      assert.ok(doc.x < 1200 && doc.x + doc.width > 0 && doc.y < 900 && doc.y + doc.height > 0, `the paper still in view: ${JSON.stringify(doc)}`);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-OFFLINE: a dropped connection is said plainly and recovered from", () => {
  test("the canvas can't be reached: a banner says so, not the browser's TypeError; it goes once it answers", async () => {
    const p = await open("/c/ntfy0001", 1200, 900);
    try {
      await p.locator(".stage").waitFor();
      let down = true;
      await p.route(/\/api\/canvases\/ntfy0001$/, (r) => (down ? r.abort("internetdisconnected") : r.continue()));
      await p.reload();
      await p.locator(".offline-banner").waitFor({ timeout: 8000 });
      assert.match((await p.locator(".offline-banner").textContent())!, /Lost the connection to Saseo/);
      assert.equal(await p.getByText(/TypeError/).count(), 0);
      if (process.env.OFFLINE_SHOT) await p.screenshot({ path: process.env.OFFLINE_SHOT });
      down = false;
      await p.locator(".offline-banner").waitFor({ state: "detached", timeout: 8000 });
    } finally {
      await p.context().close();
    }
  });
});

describe("F-NOTIFY: slow work done in another tab is announced; quick work isn't", () => {
  test("past 90 s it offers notifications; done while you're away, a notification and a count in the title", async () => {
    const p = await open("/c/ntfy0001", 1200, 900);
    try {
      // As text, so the test's compiler adds nothing to it: a stand-in for notifications, and a tab that can be hidden.
      await p.context().addInitScript({
        content: `
          window.__notes = []; window.__hidden = false;
          function FakeNote(title) { window.__notes.push(title); this.onclick = null; this.close = function () {}; }
          FakeNote.permission = "default";
          FakeNote.requestPermission = function () { FakeNote.permission = "granted"; return Promise.resolve("granted"); };
          Object.defineProperty(window, "Notification", { value: FakeNote, configurable: true, writable: true });
          Object.defineProperty(document, "hidden", { get: function () { return Boolean(window.__hidden); } });
        `,
      });
      await p.clock.install();
      await p.reload();
      await p.locator(".stage").waitFor();
      let release = () => {};
      const held = new Promise<void>((r) => (release = r));
      llm.on(/.*/, async () => {
        await held;
        return { ask: false, why: ["Because it is slow."], what: { gist: "Slow work.", details: [] }, here: [], name: "" };
      });
      void s.api("POST", "/api/canvases/ntfy0001/sources", { input: "Why is this slow?", x: 0, y: 0 });
      await until(async () => ((await state("ntfy0001")).some((i) => i.kind === "card" && i.stage !== "done") ? true : undefined), 8000, "work under way");
      // The page polls on timers, which the fake clock runs: a few seconds, and it sees the work.
      await p.clock.runFor(4000);
      await p.locator(".card-item").first().waitFor({ timeout: 8000 });
      assert.equal(await p.locator(".notify-offer").count(), 0, "not offered for quick work");
      await p.clock.fastForward(95_000);
      await p.clock.runFor(6000);
      await p.locator(".notify-offer").waitFor({ timeout: 8000 });
      if (process.env.NOTIFY_SHOT) await p.screenshot({ path: process.env.NOTIFY_SHOT });
      await p.locator(".notify-offer button", { hasText: "Notify me" }).click();
      await p.evaluate(() => ((window as unknown as Record<string, unknown>).__hidden = true));
      release();
      await until(async () => {
        await p.clock.runFor(1500);
        return (await p.evaluate(() => (window as unknown as { __notes: string[] }).__notes.length)) > 0 ? true : undefined;
      }, 20000, "a notification");
      assert.match((await p.evaluate(() => (window as unknown as { __notes: string[] }).__notes))[0], /is ready|has a question/);
      assert.match(await p.title(), /^\(\d\) /, "a count in the title");
      await p.evaluate(() => {
        (window as unknown as Record<string, unknown>).__hidden = false;
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await until(async () => (!/^\(/.test(await p.title()) ? true : undefined), 5000, "the count cleared");
    } finally {
      llm.reset();
      await p.context().close();
    }
  });
});

describe("F-THEME: light or dark, picked on the profile page", () => {
  test("Dark and Light override the system, kept in this browser; System gives it back", async () => {
    const p = await open("/profile#preferences", 1200, 900);
    try {
      const bg = () => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
      await p.locator(".theme-picker").waitFor();
      await p.locator(".theme-picker button", { hasText: "Dark" }).click();
      assert.equal(await bg(), "rgb(22, 22, 21)", "dark");
      await p.reload();
      await p.locator(".theme-picker").waitFor();
      await until(async () => ((await bg()) === "rgb(22, 22, 21)" ? true : undefined), 5000, "still dark after a reload");
      assert.equal(await p.locator('.theme-picker button[aria-checked="true"]').textContent(), " Dark");
      await p.locator(".theme-picker button", { hasText: "Light" }).click();
      assert.equal(await bg(), "rgb(246, 245, 241)", "light");
      await p.emulateMedia({ colorScheme: "dark" });
      assert.equal(await bg(), "rgb(246, 245, 241)", "light, though the system is dark");
      await p.locator(".theme-picker button", { hasText: "System" }).click();
      assert.equal(await bg(), "rgb(22, 22, 21)", "the system's again");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-SECTIONS-RETRY: a section kept as written can be drawn again", () => {
  test("Try again beside it draws it", async () => {
    llm.on(/restructuring one section of a page/, { blocks: [{ shape: "facts", label: "Drawn now", from: ["P1"], items: ["It says a thing."] }] });
    const p = await open("/c/rtry0001", 1400, 900);
    try {
      const again = p.locator(".page-section button", { hasText: "Try again" });
      await again.waitFor({ timeout: 10000 });
      await again.click();
      await until(async () => ((await state("rtry0001")).find((i) => i.id === "rpg") as CardItem).sections?.[0]?.status === "done" || undefined, 15000, "drawn");
      await p.locator(".page-section", { hasText: "Drawn now" }).waitFor({ timeout: 10000 });
      assert.equal(await p.locator(".page-section button", { hasText: "Try again" }).count(), 0);
    } finally {
      llm.reset();
      await p.context().close();
    }
  });
});

describe("F-BOX: a list of things is a box of things, and one dragged out of it is a card", () => {
  test("the things run together in a box under its label; one dragged out and let go becomes a card there, one let go inside stays", async () => {
    const p = await open("/c/boxs0001", 1400, 900);
    try {
      const box = p.locator(".grown-box");
      await box.waitFor({ timeout: 10000 });
      assert.equal(await p.locator(".grown-box-of .grown-label").innerText(), "Authors");
      assert.equal((await box.innerText()).replace(/\s+/g, " ").trim(), "A Smith, B Jones, C Clark");
      assert.equal(await p.locator(".grown-fact-arrow").count(), 0, "no arrow into each thing");
      const thing = (name: string) => p.locator(".grown-thing", { hasText: name });
      const at = async (name: string) => {
        const r = (await thing(name).boundingBox())!;
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      };
      const before = (await state("boxs0001")).length;
      // Let go inside the box: nothing.
      let s = await at("A Smith");
      await p.mouse.move(s.x, s.y);
      await p.mouse.down();
      await p.mouse.move(s.x + 30, s.y, { steps: 4 });
      await p.mouse.up();
      await p.waitForTimeout(600);
      assert.equal((await state("boxs0001")).length, before, "let go inside the box, nothing is made");
      // Dragged out: lifted while dragged, a card where it's let go.
      s = await at("B Jones");
      const r = (await box.boundingBox())!;
      await p.mouse.move(s.x, s.y);
      await p.mouse.down();
      await p.mouse.move(s.x + 40, s.y + 40, { steps: 4 });
      await p.locator(".grown-thing-lifted", { hasText: "B Jones" }).waitFor({ timeout: 3000 });
      await p.mouse.move(r.x + r.width + 200, s.y + 60, { steps: 6 });
      // Lifted, not selected: no words are selected on the way, so no selection's menu comes up.
      assert.equal(await p.evaluate(() => String(window.getSelection() ?? "")), "", "no words selected by the drag");
      await p.mouse.up();
      const made = await until(async () => (await state("boxs0001")).find((i) => i.id !== "bx" && JSON.stringify(i).includes("B Jones")), 10000, "a card for B Jones");
      assert.ok((made as CardItem).x > 0, "placed out where it was let go, beside the paper");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-PATH-HOOKS: a path's hooks start under the step before, at every depth", () => {
  test("each hook's stem is just inside the first letter of the step above, and every arrowhead is as far from its words", async () => {
    const p = await open("/c/blks0001", 1600, 1000);
    try {
      const steps = p.locator(".grown-path-step");
      await steps.nth(5).waitFor({ timeout: 10000 });
      const rows = await steps.evaluateAll((els) =>
        els.map((el) => {
          const words = el.querySelector(".grown-piece")!.getBoundingClientRect();
          const hook = el.querySelector("svg.bend")?.getBoundingClientRect();
          return { words: words.left, stem: hook ? hook.left + (hook.width * 3) / 22 : null, tip: hook ? hook.left + (hook.width * 20) / 22 : null };
        }),
      );
      const scale = await p.evaluate(() => Number(getComputedStyle(document.querySelector(".stage > div") ?? document.body).getPropertyValue("--zoom")) || 1);
      for (let i = 1; i < rows.length; i++) {
        const off = (rows[i].stem! - rows[i - 1].words) / scale;
        assert.ok(off > 0 && off < 6, `step ${i + 1}'s hook starts just inside step ${i}'s words (${off.toFixed(1)}px)`);
        assert.ok(Math.abs((rows[i].words - rows[i].tip!) / scale - 5.8) < 1.5, `step ${i + 1}'s arrowhead sits the same distance from its words`);
      }
      assert.ok(rows[5].words > rows[3].words, "the staircase keeps going: deeper steps sit further in");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-ERRAND-CARD: an errand's card shows its plan as it runs", () => {
  for (const [w, h] of [[1400, 900], [412, 900]] as const) {
    test(`what was asked, then each step with what it found, the one going with a spinner (${w} wide)`, async () => {
      const p = await open("/c/errc0001", w, h, w < 500 ? { touch: true } : {});
      try {
        const e = p.locator(`${cardSel("er1")} .errand`);
        await e.waitFor({ timeout: 8000 });
        assert.match(await e.locator(".errand-ask").innerText(), /^Find episodes on attention/);
        const steps = e.locator(".errand-step");
        assert.equal(await steps.count(), 4);
        assert.deepEqual(
          await steps.evaluateAll((li) => li.map((x) => x.className.replace("errand-step ", ""))),
          ["done", "done", "doing", "waiting"],
        );
        assert.match(await steps.nth(0).innerText(), /find episodes on attention\s+12 episodes/);
        assert.equal(await steps.nth(2).locator(".spinner").count(), 1);
        assert.equal(await p.locator(`${cardSel("er1")} .sem-diagram, ${cardSel("er1")} .sem-shapes`).count(), 0, "no explanation drawn: it's an errand");
        if (process.env.MINI_SHOTS) await p.locator(cardSel("er1")).screenshot({ path: `${process.env.MINI_SHOTS}/errand-${w}.png` });
      } finally {
        await p.context().close();
      }
    });
  }
});

describe("F-SAME-DRAWN: a card asked for from two places, and cards joined", () => {
  test("a line into the card from each place it was asked, the words in both link to it, and joined cards share a dashed line with no head", async () => {
    const p = await open("/c/samd0001", 1600, 1000, { view: { x: 40, y: 40, scale: 0.5 } });
    try {
      await p.locator(cardSel("sd-pk")).waitFor({ timeout: 8000 });
      assert.equal(await p.locator('path.connector.descent[data-card="sd-pk"]').count(), 2, "a line from each place");
      const join = p.locator("path.connector.cross-link");
      assert.equal(await join.count(), 1);
      assert.equal(await join.getAttribute("data-join"), "sd-est sd-pk");
      assert.equal(await join.evaluate((el) => getComputedStyle(el).markerEnd), "none");
      assert.notEqual(await join.evaluate((el) => getComputedStyle(el).strokeDasharray), "none", "dashed");
      if (process.env.MINI_SHOTS) await p.screenshot({ path: `${process.env.MINI_SHOTS}/same-drawn.png` });
      assert.deepEqual(errorsOf(p), []);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-TITLE-ASK: the tab's title counts the questions waiting for you", () => {
  test("one question waiting: (1) before the canvas's own title", async () => {
    const p = await open("/c/askq0001", 1200, 800);
    try {
      await p.locator(".offscreen.asking").waitFor({ timeout: 8000 });
      await until(async () => ((await p.title()) === "(1) A question waiting · Saseo" ? true : undefined), 3000, `title: ${await p.title()}`);
    } finally {
      await p.context().close();
    }
  });
  test("none waiting: just the title", async () => {
    const p = await open("/c/lnam0001", 1200, 800);
    try {
      await p.waitForTimeout(1500);
      assert.equal(await p.title(), "Long name · Saseo");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-OFFSCREEN-ASK: a card waiting on your answer says so, off screen", () => {
  test("its marker says a question is waiting, with no spinner: it isn't being worked on", async () => {
    const p = await open("/c/askq0001", 1200, 800);
    try {
      const m = p.locator(".offscreen.asking");
      await m.waitFor({ timeout: 8000 });
      assert.equal(await m.locator(".offscreen-dir").innerText(), "↓");
      assert.match(await m.locator(".offscreen-words").innerText(), /^A question for you about “complex visibility”/);
      assert.equal(await m.locator(".spinner").count(), 0);
      // The warning sign instead: it waits on you (the user, 2026-12-30).
      assert.equal(await m.locator("i.bi-exclamation-triangle-fill").count(), 1);
      // One size for every marker, one line: they stack evenly.
      const b = (await m.boundingBox())!;
      assert.ok(b.height === 32 && b.width === 300, `one size: ${b.width}×${b.height}`);
      if (process.env.MINI_SHOTS) await p.screenshot({ path: `${process.env.MINI_SHOTS}/offscreen-ask.png`, clip: { x: b.x - 10, y: b.y - 10, width: b.width + 20, height: b.height + 20 } });
      assert.equal(await p.locator(".offscreen", { hasText: "Explaining" }).count(), 0);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-IMAGE-HEAD: a picture's header keeps its buttons in reach", () => {
  test("a long file name, or a taken-out page's long title, shortens with an ellipsis; turn and remove stay inside the header", async () => {
    const p = await open("/c/lnam0001", 1200, 800);
    try {
      for (const id of ["ln1", "ln2"]) {
        const grip = p.locator(`.image-grip[data-image-id="${id}"]`);
        await grip.waitFor();
        const g = (await grip.boundingBox())!;
        for (const sel of [".image-close", ".image-turn"]) {
          const b = (await grip.locator(sel).boundingBox())!;
          assert.ok(b.x >= g.x && b.x + b.width <= g.x + g.width + 1, `${id}: ${sel} is inside the header, not pushed past it`);
        }
      }
      assert.ok(await p.locator('.image-grip[data-image-id="ln2"] .image-name').evaluate((e) => e.scrollWidth > e.clientWidth), "a taken-out page's title is cut short too");
      const grip = p.locator('.image-grip[data-image-id="ln1"]');
      const name = grip.locator(".image-name");
      assert.ok(await name.evaluate((e) => e.scrollWidth > e.clientWidth), "the name is cut short");
      assert.equal(await name.getAttribute("title"), "f65cd634-b67c-4d78-9bb0-7d8128cf2964-1_all_35252.jpg", "the whole name on hover");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-MAP-PROGRESS: a map being made says what it's learning, big, with a clock", () => {
  test("the step, readings done, a running clock, the main things found so far, and its shape in words", async () => {
    const p = await open("/c/mprg0001", 1400, 900);
    try {
      const mp = p.locator('[data-outline-id="mp1"] .map-progress');
      await mp.waitFor({ timeout: 8000 });
      assert.match((await mp.locator(".mp-step").innerText()).trim(), /Reading it three times at once, for its shape: 2 of 3 done/);
      const [m, sec] = (await mp.locator(".mp-clock").innerText()).split(":").map(Number);
      assert.ok(m * 60 + sec >= 95, "how long it's been, from when it started");
      const first = await mp.locator(".mp-clock").innerText();
      await p.waitForTimeout(1300);
      assert.notEqual(await mp.locator(".mp-clock").innerText(), first, "the clock runs");
      assert.deepEqual(await mp.locator(".mp-chip").allInnerTexts(), ["Wind stress", "Ekman pumping", "Sverdrup flow"], "the reading that's found the most");
      assert.deepEqual(await mp.locator(".mp-why").allInnerTexts(), ["One cause splits into two currents."], "said once, not per reading");
      assert.match(await mp.locator(".mp-note").innerText(), /12,400 words/);
      assert.ok(parseFloat(await mp.first().locator(".mp-head").evaluate((e) => getComputedStyle(e).fontSize)) >= 16, "big enough to read while waiting");
      // Read part by part: the parts side by side, as many across as the map is wide.
      const sheet = p.locator('[data-outline-id="mp2"] .mp-part');
      await sheet.first().waitFor();
      const tops = await sheet.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
      assert.ok(tops.length === 6 && tops[1] === tops[2], `side by side: ${tops}`);
      if (process.env.MINI_SHOTS) await p.locator('[data-outline-id="mp2"]').screenshot({ path: `${process.env.MINI_SHOTS}/map-parts.png` });
    } finally {
      await p.context().close();
    }
  });
});

describe("F-MAP-SHAPES-VIDEO: a video is mapped in the same shape letters", () => {
  test("its map icon spells it from what was said, with the times, not the old fixed slots", async () => {
    llm.on(/taking notes on one part/, { notes: [{ name: "A thing it says", says: "what it says", quote: "", para: 0 }], relations: [] });
    llm.on(/Which one or two of these letters carry this piece/, { carry: [{ letter: "story", over: ["lights"], why: "one after another" }], main: [] });
    llm.on(
      /You'll spell a piece of writing in a small visual language/,
      `<map><glance>A review that builds to beam patterns.</glance><narrative purpose="How the review builds"><box id="n1" name="Three lights">and how they throw their beams</box><box id="n2" name="Beam patterns">come back later</box><story from="n1" to="n2"></story></narrative></map>`,
    );
    const p = await open("/c/vcal0001", 1600, 1000);
    try {
      await p.locator(".video-bar .video-map").click();
      const map = p.locator(".outline-item");
      await map.locator(".sp-node").nth(1).waitFor({ timeout: 20000 });
      assert.equal(await map.locator(".sem-story").count(), 1);
      const spelled = llm.asked.findLast((a) => /You'll spell a piece of writing/.test(a.system));
      assert.ok(spelled, "spelled, not mapped the old way");
      const noted = llm.asked.filter((a) => /taking notes on one part/.test(a.system));
      assert.ok(noted.some((a) => /\(0:00\) Today we look at three lights/.test(a.user)), "read from what was said, each stretch with its time");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-MAP-SHAPES-PAGE: Map it spells a linked page in the shape letters", () => {
  test("a page set against itself reads as two side by side with ⊣⊢ between; asked again, it's the same map", async () => {
    llm.on(/taking notes on one part/, { notes: [{ name: "A thing it says", says: "what it says", quote: "", para: 0 }], relations: [] });
    llm.on(/Which one or two of these letters carry this piece/, { carry: [{ letter: "versus", over: ["theory", "plastic"], why: "two sides" }], main: [] });
    llm.on(
      /You'll spell a piece of writing in a small visual language/,
      `<map><glance>How a gyre forms, set against what it gathers.</glance><narrative purpose="The gyre and what it gathers">
        <box id="n1" name="Wind makes the gyre">Ekman pumping turns the water</box>
        <box id="n2" name="Plastic gathers in it">in the middle, from ten countries</box>
        <box id="n3" name="A garbage patch">where the two meet</box>
        <versus a="n1" b="n2"></versus><story from="n2" to="n3"></story>
      </narrative></map>`,
    );
    const p = await open("/c/chnk0001", 1600, 1000);
    // Map it is the map icon in the card's own bar, next to its color; nothing hangs under the card.
    const mapBtn = p.locator(".card-tools .card-map-btn").first();
    assert.equal(await mapBtn.getAttribute("aria-label"), "Map it");
    assert.equal(await mapBtn.locator("i.bi-diagram-3").count(), 1, "the same icon as the PDF's and the video's");
    assert.equal(await p.locator(".map-it-btn").count(), 0);
    await mapBtn.click();
    const map = p.locator(".outline-item.chunk-map");
    await map.locator(".sp-node").nth(2).waitFor({ timeout: 20000 });
    const box = async (id: string) => (await map.locator(`.sp-node[data-node="${id}"]`).boundingBox())!;
    assert.ok(Math.abs((await box("n1")).y - (await box("n2")).y) < 2, "the two on one row");
    assert.equal(await map.locator(".sp-mark", { hasText: "vs" }).count(), 0, "no word: ⊣⊢");
    const gap = { l: (await box("n1")).x + (await box("n1")).width, r: (await box("n2")).x };
    const strokes = await map.locator(".sp-line-stroke").evaluateAll((ps) => ps.map((p) => { const b = p.getBoundingClientRect(); return { x0: b.x, x1: b.x + b.width, h: b.height }; }));
    // One from each box into its own wall: each touches one box's edge and stops in the gap.
    const meets = (b: { x0: number; x1: number; h: number }) => b.h > 20 && ((Math.abs(b.x0 - gap.l) < 3 && b.x1 < gap.r - 3) || (Math.abs(b.x1 - gap.r) < 3 && b.x0 > gap.l + 3));
    assert.equal(strokes.filter(meets).length, 2, "⊣⊢ between them");
    assert.equal(await map.locator(".sem-story").count(), 1, "one leads straight down to the next: a story arrow");
    // A map is a card: a solid surface under its boxes, not the canvas showing through.
    assert.notEqual(await map.evaluate((e) => getComputedStyle(e).backgroundColor), "rgba(0, 0, 0, 0)");
    // Asked again, it's the same map.
    await p.locator('.card-tools .card-map-btn.on[aria-label="Its map"]').evaluate((b: HTMLElement) => b.click());
    assert.equal((await state("chnk0001")).filter((i) => i.kind === "outline").length, 1);
    // A map is a card: words selected in a box are explained, with the box as context, beside the map.
    await map.locator('.sp-node[data-node="n2"] .sp-says').evaluate((el) => {
      const r = document.createRange();
      r.selectNodeContents(el.firstChild!);
      const sel = window.getSelection()!;
      sel.removeAllRanges();
      sel.addRange(r);
      el.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    });
    await map.locator(".sp-explain").click();
    const explained = await until(async () => (await state("chnk0001")).find((i) => i.kind === "card" && i.selection === "in the middle, from ten countries") as CardItem | undefined, 8000, "the card for the selected words");
    assert.match(explained.context ?? "", /Plastic gathers in it/);
    // The card remembers its box, which lights up and goes to it.
    assert.deepEqual(explained.mapAt?.node, "n2");
    await map.locator('.sp-node.lit[data-node="n2"] .sp-cards', { hasText: "Your card" }).waitFor({ timeout: 8000 });
    // And a box has the card's own +: the same palette, and what grows stays in the box, with the map as context.
    let asked = "";
    llm.on(/They pointed at one piece and asked for more right there/, (q) => {
      asked = q.user;
      return { items: ["Trade winds and westerlies turn it", "Coriolis bends it"] };
    });
    await map.locator('.sp-node[data-node="n1"] .grow-btn').click();
    await map.locator('.sp-node[data-node="n1"] .grow-menu button', { hasText: "Say more" }).click();
    await map.locator('.sp-node[data-node="n1"] .grown', { hasText: "Coriolis bends it" }).waitFor({ timeout: 8000 });
    // What grew is detail: no bigger and no brighter than the point's own gist.
    const look = await map.evaluate(() => {
      const node = document.querySelector('.sp-node[data-node="n1"]')!;
      const says = node.querySelector(".sp-says");
      const text = [...node.querySelectorAll(".grown *")].find((e) => e.childElementCount === 0 && e.textContent?.includes("Coriolis"))!;
      return [says, text].map((el) => el && { size: parseFloat(getComputedStyle(el).fontSize), color: getComputedStyle(el).color });
    }).then(([says, grown]) => ({ says, grown: grown! }));
    assert.ok(look.says, "the point has its gist");
    assert.ok(look.grown.size <= look.says!.size, `grown ${look.grown.size}px vs gist ${look.says!.size}px`);
    assert.equal(look.grown.color, look.says!.color);
    assert.match(asked, /Wind makes the gyre: Ekman pumping turns the water/, "the box is the piece");
    assert.match(asked, /Plastic gathers in it is set against|is set against/, "the whole map is the explanation");
    const grown = ((await state("chnk0001")).find((i) => i.kind === "outline") as { ext?: { at: string; status: string }[] }).ext ?? [];
    assert.deepEqual(grown.map((e) => [e.at, e.status]), [["n1", "done"]]);
    // And it can be asked about, as a card is: the answer comes from the map and its page.
    let about = "";
    llm.on(/conversation box on a card/, { kind: "answer", request: "x" });
    llm.on(/talking with a curious/, (q) => {
      about = q.system;
      return "The wind does, through **Ekman pumping**.";
    });
    const ask = map.locator(".sp-chat textarea.chat-input");
    await ask.fill("What drives the gyre?");
    await ask.press("Enter");
    await map.getByText("The wind does, through Ekman pumping.").waitFor({ timeout: 8000 });
    assert.match(about, /A map of/, "answered from the map");
    assert.match(about, /Wind makes the gyre/);
    if (process.env.SHOT) {
      await p.waitForTimeout(500);
      await p.screenshot({ path: process.env.SHOT });
    }
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-COURSES: where it's taught, course by course", () => {
  test("a chip names the course (its code, else its title) and then the school and teacher; two courses at one school are two chips", async () => {
    const p = await open("/c/crse0001");
    const card = p.locator(cardSel("k1"));
    await card.locator(".course-chip").first().waitFor();
    const chips = await card.locator(".course-chip").allTextContents();
    assert.deepEqual(chips.map((c) => c.replace(/\s+/g, " ").trim()), [
      "18.785 MIT",
      "Modular Forms and L-functions University of Minnesota, Garrett",
      "Real Analysis University of Minnesota",
      "249A Stanford University",
    ]);
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-PARTS: a formula's parts", () => {
  test("at most three a row, rows even (five is three and two), each row fed from above; a stand-in's math drawn as math", async () => {
    const p = await open("/c/part0001");
    const card = p.locator(cardSel("z1"));
    await card.locator(".sem-part").first().waitFor();
    const boxes = await card.locator(".sem-parts > .sem-part").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y })));
    const rows = [...new Set(boxes.map((b) => Math.round(b.y)))];
    assert.equal(rows.length, 2);
    assert.deepEqual(rows.map((y) => boxes.filter((b) => Math.round(b.y) === y).length), [3, 2]);
    // An arrow drops into every part, the second row's too.
    const heads = await card.locator(".sem-lines path[marker-end]").count();
    assert.ok(heads >= 5, `arrows into each part (${heads})`);
    // The stand-in shows its term, with the math drawn.
    const standin = card.locator(".sem-standin").first();
    assert.equal(await standin.locator(".katex").count(), 1, "math, not LaTeX");
    assert.doesNotMatch((await standin.textContent())!, /\\\(|\\Re/);
    // Clicked, its plain words and the choices for it sit together in one box.
    await standin.click();
    const menu = p.locator(".descend-wrap");
    await menu.locator(".descend-plain").waitFor({ timeout: 3000 });
    assert.equal(await menu.evaluate((m) => getComputedStyle(m).borderTopWidth), "1px");
    if (process.env.SHOT_PLAIN) await p.screenshot({ path: process.env.SHOT_PLAIN });
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-NAME-ROOM: a canvas's long name in the toolbar", () => {
  test("shown whole when there's room, cut short only when there isn't", async () => {
    for (const [w, whole] of [[1800, true], [1000, false]] as const) {
      const p = await open("/c/nlng0001", w, 700);
      await p.locator(".toolbar > .canvas-name", { hasText: "WorkX" }).waitFor();
      const got = await p.evaluate(() => {
        const n = document.querySelector<HTMLElement>(".toolbar > .canvas-name")!;
        const bar = document.querySelector<HTMLElement>(".toolbar")!;
        return { cut: n.scrollWidth > n.clientWidth + 1, over: bar.scrollWidth > bar.clientWidth + 1 };
      });
      if (process.env.SHOT_NAME) await p.screenshot({ path: process.env.SHOT_NAME.replace(".png", `${w}.png`), clip: { x: 0, y: 0, width: w, height: 60 } });
      assert.equal(got.cut, !whole, `at ${w}: ${JSON.stringify(got)}`);
      assert.equal(got.over, false, `the buttons all fit at ${w}`);
      await p.context().close();
    }
  });
});

describe("F-SPINNER-ROUND: a section still being drawn", () => {
  test("its spinner stays round beside a long title, a little apart from it", async () => {
    const p = await open("/c/spin0001", 500, 800);
    await p.locator(cardSel("sp")).waitFor();
    // A section's spinner is drawn only while it's being written (a fixture's is failed by then): drawn here as a section's row draws it.
    const got = await p.evaluate(() => {
      const row = document.createElement("summary");
      row.style.cssText = "display: flex; width: 200px; font-size: 40px";
      row.innerHTML = '<span>2 Related Work; 3 WorkX Framework; 3.1 Harness Design</span><span class="spinner sec-spin"></span>';
      document.querySelector(".page-section")!.appendChild(row);
      const [t, sp] = [row.firstElementChild!.getBoundingClientRect(), row.lastElementChild!.getBoundingClientRect()];
      return { w: sp.width, h: sp.height, gap: sp.left - t.right };
    });
    assert.ok(Math.abs(got.w - got.h) < 1 && got.gap >= 5, `round, apart: ${JSON.stringify(got)}`);
    await p.context().close();
  });
});

describe("F-SECTION-EDGES: a section's shapes share one left edge", () => {
  test("every shape's label starts at one edge, its line 6px in, one step in from the section's heading", async () => {
    const p = await open("/c/spin0001", 900, 800);
    try {
      await p.locator(cardSel("sp")).waitFor();
      // Built as a section's body builds them: a facts block, a steps block and a parts block.
      const got = await p.evaluate(() => {
        const sec = document.querySelector(".page-section")!;
        const blocks = [
          '<div class="grown-facts"><div class="grown-label">Facts</div><div class="grown-facts-col"><div class="grown-fact"><span class="grown-fact-arrow"></span><span class="grown-piece">One</span></div></div></div>',
          '<div class="grown-steps"><div class="grown-label">Steps</div><div class="grown-step"><span class="grown-numeral">1</span><span class="grown-piece">One</span></div></div>',
          '<div class="grown-parts"><div class="grown-label">Parts</div><div class="grown-parts-row"><div class="grown-part">One</div></div></div>',
        ];
        sec.insertAdjacentHTML("beforeend", blocks.map((h) => `<div class="page-block"><div class="grown page-block">${h}</div></div>`).join(""));
        const head = Math.round(sec.querySelector("summary")!.getBoundingClientRect().left);
        const labels = [...sec.querySelectorAll(".grown-label")].slice(-3).map((e) => Math.round(e.getBoundingClientRect().left));
        const lines = [[...sec.querySelectorAll(".grown-facts-col")].pop()!, [...sec.querySelectorAll(".grown-step")].pop()!].map((e) => Math.round(e.getBoundingClientRect().left));
        return { head, labels, lines };
      });
      assert.equal(new Set(got.labels).size, 1, `labels at one edge: ${got.labels}`);
      assert.equal(got.labels[0] - got.head, 14, `one step in from the heading: ${JSON.stringify(got)}`);
      for (const l of got.lines) assert.equal(l - got.labels[0], 6, `each line 6px in: ${JSON.stringify(got)}`);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-HEAD-PAN: on a phone, a finger dragged on a card's head pans", () => {
  test("the view moves, the card stays, and nothing opens", async () => {
    const p = await open("/c/tapt0001", 390, 844, { touch: true, view: { x: 10, y: 60, scale: 0.9 } });
    try {
      const card = p.locator(cardSel("t1"));
      await card.waitFor();
      const before = (await s.api("GET", "/api/canvases/tapt0001")).body.items.find((i: { id: string }) => i.id === "t1");
      const h = (await card.locator(".card-head").boundingBox())!;
      const [x, y] = [Math.min(h.x + h.width - 30, 300), h.y + 6];
      const world = () => p.locator(".world").first().evaluate((e) => getComputedStyle(e).transform);
      const was = await world();
      const cdp = await p.context().newCDPSession(p);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      for (let k = 1; k <= 6; k++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + k * 30 }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await p.waitForTimeout(500);
      assert.notEqual(await world(), was, "the view panned");
      const after = (await s.api("GET", "/api/canvases/tapt0001")).body.items.find((i: { id: string }) => i.id === "t1");
      assert.deepEqual([after.x, after.y], [before.x, before.y], "the card didn't move");
      assert.equal(await p.locator(".max-page").count(), 0, "nothing opened in the panel");
      // From its title too, not only its buttons.
      const t = (await card.locator(".sem-title").first().boundingBox())!;
      const [tx, ty] = [Math.min(t.x + 40, 300), t.y + t.height / 2];
      const was2 = await world();
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: tx, y: ty }] });
      for (let k = 1; k <= 6; k++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: tx, y: ty + k * 30 }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await p.waitForTimeout(500);
      assert.notEqual(await world(), was2, "panned from its title");
      assert.equal(await p.locator(".max-page").count(), 0, "still nothing opened");
    } finally {
      await p.context().close();
    }
  });
  test("far out, a finger dragged across a card pans and opens nothing; a tap opens it", async () => {
    const p = await open("/c/tapt0001", 390, 844, { touch: true, view: { x: 120, y: 200, scale: 0.09 } });
    try {
      const card = p.locator(cardSel("t1"));
      await card.locator(".far-box").waitFor({ state: "attached" });
      const b = (await card.boundingBox())!;
      const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
      const world = () => p.locator(".world").first().evaluate((e) => getComputedStyle(e).transform);
      const was = await world();
      const cdp = await p.context().newCDPSession(p);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      for (let k = 1; k <= 8; k++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + k * 20, y: y + k * 25 }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await p.waitForTimeout(600);
      assert.notEqual(await world(), was, "the view panned");
      assert.equal(await p.locator(".max-page").count(), 0, "no panel after a pan");
      const c = (await card.boundingBox())!;
      await p.touchscreen.tap(c.x + c.width / 2, c.y + c.height / 2);
      await p.locator(".max-page").waitFor({ timeout: 3000 });
    } finally {
      await p.context().close();
    }
  });
});

describe("F-TERM-TAP: a marked word, tapped on a phone", () => {
  test("offers to explain it, as clicking it does", async () => {
    const p = await open("/c/tapt0001", 390, 844, { touch: true, view: { x: 10, y: 60, scale: 0.9 } });
    await p.locator(cardSel("t1")).waitFor();
    const term = p.locator(`${cardSel("t1")} [data-a="why-0"] .sem-term`);
    await term.waitFor();
    // Its menu, straight away: not the reading sheet a tap elsewhere on the card opens.
    await term.tap();
    await p.locator(".descend-wrap").first().waitFor({ timeout: 3000 });
    assert.equal(await p.locator(".reader").count(), 0, "no reading sheet");
    // A phone puts its caret in the word tapped, a selection change reported a moment later: the menu stays.
    await term.evaluate((el) => window.getSelection()!.collapse(el.firstChild ?? el, 0));
    await p.waitForTimeout(800);
    assert.equal(await p.locator(".descend-wrap").count(), 1, "still open after the tap's selection change");
    // Its choices in one box, a caret on top pointing at the word.
    const boxed = await p.evaluate(() => {
      const m = document.querySelector(".descend-wrap")!;
      const w = document.querySelector('[data-a="why-0"] .sem-term')!.getBoundingClientRect();
      const r = m.getBoundingClientRect();
      const c = getComputedStyle(m, "::before");
      const x = r.x + parseFloat(c.left) + 6;
      return { border: getComputedStyle(m).borderTopWidth, caret: x >= w.x - 2 && x <= w.right + 2, gap: r.y - w.bottom };
    });
    assert.ok(boxed.border === "1px" && boxed.caret && boxed.gap > 4 && boxed.gap < 20, `boxed, caret on the word: ${JSON.stringify(boxed)}`);
    if (process.env.SHOT_TAP0) await p.screenshot({ path: process.env.SHOT_TAP0 });
    // In the reading sheet too, the same menu, there at the word.
    await p.keyboard.press("Escape");
    await p.locator(`${cardSel("t1")} .sem-step, ${cardSel("t1")} .sem-desc`).last().tap();
    await p.locator(".reader-body .sem-term").waitFor({ timeout: 3000 });
    await p.waitForTimeout(600);
    await p.locator(".reader-body .sem-term").tap();
    const menu = p.locator(".reader .descend-wrap");
    await menu.waitFor({ timeout: 3000 });
    const [w, m] = [await p.locator(".reader-body .sem-term").boundingBox(), await menu.boundingBox()];
    assert.ok(m!.y > w!.y && m!.y - (w!.y + w!.height) < 40, `under the word: ${JSON.stringify({ w, m })}`);
    if (process.env.SHOT_TAP) await p.screenshot({ path: process.env.SHOT_TAP });
    await menu.getByRole("menuitem", { name: "Highlight" }).tap();
    await menu.waitFor({ state: "detached", timeout: 3000 });
    await until(async () => (await s.api("GET", "/api/canvases/tapt0001")).body.items.some((i: { highlights?: unknown[] }) => i.highlights?.length), 5000, "highlighted from the sheet");
    await p.context().close();
  });
});

describe("F-READER-GLOSS: a word in the glossary, tapped in the phone's reader", () => {
  test("shows what it means, there at the word, as a tap on the card does", async () => {
    const p = await open("/c/glrd0001", 390, 844, { touch: true, view: { x: 10, y: 60, scale: 0.9 } });
    try {
      await p.locator(`${cardSel("gl1")} .glossed`).waitFor();
      await p.locator(`${cardSel("gl1")} .sem-step, ${cardSel("gl1")} .sem-desc, ${cardSel("gl1")} [data-a="why-0"]`).last().tap();
      const word = p.locator(".reader-body .glossed");
      await word.waitFor({ timeout: 3000 });
      await p.waitForTimeout(600);
      await word.tap();
      const pop = p.locator(".reader .gloss-pop");
      await pop.getByText("Where a wave reaches land.").waitFor({ timeout: 3000 });
      const [w, m] = [(await word.boundingBox())!, (await pop.boundingBox())!];
      assert.ok(m.y > w.y && m.y - (w.y + w.height) < 40, `under the word: ${JSON.stringify({ w, m })}`);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-GLOSS-ON-SCREEN: on a phone, a word's definition in the panel fits on the screen", () => {
  test("tapped near the right, its popup is pulled back inside the screen", async () => {
    const p = await open("/c/glrd0001", 390, 844, { touch: true, view: { x: 10, y: 60, scale: 0.9 } });
    try {
      await p.locator(cardSel("gl1")).locator(".max-btn").first().tap();
      const word = p.locator(".max-page .glossed").first();
      await word.waitFor({ timeout: 5000 });
      const wb = (await word.boundingBox())!;
      assert.ok(wb.x > 390 - 320, `the word is far enough right for a 320-wide popup to run off: ${wb.x}`);
      await word.tap();
      const pop = p.locator(".max-page .gloss-pop");
      await pop.getByText("Where a wave reaches land.").waitFor({ timeout: 3000 });
      const m = (await pop.boundingBox())!;
      assert.ok(m.x >= 0 && m.x + m.width <= 390, `all on screen: ${m.x}..${m.x + m.width}`);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-READER-KIND: a kind card, read on a phone", () => {
  test("its steps keep their numerals beside them, and its neighbors have room between lines", async () => {
    const p = await open("/c/brif0001", 390, 844, { touch: true, view: { x: 10, y: -420, scale: 0.7 } });
    await p.locator(cardSel("bx")).waitFor();
    await p.locator(cardSel("bx")).getByText("Complete", { exact: true }).tap();
    await p.locator(`${cardSel("bx")} .sem-part-meaning`).first().tap();
    await p.locator(".reader-body .sem-part").first().waitFor({ timeout: 3000 });
    const got = await p.evaluate(() => {
      const step = getComputedStyle(document.querySelector(".reader-body .sem-tell-step")!);
      const part = getComputedStyle(document.querySelector(".reader-body .sem-part-meaning")!);
      return { display: step.display, lh: parseFloat(part.lineHeight), fs: parseFloat(part.fontSize) };
    });
    assert.equal(got.display, "flex", "the numeral beside its step");
    assert.ok(got.lh >= got.fs * 1.3, `room between lines: ${JSON.stringify(got)}`);
    if (process.env.SHOT_READ) await p.screenshot({ path: process.env.SHOT_READ });
    await p.context().close();
  });
});

describe("F-READER-ASIDE: an aside, read on a phone", () => {
  test("keeps its arrow in the room to its left, leading into each line", async () => {
    const p = await open("/c/askd0001", 390, 844, { touch: true, view: { x: 10, y: 60, scale: 0.9 } });
    await p.locator(`${cardSel("ak1")} .grown-aside-row`).first().waitFor();
    await p.locator(`${cardSel("ak1")} [data-a="why-0"]`).first().tap({ position: { x: 20, y: 8 } });
    const row = p.locator(".reader-body .grown-aside-row").first();
    await row.waitFor({ timeout: 3000 });
    const { arrow, text } = await p.evaluate(() => {
      const r = document.querySelector(".reader-body .grown-aside-row")!;
      const [a, t] = [r.querySelector(".grown-arrow.aside")!.getBoundingClientRect(), r.lastElementChild!.getBoundingClientRect()];
      return { arrow: { x: a.x, w: a.width }, text: { x: t.x, w: t.width } };
    });
    assert.ok(arrow.w > 10 && arrow.x + arrow.w <= text.x + 1, `the arrow, left of the words: ${JSON.stringify({ arrow, text })}`);
    if (process.env.SHOT_READ) await p.screenshot({ path: process.env.SHOT_READ });
    await p.context().close();
  });
});

describe("F-LINK-TERM: a term that has a card, anywhere in the card", () => {
  test("goes to that card, not to explaining it again", async () => {
    const p = await open("/c/link0002");
    await p.locator(cardSel("t1")).waitFor();
    // The same term, in a different place than where it was selected.
    const term = p.locator(`${cardSel("t1")} [data-a="here-0"] .sem-term`);
    await term.waitFor();
    await term.hover();
    await until(async () => /on-link/.test((await p.locator(cardSel("t1")).getAttribute("class")) ?? ""), 3000, "the pointer");
    await term.click();
    await until(async () => /selected/.test((await p.locator(cardSel("t2")).getAttribute("class")) ?? ""), 3000, "went to its card");
    assert.equal(await p.locator(".descend").count(), 0, "no offer to explain it again");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });

  test("selected, the same words offer the way to their card instead of a second one", async () => {
    const p = await open("/c/link0002");
    await p.locator(cardSel("t1")).waitFor();
    // Select "Measure the wave height" as plain words: they hold the term, so it's not the same words.
    const select = (from: string, words: string) =>
      p.evaluate(([sel, w]) => {
        const el = document.querySelector(sel)!;
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let start: [Node, number] | null = null;
        let flat = "";
        const at: [Node, number][] = [];
        for (let n = walk.nextNode(); n; n = walk.nextNode()) for (let i = 0; i < n.textContent!.length; i++) (flat += n.textContent![i], at.push([n, i]));
        const i = flat.indexOf(w);
        start = at[i];
        const end = at[i + w.length - 1];
        const r = document.createRange();
        r.setStart(start[0], start[1]);
        r.setEnd(end[0], end[1] + 1);
        getSelection()!.removeAllRanges();
        getSelection()!.addRange(r);
        const b = r.getBoundingClientRect();
        return { x: b.right - 2, y: b.top + b.height / 2 };
      }, [from, words] as const);
    const pt = await select(`${cardSel("t1")} [data-a="here-0"]`, "wave height");
    await p.mouse.move(pt.x, pt.y);
    await p.mouse.up();
    await p.locator(cardSel("t1")).dispatchEvent("mouseup", { clientX: pt.x, clientY: pt.y });
    await p.getByRole("menuitem", { name: "Go to its card" }).click();
    await until(async () => /selected/.test((await p.locator(cardSel("t2")).getAttribute("class")) ?? ""), 3000, "went to its card");
    // Other words still offer an explanation.
    const pt2 = await select(`${cardSel("t1")} [data-a="here-0"]`, "coast");
    await p.locator(cardSel("t1")).dispatchEvent("mouseup", { clientX: pt2.x, clientY: pt2.y });
    await p.getByRole("menuitem", { name: "Explain" }).waitFor();
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-HIGHLIGHT: selected words can be highlighted, or noted, for the reader alone", () => {
  test("Highlight marks them and keeps them; selected again they offer Remove highlight; Note leaves a note about them", async () => {
    const p = await open("/c/hili0001");
    await p.locator(cardSel("h1")).waitFor();
    const pick = (words: string, piece = "here-0") =>
      p.evaluate(
        ([sel, w]) => {
          const el = document.querySelector(sel)!;
          const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          for (let n = walk.nextNode(); n; n = walk.nextNode()) {
            const i = n.textContent!.indexOf(w);
            if (i < 0) continue;
            const r = document.createRange();
            r.setStart(n, i);
            r.setEnd(n, i + w.length);
            getSelection()!.removeAllRanges();
            getSelection()!.addRange(r);
            const b = r.getBoundingClientRect();
            return { x: b.right - 2, y: b.top + b.height / 2 };
          }
          return null;
        },
        [`${cardSel("h1")} [data-a="${piece}"]`, words] as const,
      );
    const lit = () => p.evaluate(() => ((CSS as unknown as { highlights?: Map<string, Set<Range>> }).highlights?.get("highlighted")?.size ?? 0));
    let pt = (await pick("at the coast"))!;
    await p.locator(cardSel("h1")).dispatchEvent("mouseup", { clientX: pt.x, clientY: pt.y });
    await p.getByRole("menuitem", { name: "Highlight" }).click();
    const kept = await until(async () => ((await state("hili0001")).find((i) => i.id === "h1") as CardItem).highlights?.[0], 5000, "the highlight kept");
    assert.equal(kept.text, "at the coast");
    assert.equal(kept.piece, "here-0");
    await until(async () => (await lit()) === 1 || undefined, 3000, "painted");
    // Kept across a reload.
    await p.reload();
    await p.locator(cardSel("h1")).waitFor();
    await until(async () => (await lit()) === 1 || undefined, 5000, "painted after a reload");
    // Words inside it offer to take it off.
    pt = (await pick("coast"))!;
    await p.locator(cardSel("h1")).dispatchEvent("mouseup", { clientX: pt.x, clientY: pt.y });
    await p.getByRole("menuitem", { name: "Remove highlight" }).click();
    await until(async () => ((await state("hili0001")).find((i) => i.id === "h1") as CardItem).highlights?.length === 0 || undefined, 5000, "taken off");
    await until(async () => (await lit()) === 0 || undefined, 3000, "unpainted");
    // Undo puts it back.
    await p.keyboard.press("Control+z");
    await until(async () => ((await state("hili0001")).find((i) => i.id === "h1") as CardItem).highlights?.length === 1 || undefined, 5000, "undo puts it back");
    // A note about the words: beside the card, about them.
    pt = (await pick("wave height grows", "why-0"))!;
    await p.locator(cardSel("h1")).dispatchEvent("mouseup", { clientX: pt.x, clientY: pt.y });
    await p.getByRole("menuitem", { name: "Note" }).click();
    const box = p.locator(".note-item textarea").first();
    await box.waitFor({ timeout: 3000 });
    await box.fill("Check this against the 2004 data");
    await p.keyboard.press("Control+Enter");
    const note = await until(async () => (await state("hili0001")).find((i) => i.kind === "note") as NoteItem | undefined, 5000, "the note saved");
    assert.equal(note.text, "Check this against the 2004 data");
    assert.deepEqual(note.on, { id: "h1", key: "why-0", quote: "wave height grows" });
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-PICK-ABOUT: the words a menu is about, in one look", () => {
  test("a word in the glossary, picked: plain in its circle, without the glossary's underline", async () => {
    const p = await open("/c/glab0001");
    try {
      const card = p.locator(cardSel("ga1"));
      await card.locator(".glossed").first().waitFor({ timeout: 8000 });
      const pt = await p.evaluate((sel) => {
        const el = document.querySelector(sel)!;
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          const i = n.textContent!.indexOf("coast");
          if (i < 0) continue;
          const r = document.createRange();
          r.setStart(n, i);
          r.setEnd(n, i + 5);
          getSelection()!.removeAllRanges();
          getSelection()!.addRange(r);
          const b = r.getBoundingClientRect();
          return { x: b.right - 2, y: b.top + b.height / 2 };
        }
        return null;
      }, `${cardSel("ga1")} [data-a="here-0"]`);
      await card.dispatchEvent("mouseup", { clientX: pt!.x, clientY: pt!.y });
      const circle = card.locator(".descend-wrap .grow-menu .grow-circle");
      await circle.waitFor({ timeout: 3000 });
      assert.equal(await circle.innerText(), "coast");
      assert.equal(await circle.locator(":is(.glossed, .sem-term)").count(), 0, "one look: the circle");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-PICK-MENU: picked words get what's done with words; the shapes stay on the +", () => {
  test("explain, define (kept in the glossary, underlined after), highlight, note, or ask; the + grows and notes", async () => {
    const p = await open("/c/link0002");
    await p.locator(cardSel("t1")).waitFor();
    const pick = (words: string) =>
      p.evaluate(
        ([sel, w]) => {
          const el = document.querySelector(sel)!;
          const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          for (let n = walk.nextNode(); n; n = walk.nextNode()) {
            const i = n.textContent!.indexOf(w);
            if (i < 0) continue;
            const r = document.createRange();
            r.setStart(n, i);
            r.setEnd(n, i + w.length);
            getSelection()!.removeAllRanges();
            getSelection()!.addRange(r);
            const b = r.getBoundingClientRect();
            return { x: b.right - 2, y: b.top + b.height / 2 };
          }
          return null;
        },
        [`${cardSel("t1")} [data-a="here-0"]`, words] as const,
      );
    let pt = (await pick("coast"))!;
    await p.locator(cardSel("t1")).dispatchEvent("mouseup", { clientX: pt.x, clientY: pt.y });
    const menu = p.locator(`${cardSel("t1")} .descend-wrap .grow-menu`);
    await menu.waitFor();
    assert.match(await menu.locator(".grow-focus").innerText(), /coast/, "about the picked words");
    if (process.env.SHOT) await menu.screenshot({ path: process.env.SHOT });
    // What's done with words: explain, define, mark; the shapes grow from a piece, at its +.
    assert.deepEqual(await menu.getByRole("menuitem").allInnerTexts(), ["Explain", "Define", "Highlight", "Note"]);
    const iconAt = (name: string) => menu.getByRole("menuitem", { name }).evaluate((b) => {
      const i = b.querySelector("svg.grow-icon")!;
      return { stroke: getComputedStyle(i).stroke, gap: i.getBoundingClientRect().left - b.getBoundingClientRect().left };
    });
    assert.deepEqual(await iconAt("Explain"), await iconAt("Define"), "drawn alike");
    // Define: what the words mean, there, kept in the glossary; the words are underlined after.
    llm.on(/asked what they mean/, { means: "The edge where land meets the sea." });
    await menu.getByRole("menuitem", { name: "Define" }).click();
    const pop = p.locator(`${cardSel("t1")} .gloss-pop`);
    await pop.getByText("The edge where land meets the sea.").waitFor({ timeout: 5000 });
    const kept = await until(async () => ((await state("link0002")).find((i) => i.id === "t1") as CardItem).defined?.[0], 5000, "kept on the card");
    assert.deepEqual({ text: kept.text, means: kept.means }, { text: "coast", means: "The edge where land meets the sea." });
    const under = p.locator(`${cardSel("t1")} .glossed`).first();
    await under.waitFor({ timeout: 5000 });
    await p.keyboard.press("Escape");
    await pop.waitFor({ state: "detached" });
    await under.click();
    await pop.getByText("The edge where land meets the sea.").waitFor();
    // Its "In the glossary" opens the glossary at the word.
    await pop.getByRole("button", { name: "In the glossary" }).click();
    await pop.waitFor({ state: "detached" });
    assert.equal(await p.locator(".glossary-panel input").inputValue(), "coast");
    await p.locator(".glossary-panel").getByText("The edge where land meets the sea.").waitFor();
    await p.keyboard.press("Escape");
    await p.locator(".glossary-panel").waitFor({ state: "detached" });
    // The canvas's glossary lists it.
    await p.getByRole("button", { name: /^Glossary · / }).click();
    await p.locator(".glossary-panel").getByText("The edge where land meets the sea.").waitFor();
    // Find takes the same place: opening it closes the glossary, and the glossary closes it.
    await p.getByRole("button", { name: "Find on this canvas" }).click();
    await p.locator(".glossary-panel").waitFor({ state: "detached" });
    await p.getByRole("button", { name: /^Glossary · / }).click();
    await p.locator(".find-panel:not(.glossary-panel)").waitFor({ state: "detached" });
    // And taken out again: off the card, its underline gone.
    await p.locator(".glossary-panel").getByRole("button", { name: "Take coast out of the glossary" }).click();
    await until(async () => !((await state("link0002")).find((i) => i.id === "t1") as CardItem).defined?.length, 5000, "off the card");
    await p.locator(`${cardSel("t1")} .glossed`).first().waitFor({ state: "detached" });
    await p.keyboard.press("Escape");
    await p.mouse.click(5, 300);
    // The + on the piece has the shapes, and a note of your own.
    const plus = p.locator(`${cardSel("t1")} [data-a="here-0"] .grow-btn`).first();
    await plus.click();
    const row = p.locator(`${cardSel("t1")} .grow-row .grow-menu`);
    await row.getByRole("menuitem", { name: "Say more" }).waitFor();
    await row.getByRole("menuitem", { name: "Note" }).waitFor();
    await row.getByRole("menuitem", { name: "Say more" }).click();
    const grown = await until(async () => ((await state("link0002")).find((i) => i.id === "t1") as CardItem).ext?.find((e) => e.at === "here-0"), 5000, "grown at the piece");
    assert.equal(grown.shape, "aside");
    // The box at the foot asks the librarian, in the card's conversation.
    pt = (await pick("Measure"))!;
    await p.locator(cardSel("t1")).dispatchEvent("mouseup", { clientX: pt.x, clientY: pt.y });
    await menu.waitFor();
    await menu.locator(".grow-ask input").fill("what does this mean?");
    await menu.locator(".grow-ask input").press("Enter");
    const asked = await until(async () => ((await state("link0002")).find((i) => i.id === "t1") as CardItem).chat?.find((m) => m.role === "user"), 5000, "asked in the conversation");
    assert.equal(asked.text, "About “Measure”: what does this mean?");
    await p.context().close();
  });
});

describe("F-ZOOM-DROP: the zoom's percent drops down a slider", () => {
  test("up zooms in about the middle, down out; Reset goes back to 100%", async () => {
    const p = await open("/c/padd0001", 1500, 1000);
    const pct = p.locator(".zoom-drop > button");
    await pct.click();
    const slider = p.getByRole("dialog", { name: "Zoom" }).getByRole("slider", { name: "Zoom" });
    await slider.waitFor();
    assert.equal(await slider.evaluate((e) => getComputedStyle(e).writingMode), "vertical-lr", "standing up");
    if (process.env.SHOT) await p.getByRole("dialog", { name: "Zoom" }).screenshot({ path: process.env.SHOT });
    // The middle of the stage stays where it is as the zoom changes.
    const stage = (await p.locator(".stage").boundingBox())!;
    const mid = { x: stage.x + stage.width / 2, y: stage.y + stage.height / 2 };
    const card = p.locator(cardSel("pc"));
    const offset = async () => {
      const b = (await card.boundingBox())!;
      return { x: b.x - mid.x, y: b.y - mid.y, w: b.width };
    };
    const o1 = await offset();
    await slider.fill(String(Math.log(2)));
    await until(async () => (await pct.textContent()) === "200%", 3000, "200%");
    const o2 = await offset();
    assert.ok(Math.abs(o2.x - o1.x * 2) < 3 && Math.abs(o2.y - o1.y * 2) < 3, `about the middle: ${JSON.stringify({ o1, o2 })}`);
    await slider.press("ArrowDown");
    assert.notEqual(await pct.textContent(), "200%", "the keys move it too");
    await p.getByRole("dialog", { name: "Zoom" }).getByRole("button", { name: "Reset" }).click();
    await until(async () => (await pct.textContent()) === "100%", 3000, "back to 100%");
    // The magnifiers at its ends step it.
    await p.getByRole("dialog", { name: "Zoom" }).getByRole("button", { name: "Zoom in" }).click();
    await until(async () => (await pct.textContent()) === "125%", 3000, "the + steps in");
    await p.getByRole("dialog", { name: "Zoom" }).getByRole("button", { name: "Zoom out" }).click();
    await p.getByRole("dialog", { name: "Zoom" }).getByRole("button", { name: "Zoom out" }).click();
    await until(async () => (await pct.textContent()) === "80%", 3000, "the − steps out");
    await p.keyboard.press("Escape");
    await p.getByRole("dialog", { name: "Zoom" }).waitFor({ state: "detached" });
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-CATEGORIZE: the cards moved into countries of their kinds, and back", () => {
  test("says it's sorting; the cards go into their kinds inside borders; split by what they say; off puts them back", async () => {
    llm.on(/wants to see what kinds of things are on it/, { groups: [{ name: "Waves", note: "About waves" }, { name: "Measures", note: "Sizes" }] });
    llm.on(/Put each thing in the group it fits best/, (a) => ({ groups: a.user.split("The things:\n")[1].split("\n").map(() => 1) }));
    llm.on(/wants it split up/, { groups: [{ name: "Tall ones", note: "Big" }, { name: "Short ones", note: "Small" }] });
    // A note left on a card: it goes with its card, and isn't sorted on its own (nor asked about again and again).
    await s.api("POST", "/api/canvases/link0002/notes", { text: "Check the tall one", x: 0, y: -160, on: { id: "t1" } });
    const p = await open("/c/link0002");
    await p.locator(cardSel("t1")).waitFor();
    const where = async () => p.evaluate(() => Object.fromEntries([...document.querySelectorAll<HTMLElement>(".world [data-card-id]")].map((el) => [el.dataset.cardId, `${el.style.left},${el.style.top}`])));
    const was = await where();
    await p.route("**/borders", async (r) => {
      await new Promise((ok) => setTimeout(ok, 600));
      await r.continue();
    });
    const toggle = async () => {
      await p.getByRole("button", { name: "Arrange" }).click();
      await p.getByRole("menuitemcheckbox", { name: "Categorize" }).click();
    };
    await toggle();
    await p.getByRole("status").filter({ hasText: "Sorting the cards by what they are" }).waitFor({ timeout: 300 });
    await p.locator(".country-name", { hasText: "Waves" }).waitFor({ timeout: 8000 });
    await p.unroute("**/borders");
    await p.getByRole("button", { name: "Arrange" }).click();
    assert.equal(await p.getByRole("menuitemcheckbox", { name: "Categorize" }).getAttribute("aria-checked"), "true");
    await p.keyboard.press("Escape");
    await until(async () => JSON.stringify(await where()) !== JSON.stringify(was), 5000, "the cards moved");
    let asked = 0;
    const count = (r: { url: () => string }) => void (/\/borders/.test(r.url()) && asked++);
    p.on("request", count);
    await p.waitForTimeout(2000);
    p.off("request", count);
    assert.ok(asked <= 2, `settled, not asking for its borders again and again (${asked} in 2 s)`);
    await p.locator(".country-head .split-btn").first().click();
    // Asked where it was pressed, as the + asks: under the Split button.
    const at = (await p.locator(".country-head .split-btn").first().boundingBox())!;
    const menu = (await p.locator(".split-menu").boundingBox())!;
    assert.ok(Math.abs(menu.x - at.x) < 40 && menu.y > at.y && menu.y - (at.y + at.height) < 30, "the ask opens under its button");
    if (process.env.SHOT_SPLIT) {
      await p.emulateMedia({ colorScheme: "dark" });
      await p.screenshot({ path: process.env.SHOT_SPLIT, clip: { x: Math.max(0, at.x - 200), y: Math.max(0, at.y - 80), width: 700, height: 300 } });
      await p.emulateMedia({ colorScheme: "light" });
    }
    await p.getByLabel(/Split Waves by/).fill("their height");
    await p.getByLabel(/Split Waves by/).press("Enter");
    await until(async () => llm.askedFor(/wants it split up/).some((a) => /Split it by: their height/.test(a.user)), 8000, "split by what they said");
    if (process.env.SHOT_CAT) {
      await p.emulateMedia({ colorScheme: "dark" });
      await p.getByRole("status").waitFor({ state: "detached", timeout: 5000 });
      await p.waitForTimeout(400);
      await p.screenshot({ path: process.env.SHOT_CAT });
      await p.emulateMedia({ colorScheme: "light" });
    }
    await p.getByRole("status").waitFor({ state: "detached", timeout: 5000 });
    // Each kind it was split into is a border of its own inside the country, its name inside the bottom of it.
    await p.locator(".country-zone").first().waitFor({ timeout: 5000 });
    const outer = (await p.locator(".country", { has: p.locator(".country-name", { hasText: "Waves" }) }).boundingBox())!;
    for (const zone of await p.locator(".country-zone").all()) {
      const z = (await zone.boundingBox())!;
      const label = (await zone.locator(".country-sub").boundingBox())!;
      assert.ok(z.x > outer.x && z.y > outer.y && z.x + z.width < outer.x + outer.width && z.y + z.height < outer.y + outer.height, "the kind's border is inside the country's");
      assert.ok(label.y >= z.y - 1 && label.y + label.height <= z.y + z.height + 1 && label.x >= z.x - 1 && label.x + label.width <= z.x + z.width + 1, "its name inside its border, not bleeding out");
      assert.ok(label.y + label.height >= z.y + z.height - 8, "at its bottom");
      // Nothing in it covers its name: no card, map, note, or picture's bar.
      const covered = await p.evaluate((r) => [...document.querySelectorAll<HTMLElement>(".card-item, .outline-item, .note-item, .image-grip, img.source-image, .doc-item")]
        .map((el) => el.getBoundingClientRect())
        .some((b) => b.left < r.x + r.width && r.x < b.right && b.top < r.y + r.height && r.y < b.bottom), label);
      assert.equal(covered, false, "its name is clear of what's in it");
    }
    // Its name is the same size on screen at any zoom, as the country's is: zoomed far out, too.
    const sub = p.locator(".country-sub").first();
    const before = (await sub.boundingBox())!.height;
    await p.mouse.move(800, 500);
    await p.keyboard.down("Control");
    for (let k = 0; k < 8; k++) await p.mouse.wheel(0, 400);
    await p.keyboard.up("Control");
    await until(async () => ((await p.evaluate(() => Number(getComputedStyle(document.querySelector(".country-sub")!).getPropertyValue("--zoom")))) < 0.2 ? true : null), 5000, "zoomed far out");
    assert.ok(Math.abs((await sub.boundingBox())!.height - before) < 2, `the same size: ${before} then ${(await sub.boundingBox())!.height}`);
    // Zoomed out, a name with no room above its border is written inside it, and no name lies on another country.
    if (process.env.SHOT_FAR) await p.screenshot({ path: process.env.SHOT_FAR });
    const heads = await p.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>(".country")].map((c) => {
        const r = c.getBoundingClientRect();
        const h = c.querySelector(".country-head")!.getBoundingClientRect();
        return { inside: c.classList.contains("name-inside"), c: { l: r.left, t: r.top, r: r.right, b: r.bottom }, h: { l: h.left, t: h.top, r: h.right, b: h.bottom } };
      }),
    );
    for (const [i, x] of heads.entries()) {
      if (x.inside) assert.ok(x.h.t >= x.c.t - 1 && x.h.l >= x.c.l - 1, "inside its own border");
      for (const [j, y] of heads.entries())
        if (i !== j) assert.ok(!(x.h.l < y.c.r && y.c.l < x.h.r && x.h.t < y.c.b && y.c.t < x.h.b), "a name never on another country");
    }
    // Unsplit puts it back together: one kind again, Split offered again; split once more for what follows. It works
    // even when an explanation already sits on what it explains (put there by hand, or by an older layout).
    const t1 = ((await s.api("GET", "/api/canvases/link0002")).body as CanvasState).items.find((i) => i.id === "t1") as CardItem;
    await s.api("POST", "/api/canvases/link0002/move", { moves: [{ id: "t2", x: t1.x + 40, y: t1.y + 40 }], free: true });
    const sent: { free?: boolean }[] = [];
    p.on("request", (r) => { if (r.method() === "POST" && r.url().endsWith("/link0002/move")) sent.push(r.postDataJSON()); });
    await p.getByRole("button", { name: "Unsplit" }).click();
    await until(async () => (await p.locator(".country-zone").count()) === 0, 5000, "the kinds' borders gone");
    assert.equal(await p.getByText(/Couldn't unsplit/).count(), 0, "unsplit isn't refused");
    assert.ok(sent.length && sent.every((b) => b.free), "the kinds' layout is put down as laid out, like Tidy up");
    await p.locator(".country-head .split-btn[aria-label='Split']").first().waitFor({ timeout: 5000 });
    await p.locator(".country-head .split-btn").first().click();
    await p.getByRole("menuitem", { name: "Into the kinds among them" }).click();
    await p.locator(".country-zone").first().waitFor({ timeout: 5000 });
    await p.getByRole("status").waitFor({ state: "detached", timeout: 5000 });
    // A kind it was split into splits too, from Split on its own name; its kinds are borders inside its border.
    const kinds = await p.locator(".country-zone").count();
    const subSplit = p.locator(".country-zone .country-sub .split-btn[aria-label='Split']").first();
    await subSplit.click();
    await p.getByRole("menuitem", { name: "Into the kinds among them" }).click();
    await until(async () => ((await p.locator(".country-zone").count()) > kinds ? true : null), 8000, "split again");
    await p.getByRole("status").waitFor({ state: "detached", timeout: 5000 });
    const nested = await p.evaluate(() => {
      const rs = [...document.querySelectorAll(".country-zone")].map((e) => e.getBoundingClientRect());
      return rs.some((a) => rs.some((b) => a !== b && b.left > a.left && b.top > a.top && b.right < a.right && b.bottom < a.bottom));
    });
    assert.ok(nested, "a kind's kinds inside its border");
    await p.locator(".country-zone .country-sub").getByRole("button", { name: "Unsplit" }).first().click();
    await until(async () => ((await p.locator(".country-zone").count()) === kinds ? true : null), 8000, "put back together");
    await p.getByRole("status").waitFor({ state: "detached", timeout: 5000 });
    // A country's name drags its cards together, the same way.
    const sorted = await where();
    const name = (await p.locator(".country-name", { hasText: "Waves" }).boundingBox())!;
    await p.mouse.move(name.x + 10, name.y + 10);
    await p.mouse.down();
    for (let i = 1; i <= 6; i++) await p.mouse.move(name.x + 10 + 40 * i, name.y + 10 + 20 * i);
    await p.mouse.up();
    const shift = (a: string, b: string) => a.split(",").map((v, i) => parseFloat(v) - parseFloat(b.split(",")[i])).join(",");
    await until(async () => {
      const now = await where();
      const ds = Object.keys(sorted).map((id) => shift(now[id], sorted[id]));
      return ds.every((d) => d === ds[0]) && ds[0] !== "0,0";
    }, 5000, "both moved by the same amount");
    // One card pushed out of line by hand...
    const nudged = (await p.locator(cardSel("t2")).boundingBox())!;
    await p.mouse.move(nudged.x + 40, nudged.y + 12);
    await p.mouse.down();
    for (let i = 1; i <= 6; i++) await p.mouse.move(nudged.x + 40 + 30 * i, nudged.y + 12 + 40 * i);
    await p.mouse.up();
    await until(async () => JSON.stringify((await where()).t2) !== JSON.stringify(sorted.t2), 3000, "pushed out of line");
    // Tidy up lines them up in their country again: back where categorizing put them.
    await p.getByRole("button", { name: "Arrange" }).click();
    await p.getByRole("menuitem", { name: "Tidy up" }).click();
    // Lined up as categorizing laid them out, from wherever they now start.
    const shape = (w: Record<string, string>) => {
      const [x0, y0] = w.t1.split(",").map(parseFloat);
      return Object.fromEntries(Object.entries(w).map(([id, v]) => [id, v.split(",").map((n, i) => parseFloat(n) - (i ? y0 : x0)).join(",")]));
    };
    await until(async () => JSON.stringify(shape(await where())) === JSON.stringify(shape(sorted)), 5000, "tidied into the same arrangement");
    await toggle();
    await until(async () => JSON.stringify(await where()) === JSON.stringify(was), 8000, "put back where they were");
    assert.equal(await p.locator(".country").count(), 0, "no borders once off");
    assert.deepEqual(errorsOf(p), []);
  });

  test("turned off while new cards are being sorted in: off at once, and the sorting under way dropped", async () => {
    llm.on(/wants to see what kinds of things are on it/, { groups: [{ name: "Waves", note: "About waves" }, { name: "Measures", note: "Sizes" }] });
    llm.on(/Put each thing in the group it fits best/, (a) => ({ groups: a.user.split("The things:\n")[1].split("\n").map(() => 1) }));
    const p = await open("/c/catq0001");
    try {
      await p.locator(cardSel("q1")).waitFor();
      const toggle = async () => {
        await p.getByRole("button", { name: "Arrange" }).click();
        await p.getByRole("menuitemcheckbox", { name: "Categorize" }).click();
      };
      await toggle();
      await p.locator(".country-name", { hasText: "Waves" }).waitFor({ timeout: 8000 });
      await p.getByRole("status").waitFor({ state: "detached", timeout: 5000 });
      // New cards keep arriving; sorting each in is slow.
      await p.route("**/borders", async (r) => {
        await new Promise((ok) => setTimeout(ok, 3000));
        await r.continue().catch(() => {});
      });
      await s.api("POST", "/api/canvases/catq0001/notes", { text: "A new thought", x: 3000, y: 3000 });
      await p.getByRole("status").filter({ hasText: "Sorting the new cards into their kinds" }).waitFor({ timeout: 5000 });
      await toggle();
      // Off right away, not after the sorting: the borders go well before it would have finished.
      await p.locator(".country-name").first().waitFor({ state: "detached", timeout: 2000 });
      await s.api("POST", "/api/canvases/catq0001/notes", { text: "Another thought", x: 3200, y: 3200 });
      // And it stays off once the dropped sorting comes back.
      await p.waitForTimeout(4000);
      assert.equal(await p.locator(".country").count(), 0, "still off");
      await p.getByRole("button", { name: "Arrange" }).click();
      assert.equal(await p.getByRole("menuitemcheckbox", { name: "Categorize" }).getAttribute("aria-checked"), "false");
      assert.equal(((await s.api("GET", "/api/canvases/catq0001/borders")).body as { on?: boolean }).on, false, "kept off");
    } finally {
      await p.context().close();
    }
  });

  test("a card's link in another kind stands in for it there: the panel's arrows go to it, and carry on from there", async () => {
    llm.on(/wants to see what kinds of things are on it/, { groups: [{ name: "Waves", note: "About waves" }, { name: "Measures", note: "Sizes" }] });
    llm.on(/Put each thing in the group it fits best/, (a) => ({ groups: a.user.split("The things:\n")[1].split("\n").map((l) => (/height/i.test(l) ? 2 : 1)) }));
    llm.on(/Categories aren't exclusive/, (a) => ({ also: a.user.split("The things:\n")[1].split("\n").map((l) => (/height/i.test(l) ? [1] : [])) }));
    const p = await open("/c/kind0001");
    await p.locator(cardSel("t1")).waitFor();
    await p.getByRole("button", { name: "Arrange" }).click();
    await p.getByRole("menuitemcheckbox", { name: "Categorize" }).click();
    const link = p.locator(".country-link", { hasText: "Wave height" });
    await link.waitFor({ timeout: 8000 });
    await p.getByRole("status").waitFor({ state: "detached", timeout: 5000 });
    await p.locator(cardSel("t1")).locator(".max-btn").click();
    const page = p.locator(".max-page");
    await page.locator(".panel-pad").waitFor();
    await page.locator(".panel-pad .pad-down").click();
    await until(async () => (await page.locator("[data-card-id]").first().getAttribute("data-card-id")) === "t2", 3000, "down, into the card its link stands in for");
    await page.locator(".panel-pad .pad-up").click();
    await until(async () => (await page.locator("[data-card-id]").first().getAttribute("data-card-id")) === "t1", 3000, "and up again from where its link is");
    assert.deepEqual(errorsOf(p), []);
    await p.keyboard.press("Escape");
    // A card made wide, so its country reaches into the other: the other is pushed clear, not left under it.
    const rects = () => p.locator(".country").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));
    const crossing = (cs: { x: number; y: number; w: number; h: number }[]) => cs.some((a, i) => cs.some((b, j) => j > i && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h));
    assert.equal(crossing(await rects()), false, "laid out apart");
    const t1 = (await state("kind0001")).find((i) => i.id === "t1") as CardItem;
    const t2 = (await state("kind0001")).find((i) => i.id === "t2") as CardItem;
    await s.api("POST", "/api/canvases/kind0001/move", { moves: [{ id: "t1", x: t2.x - 100, y: t2.y + 40 }], free: true });
    await until(async () => (await rects()).length === 2 && !crossing(await rects()) && ((await state("kind0001")).find((i) => i.id === "t1") as CardItem).y !== t1.y, 8000, "one country pushed clear of the other");
  });
});

describe("F-CATEGORIZE-PHONE", () => {
  test("on a phone, far out, countries' names wrap and the countries stay near", async () => {
    llm.on(/wants to see what kinds of things are on it/, { groups: [{ name: "Problems and well-posedness", note: "" }, { name: "Estimates and inequalities", note: "" }] });
    llm.on(/Put each thing in the group it fits best/, (a) => ({ groups: a.user.split("The things:\n")[1].split("\n").map((l) => (/height/i.test(l) ? 2 : 1)) }));
    llm.on(/Categories aren't exclusive/, (a) => ({ also: a.user.split("The things:\n")[1].split("\n").map(() => []) }));
    const p = await open("/c/kind0002", 390, 844);
    await p.locator(cardSel("t1")).waitFor();
    await p.getByRole("button", { name: "Arrange" }).click();
    await p.getByRole("menuitemcheckbox", { name: "Categorize" }).click();
    await p.locator(".country-name", { hasText: "Estimates" }).waitFor({ timeout: 8000 });
    await p.getByRole("status").waitFor({ state: "detached", timeout: 5000 });
    await p.mouse.move(200, 400);
    await p.keyboard.down("Control");
    for (let i = 0; i < 10; i++) await p.mouse.wheel(0, 300);
    await p.keyboard.up("Control");
    await p.waitForTimeout(600);
    const names = await p.locator(".country-head").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ x: r.x, w: r.width })));
    if (process.env.SHOT_MOBILE) {
      await p.emulateMedia({ colorScheme: "dark" });
      await p.screenshot({ path: process.env.SHOT_MOBILE });
    }
    for (const n of names) assert.ok(n.w <= 390 * 0.42 + 2, `a name no wider than its share of the screen (${n.w})`);
    // Moved by hand, far out: it stays where it's dropped, and the other country doesn't move.
    const heads = async () => p.locator(".country-head").evaluateAll((els) => els.map((e) => [e.textContent, Math.round(e.getBoundingClientRect().x), Math.round(e.getBoundingClientRect().y)] as const));
    const was = await heads();
    const first = (await p.locator(".country-head .country-name").first().boundingBox())!;
    await p.mouse.move(first.x + 10, first.y + 8);
    await p.mouse.down();
    for (let i = 1; i <= 6; i++) await p.mouse.move(first.x + 10 + 5 * i, first.y + 8 + 25 * i);
    await p.mouse.up();
    await p.waitForTimeout(800);
    const now = await heads();
    const dragged = now.find((h) => h[0] === was[0][0])!;
    assert.ok(Math.abs(dragged[1] - (was[0][1] + 30)) <= 3 && Math.abs(dragged[2] - (was[0][2] + 150)) <= 3, `stays where it's dropped (${JSON.stringify({ was: was[0], now: dragged })})`);
    for (const h of was.slice(1)) assert.deepEqual(now.find((x) => x[0] === h[0]), h, `${h[0]} didn't move`);
    const [a, b] = names.sort((x, y) => x.x - y.x);
    assert.ok(b.x - (a.x + a.w) < 120, `the next country close by (${b.x - (a.x + a.w)})`);
    assert.ok(b.x >= a.x + a.w - 2, "and not on top of it");
  });
});

describe("F-LINE-HOVER: pointing at a line", () => {
  test("zoomed out, lights the line and the cards at both its ends; closer in than about 70%, nothing", async () => {
    const p = await open("/c/kind0001");
    await p.locator(cardSel("t2")).waitFor();
    const lineAt = () =>
      p.evaluate(() => {
        const path = document.querySelector<SVGPathElement>('.connectors path.connector[data-card="t2"]')!;
        const pt = path.getPointAtLength(path.getTotalLength() / 2);
        const m = path.getScreenCTM()!;
        return { x: pt.x * m.a + pt.y * m.c + m.e, y: pt.x * m.b + pt.y * m.d + m.f };
      });
    const near = await lineAt();
    await p.mouse.move(near.x, near.y + 2);
    await p.waitForTimeout(300);
    assert.doesNotMatch((await p.locator('.connectors path.connector[data-card="t2"]').getAttribute("class")) ?? "", /\blit\b/, "close in, not lit");
    await p.mouse.move(400, 400);
    await p.keyboard.down("Control");
    for (let i = 0; i < 6; i++) await p.mouse.wheel(0, 300);
    await p.keyboard.up("Control");
    await until(async () => parseInt((await p.locator(".zoom-drop-btn, .zoom-pct, button", { hasText: /^\d+%$/ }).first().textContent()) ?? "100") <= 70, 3000, "zoomed out");
    const mid = await lineAt();
    await p.mouse.move(mid.x, mid.y + 2);
    await until(async () => /\blit\b/.test((await p.locator('.connectors path.connector[data-card="t2"]').getAttribute("class")) ?? ""), 3000, "the line lit");
    for (const id of ["t1", "t2"]) assert.match((await p.locator(cardSel(id)).getAttribute("class")) ?? "", /\blit\b/, `${id} lit`);
    await p.mouse.move(5, 300);
    await until(async () => !/\blit\b/.test((await p.locator('.connectors path.connector[data-card="t2"]').getAttribute("class")) ?? ""), 3000, "unlit once away");
    assert.deepEqual(errorsOf(p), []);
  });
});

describe("F-FIND-PANEL: / lists what's on the canvas by kind", () => {
  test("opened by the magnifying glass; narrowed as typed, where ticked; a click goes to it", async () => {
    const p = await open("/c/link0002");
    await p.locator(cardSel("t1")).waitFor();
    // A slow answer: said at once; a second press closes it, as a toggle (the user, 2026-12-23), and a third opens it again.
    await p.route("**/find?**", async (r) => {
      await new Promise((ok) => setTimeout(ok, 800));
      await r.continue();
    });
    await p.getByRole("button", { name: "Find on this canvas" }).click();
    const panel = p.locator(".find-panel");
    await panel.getByRole("status").filter({ hasText: "Looking through the canvas" }).waitFor({ timeout: 300 });
    await p.getByRole("button", { name: "Find on this canvas" }).click();
    await panel.waitFor({ state: "detached", timeout: 2000 });
    await p.getByRole("button", { name: "Find on this canvas" }).click();
    await until(async () => (await p.evaluate(() => document.activeElement?.closest(".find-bar") !== null)), 2000, "in the search");
    await panel.getByRole("status").waitFor({ state: "detached", timeout: 5000 });
    await p.unroute("**/find?**");
    const cards = panel.getByRole("region", { name: "Cards" });
    await until(async () => (await cards.locator(".find-hit").count()) === 2, 5000, "everything, by kind");
    await panel.locator(".find-bar input").fill("wave height");
    await until(async () => (await cards.locator(".find-hit").count()) === 2, 5000, "both say it");
    await panel.getByRole("checkbox", { name: "Cards" }).uncheck();
    await until(async () => (await cards.locator(".find-hit").count()) === 1, 5000, "only by its title");
    // Without Cards, the canvas's text isn't swept: nothing marked there, and Enter goes through what's listed.
    await until(async () => !(await p.evaluate(() => (CSS as unknown as { highlights: Map<string, unknown> }).highlights.has("find"))), 3000, "no marks on the canvas");
    assert.equal(await panel.locator(".find-count").textContent(), "1 found");
    await panel.locator(".find-bar input").press("Enter");
    assert.equal(await panel.locator(".find-count").textContent(), "1 of 1");
    await until(async () => /selected/.test((await p.locator(cardSel("t2")).getAttribute("class")) ?? ""), 3000, "Enter went to it");
    await panel.locator(".find-hit.on").waitFor();
    if (process.env.SHOT) {
      await p.emulateMedia({ colorScheme: "dark" });
      await p.screenshot({ path: process.env.SHOT });
      await p.emulateMedia({ colorScheme: "light" });
    }
    // Nothing runs off the side: long names wrap.
    assert.ok(await panel.locator(".find-groups").evaluate((g) => g.scrollWidth <= g.clientWidth), "no sideways scrolling");
    await cards.locator(".find-hit").first().click();
    await until(async () => /selected/.test((await p.locator(cardSel("t2")).getAttribute("class")) ?? ""), 3000, "went to it");
    assert.equal(await panel.count(), 1, "still open, for the next");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-FIND: / finds words on the canvas", () => {
  test("marks every place as it's typed, and Enter goes to each one zoomed in to read", async () => {
    const p = await open("/c/link0002");
    await p.locator(cardSel("t1")).waitFor();
    await p.locator(".stage").click({ position: { x: 5, y: 5 } });
    await p.keyboard.press("/");
    const bar = p.locator(".find-bar input");
    await bar.waitFor();
    await bar.fill("wave height");
    await until(async () => /found/.test((await p.locator(".find-count").textContent()) ?? ""), 3000, "found as typed");
    const n = Number(/(\d+)/.exec((await p.locator(".find-count").textContent())!)![1]);
    assert.ok(n >= 3, `in both cards: ${n}`);
    assert.ok(await p.evaluate(() => (CSS as unknown as { highlights: Map<string, unknown> }).highlights.has("find")), "marked");
    const zoom = () => p.locator(".world").evaluate((w) => Number(getComputedStyle(w).getPropertyValue("--zoom")));
    await bar.press("Enter");
    await until(async () => Math.abs((await zoom()) - 1.25) < 0.01, 3000, "zoomed to read");
    assert.equal(await p.locator(".find-count").textContent(), `1 of ${n}`);
    // The place it went to is in the middle of what the find pane leaves showing, not under it.
    const mid = await p.evaluate(() => {
      const h = (CSS as unknown as { highlights: Map<string, Set<Range>> }).highlights.get("find-now")!;
      const r = [...h][0].getBoundingClientRect();
      const s = document.querySelector(".stage")!.getBoundingClientRect();
      const pane = document.querySelector(".find-panel")!.getBoundingClientRect();
      return { dx: r.left + r.width / 2 - (s.left + (pane.left - s.left) / 2), dy: r.top + r.height / 2 - (s.top + s.height / 2), under: r.right > pane.left };
    });
    assert.equal(mid.under, false, "not under the pane");
    assert.ok(Math.abs(mid.dx) < 4 && Math.abs(mid.dy) < 4, JSON.stringify(mid));
    await bar.press("Enter");
    assert.equal(await p.locator(".find-count").textContent(), `2 of ${n}`);
    await bar.press("Shift+Enter");
    await bar.press("Shift+Enter");
    assert.equal(await p.locator(".find-count").textContent(), `${n} of ${n}`, "wraps around");
    await bar.press("Escape");
    await p.locator(".find-bar").waitFor({ state: "detached" });
    assert.ok(!(await p.evaluate(() => (CSS as unknown as { highlights: Map<string, unknown> }).highlights.has("find"))), "marks gone");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-PAGE-SHAPES-PARA: a piece with its ¶ and its +", () => {
  test("the + hangs past the ¶, not over it", async () => {
    const p = await open("/c/pgsh0001");
    const toggle = p.locator(`${cardSel("ps")} .from-toggle`).first();
    await toggle.waitFor();
    await toggle.hover();
    const plus = p.locator(`${cardSel("ps")} .from-page .grow-btn`).first();
    await until(async () => (await plus.evaluate((e) => getComputedStyle(e).opacity)) === "1", 2000, "its + shows while the piece is pointed at");
    const t = (await toggle.boundingBox())!;
    const g = (await plus.boundingBox())!;
    assert.ok(g.x >= t.x + t.width, `the + starts past the ¶: ${JSON.stringify({ t, g })}`);
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-BLOCK-SOURCE: a page block's ¶", () => {
  test("opens the page's words under the block, pushing the next block down", async () => {
    const p = await open("/c/blks0001");
    const blocks = p.locator(`${cardSel("pb")} .page-block`);
    await blocks.nth(1).waitFor();
    const before = (await blocks.nth(1).boundingBox())!;
    await blocks.nth(0).locator(".from-toggle").click();
    const quote = blocks.nth(0).locator(".from-quote");
    await quote.waitFor();
    const q = (await quote.boundingBox())!;
    const steps = (await blocks.nth(0).locator(".grown-piece").last().boundingBox())!;
    const after = (await blocks.nth(1).boundingBox())!;
    assert.ok(q.y >= steps.y + steps.height - 1, "under the block's own steps, not over them");
    assert.ok(after.y >= q.y + q.height - 1, "the next block moved down past it");
    assert.ok(after.y > before.y, "the next block moved");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-READ-IN-PAGE: a ¶'s \"Read it in the page\"", () => {
  test("opens the Page tab on that passage, lit up", async () => {
    const p = await open("/c/blks0001");
    const block = p.locator(`${cardSel("pb")} .page-block`, { hasText: "Assume they hold." }).last();
    await block.locator(".from-toggle").click();
    assert.match(await block.locator(".from-quote").innerText(), /Then we show/);
    await block.locator(".from-quote button", { hasText: "Read it in the page" }).click();
    await p.locator(`${cardSel("pb")} .source-page`).waitFor();
    const lit = await p.locator(`${cardSel("pb")} .source-para.flash`).evaluateAll((es) => es.map((e) => e.getAttribute("data-para")));
    assert.deepEqual(lit, ["1"], "only the block's own paragraph");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-OUTLINE: a numbered paper's sections as an outline", () => {
  test("sections, subsections and statements, each proof with what it proves", async () => {
    const p = await open("/c/outl0001");
    const card = p.locator(cardSel("op"));
    const ol = card.locator(".ol");
    await ol.waitFor();
    assert.equal(await ol.locator(".ol-front > summary").innerText(), "Abstract");
    const tops = ol.locator(":scope > .ol-sec");
    assert.deepEqual(await tops.locator(":scope > summary .ol-num").allInnerTexts(), ["1", "2", "3"]);
    assert.equal(await tops.nth(0).getAttribute("open"), "", "the first section starts open");
    assert.equal(await tops.nth(1).getAttribute("open"), null);
    // A closed section says what's in it.
    assert.match(await tops.nth(1).locator(":scope > summary .ol-hint").innerText(), /Counting/);
    // …starting where the section's name starts, not back under its ▸.
    const titleX = (await tops.nth(1).locator(":scope > summary .ol-num").boundingBox())!.x;
    const hintX = (await tops.nth(1).locator(":scope > summary .ol-hint").boundingBox())!.x;
    assert.ok(Math.abs(titleX - hintX) <= 1, `the hint lines up with the name: ${titleX} vs ${hintX}`);
    // A statement: its tag, its name, and where it's proved.
    const t11 = tops.nth(0).locator(".ol-stmt").first();
    assert.equal((await t11.locator(".ol-tag").innerText()).toLowerCase(), "thm 1.1");
    assert.match(await t11.locator(".ol-gist").innerText(), /Every x is y · proof in 3/);
    // A lemma opens to its blocks, with its proof inside.
    await tops.nth(1).locator(":scope > summary").click();
    await tops.nth(1).locator(".ol-depth-2 > summary").click();
    const lemma = tops.nth(1).locator(".ol-stmt").first();
    assert.match(await lemma.locator(".ol-gist").innerText(), /with proof/);
    await lemma.locator(":scope > summary").click();
    await lemma.locator(".ol-proof .page-block").waitFor();
    assert.match(await lemma.locator(".ol-proof").innerText(), /First case/);
    assert.equal(await ol.locator(":scope > .ol-stmt .ol-plain").innerText(), "Acknowledgements");
    // What's inside a section never opened isn't built: a long paper would be too much to carry.
    assert.equal(await tops.nth(2).locator(".page-block").count(), 0, "section 3, never opened, holds nothing yet");
    // A paper whose summary couldn't be drawn still shows its sections.
    await p.locator(`${cardSel("op2")} .ol`).waitFor();
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-HEIGHTS-KEPT: zoomed out, on another device, cards keep their own heights", () => {
  test("a card drawn in full once is drawn its own height zoomed out anywhere, though zoomed out nothing is measured", async () => {
    const p = await open("/c/hgt00001", 1400, 1000);
    const card = p.locator(cardSel("hg"));
    await card.waitFor();
    const h = await card.evaluate((e) => (e as HTMLElement).offsetHeight);
    assert.ok(h > 250, `measured ${h}`);
    await until(async () => Math.abs((((await state("hgt00001")).find((i) => i.id === "hg") as CardItem).drawnH ?? 0) - h) <= 8 || null, 8000, "its height kept");
    await p.context().close();
    // Another device, never having drawn it, zoomed far out.
    const q = await open("/c/hgt00001", 1400, 1000);
    await q.evaluate(() => localStorage.setItem("librarian.view.hgt00001", JSON.stringify({ x: 40, y: 80, scale: 0.12 })));
    await q.reload();
    const far = q.locator(cardSel("hg"));
    await far.locator(".far-box").waitFor();
    const after = await far.evaluate((e) => (e as HTMLElement).offsetHeight);
    assert.ok(Math.abs(after - h) <= 8, `zoomed out elsewhere: ${after}, drawn ${h}`);
    // In the dark, zoomed out, its box is brighter than a card up close, so it stands off the canvas.
    await q.emulateMedia({ colorScheme: "dark" });
    // (A mixed color reads as color(srgb r g b), each 0 to 1.)
    const lum = (c: string) => c.match(/\d+(\.\d+)?/g)!.slice(c.startsWith("color(") ? 0 : 0, 3).map(Number).map((v) => (c.startsWith("color(") ? v * 255 : v)).reduce((a, b) => a + b, 0);
    const bg = await far.evaluate((e) => getComputedStyle(e).backgroundColor);
    assert.ok(lum(bg) > 32 + 32 + 30 + 15, `zoomed-out card ${bg}`);
    // On a phone too, its title's words show (not hidden with the Move label).
    const r = await open("/c/hgt00001", 412, 915, { touch: true });
    await r.evaluate(() => localStorage.setItem("librarian.view.hgt00001", JSON.stringify({ x: 40, y: 80, scale: 0.1 })));
    await r.reload();
    const t = r.locator(cardSel("hg")).locator(".far-title");
    await t.waitFor();
    const size = await t.evaluate((e) => e.getBoundingClientRect().height);
    assert.ok(size > 2, `title drawn ${size} high on a phone`);
    // Nearer in (its words drawn, though small), its usual color: brighter only far out, where it's only a box.
    await r.emulateMedia({ colorScheme: "dark" });
    await r.evaluate(() => localStorage.setItem("librarian.view.hgt00001", JSON.stringify({ x: 40, y: 80, scale: 0.5 })));
    await r.reload();
    await r.locator(cardSel("hg")).waitFor();
    const near = await r.locator(cardSel("hg")).evaluate((e) => getComputedStyle(e).backgroundColor);
    assert.equal(near, "rgb(32, 32, 30)", `nearer in: ${near}`);
    await r.context().close();
    // Its title at its top, where its box starts, not in its middle.
    const top = await far.evaluate((e) => e.querySelector(".far-title")!.getBoundingClientRect().top - e.getBoundingClientRect().top);
    const tall = await far.evaluate((e) => e.getBoundingClientRect().height);
    assert.ok(top < tall * 0.2, `title ${top} down a card ${tall} tall`);
    await q.context().close();
  });
});

describe("F-PANEL-UNDER-BAR: a side panel meets the toolbar, with no gap, on a phone too", () => {
  test("Goals opens flush under the toolbar, however tall the toolbar is", async () => {
    const p = await open("/c/diag0001", 412, 900);
    await p.locator(cardSel("eig")).waitFor();
    const goals = p.getByRole("button", { name: /^Goals/ });
    await goals.scrollIntoViewIfNeeded();
    await goals.click();
    const panel = p.locator(".goals-panel");
    await panel.waitFor();
    const bar = (await p.locator(".toolbar").boundingBox())!;
    const box = (await panel.boundingBox())!;
    assert.ok(Math.abs(box.y - (bar.y + bar.height)) <= 1, `panel top ${box.y}, toolbar bottom ${bar.y + bar.height}`);
    await p.context().close();
  });
});

describe("F-REDO-WAITS: while a card is being written, its rewrite button stays, unavailable, and says so", () => {
  test("rewriting (into another form, say): the button is there, disabled, titled Rewriting…", async () => {
    const p = await open("/c/brif0001");
    // The card as the server shows it while it's being rewritten.
    await p.route(/\/api\/canvases\/brif0001$/, async (r) => {
      const res = await r.fetch();
      const body = await res.json();
      for (const i of body.items) if (i.id === "bx") i.stage = "writing";
      await r.fulfill({ response: res, json: body });
    });
    await p.reload();
    const btn = p.locator(cardSel("bx")).locator(".card-redo-btn");
    await btn.waitFor();
    assert.equal(await btn.isDisabled(), true);
    assert.equal(await btn.getAttribute("title"), "Rewriting…");
    const done = p.locator(cardSel("br")).locator(".card-redo-btn");
    assert.equal(await done.isDisabled(), false, "a finished card's is available");
    // What's happening is a box of its own: it reads as what's being done to the whole card.
    const stage = p.locator(cardSel("bx")).locator(".card-stage");
    await stage.waitFor();
    assert.notEqual(await stage.evaluate((e) => getComputedStyle(e).borderTopStyle), "none", "boxed");
    await p.context().close();
  });
});

describe("F-ASIDE-CORNER: the line into The name turns cleanly", () => {
  test("the bus stops where the curve into the aside begins: no overlap at the corner", async () => {
    const p = await open("/c/name0001");
    const card = p.locator(cardSel("nm"));
    await card.locator(".sem-aside").waitFor();
    const ends = await card.evaluate((c) => {
      const bus = [...c.querySelectorAll<SVGPathElement>("path.sem-bus")].map((e) => e.getAttribute("d") ?? "").find((d) => /^M\S+ \S+ L10 \S+ V/.test(d))!;
      const paths = [...c.querySelectorAll<SVGPathElement>("path")];
      const curveEl = paths.find((e) => (e.getAttribute("d") ?? "").startsWith("M10 ") && (e.getAttribute("d") ?? "").includes(" Q"))!;
      const busEl = paths.find((e) => e.getAttribute("d") === bus)!;
      const curve = curveEl.getAttribute("d")!;
      return { busEnd: Number(bus.split("V").pop()), curveStart: Number(curve.split(" ")[1]), busWidth: getComputedStyle(busEl).strokeWidth, curveWidth: getComputedStyle(curveEl).strokeWidth };
    });
    assert.equal(ends.busEnd, ends.curveStart, JSON.stringify(ends));
    assert.equal(ends.curveWidth, ends.busWidth, "the turn is the trunk's own width");
    await p.context().close();
  });
});

describe("F-ALSO-READ: what else was read for a card is listed, not why", () => {
  test("nothing read: no line; pages read: their names, without the model's reasoning", async () => {
    const p = await open("/c/prep0001");
    await p.locator(cardSel("p1")).waitFor();
    assert.equal(await p.locator(cardSel("p0")).locator(".prepared").count(), 0);
    assert.equal(await p.getByText("No question accompanied the link").count(), 0);
    const line = p.locator(cardSel("p1")).locator(".prepared");
    assert.equal((await line.innerText()).trim(), "Also read: Linear map, Matrix.");
    await p.context().close();
  });
});

describe("F-OUTLINE-EDGE: a page's sections line up", () => {
  test("in the side panel: the opening line, each title and its summary line start at one edge; what's inside, at the ▸'s", async () => {
    const p = await open("/c/outl0002", 1400, 1000);
    await p.locator(cardSel("wp")).locator(".max-btn").click();
    const ol = p.locator(".max-page .ol");
    await ol.waitFor();
    await ol.locator(":scope > .ol-front > summary").click();
    const lefts = await ol.evaluate((root) => {
      const x0 = root.getBoundingClientRect().left;
      const out: Record<string, (number | null)[]> = {};
      for (const [k, q] of Object.entries({ front: ":scope > .ol-front > summary", titles: ":scope > .ol-sec > summary .ol-title", hints: ":scope > .ol-sec > summary .ol-hint", inside: ":scope > .ol-sec[open] > .ol-body .grown-label, :scope > .ol-sec[open] > .ol-body .page-block" })) {
        out[k] = [...root.querySelectorAll(q)].filter((e) => e.getBoundingClientRect().width > 0).map((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const r = [...range.getClientRects()].find((x) => x.width > 0);
          return r ? Math.round(r.left - x0) : null;
        });
      }
      return out as { front: number[]; titles: number[]; hints: number[]; inside: number[] };
    });
    assert.ok(lefts.titles.length && lefts.hints.length && lefts.inside.length, JSON.stringify(lefts));
    // Names and their summary lines at one edge, past the ▸; what's inside at the ▸'s own edge (F-OUTLINE-LEFT).
    const names = [...lefts.front, ...lefts.titles, ...lefts.hints];
    assert.deepEqual([...new Set(names)], [names[0]], `names at one edge: ${JSON.stringify(lefts)}`);
    assert.deepEqual([...new Set(lefts.inside)], [0], `contents at the ▸'s edge: ${JSON.stringify(lefts)}`);
    await p.context().close();
  });
});

describe("F-OUTLINE-NESTED: a page's headings nested as the page nests them", () => {
  test("sections hold their subsections, and a section with only subsections still opens to them", async () => {
    const p = await open("/c/outl0002");
    const ol = p.locator(`${cardSel("wp")} .ol`);
    await ol.waitFor();
    const tops = ol.locator(":scope > .ol-sec");
    const names = await tops.locator(":scope > summary .ol-title").allInnerTexts();
    assert.deepEqual(names.map((t) => t.replace(/\d+ parts?/, "").trim()), ["History", "Matrix examples", "Applications"]);
    assert.equal(await tops.count(), 3);
    const examples = tops.nth(1);
    assert.match(await examples.locator(":scope > summary").innerText(), /Matrix examples[\s\S]*Two-dimensional matrix example · Diagonal matrix example/);
    await examples.locator(":scope > summary").click();
    const subs = examples.locator(":scope > .ol-body > .ol-sec");
    await subs.first().waitFor();
    assert.equal(await subs.count(), 2);
    await subs.nth(1).locator(":scope > summary").click();
    await subs.nth(1).locator(".page-block").waitFor();
    assert.match(await subs.nth(1).innerText(), /Read them off/);
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-OUTLINE-LEFT: an open section's contents start at its left edge", () => {
  test("what's inside starts where the section's ▾ is, not indented under its name", async () => {
    const p = await open("/c/outl0002");
    const ol = p.locator(`${cardSel("wp")} .ol`);
    await ol.waitFor();
    const sec = ol.locator(":scope > .ol-sec").first();
    if ((await sec.getAttribute("open")) === null) await sec.locator(":scope > summary").click();
    const block = sec.locator(":scope > .ol-body .page-block").first();
    await block.waitFor();
    const edge = (await sec.locator(":scope > summary").boundingBox())!.x;
    const inner = await block.evaluate((el) => {
      // The leftmost thing drawn in the block: its own box, or the first line of what it holds.
      const xs = [el, ...el.querySelectorAll("*")].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0).map((r) => r.left);
      return Math.min(...xs);
    });
    assert.ok(inner - edge <= 4, `the section's contents start at its edge: ${edge} vs ${inner}`);
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-OUTLINE-FIND: / finds words in sections never opened", () => {
  test("they're built while finding, and going to one opens its section", async () => {
    const p = await open("/c/outl0001");
    const card = p.locator(cardSel("op"));
    await card.locator(".ol").waitFor();
    assert.equal(await card.getByText("It follows.").count(), 0, "not built before finding");
    await p.locator(".stage").click({ position: { x: 5, y: 5 } });
    await p.keyboard.press("/");
    const bar = p.locator(".find-bar input");
    await bar.waitFor();
    await bar.fill("It follows");
    await until(async () => /found/.test((await p.locator(".find-count").textContent()) ?? ""), 3000, "found");
    await bar.press("Enter");
    const proof = card.locator(".ol-stmt").filter({ hasText: "of Theorem 1.1" });
    await until(async () => (await proof.getAttribute("open")) !== null, 3000, "its section opened");
    assert.ok(await card.getByText("It follows.").first().isVisible());
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-PARTS-ROWS: many parts", () => {
  test("stack in rows of at most four, their columns lined up", async () => {
    const p = await open("/c/blks0001");
    const block = p.locator(`${cardSel("pb")} .grown-parts`).filter({ hasText: "Seven parts" });
    await block.waitFor();
    const rows = block.locator(".grown-parts-row");
    assert.equal(await rows.count(), 2);
    assert.deepEqual([await rows.nth(0).locator(".grown-part").count(), await rows.nth(1).locator(".grown-part").count()], [4, 3]);
    const a = (await rows.nth(0).locator(".grown-part").first().boundingBox())!;
    const e = (await rows.nth(1).locator(".grown-part").first().boundingBox())!;
    assert.ok(Math.abs(a.x - e.x) < 2 && Math.abs(a.width - e.width) < 2, "the columns line up");
    // What they add up to: short, it sits centered; long, it's a block read from the left.
    const join = block.locator(".grown-together");
    const centered = async () => join.evaluate((el) => {
      const r = el.getBoundingClientRect(), q = el.parentElement!.getBoundingClientRect();
      return Math.abs(r.left + r.width / 2 - (q.left + q.width / 2)) < 3;
    });
    assert.ok(await centered(), "short: centered");
    await join.evaluate((el) => (el.firstChild!.textContent = "A long line of what they add up to, ".repeat(6)));
    const lines = await join.evaluate((el) => {
      const r = document.createRange();
      r.selectNodeContents(el.firstChild!);
      return [...r.getClientRects()].map((x) => Math.round(x.left));
    });
    assert.ok(lines.length > 2 && new Set(lines).size === 1, `long: every line starts at the left (${lines.join(", ")})`);
    assert.ok(await centered(), "the block itself still centered under the parts");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });

  test("parts whose words or formulas don't fit their columns go into more rows, and none spills out of the card", async () => {
    const p = await open("/c/blks0001");
    const block = p.locator(`${cardSel("pb")} .grown-parts`).filter({ hasText: "Special cases" });
    await block.waitFor();
    await p.waitForTimeout(300);
    assert.ok((await block.locator(".grown-parts-row").count()) >= 2, "in more than one row");
    const fits = await block.evaluate((el) => {
      const card = el.closest("[data-card-id]")!.getBoundingClientRect();
      return [...el.querySelectorAll<HTMLElement>(".grown-part")].every((c) => {
        const r = c.getBoundingClientRect();
        return c.scrollWidth <= c.clientWidth + 1 && r.right <= card.right + 1;
      });
    });
    assert.ok(fits, "every part fits its column, inside the card");
    await p.context().close();
  });
});

describe("F-BANNER-WORDS: the term-of-art banner, and its words (AXIOMS 37)", () => {
  test("selected, offer an explanation like the card's own words", async () => {
    const p = await open("/c/link0002");
    const banner = p.locator(`${cardSel("t1")} .register-banner`);
    await banner.waitFor();
    const pt = await p.evaluate((sel) => {
      const el = document.querySelector(sel)!.querySelector(".register-means")!;
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let n = walk.nextNode();
      while (n && !n.textContent!.includes("sea floor")) n = walk.nextNode();
      if (!n) throw new Error(`not in the banner: ${el.outerHTML}`);
      const i = n.textContent!.indexOf("sea floor");
      const r = document.createRange();
      r.setStart(n, i);
      r.setEnd(n, i + "sea floor".length);
      getSelection()!.removeAllRanges();
      getSelection()!.addRange(r);
      const b = r.getBoundingClientRect();
      return { x: b.right - 2, y: b.top + b.height / 2 };
    }, cardSel("t1"));
    await p.locator(cardSel("t1")).dispatchEvent("mouseup", { clientX: pt.x, clientY: pt.y });
    await p.getByRole("menuitem", { name: "Explain" }).waitFor();
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-SURVEY: a row of approaches", () => {
  test("a bus out of the framing card drops into each approach, and a Y-connector joins them into what they add up to", async () => {
    const p = await open("/c/surv0001");
    await p.locator(cardSel("s1")).waitFor();
    // A drop with a head into each card of the row, and the line into what they add up to.
    for (const id of ["m1", "m2", "s1"]) assert.equal(await p.locator(`path.survey-line[data-card="${id}"]`).count(), 1, id);
    assert.equal(await p.locator("path.survey-head").count(), 3);
    // Not the soft curve of an ordinary descent.
    assert.equal(await p.locator('path.connector:not(.survey-line)[data-card="m1"]').count(), 0);
    // Not "You selected": the reader didn't pick these words.
    assert.match((await p.locator(`${cardSel("m1")} .asked-label`).textContent())!, /One way to answer it/);
    assert.match((await p.locator(`${cardSel("s1")} .asked-label`).textContent())!, /What they add up to/);
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });

  test("moved to the left of the card that frames it, the row keeps its bus", async () => {
    const p = await open("/c/surv0002");
    await p.locator(cardSel("m2")).waitFor();
    const nums = (d: string | null) => (d ?? "").match(/-?[\d.]+/g)!.map(Number);
    const drops = await Promise.all(["m1", "m2"].map(async (id) => nums(await p.locator(`path.survey-line[data-card="${id}"]`).getAttribute("d"))[0]));
    const bus = nums(await p.locator("path.survey-line:not([data-card])").getAttribute("d"));
    // M side y0 H stub V busY M from busY H to: it leaves by the frame's left side and spans the row.
    assert.equal(bus[0], 2000, "out of the side facing the row");
    assert.ok(bus[4] <= Math.min(...drops) && bus[6] >= Math.max(...drops), `the bus ${bus.join(" ")} spans the drops ${drops.join(" ")}`);
    await p.context().close();
  });

  test("dragging the bus up shortens it: the row and what it adds up to move up, the framing card stays", async () => {
    const p = await open("/c/surv0001");
    await p.locator(cardSel("s1")).waitFor();
    const top = (id: string) => p.locator(cardSel(id)).evaluate((e) => parseFloat((e as HTMLElement).style.top));
    const before = Object.fromEntries(await Promise.all(["q1", "m1", "m2", "s1"].map(async (id) => [id, await top(id)] as const)));
    // Grab the vertical part of the bus, halfway down, and pull it up a little: once the cards have
    // been measured and laid out, so the bus has stopped moving.
    const grab = p.locator(".bus-grab").first();
    let was = "";
    await until(async () => {
      const now = JSON.stringify(await grab.boundingBox());
      const still = now === was;
      was = now;
      if (!still) await p.waitForTimeout(150);
      return still;
    }, 5000, "the bus settled");
    const b = (await grab.boundingBox())!;
    const x = b.x + b.width / 2;
    const y = b.y + b.height / 3;
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + 40, y - 10, { steps: 5 });
    await p.mouse.up();
    await until(async () => (await top("m1")) < before.m1, 5000, "the row moved up");
    const up = before.m1 - (await top("m1"));
    assert.equal(before.m2 - (await top("m2")), up, "the whole row moves together");
    assert.equal(before.s1 - (await top("s1")), up, "what they add up to comes along");
    assert.equal(await top("q1"), before.q1, "the framing card stays");
    // Pulled far past the card, it stops where the bus is as short as it gets.
    const g = (await grab.boundingBox())!;
    await p.mouse.move(g.x + g.width / 2, g.y + g.height / 3);
    await p.mouse.down();
    await p.mouse.move(g.x + g.width / 2, g.y - 2000, { steps: 5 });
    await p.mouse.up();
    await until(async () => (await top("m1")) === before.q1 + 68, 5000, `stopped 68 below the card's top (${await top("m1")})`);
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-FIG: figures on the canvas", () => {
  test("a plot draws its curves, broken at asymptotes, and reads values under the cursor", async () => {
    const p = await open("/c/plot0001");
    const svg = p.locator(`${cardSel("p")} .figure-plot svg`).first();
    await svg.waitFor();
    assert.ok((await svg.locator("path").count()) >= 3, "sin, and 1/x in two pieces");
    assert.ok((await p.textContent(cardSel("p")))!.includes("origin"), "the mark is labelled");
    const b = (await svg.boundingBox())!;
    await p.mouse.move(b.x + b.width * 0.75, b.y + b.height / 2);
    await p.waitForSelector(`${cardSel("p")} .figure-readout`);
    assert.match((await p.textContent(`${cardSel("p")} .figure-readout`))!, /x = /);
    assert.match((await svg.getAttribute("data-f")) ?? "", /plot/);
    await p.context().close();
  });

  test("a cluster chart: every dot apart and clickable, names clear of dots, Find marks and lists, zoom and pan, a picked thing offers Explain", async () => {
    const p = await open("/c/clus0001", 1400, 1000);
    const fig = p.locator(`${cardSel("cl")} .figure-cluster`).first();
    const svg = fig.locator(".cluster-svg");
    await svg.waitFor();
    const dots = await svg.locator(".cluster-dot").evaluateAll((cs) => cs.map((c) => ({ x: Number(c.getAttribute("cx")), y: Number(c.getAttribute("cy")), r: Number(c.getAttribute("r")) })));
    assert.equal(dots.length, 30);
    let closest = Infinity;
    for (let i = 0; i < dots.length; i++) for (let j = i + 1; j < dots.length; j++) closest = Math.min(closest, Math.hypot(dots[i].x - dots[j].x, dots[i].y - dots[j].y));
    assert.ok(closest >= 2 * dots[0].r, `no dot covers another (closest ${closest.toFixed(1)})`);
    const covered = await svg.evaluate((s) => {
      const ds = [...s.querySelectorAll(".cluster-dot")].map((c) => ({ x: Number(c.getAttribute("cx")), y: Number(c.getAttribute("cy")), r: Number(c.getAttribute("r")) }));
      let n = 0;
      for (const t of s.querySelectorAll<SVGTextElement>(".cluster-label")) {
        const b = t.getBBox();
        for (const d of ds) if (d.x + d.r > b.x && d.x - d.r < b.x + b.width && d.y + d.r > b.y && d.y - d.r < b.y + b.height) n++;
      }
      return n;
    });
    assert.equal(covered, 0, "no group's name covers a dot");
    // Neighbors never share a color.
    const clash = await svg.evaluate((s) => {
      const ds = [...s.querySelectorAll(".cluster-dot")].map((c) => ({ u: c.getAttribute("data-unit"), x: Number(c.getAttribute("cx")), y: Number(c.getAttribute("cy")), look: `${c.getAttribute("fill")} ${c.getAttribute("stroke")}` }));
      return ds.some((a) => ds.some((b) => a.u !== b.u && a.look === b.look && Math.hypot(a.x - b.x, a.y - b.y) < 150));
    });
    assert.equal(clash, false, "no two groups near each other share a color");
    // Find: by description too; the list shows only what's found.
    await fig.locator(".cluster-find input").fill("browser tool");
    assert.match(await fig.locator(".cluster-find").innerText(), /2 found/);
    assert.equal(await fig.locator(".cluster-member").count(), 2);
    await fig.locator(".cluster-find input").fill("");
    // Zoom in, then a drag moves the view.
    await fig.locator('[aria-label="Zoom in"]').click();
    const zoomed = await svg.getAttribute("viewBox");
    assert.notEqual(zoomed, "0 0 1000 640");
    const b = (await svg.boundingBox())!;
    await p.mouse.move(b.x + 200, b.y + 200);
    await p.mouse.down();
    await p.mouse.move(b.x + 260, b.y + 240, { steps: 4 });
    await p.mouse.up();
    assert.notEqual(await svg.getAttribute("viewBox"), zoomed, "dragged");
    await fig.locator('[aria-label="See it all"]').click();
    // Picked from the list: what it is, Explain, and its link.
    await fig.locator(".cluster-member", { hasText: "Tidepool 7" }).click();
    const thing = fig.locator(".cluster-thing");
    await thing.waitFor();
    assert.match(await thing.innerText(), /Tidepool 7/);
    assert.equal(await thing.locator("button", { hasText: "Explain" }).count(), 1);
    assert.equal(await thing.locator('a[href="https://example.org/t7"]').count(), 1);
    // Each name sits just above its own clump.
    const above = await svg.evaluate((s) =>
      [...s.querySelectorAll<SVGTextElement>(".cluster-label")].every((t) => {
        const b = t.getBBox();
        const cx = b.x + b.width / 2;
        const below = [...s.querySelectorAll(".cluster-dot")].map((c) => ({ x: Number(c.getAttribute("cx")), y: Number(c.getAttribute("cy")) })).filter((d) => d.y > b.y + b.height && d.y < b.y + b.height + 60);
        return below.some((d) => Math.abs(d.x - cx) < 30);
      }),
    );
    assert.ok(above, "every name has its clump just below it");
    // Split sits beside each name not yet split; a split group's kinds are named once zoomed in.
    assert.deepEqual(await svg.locator(".cluster-pill").evaluateAll((ps) => ps.map((g) => g.getAttribute("aria-label"))), ["Split Games", "Split Tools for building things"]);
    assert.equal(await fig.locator(".cluster-groups .cluster-split").count(), 2);
    const clear = await svg.evaluate((s) =>
      [...s.querySelectorAll<SVGGElement>(".cluster-pill")].every((g) => {
        const line = (g.previousElementSibling!.lastElementChild as SVGTSpanElement).getBBox();
        const pill = g.querySelector("rect")!.getBBox();
        return pill.x >= line.x + line.width && Math.abs(pill.y + pill.height / 2 - (line.y + line.height / 2)) < 4;
      }),
    );
    assert.ok(clear, "each Split comes after its group's count, on the same line, over none of its letters");
    // In a narrow card, nothing in the list runs into the next column.
    const spill = await fig.locator(".cluster-groups").evaluate((g) => {
      (g as HTMLElement).style.width = "540px";
      const out = [...g.querySelectorAll("section")].some((sec) => {
        const r = sec.getBoundingClientRect();
        return [...sec.querySelectorAll("h4 > *, .cluster-member-name")].some((e) => e.getBoundingClientRect().right > r.right + 1);
      });
      (g as HTMLElement).style.width = "";
      return out;
    });
    assert.equal(spill, false, "the list keeps to its columns");
    // Columns narrow enough that names wrap: each dot stays on its name's first line.
    const alone = await fig.locator(".cluster-groups").evaluate((g) => {
      (g as HTMLElement).style.gridTemplateColumns = "repeat(3, 150px)";
      const out = [...g.querySelectorAll("h4")].some((h) => {
        const dot = h.querySelector(".cluster-swatch")!.getBoundingClientRect();
        const name = (h.querySelector(".cluster-open") ?? h).getClientRects()[0];
        return Math.abs(dot.top + dot.height / 2 - (name.top + name.height / 2)) > 6;
      });
      (g as HTMLElement).style.gridTemplateColumns = "";
      return out;
    });
    assert.equal(alone, false, "each dot sits on its name's first line");
    assert.equal(await svg.locator(".cluster-kind").count(), 0, "kinds' names wait for a zoom");
    const health = (await svg.locator(".cluster-label", { hasText: "Health" }).boundingBox())!;
    for (let n = 0; n < 4 && !(await svg.locator(".cluster-kind").count()); n++) await svg.dblclick({ position: { x: health.x - (await svg.boundingBox())!.x + health.width / 2, y: health.y - (await svg.boundingBox())!.y + health.height + 30 } });
    assert.deepEqual((await svg.locator(".cluster-kind").allTextContents()).map((t) => t.replace(/Pick these; click again to let go/, "")).sort(), ["Running · 5", "Sleep · 5"]);
    // Hovering a kind's name lists its things and dims the rest.
    await svg.locator(".cluster-kind", { hasText: "Running" }).hover();
    const peek = fig.locator(".cluster-peek");
    await peek.waitFor();
    assert.equal(await peek.locator("li").count(), 5);
    assert.ok((await svg.locator(".cluster-dot:not(.dim)").count()) === 5, "only its things stay lit");
    await p.mouse.move(0, 0);
    await peek.waitFor({ state: "detached" });
    // A click on it picks it, and it stays picked once the pointer leaves: lit on the chart, alone in the list.
    await svg.locator(".cluster-kind", { hasText: "Running" }).click();
    await p.mouse.move(0, 0);
    assert.equal(await svg.locator(".cluster-dot:not(.dim)").count(), 5, "still lit after leaving");
    assert.equal(await fig.locator(".cluster-member").count(), 5, "the list shows just those");
    assert.match(await fig.locator(".cluster-chosen-bar").innerText(), /Running/);
    await fig.locator(".cluster-chosen-bar button", { hasText: "Show all" }).click();
    assert.equal(await svg.locator(".cluster-dot.dim").count(), 0);
    // Kinds split further: Sleep, not yet split, has its own Split; Running's kinds are named further in, and pick.
    assert.equal(await svg.locator('[aria-label="Split Sleep"]').count(), 1);
    assert.equal(await svg.locator('[aria-label="Split Running"]').count(), 0, "already split");
    const run = (await svg.locator(".cluster-kind", { hasText: "Running" }).boundingBox())!;
    for (let n = 0; n < 4 && !(await svg.locator(".cluster-kind", { hasText: "Trail" }).count()); n++) {
      const sb = (await svg.boundingBox())!;
      const r = (await svg.locator(".cluster-kind", { hasText: "Running" }).boundingBox()) ?? run;
      await svg.dblclick({ position: { x: r.x - sb.x + r.width / 2, y: r.y - sb.y + r.height + 8 } });
    }
    await svg.locator(".cluster-kind", { hasText: "Trail" }).click();
    assert.equal(await fig.locator(".cluster-member").count(), 3, "Trail's three");
    await fig.locator(".cluster-chosen-bar button", { hasText: "Show all" }).click();
    await fig.locator('[aria-label="See it all"]').click();
    // A group's name goes into it: only its things, with Split; back to all of them.
    await fig.locator(".cluster-open", { hasText: "Tools for building things" }).click();
    await fig.locator(".cluster-trail").waitFor();
    assert.equal(await svg.locator(".cluster-dot").count(), 10);
    assert.equal(await svg.locator('[aria-label="Split Tools for building things"]').count(), 1, "Split beside its name inside too");
    await fig.locator(".cluster-trail button", { hasText: "All groups" }).click();
    assert.equal(await svg.locator(".cluster-dot").count(), 30);
    await p.context().close();
  });

  test("a notebook's text draws the HTML links and tags notebooks write, beside its math", async () => {
    const p = await open("/c/nbmd0001");
    await p.locator(cardSel("nm")).getByRole("button", { name: /Open the notebook/ }).click();
    const md = p.locator(".nb-md").first();
    await md.waitFor();
    assert.equal(await md.getByRole("link", { name: "Dirac notation" }).getAttribute("href"), "https://en.wikipedia.org/wiki/Bra–ket_notation");
    assert.equal(await md.getByRole("link", { name: "wavefunctions" }).getAttribute("href"), "https://en.wikipedia.org/wiki/Quantum_harmonic_oscillator");
    assert.equal(await md.getByRole("link", { name: "not a link" }).count(), 0, "only web links are links");
    assert.equal(await md.locator("sub").textContent(), "2");
    assert.equal(await md.locator("strong").textContent(), "bold");
    assert.ok((await md.locator(".katex").count()) >= 2, "its math drawn");
    assert.doesNotMatch((await md.textContent()) ?? "", /<a |<\/a>|<sub>|<b>/, "no tags shown as words");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });

  test("a notebook's card shows its code colored, as the panel does", async () => {
    const p = await open("/c/nbok0001");
    const pre = p.locator(`${cardSel("nb")} .nb-preview`).first();
    await pre.waitFor();
    assert.ok((await pre.locator(".token.keyword").count()) >= 1, "import is a keyword");
    assert.ok((await pre.locator(".token.comment").count()) === 1, "the comment is marked");
    assert.notEqual(await pre.locator(".token.keyword").first().evaluate((e) => getComputedStyle(e).color), await pre.evaluate((e) => getComputedStyle(e).color), "the keyword has its own color");
    await p.context().close();
  });

  test("by touch, a drag on a card's border pans; a tap on it first makes the next drag resize", async () => {
    const ctx = await browser.newContext({ viewport: { width: 900, height: 900 }, hasTouch: true });
    const p = await ctx.newPage();
    await p.goto(`${s.url}/c/size0001`);
    const card = p.locator(cardSel("r1"));
    await card.waitFor();
    const cdp = await ctx.newCDPSession(p);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", x: number, y: number) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
    const drag = async (x: number, y: number, dx: number) => {
      await touch("touchStart", x, y);
      for (let i = 1; i <= 8; i++) await touch("touchMove", x + (dx * i) / 8, y);
      await touch("touchEnd", x + dx, y);
      await p.waitForTimeout(300);
    };
    const width = async () => ((await state("size0001")).find((i) => i.id === "r1") as CardItem).w;
    const w0 = await width();
    let b = (await card.boundingBox())!;
    await drag(b.x + b.width + 2, b.y + 80, 100);
    assert.equal(await width(), w0, "a bare drag on the border doesn't resize");
    const moved = (await card.boundingBox())!;
    assert.ok(Math.abs(moved.x - b.x - 100) < 3, "it pans the canvas instead");
    b = moved;
    await touch("touchStart", b.x + b.width + 2, b.y + 80);
    await touch("touchEnd", b.x + b.width + 2, b.y + 80);
    await p.waitForSelector(`${cardSel("r1")}.resize-armed`);
    await drag(b.x + b.width + 2, b.y + 80, 100);
    await until(async () => (await width()) > w0);
    const after = (await card.boundingBox())!;
    assert.ok(Math.abs(after.x - b.x) < 3, "resizing doesn't pan too");
    await ctx.close();
  });

  test("a table lists its rows and sources, charts itself, and copies as CSV", async () => {
    const p = await open("/c/tabl0001");
    const card = p.locator(cardSel("t"));
    await card.locator("table").waitFor();
    assert.equal(await card.locator("tbody tr").count(), 3);
    assert.ok((await card.textContent())!.includes("Census"));
    await card.getByRole("button", { name: "Chart it" }).click();
    await card.locator("svg").first().waitFor();
    await card.getByRole("button", { name: "Show the table" }).click();
    await card.getByRole("button", { name: "Copy as CSV" }).click();
    await card.getByRole("button", { name: "Copied" }).waitFor();
    assert.equal(await p.evaluate(() => navigator.clipboard.readText()), "year,people\n1900,5\n1950,9\n2000,14");
    await p.context().close();
  });

  test("a graph draws its nodes in layers; nodes can be dragged and the layout reset", async () => {
    const p = await open("/c/grph0001");
    const card = p.locator(cardSel("g"));
    const root = card.locator(`[data-f^='the node "root"']`);
    await root.waitFor();
    const left = card.locator(`[data-f^='the node "left"']`);
    const [rb, lb] = [(await root.boundingBox())!, (await left.boundingBox())!];
    assert.ok(rb.y < lb.y, "the root is above its children");
    await p.mouse.move(lb.x + lb.width / 2, lb.y + lb.height / 2);
    await p.mouse.down();
    await p.mouse.move(lb.x + 150, lb.y + 60, { steps: 5 });
    await p.mouse.up();
    const moved = (await left.boundingBox())!;
    assert.ok(Math.abs(moved.x - lb.x) > 50, "dragged");
    await card.getByRole("button", { name: "Reset layout" }).click();
    const back = (await left.boundingBox())!;
    assert.ok(Math.abs(back.x - lb.x) < 2);
    await p.context().close();
  });

  test("a map lists its places in order, flags the roughly placed one, and goes to a place when clicked", async () => {
    const p = await open("/c/map00001");
    const card = p.locator(cardSel("m"));
    await card.locator(".map-box canvas").first().waitFor({ timeout: 15000 });
    // A change elsewhere on the canvas refreshes it; the map isn't drawn again (it blinked when it was).
    await card.locator(".map-box canvas").first().evaluate((c) => ((c as unknown as { __kept: boolean }).__kept = true));
    await p.request.post(`${s.url}/api/canvases/map00001/notes`, { data: { text: "a change elsewhere", x: 3000, y: 3000 }, headers: { origin: s.url } });
    await p.getByText("a change elsewhere").waitFor();
    assert.equal(await card.locator(".map-box canvas").first().evaluate((c) => (c as unknown as { __kept?: boolean }).__kept === true), true, "the same map, not a new one");
    const items = card.locator(".map-places li");
    assert.deepEqual(await items.allTextContents().then((t) => t.map((x) => x.split(":")[0].replace(" roughly placed", "").trim())), ["Turin", "Berlin", "Paris"]);
    assert.ok((await items.nth(2).textContent())!.includes("roughly placed"));
    await items.nth(1).getByRole("button").click();
    await until(async () => (await items.nth(1).getAttribute("class"))?.includes("on"), 3000, "Berlin picked");
    await p.context().close();
  });
});

describe("F-DESK-2: removing, and Undo", () => {
  test("× removes a card; Ctrl+Z brings it back; Ctrl+Shift+Z removes it again", async () => {
    const p = await open("/c/undo0001");
    await p.locator(cardSel("u2")).waitFor();
    await p.locator(`${cardSel("u2")} .action-remove`).click();
    await p.locator(cardSel("u2")).waitFor({ state: "detached" });
    assert.equal((await state("undo0001")).find((i) => i.id === "u2")!.hidden, true);
    await p.keyboard.press("Control+z");
    await p.locator(cardSel("u2")).waitFor();
    assert.equal((await state("undo0001")).find((i) => i.id === "u2")!.hidden, false);
    await p.keyboard.press("Control+Shift+z");
    await p.locator(cardSel("u2")).waitFor({ state: "detached" });
    await p.context().close();
  });
});

describe("F-NOTES: notes on the canvas", () => {
  test("N opens a note beside the selected card; it saves, rewords, shows its history, and Undo takes it away", async () => {
    const p = await open("/c/note0001");
    await p.locator(cardSel("n1")).waitFor();
    await p.locator(`${cardSel("n1")} .card-head`).click({ position: { x: 60, y: 8 } });
    await p.keyboard.press("n");
    await p.locator(".note-edit").fill("Is the 1 really needed?");
    await p.keyboard.press("Control+Enter");
    const note = p.locator(".note-item:not([data-note-id=draft])");
    await note.waitFor();
    const saved = await until(async () => (await state("note0001")).find((i) => i.kind === "note"), 5000, "the note");
    assert.equal((saved as { on?: { id: string } }).on?.id, "n1", "about the selected card");
    assert.match(await note.locator(".note-meta").innerText(), /You[\s\S]*on “Bialgebras”/);
    assert.equal(await p.locator("path.note-line").count(), 1, "a line to what it's about");

    await note.locator(".note-text").dblclick();
    await p.locator(".note-edit").fill("Is the unit really needed?");
    await p.keyboard.press("Control+Enter");
    await until(async () => (await note.locator(".note-text").innerText()) === "Is the unit really needed?", 5000, "the new wording");

    await note.getByRole("button", { name: "History" }).click();
    const h = note.locator(".note-history");
    await h.getByText("Wordings").waitFor();
    assert.match(await h.innerText(), /You left this on the canvas[\s\S]*Is the 1 really needed\?[\s\S]*Is the unit really needed\?/);

    await p.locator(".stage").click({ position: { x: 1400, y: 500 } });
    await p.keyboard.press("Control+z");
    await p.keyboard.press("Control+z");
    await note.waitFor({ state: "detached" });
    assert.deepEqual((p as Page & { errors: string[] }).errors, []);
    await p.context().close();
  });

  test("a note being written has Cancel on the left and Save on the right", async () => {
    const p = await open("/c/note0001");
    await p.locator(cardSel("n1")).waitFor();
    await p.locator(".add-menu .tb-menu-toggle").click();
    await p.locator(".note-add-btn").click();
    const edit = p.locator(".note-edit");
    await edit.fill("Check the 1974 constitution");
    // In front of the cards while it's written, as it will be once saved.
    const z = await p.evaluate(() => {
      const draft = Number(getComputedStyle(document.querySelector(".note-edit")!.closest(".note-item")!).zIndex) || 0;
      const cards = [...document.querySelectorAll(".card-item")].map((c) => Number(getComputedStyle(c).zIndex) || 0);
      return { draft, top: Math.max(0, ...cards) };
    });
    assert.ok(z.draft > z.top, `the note being written is drawn over the cards: ${JSON.stringify(z)}`);
    const cancel = p.locator(".note-actions").getByRole("button", { name: "Cancel" });
    const save = p.locator(".note-actions").getByRole("button", { name: "Save" });
    assert.ok((await cancel.boundingBox())!.x < (await save.boundingBox())!.x, "Cancel left of Save");
    await save.click();
    const note = p.locator(".note-item").filter({ hasText: "Check the 1974 constitution" });
    await note.locator(".note-text").waitFor();
    // Editing it again and cancelling leaves the words as they were.
    await note.locator(".note-text").dblclick();
    await p.locator(".note-edit").fill("Something else");
    await p.locator(".note-actions").getByRole("button", { name: "Cancel" }).click();
    await p.locator(".note-edit").waitFor({ state: "detached" });
    assert.equal(await note.locator(".note-text").innerText(), "Check the 1974 constitution");
    await p.waitForTimeout(500);
    const st = (await s.api("GET", "/api/canvases/note0001")).body as CanvasState;
    assert.equal(st.items.filter((i) => i.kind === "note" && !i.hidden && i.text.startsWith("Check the")).length, 1, "saved once, not changed by Cancel");
    assert.equal(st.items.some((i) => i.kind === "note" && i.text === "Something else"), false);
    await p.context().close();
  });

  test("Escape drops a note that was never written", async () => {
    const p = await open("/c/note0001");
    await p.locator(cardSel("n1")).waitFor();
    await p.locator(".add-menu .tb-menu-toggle").click();
    await p.locator(".note-add-btn").click();
    await p.locator(".note-edit").waitFor();
    await p.keyboard.press("Escape");
    await p.locator(".note-edit").waitFor({ state: "detached" });
    await p.context().close();
  });
});

describe("F-ASK: a card's conversation", () => {
  test("Enter sends; the answer appears on the card", async () => {
    llm.reset();
    llm.on(/conversation box on a card/, { kind: "answer", request: "x" });
    llm.on(/talking with a curious/, "An eigenvalue is how much the arrow **stretches**.");
    const p = await open("/c/chat0001");
    const box = p.locator(`${cardSel("c1")} textarea.chat-input`);
    await box.fill("What's an eigenvalue?");
    await box.press("Enter");
    await p.getByText("An eigenvalue is how much the arrow stretches.").waitFor();
    assert.equal(await p.textContent(`${cardSel("c1")} .chat-text strong`), "stretches", "its **bold** is bold, not asterisks");
    assert.ok((await p.textContent(cardSel("c1")))!.includes("What's an eigenvalue?"));
    await p.context().close();
  });
});

describe("F-CALL: a call that numbers things and takes a pick", () => {
  test("an ambiguous request numbers the candidates on screen; clicking a number answers it", async () => {
    llm.reset();
    llm.on(/voice call/, (a) =>
      /They picked number 2/.test(a.user)
        ? { say: "Taking off the Petersen graph.", actions: [{ kind: "remove", ids: ["k2"] }] }
        : { say: "Which one? I've numbered them: just say the number.", actions: [{ kind: "mark", marks: [{ card: "k1", label: "K4" }, { card: "k2", label: "Petersen" }] }] },
    );
    const p = await open("/c/call0001", 2600, 1000);
    await p.locator(cardSel("k2")).waitFor();
    await startCall(p);
    await p.waitForFunction(() => Boolean((window as unknown as { __rec?: unknown }).__rec));
    await p.waitForTimeout(500);
    const say = (t: string) =>
      p.evaluate((text) => {
        const rec = (window as unknown as { __rec: Record<string, (e: unknown) => void> }).__rec;
        rec.onspeechstart?.({});
        rec.onresult({ resultIndex: 0, results: [Object.assign({ 0: { transcript: text } }, { isFinal: true })] });
      }, t);
    await say("get rid of the graph");
    await p.locator(".call-mark").first().waitFor({ timeout: 10000 });
    assert.equal(await p.locator(".call-mark").count(), 2);
    assert.ok(await p.locator(`${cardSel("k1")}.call-marked, ${cardSel("k1")} .call-marked`).count() + (await p.locator(".call-marked").count()) > 0, "candidates are outlined");
    const chips = p.locator(".call-choices button");
    assert.equal(await chips.count(), 2);
    await chips.nth(1).click();
    await p.locator(cardSel("k2")).waitFor({ state: "detached", timeout: 10000 });
    assert.equal((await state("call0001")).find((i) => i.id === "k2")!.hidden, true);
    assert.equal(await p.locator(".call-mark").count(), 0, "the numbers go once answered");
    await p.getByText("Taking off the Petersen graph.").waitFor();
    assert.match(llm.askedFor(/voice call/).at(-1)!.user, /\(id k2\)/);
    await p.context().close();
  });
});

describe("F-NOTES: a call reads notes", () => {
  test("pointing at a note on a call sends the note, and its words", async () => {
    llm.reset();
    llm.on(/voice call/, { say: "Your note says the BPS bound.", actions: [] });
    const p = await open("/c/cnot0001", 1600, 1000);
    const note = p.locator('.note-item[data-note-id="bps1"]');
    await note.waitFor();
    await startCall(p);
    await p.waitForFunction(() => Boolean((window as unknown as { __rec?: unknown }).__rec));
    await p.waitForTimeout(500);
    await note.locator(".note-text").hover();
    await p.waitForTimeout(300);
    await p.evaluate(() => {
      const rec = (window as unknown as { __rec: Record<string, (e: unknown) => void> }).__rec;
      rec.onspeechstart?.({});
      rec.onresult({ resultIndex: 0, results: [Object.assign({ 0: { transcript: "can you read my note" } }, { isFinal: true })] });
    });
    await p.getByText("Your note says the BPS bound.").waitFor({ timeout: 10000 });
    assert.match(llm.askedFor(/voice call/).at(-1)!.user, /their note, which says "Bogomol'nyi–Prasad–Sommerfield bound"/);
    await p.context().close();
  });
});

describe("F-CAMERA: the live camera on the canvas", () => {
  test("Camera puts it on the canvas like a video; Stop here and ask snaps a photo beside it to box; Flip, and it resizes", async () => {
    const p = await open("/c/camr0001", 1600, 1000);
    await p.locator(cardSel("c1")).waitFor();
    await p.locator(".add-menu .tb-menu-toggle").click();
    await p.locator(".camera-btn").click();
    const cam = p.locator(".camera-item");
    await cam.waitFor();
    await p.waitForFunction(() => (document.querySelector(".camera-item video.camera-live") as HTMLVideoElement | null)?.videoWidth! > 0);
    // The same bar as a YouTube video's.
    assert.equal(await cam.locator(".video-bar .video-stop i.bi-chat-left-text").count(), 1, "the same speech-bubble icon as a video's");
    // Snap: a photo beside it, selected, ready to box.
    await cam.getByRole("button", { name: "Stop here and ask" }).click();
    await until(async () => (await state("camr0001")).some((i) => i.kind === "image" && !i.camera), 10000, "the snapped photo");
    const items = await state("camr0001");
    const camera = items.find((i) => i.kind === "image" && i.camera)!;
    const photo = items.find((i) => i.kind === "image" && !i.camera)!;
    assert.ok(photo.kind === "image" && camera.kind === "image" && photo.x > camera.x + camera.w, "to its right");
    await p.locator(`img.source-image[data-image-id="${photo.id}"].selected`).waitFor();
    // Flip asks for another camera without breaking the picture.
    await cam.getByRole("button", { name: "⟲ Flip" }).click();
    await p.waitForFunction(() => (document.querySelector(".camera-item video.camera-live") as HTMLVideoElement | null)?.videoWidth! > 0);
    // Resizes like a video, keeping its shape (smaller here, so it stays clear of the photo beside it).
    const b = (await cam.locator(".video-resize-grip").boundingBox())!;
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await p.mouse.down();
    await p.mouse.move(b.x - 150, b.y + b.height / 2, { steps: 8 });
    await p.mouse.up();
    await until(async () => {
      const now = (await state("camr0001")).find((i) => i.id === camera.id)!;
      return now.kind === "image" && now.w < camera.w - 100 && Math.abs(now.h / now.w - camera.h / camera.w) < 0.01;
    }, 5000, "smaller, same shape");
    // Opening the canvas again doesn't turn a camera on by itself.
    await p.reload();
    await cam.getByRole("button", { name: "Turn on the camera" }).waitFor();
    // × in its title line, above the picture, closes it.
    await p.getByRole("button", { name: "Close the camera" }).click();
    await until(async () => (await state("camr0001")).find((i) => i.id === camera.id)?.hidden === true, 5000, "closed");
    await until(async () => (await p.locator(".camera-item").count()) === 0, 5000, "gone from the canvas");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-LIVE: one canvas on a phone and a desktop", () => {
  test("the phone's camera shows on the desktop a still a second; snapping it there puts the photo on both, at once", async () => {
    const phone = await open("/c/livb0001", 900, 1000);
    const desk = await open("/c/livb0001", 1600, 1000);
    await phone.locator(cardSel("l1")).waitFor();
    await desk.locator(cardSel("l1")).waitFor();
    // The phone puts its camera on the canvas: the desktop sees the camera appear, then its stills.
    await phone.locator(".add-menu .tb-menu-toggle").click();
    await phone.locator(".camera-btn").click();
    await phone.waitForFunction(() => (document.querySelector(".camera-item video.camera-live") as HTMLVideoElement | null)?.videoWidth! > 0);
    const remote = desk.locator(".camera-item .camera-remote img");
    await remote.waitFor({ timeout: 10000 });
    await desk.waitForFunction(() => (document.querySelector(".camera-item .camera-remote img") as HTMLImageElement | null)?.naturalWidth! > 0);
    assert.match(await desk.locator(".camera-remote-note").innerText(), /From your other device/);
    // Snap on the desktop: the photo is the phone's still, and the phone shows it too, without reloading.
    await desk.locator(".camera-item .video-stop").click();
    await until(async () => (await state("livb0001")).some((i) => i.kind === "image" && !i.camera), 10000, "the photo");
    const photo = (await state("livb0001")).find((i) => i.kind === "image" && !i.camera)!;
    await phone.locator(`img.source-image[data-image-id="${photo.id}"]`).waitFor({ timeout: 5000 });
    assert.deepEqual(errorsOf(desk), []);
    await phone.context().close();
    await desk.context().close();
  });
});

describe("F-SOCKET: an open canvas hears what happens over one socket, both ways, and doesn't poll", () => {
  test("a pointer goes up the socket (no POSTs) and shows on the other copy; a change elsewhere arrives without a timer", async () => {
    const a = await open("/c/livb0001", 1400, 900);
    const b = await open("/c/livb0001", 1400, 900);
    // What b's socket brings (in tests both copies are the same reader, whose own pointer isn't drawn: so it's read off the wire).
    const heard: string[] = [];
    b.on("websocket", (w) => w.on("framereceived", (f) => heard.push(String(f.payload))));
    await b.reload();
    const sockets: string[] = [];
    a.on("websocket", (w) => sockets.push(w.url()));
    const posts: string[] = [];
    a.on("request", (r) => r.method() === "POST" && r.url().includes("/pointer") && posts.push(r.url()));
    await a.reload();
    await a.locator(cardSel("l1")).waitFor();
    await b.locator(cardSel("l1")).waitFor();
    await until(async () => sockets.some((u) => u.includes("/api/canvases/livb0001/socket")) || null, 5000, "a socket opened");
    // Two copies open: a's pointer reaches b.
    await b.waitForTimeout(500);
    const stage = (await a.locator(".canvas-stage, .stage").first().boundingBox())!;
    for (let k = 0; k < 6; k++) {
      await a.mouse.move(stage.x + 300 + k * 20, stage.y + 300);
      await a.waitForTimeout(120);
    }
    await until(async () => heard.some((h) => h.includes('"event":"pointer"') && h.includes('"x"')) || null, 5000, "a's pointer, on b's socket");
    assert.deepEqual(posts, [], "no pointer POSTs");
    // Something added elsewhere shows on b, and b isn't fetching the canvas on a timer meanwhile.
    const gets: number[] = [];
    b.on("request", (r) => r.method() === "GET" && /\/api\/canvases\/livb0001$/.test(r.url()) && gets.push(Date.now()));
    await b.waitForTimeout(3500);
    assert.ok(gets.length <= 1, `no polling while idle: ${gets.length} fetches in 3.5 s`);
    await s.api("POST", "/api/canvases/livb0001/notes", { text: "Heard over the socket", x: 40, y: 40 });
    await b.getByText("Heard over the socket").waitFor({ timeout: 3000 });
    await a.context().close();
    await b.context().close();
  });
});

describe("F-CALL-RETRY: what you said, when the server didn't answer", () => {
  test("is sent again on its own; still failing, a tap on the message sends it once more", async () => {
    llm.reset();
    llm.on(/voice call/, { say: "Here's your answer.", actions: [] });
    const p = await open("/c/call0001", 1600, 1000);
    await startCall(p);
    await p.waitForFunction(() => Boolean((window as unknown as { __rec?: unknown }).__rec));
    await p.waitForTimeout(500);
    // The server away (a restart): every turn answered with a web page.
    let down = true;
    let tries = 0;
    await p.route("**/api/canvases/call0001/call", (r) => (r.request().method() === "POST" && down ? (tries++, r.fulfill({ status: 502, contentType: "text/html", body: "<html>Bad gateway</html>" })) : r.fallback()));
    await p.evaluate((text) => {
      const rec = (window as unknown as { __rec: Record<string, (e: unknown) => void> }).__rec;
      rec.onspeechstart?.({});
      rec.onresult({ resultIndex: 0, results: [Object.assign({ 0: { transcript: text } }, { isFinal: true })] });
    }, "what about fifteen years of work");
    const err = p.locator("button.call-error");
    await err.waitFor({ timeout: 15000 });
    assert.ok(tries >= 3, `sent again on its own first: ${tries}`);
    assert.match(await err.innerText(), /Tap to try again/);
    assert.doesNotMatch(await err.innerText(), /api|500|502|web page/, "no server talk");
    down = false;
    await err.click();
    await p.locator(".call-turn.librarian", { hasText: "Here's your answer." }).waitFor({ timeout: 8000 });
    assert.equal(await p.locator(".call-turn.you", { hasText: "fifteen years" }).count(), 1, "what you said, once");
    assert.equal(await p.locator(".call-error").count(), 0);
    await p.context().close();
  });
});

describe("F-CALL-FRESH: starting fresh on a call", () => {
  test("a new canvas opens on what they said, and the call goes on there, without another hello", async () => {
    llm.reset();
    llm.on(/voice call/, { say: "Starting fresh on tides.", actions: [{ kind: "fresh", text: "tides" }] });
    const p = await open("/c/call0001", 1600, 1000);
    await startCall(p);
    await p.waitForFunction(() => Boolean((window as unknown as { __rec?: unknown }).__rec));
    await p.waitForTimeout(500);
    await p.evaluate((text) => {
      const rec = (window as unknown as { __rec: Record<string, (e: unknown) => void> }).__rec;
      rec.onspeechstart?.({});
      rec.onresult({ resultIndex: 0, results: [Object.assign({ 0: { transcript: text } }, { isFinal: true })] });
    }, "let's start fresh on tides");
    await p.waitForURL((u) => /\/c\//.test(u.pathname) && !u.pathname.includes("call0001"), { timeout: 15000 });
    await p.locator(".call-bar").waitFor({ timeout: 8000 });
    assert.equal(await p.locator(".call-turn.librarian").count(), 0, "no second hello");
    await p.getByText("tides", { exact: false }).first().waitFor({ timeout: 8000 });
    await p.context().close();
  });
});

describe("F-CALL-HELLO-QUIET: a call with the voice off still says hello, on screen", () => {
  test("the hello shows as text and nothing is spoken", async () => {
    llm.reset();
    const p = await open("/c/call0001", 1600, 1000);
    await p.addInitScript(() => {
      localStorage.setItem("librarian.callSilent", "1");
      (window as unknown as { __spoken: number }).__spoken = 0;
      const say = speechSynthesis.speak.bind(speechSynthesis);
      speechSynthesis.speak = (u: SpeechSynthesisUtterance) => ((window as unknown as { __spoken: number }).__spoken++, say(u));
    });
    await p.reload();
    await p.locator(".call-btn").waitFor();
    await p.click(".call-btn");
    await p.locator(".call-turn.librarian").first().waitFor({ timeout: 8000 });
    assert.match(await p.locator(".call-turn.librarian").first().innerText(), /\?/);
    assert.equal(await p.evaluate(() => (window as unknown as { __spoken: number }).__spoken), 0);
    // Where the call and the minimap overlap (a narrow window), the call's buttons are on top: hang-up is always reachable.
    await p.setViewportSize({ width: 960, height: 1080 });
    await p.waitForTimeout(300);
    const onTop = await p.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>(".call-bar button")].every((b) => {
        const r = b.getBoundingClientRect();
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return !hit || b.contains(hit) || !hit.closest(".minimap");
      }),
    );
    assert.ok(onTop, "no call button is under the minimap");
    await p.context().close();
  });
});

describe("F-CALL-HANGUP-QUIET: hung up, nothing more is said, not even what was still on its way", () => {
  test("a call ended at once says nothing afterward", async () => {
    llm.reset();
    const p = await open("/c/call0001", 1600, 1000);
    await p.addInitScript(() => localStorage.setItem("librarian.callVoice", "server"));
    await p.route("**/api/me", async (r) => {
      const res = await r.fetch();
      const me = await res.json();
      await r.fulfill({ response: res, json: { ...me, speech: { ...(me.speech ?? {}), tts: true } } });
    });
    // The natural voice is slow: its hello is still on its way when the call ends.
    await p.route("**/api/speech/say", () => {});
    const spoke: number[] = [];
    await p.exposeFunction("__spoke", () => void spoke.push(Date.now()));
    await p.addInitScript(() => {
      const say = speechSynthesis.speak.bind(speechSynthesis);
      speechSynthesis.speak = (u: SpeechSynthesisUtterance) => ((window as unknown as { __spoke: () => void }).__spoke(), say(u));
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        (window as unknown as { __spoke: () => void }).__spoke();
        return play.call(this);
      };
    });
    await p.reload();
    await p.locator(".call-btn").waitFor();
    await p.click(".call-btn");
    await p.locator(".call-mic").waitFor({ timeout: 3000 });
    await p.click(".call-btn");
    await p.locator(".call-mic").waitFor({ state: "detached", timeout: 3000 });
    await p.waitForTimeout(7000);
    assert.equal(spoke.length, 0, "nothing said after hanging up");
    await p.context().close();
  });
});

describe("F-CALL-VOICE-WAIT: the natural voice that doesn't answer in 5 seconds gives way to the browser's", () => {
  test("its hello is said in the browser's voice after the wait, which is said; the natural voice stays chosen", async () => {
    llm.reset();
    const p = await open("/c/call0001", 1600, 1000);
    await p.addInitScript(() => localStorage.setItem("librarian.callVoice", "server"));
    // The natural voice is offered, but never answers.
    await p.route("**/api/me", async (r) => {
      const res = await r.fetch();
      const me = await res.json();
      await r.fulfill({ response: res, json: { ...me, speech: { ...(me.speech ?? {}), tts: true } } });
    });
    await p.route("**/api/speech/say", () => {});
    const spoke: number[] = [];
    await p.exposeFunction("__spoke", () => void spoke.push(Date.now()));
    await p.addInitScript(() => {
      const say = speechSynthesis.speak.bind(speechSynthesis);
      speechSynthesis.speak = (u: SpeechSynthesisUtterance) => ((window as unknown as { __spoke: () => void }).__spoke(), say(u));
    });
    await p.reload();
    await p.locator(".call-btn").waitFor();
    const t0 = Date.now();
    await p.click(".call-btn");
    // While it speaks the mic isn't listening, and its light says so: grey, not green.
    const mic = p.locator(".call-mic.speaking");
    await mic.waitFor({ timeout: 3000 });
    assert.notEqual(await mic.evaluate((e) => getComputedStyle(e).backgroundColor), "rgb(31, 138, 76)", "not the open mic's green");
    await p.locator(".call-error", { hasText: "so the browser's voice said that" }).waitFor({ timeout: 8000 });
    await until(async () => spoke.length > 0 || null, 3000, "the browser's voice said it");
    assert.ok(spoke[0] - t0 >= 4900 && spoke[0] - t0 < 7000, `after about 5 seconds: ${spoke[0] - t0} ms`);
    await p.locator(".call-mic.listening").waitFor({ timeout: 8000 });
    assert.equal(await p.locator(".call-voice").inputValue(), "server", "a one-time fallback: the natural voice is still the one chosen");
    await p.context().close();
  });
});

describe("F-CALL-11: the camera on a call", () => {
  test("Camera puts the live camera on the canvas; a frame from while you spoke goes with your words, and what it looked at shows in the call", async () => {
    llm.reset();
    llm.on(/voice call/, (a) => (a.messages.length === 2 ? { look: [{ tool: "camera" }] } : undefined));
    llm.on(/voice call/, (a) => (a.messages.length === 4 ? { say: "Yes, that line is right." } : undefined));
    const p = await open("/c/cnot0001", 1600, 1000);
    await p.locator(cardSel("q1")).waitFor();
    await startCall(p);
    await p.waitForFunction(() => Boolean((window as unknown as { __rec?: unknown }).__rec));
    await p.locator(".call-cam").click();
    await p.waitForFunction(() => (document.querySelector(".camera-item video.camera-live") as HTMLVideoElement | null)?.videoWidth! > 0);
    await p.evaluate(() => {
      const rec = (window as unknown as { __rec: Record<string, (e: unknown) => void> }).__rec;
      rec.onspeechstart?.({});
      rec.onresult({ resultIndex: 0, results: [Object.assign({ 0: { transcript: "is this right" } }, { isFinal: true })] });
    });
    await p.getByText("Yes, that line is right.").waitFor({ timeout: 10000 });
    const asked = llm.askedFor(/voice call/);
    const parts = asked[1].messages.flatMap((m) => (Array.isArray(m.content) ? m.content : [])) as { type: string; image_url?: { url: string } }[];
    assert.match(parts.find((x) => x.type === "image_url")?.image_url?.url ?? "", /^data:image\/jpeg;base64,/);
    assert.match((await p.locator(".call-saw").getAttribute("src"))!, /^data:image\/jpeg/);
    // Off again: the camera stops, and with it what the call can see.
    await p.locator(".camera-item").getByRole("button", { name: "Turn off" }).click();
    assert.equal(await p.locator(".camera-item video").count(), 0);
    const cam = (await state("cnot0001")).find((i) => i.kind === "image" && i.camera)!;
    await s.api("POST", "/api/canvases/cnot0001/hide", { ids: [cam.id] });
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-CALL-PAGE: finding the page in a PDF on a call", () => {
  test("asked where something is, it says the page and turns the PDF there", async () => {
    llm.reset();
    llm.on(/voice call/, (a) => (/where does it talk about/.test(String(a.messages[1].content)) ? { say: "It's on page 3; let me pull it up.", actions: [{ kind: "page", pdf: "ldoc", page: 3, pages: [3] }] } : undefined));
    const p = await open("/c/pptr0001");
    const pageNo = p.locator(".doc-pageno input").first();
    await pageNo.waitFor();
    assert.equal(await pageNo.inputValue(), "1");
    await startCall(p);
    await p.waitForFunction(() => Boolean((window as unknown as { __rec?: unknown }).__rec));
    await p.evaluate(() => {
      const rec = (window as unknown as { __rec: Record<string, (e: unknown) => void> }).__rec;
      rec.onspeechstart?.({});
      rec.onresult({ resultIndex: 0, results: [Object.assign({ 0: { transcript: "where does it talk about the jib" } }, { isFinal: true })] });
    });
    await p.getByText("It's on page 3; let me pull it up.").waitFor({ timeout: 10000 });
    await until(async () => ((await pageNo.inputValue()) === "3" ? true : undefined), 5000, "the PDF on page 3");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-CALL-12: finding places in a video on a call", () => {
  test("it plays the first place it found once it has said so, then the next one; the video's own voice isn't taken for yours", async () => {
    llm.reset();
    llm.on(/voice call/, (a) => (/where do they talk/.test(a.user) && a.messages.length === 2 ? { look: [{ tool: "transcript", id: "fv1" }] } : undefined));
    llm.on(/voice call/, (a) =>
      a.messages.length === 4 && /where do they talk/.test(String(a.messages[1].content)) ? { say: "There are three places; here's the first, where he only mentions it.", actions: [{ kind: "play", video: "fv1", at: "0:10", places: [10, 20, 40] }] } : undefined,
    );
    llm.on(/voice call/, (a) => (/next one/.test(String(a.messages[1].content)) ? { say: "Here's the second, where the reflector is explained.", actions: [{ kind: "play", video: "fv1", at: 20 }] } : undefined));
    const p = await open("/c/vcal0001");
    const video = p.locator(".video-item video");
    await p.waitForFunction(() => (document.querySelector(".video-item video") as HTMLVideoElement | null)?.readyState! >= 1);
    await startCall(p);
    await p.waitForFunction(() => Boolean((window as unknown as { __rec?: unknown }).__rec));
    const say = (words: string) =>
      p.evaluate((w) => {
        const rec = (window as unknown as { __rec: Record<string, (e: unknown) => void> }).__rec;
        rec.onspeechstart?.({});
        rec.onresult({ resultIndex: 0, results: [Object.assign({ 0: { transcript: w } }, { isFinal: true })] });
      }, words);
    const at = () => video.evaluate((v: HTMLVideoElement) => ({ t: v.currentTime, playing: !v.paused }));
    await say("where do they talk about the beam pattern");
    await p.getByText("There are three places; here's the first, where he only mentions it.").waitFor({ timeout: 10000 });
    await until(async () => (await at()).playing, 5000, "the video to play after the words");
    assert.ok(Math.abs((await at()).t - 10) < 2, `from 0:10: ${(await at()).t}`);
    const first = llm.askedFor(/voice call/)[0].user;
    assert.match(first, /fv1: "Flashlight review" \(Lumen Lab\), 1:00 long, at 0:00/);
    assert.match(llm.askedFor(/voice call/)[1].user, /\[0:20\] the reflector shapes the hotspot/);

    // The video, heard by the microphone while it plays, is not you: nothing is sent.
    const asked = llm.askedFor(/voice call/).length;
    await p.waitForTimeout(500);
    await say("beam patterns come up later so hold that thought");
    await p.waitForTimeout(800);
    assert.equal(llm.askedFor(/voice call/).length, asked, "the video's words went nowhere");

    await say("no that's just the intro next one");
    await p.getByText("Here's the second, where the reflector is explained.").waitFor({ timeout: 10000 });
    assert.match(llm.askedFor(/voice call/).at(-1)!.user, /The places you found in "Flashlight review": 1\) 0:10 \(the one you played last\), 2\) 0:20, 3\) 0:40\./);
    await until(async () => (await at()).playing && Math.abs((await at()).t - 20) < 3, 5000, "the second place playing");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-CALL-7: typing into a call", () => {
  test("typed text shows as [text 1: …], waits for the next words, then goes with them; what it opens comes into view", async () => {
    llm.reset();
    llm.on(/.*/, { kind: "answer", request: "x" });
    llm.on(/voice call/, { say: "Opening it as a new card.", actions: [{ kind: "open", text: "text 1" }] });
    const p = await open("/c/cnot0001", 1600, 1000);
    await p.locator(cardSel("q1")).waitFor();
    await startCall(p);
    await p.waitForFunction(() => Boolean((window as unknown as { __rec?: unknown }).__rec));
    const box = p.getByLabel("Text for the librarian");
    await box.fill("What saturates the BPS bound?");
    await box.press("Enter");
    const sent = p.locator(".call-turn.sent");
    await sent.waitFor();
    assert.match(await sent.innerText(), /\[text 1: What saturates the BPS bound\?\][\s\S]*the next time you speak/);
    assert.equal(await box.inputValue(), "");
    assert.equal(llm.askedFor(/voice call/).length, 0, "nothing is sent until they speak");
    await p.evaluate(() => {
      const rec = (window as unknown as { __rec: Record<string, (e: unknown) => void> }).__rec;
      rec.onspeechstart?.({});
      rec.onresult({ resultIndex: 0, results: [Object.assign({ 0: { transcript: "i sent you something, can you open it as a new card" } }, { isFinal: true })] });
    });
    await p.getByText("Opening it as a new card.").waitFor({ timeout: 10000 });
    assert.match(llm.askedFor(/voice call/).at(-1)!.user, /\[text 1\] \(new, sent since they last spoke\): What saturates the BPS bound\?/);
    await until(async () => !(await sent.innerText()).includes("next time you speak"), 5000, "the hint to go");
    const made = (await state("cnot0001")).find((i) => i.kind === "card" && i.subject === "What saturates the BPS bound?")!;
    await p.locator(cardSel(made.id)).waitFor();
    const r = await p.locator(cardSel(made.id)).boundingBox();
    assert.ok(r && r.x > -50 && r.x < 1600, `brought into view: ${JSON.stringify(r)}`);
    await p.context().close();
  });
});

describe("F-CALL-7b: somewhere quiet, typing is a turn", () => {
  test("Send now sends what's typed as your turn and turns the librarian's voice off, visibly; with the box empty, what was shown and not yet seen", async () => {
    llm.reset();
    llm.on(/.*/, { kind: "answer", request: "x" });
    llm.on(/voice call/, { say: "Here's what I'd do.", actions: [] });
    const p = await open("/c/cnot0001", 1600, 1000);
    await p.locator(cardSel("q1")).waitFor();
    await startCall(p);
    await p.waitForFunction(() => Boolean((window as unknown as { __rec?: unknown }).__rec));
    // What's said aloud (the browser's voice, in these tests), counted.
    await p.evaluate(() => {
      const w = window as unknown as { __said: string[] };
      w.__said = [];
      speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
        w.__said.push(u.text);
        setTimeout(() => u.onend?.(new Event("end") as SpeechSynthesisEvent), 10);
      };
    });
    const saidAloud = () => p.evaluate(() => (window as unknown as { __said: string[] }).__said.length);
    const box = p.getByLabel("Text for the librarian");
    const now = p.getByRole("button", { name: "Send now" });
    assert.ok(await now.isDisabled(), "nothing to send yet");
    await box.fill("bring up some playgrounds for these concepts");
    const voiced = await saidAloud();
    await now.click();
    await p.getByText("Here's what I'd do.").waitFor({ timeout: 10000 });
    assert.match(llm.askedFor(/voice call/).at(-1)!.user, /bring up some playgrounds for these concepts/);
    // Typed and sent: somewhere quiet, so the librarian's voice goes off and the answer is on screen only.
    await p.waitForTimeout(800);
    assert.equal(await saidAloud(), voiced, "nothing said aloud");
    assert.equal(await box.inputValue(), "");
    // Shown with Enter, then sent with the box empty.
    await box.fill("What saturates the BPS bound?");
    await box.press("Enter");
    await p.locator(".call-turn.sent").waitFor();
    const asked = llm.askedFor(/voice call/).length;
    await now.click();
    await until(async () => llm.askedFor(/voice call/).length > asked, 10000, "sent without speaking");
    assert.match(llm.askedFor(/voice call/).at(-1)!.user, /\[text 1\] \(new, sent since they last spoke\): What saturates the BPS bound\?/);
    await p.waitForTimeout(800);
    assert.equal(await saidAloud(), voiced, "still quiet");
    // The voice shows off, and stays off until it's turned on.
    const voice = p.getByRole("button", { name: "Librarian's voice" });
    assert.equal(await voice.getAttribute("aria-pressed"), "false");
    assert.equal(await voice.locator(".bi-volume-mute").count(), 1, "the speaker crossed out");
    await voice.click();
    assert.equal(await voice.getAttribute("aria-pressed"), "true");
    // Spoken to with the voice on: answered aloud.
    await p.evaluate(() => {
      const rec = (window as unknown as { __rec: Record<string, (e: unknown) => void> }).__rec;
      rec.onspeechstart?.({});
      rec.onresult({ resultIndex: 0, results: [Object.assign({ 0: { transcript: "okay i can talk now what else" } }, { isFinal: true })] });
    });
    await until(async () => (await saidAloud()) > voiced, 10000, "said aloud once the voice is on");
    await p.context().close();
  });
});

describe("F-CALL-8: what you say grows on screen, and waits a pause you set", () => {
  test("phrases gather in the log; the bar runs down after you stop; − and + change the pause; clicking the bar sends now", async () => {
    llm.reset();
    llm.on(/voice call/, { say: "Here's my answer.", actions: [] });
    const p = await open("/c/cnot0001", 1600, 1000);
    await p.locator(cardSel("q1")).waitFor();
    await startCall(p);
    await p.waitForFunction(() => Boolean((window as unknown as { __rec?: unknown }).__rec));
    const result = (text: string, final: boolean) =>
      p.evaluate(([t, f]) => {
        const rec = (window as unknown as { __rec: Record<string, (e: unknown) => void> }).__rec;
        rec.onresult({ resultIndex: 0, results: [Object.assign({ 0: { transcript: t } }, { isFinal: f })] });
      }, [text, final] as const);
    const bar = p.locator(".call-wait-bar");
    assert.equal((await bar.innerText()).trim(), "1.5 s", "the default pause");
    await p.getByRole("button", { name: "Longer pause" }).click();
    await p.getByRole("button", { name: "Longer pause" }).click();
    assert.equal((await bar.innerText()).trim(), "3 s");
    assert.equal(await p.evaluate(() => localStorage.getItem("librarian.callWait")), "3", "remembered");

    await result("so the bound says", false);
    const live = p.locator(".call-turn.you.live");
    await live.getByText("so the bound says").waitFor();
    await result("so the bound says the energy is at least", true);
    await live.getByText("so the bound says the energy is at least").waitFor();
    await p.locator(".call-wait-bar.running").waitFor();
    await result("the charge", false);
    await p.locator(".call-wait-bar.running").waitFor({ state: "detached" });
    await result("the charge times a constant, why is that", true);
    await p.locator(".call-wait-bar.running").waitFor();
    await p.waitForTimeout(800);
    assert.equal(llm.askedFor(/voice call/).length, 0, "still waiting out the 3 s pause");
    await bar.click();
    await p.getByText("Here's my answer.").waitFor({ timeout: 5000 });
    assert.match(llm.askedFor(/voice call/)[0].user, /They just said: "so the bound says the energy is at least the charge times a constant, why is that"/);
    await live.waitFor({ state: "detached" });
    await p.context().close();
  });
});

describe("F-START: arXiv from Add", () => {
  test("there's no separate arXiv button; Add searches arXiv for what's typed in it", async () => {
    const p = await open("/c/note0001");
    await p.locator(cardSel("n1")).waitFor();
    assert.equal(await p.locator(".toolbar").getByRole("button", { name: "arXiv", exact: true }).count(), 0);
    // Kept on this machine: the search is answered here.
    let asked = "";
    await p.route("**/api/arxiv/search**", (r) => {
      asked = new URL(r.request().url()).searchParams.get("q") ?? "";
      return r.fulfill({ json: { total: 1, papers: [{ id: "1234.5678", title: "BPS monopoles", authors: ["A. Person"], summary: "On monopoles.", published: "2020-01-01", category: "hep-th", url: "https://arxiv.org/abs/1234.5678" }] } });
    });
    await p.keyboard.press("+");
    await p.locator(".start-dock input").fill("BPS monopoles");
    await p.getByRole("button", { name: "Search arXiv for “BPS monopoles”" }).click();
    await p.getByRole("dialog", { name: "Add from arXiv" }).getByText("BPS monopoles", { exact: false }).first().waitFor();
    await until(() => asked === "BPS monopoles", 5000, "the search");
    assert.equal(await p.locator(".start-dock").count(), 0, "Add closed behind it");
    // What to do with a paper sits on one line.
    const row = p.locator(".paper .paper-add").first();
    const mid = async (name: string) => {
      const b = (await row.getByRole("button", { name }).boundingBox())!;
      return Math.round(b.y + b.height / 2);
    };
    assert.ok(Math.abs((await mid("Abstract")) - (await mid("Add to canvas"))) <= 2, "Abstract beside Add to canvas");
    if (process.env.SHOT) await p.locator(".paper").first().screenshot({ path: process.env.SHOT });
    await p.context().close();
  });
});

describe("F-SET: a card set", () => {
  test("six tiles, three across, each linked; the unchecked one says so; Explain opens a card on it", async () => {
    const p = await open("/c/set00001");
    const set = p.locator(`${cardSel("s1")} .card-set`);
    await set.waitFor();
    assert.equal(await set.locator(".set-tile").count(), 6);
    const cols = await set.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
    assert.equal(cols, 3);
    assert.equal(await set.getByRole("link", { name: "Wikipedia ↗" }).count(), 5);
    await set.locator(".set-tile.unverified").getByText("Not checked").waitFor();
    await set.locator(".set-tile").filter({ hasText: "Wire" }).getByRole("button", { name: "Explain" }).click();
    const made = await until(async () => (await state("set00001")).find((i) => i.kind === "card" && (i as CardItem).selection === "Wire"), 5000, "a card on Wire");
    assert.equal((made as CardItem).parentId, "s1");
    await p.context().close();
  });
});

describe("F-START: adding a found page", () => {
  test("found pages show their site, not the searcher; + Add puts one on the canvas beside the card", async () => {
    const p = await open("/c/srcs0001");
    const c = p.locator(cardSel("w1"));
    await c.locator(".found").waitFor();
    assert.doesNotMatch(await c.locator(".found").innerText(), /keenable/);
    await c.locator(".found li").first().getByRole("button", { name: "+ Add" }).click();
    await c.locator(".found li").first().getByRole("button", { name: "Added ✓" }).waitFor();
    const page = await until(async () => (await state("srcs0001")).find((i) => i.kind === "card" && (i as CardItem).origin?.kind === "page"), 5000, "the page card");
    const pc = page as CardItem;
    assert.equal(pc.origin?.kind === "page" && pc.origin.url, "http://127.0.0.1:9/no-such-page");
    assert.ok(pc.x >= 720, `beside the card: x=${pc.x}`);
    await p.context().close();
  });
});

describe("F-SET: videos from a set play on the canvas", () => {
  test("Play puts the video on the canvas beside the set, as a video that can be stopped and asked about", async () => {
    const p = await open("/c/vids0001");
    // Nothing goes to YouTube from a test.
    await p.route(/youtube|ytimg/, (r) => r.abort());
    let body: { input?: string; x?: number; y?: number } = {};
    await p.route("**/api/canvases/vids0001/sources", async (r) => {
      body = r.request().postDataJSON();
      await r.fulfill({ json: { image: { kind: "image", id: "vnew0001", asset: "", name: "Lecture two", x: body.x, y: body.y, w: 720, h: 405, naturalW: 1280, naturalH: 720, video: { videoId: "BBBBBBBBBBB", title: "Lecture two", channel: "Stanford", duration: 100, embeddable: true } } } });
    });
    const tile = p.locator(`${cardSel("vs")} .set-tile`).filter({ hasText: "Lecture two" });
    await tile.locator(".set-actions").getByRole("button", { name: "▶ Play on the canvas" }).click();
    await until(() => body.input === "https://www.youtube.com/watch?v=BBBBBBBBBBB", 5000, "the video to be added");
    assert.ok((body.x ?? 0) >= 800 + 720, `beside the set: x=${body.x}`);
    assert.equal(await p.locator(`${cardSel("vs")} iframe`).count(), 0, "not played inside the tile");
    await p.context().close();
  });

  test("several videos played one after another each get their own space", async () => {
    const p = await open("/c/vids0001");
    await p.route(/youtube|ytimg/, (r) => r.abort());
    const asked: { input: string; x: number; y: number }[] = [];
    await p.route("**/api/canvases/vids0001/sources", async (r) => {
      const b = r.request().postDataJSON();
      asked.push(b);
      // Slow to arrive, so the next is asked for before this one is on the canvas.
      await new Promise((ok) => setTimeout(ok, 800));
      const id = `vnew000${asked.length}`;
      await r.fulfill({ json: { image: { kind: "image", id, asset: "", name: id, x: b.x, y: b.y, w: 720, h: 405, naturalW: 1280, naturalH: 720, video: { videoId: b.input.slice(-11), title: id, channel: "", duration: 100, embeddable: true } } } });
    });
    const plays = p.locator(`${cardSel("vs")} .set-tile .set-actions`).getByRole("button", { name: "▶ Play on the canvas" });
    await plays.first().waitFor();
    const n = Math.min(3, await plays.count());
    assert.ok(n >= 2, "the set has at least two videos");
    for (let i = 0; i < n; i++) await plays.nth(i).click();
    await until(() => asked.length === n, 5000, "every video to be added");
    const ys = asked.map((a) => a.y).sort((a, b) => a - b);
    for (let i = 1; i < ys.length; i++) assert.ok(ys[i] - ys[i - 1] >= 405, `stacked apart, not on top of each other: ${ys}`);
    await p.context().close();
  });
});

describe("F-DIAGRAM: nothing drawn is cut off", () => {
  test("a label past the drawing's edge widens its frame", async () => {
    const p = await open("/c/diag0002");
    const img = p.locator(`${cardSel("d1")} .object-diagram img`);
    await img.waitFor();
    const src = decodeURIComponent((await img.getAttribute("src"))!);
    const vb = src.match(/viewBox="([^"]+)"/)![1].split(" ").map(Number);
    assert.ok(vb[0] + vb[2] > 470, `the frame reaches past the label's end: ${vb}`);
    assert.doesNotMatch(src, /width="400"/, "sized by its frame");
    await p.context().close();
  });

  test("a box drawn on a diagram explains that part, like a box on a picture", async () => {
    llm.on(/./, "{}");
    const p = await open("/c/diag0002");
    const img = p.locator(`${cardSel("d1")} .object-diagram img`);
    await img.waitFor();
    // Laid out, not only attached.
    const b = await until(async () => {
      const box = await img.boundingBox();
      return box && box.width > 0 ? box : null;
    }, 5000, "the diagram laid out");
    await p.mouse.move(b.x + b.width * 0.1, b.y + b.height * 0.2);
    await p.mouse.down();
    await p.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.7, { steps: 6 });
    await p.mouse.up();
    const region = await until(async () => (await state("diag0002")).find((i) => i.kind === "region") as RegionItem | undefined, 8000, "the box");
    assert.equal(region.imageId, "d1", "on the diagram's card");
    const r = region.rect;
    assert.ok(Math.abs(r.x - 0.1) < 0.02 && Math.abs(r.w - 0.4) < 0.02 && Math.abs(r.y - 0.2) < 0.03 && Math.abs(r.h - 0.5) < 0.03, `fractions of the diagram (${JSON.stringify(r)})`);
    const card = await until(async () => (await state("diag0002")).find((i) => i.kind === "card" && i.parentId === region.id) as CardItem | undefined, 8000, "its card");
    assert.ok(card.x >= 0 + 720, "beside the diagram's card");
    const sent = llm.askedFor(/the part I selected/)[0];
    assert.ok(sent, "the boxed picture went to the model");
    const shown = await until(async () => await p.locator(".region").first().boundingBox(), 5000, "the box shown");
    assert.ok(Math.abs(shown.x - (b.x + b.width * 0.1)) < 4 && Math.abs(shown.y - (b.y + b.height * 0.2)) < 4, "shown where it was drawn");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-MOMENT: a stopped moment and what was said at it", () => {
  test("F-LOOK: what a piece points at is shown about as big as it is on the canvas, not at the frame's full size", async () => {
    // A 1920-wide frame shown 640 wide; the piece points at the slide's 431-pixel title.
    const p = await open("/c/look0001");
    const look = p.locator('.card-item[data-card-id="lk1"] .look').first();
    await look.waitFor();
    const w = await look.evaluate((el) => (el as HTMLElement).offsetWidth);
    assert.ok(w <= 431 * (640 / 1920) * 1.5 + 1, `a modest picture, not a banner (${w}px)`);
    assert.ok(w >= 150, `still big enough to read (${w}px)`);
    // One circle to connect from, on the right edge, on a card and on a slide alike.
    assert.equal(await p.locator('.card-item[data-card-id="lk1"] .port').count(), 1);
    assert.equal(await p.locator('.card-item[data-card-id="lk1"] .port-right').count(), 1);
    assert.equal(await p.locator(".image-port").count(), 1, "the frame's one circle");
    // A wide region (a whole diagram) is held to half the card.
    const wide = await p.locator('.card-item[data-card-id="lk1"] .look').nth(1).evaluate((el) => (el as HTMLElement).offsetWidth);
    assert.ok(wide <= 361, `a whole diagram is held to half the card (${wide}px)`);
    await p.close();
  });

  test("are joined by the description connector (a bend, a straight bus, an arrowhead), which follows a move", async () => {
    const p = await open("/c/mome0001");
    const line = p.locator('path.moment-line[data-card="said1"]');
    await line.waitFor({ state: "attached" });
    const d = (await line.getAttribute("d"))!;
    assert.doesNotMatch(d, /C/, "straight runs, not the soft curve of a descent");
    assert.match(d, /^M28 360 L42 374/, "a 45° bend off the frame's bottom");
    assert.equal(await p.locator("path.moment-head").count(), 1, "an arrowhead into the words");
    if (process.env.MOMENT_SHOT) await p.screenshot({ path: process.env.MOMENT_SHOT });
    // Moved beside the frame: the line comes out of its side instead.
    await s.api("POST", "/api/canvases/mome0001/move", { moves: [{ id: "said1", x: 720, y: 0 }] });
    await p.reload();
    await line.waitFor({ state: "attached" });
    assert.match((await line.getAttribute("d"))!, /^M640 28 L654 42/);
    await p.context().close();
  });
});

describe("F-PDF-PAN: one finger on a PDF's page pans the canvas, as on a card", () => {
  test("a drag on the page, on its words or between them, moves the canvas; the PDF stays where it is on it", async () => {
    const ctx = await browser.newContext({ viewport: { width: 900, height: 900 }, hasTouch: true });
    const p = await ctx.newPage();
    await p.goto(`${s.url}/c/phil0001`);
    const doc = p.locator('.doc-item[data-image-id="hdoc"]');
    await doc.locator(".textLayer span").first().waitFor({ timeout: 15000 });
    const cdp = await ctx.newCDPSession(p);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", x: number, y: number) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
    const drag = async (from: { x: number; y: number }, dx: number, dy: number) => {
      await touch("touchStart", from.x, from.y);
      for (let i = 1; i <= 8; i++) await touch("touchMove", from.x + (dx * i) / 8, from.y + (dy * i) / 8);
      await touch("touchEnd", from.x + dx, from.y + dy);
      await p.waitForTimeout(200);
    };
    const before = (await state("phil0001")).find((i) => i.id === "hdoc") as ImageItem;
    // On its words.
    const w = (await doc.locator(".textLayer span").first().boundingBox())!;
    const b0 = (await doc.boundingBox())!;
    await drag({ x: w.x + 4, y: w.y + w.height / 2 }, -60, -90);
    const b1 = (await doc.boundingBox())!;
    assert.ok(Math.abs(b1.x - (b0.x - 60)) < 3 && Math.abs(b1.y - (b0.y - 90)) < 3, `panned from the words: ${b0.x},${b0.y} → ${b1.x},${b1.y}`);
    // Between them: low on the page, under the text.
    const f = (await doc.locator(".doc-frame").boundingBox())!;
    await drag({ x: f.x + f.width / 2, y: f.y + f.height - 20 }, 50, 40);
    const b2 = (await doc.boundingBox())!;
    assert.ok(Math.abs(b2.x - (b1.x + 50)) < 3 && Math.abs(b2.y - (b1.y + 40)) < 3, "panned from the page");
    const after = (await state("phil0001")).find((i) => i.id === "hdoc") as ImageItem;
    assert.deepEqual([after.x, after.y], [before.x, before.y], "the PDF itself didn't move on the canvas");
    await ctx.close();
  });
});

describe("F-PHONE: it works on a phone", () => {
  test("a canvas opens at phone width without the page scrolling sideways, with Photo and Camera in reach", async () => {
    const p = await open("/c/diag0001", 375, 812);
    await p.locator(cardSel("eig")).waitFor();
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
    // Photo and Camera are in reach without scrolling the toolbar: in Add, right after the logo.
    const add = p.locator(".add-menu .tb-menu-toggle");
    const r0 = (await add.boundingBox())!;
    assert.ok(r0.x >= 0 && r0.x + r0.width <= 375, `Add on screen: ${JSON.stringify(r0)}`);
    await add.click();
    for (const b of [p.locator(".tb-menu-list .photo-btn"), p.locator(".tb-menu-list .camera-btn")]) {
      const r = (await b.boundingBox())!;
      assert.ok(r.x >= 0 && r.x + r.width <= 375, `on screen: ${JSON.stringify(r)}`);
      // Really seen there, not clipped by the toolbar (which scrolls sideways on a phone).
      const seen = await p.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest(".photo-btn, .camera-btn")?.className ?? "", [r.x + r.width / 2, r.y + r.height / 2]);
      assert.match(seen, /photo-btn|camera-btn/, "the menu item is what's at that spot");
    }
    // After the call button, in this order: Share, the zoom, Arrange, Goals, the canvas's name, then the rest.
    await p.keyboard.press("Escape");
    const xs = await p.evaluate(() =>
      [".call-btn", ".share-btn", ".zoom-drop", ".arrange-menu", ".goals-btn", ".canvas-name", ".switcher-toggle", ".help-menu"].map((q) => document.querySelector(q)?.getBoundingClientRect().x ?? null),
    );
    const shown = xs.filter((x): x is number => x !== null);
    assert.ok(shown.length >= 5, `the toolbar's things found: ${JSON.stringify(xs)}`);
    assert.deepEqual([...shown].sort((a, b) => a - b), shown, `in order: ${JSON.stringify(xs)}`);
    // The canvas switcher's list, likewise: seen, not clipped by the toolbar.
    const toggle = p.locator(".switcher-toggle");
    const shade = () => toggle.evaluate((b) => getComputedStyle(b).backgroundColor);
    const closed = await shade();
    await toggle.click();
    // Open, it looks pressed: filled, its arrow turned up.
    assert.notEqual(await shade(), closed, "filled while open");
    assert.equal((await toggle.innerText()).trim(), "▲");
    await toggle.click();
    // The zoom's button, the same while its menu is open.
    const zoomBtn = p.locator(".zoom-drop > button");
    const zoomShade = () => zoomBtn.evaluate((b) => getComputedStyle(b).backgroundColor);
    const zoomClosed = await zoomShade();
    await zoomBtn.click();
    assert.notEqual(await zoomShade(), zoomClosed, "the zoom's button filled while open");
    await p.mouse.click(5, 300);
    await toggle.click();
    const item = (await p.locator(".switcher-menu .switcher-item").first().boundingBox())!;
    const there = await p.evaluate(([x, y]) => Boolean(document.elementFromPoint(x, y)?.closest(".switcher-menu")), [item.x + item.width / 2, item.y + item.height / 2]);
    assert.ok(there, "the switcher's list is what's at that spot");
    const list = (await p.locator(".switcher-menu").boundingBox())!;
    assert.ok(list.x >= 0 && list.x + list.width <= 375, `the whole list on screen: ${JSON.stringify(list)}`);
    if (process.env.PHONE_SHOT) await p.screenshot({ path: process.env.PHONE_SHOT });
    await p.context().close();
  });
});

describe("F-MOVE-PICKED: what's picked moves to a new canvas, not its root", () => {
  test("Shift-drag two cards, Arrange, Move to a new canvas: those two go, the root stays", async () => {
    const p = await open("/c/mvsl0001", 2400, 1400);
    await p.locator(cardSel("ms3")).waitFor();
    const a = (await p.locator(cardSel("ms2")).boundingBox())!;
    const b = (await p.locator(cardSel("ms3")).boundingBox())!;
    const from = { x: Math.max(a.x + a.width, b.x + b.width) + 30, y: b.y + Math.min(b.height / 2, 200) };
    await p.keyboard.down("Shift");
    await p.mouse.move(from.x, from.y);
    await p.mouse.down();
    for (let i = 1; i <= 8; i++) await p.mouse.move(from.x + (a.x + 60 - from.x) * (i / 8), from.y + (a.y + 60 - from.y) * (i / 8));
    await p.mouse.up();
    await p.keyboard.up("Shift");
    await p.locator(".picked-bar").getByText("2 selected").waitFor();
    await p.getByRole("button", { name: "Edit" }).click();
    await p.getByRole("menuitem", { name: "Move to a new canvas" }).click();
    await p.locator(".canvas-link").waitFor({ timeout: 8000 });
    const items = await state("mvsl0001");
    const hidden = items.filter((i) => i.hidden).map((i) => i.id).sort();
    assert.deepEqual(hidden, ["ms2", "ms3"], "the picked two moved");
    assert.equal(await p.locator(cardSel("ms1")).count(), 1, "the root stays");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-COPY-PICKED: what's picked copies to a new canvas, and stays here", () => {
  test("Edit, Copy to a new canvas: the new canvas has them and a link back; nothing leaves here", async () => {
    const p = await open("/c/mvsl0001", 2400, 1400);
    await p.locator(cardSel("ms2")).waitFor();
    await p.locator(`${cardSel("ms2")} > .card-head`).click({ position: { x: 300, y: 12 } });
    await p.getByRole("button", { name: "Edit" }).click();
    await p.getByRole("menuitem", { name: "Copy to a new canvas" }).click();
    await p.waitForURL((u) => !u.pathname.endsWith("/mvsl0001"), { timeout: 8000 });
    // The new canvas, loaded: its way back first, then what was copied.
    await p.locator(".canvas-link.back").waitFor({ timeout: 8000 });
    await p.locator(cardSel("ms2")).waitFor({ timeout: 8000 });
    assert.equal(await p.locator(cardSel("ms1")).count(), 0, "only what was picked, not its root");
    assert.match(await p.locator(".canvas-link.back").innerText(), /Came from[\s\S]*A selection/i);
    assert.ok((await state("mvsl0001")).every((i) => !i.hidden), "nothing left the canvas it was copied from");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-HOLD-TO-MOVE: by touch, a card moves only after a finger holds still on it a moment", () => {
  test("a quick drag over a card far out pans; held a second first, the same drag moves it", async () => {
    const p = await open("/c/hold0001", 390, 844, { touch: true, view: { x: 40, y: 200, scale: 0.12 } });
    try {
      const cdp = await p.context().newCDPSession(p);
      const touch = async (type: "touchStart" | "touchMove" | "touchEnd", x: number, y: number) =>
        cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
      const drag = async (x: number, y: number, dx: number, holdMs: number) => {
        await touch("touchStart", x, y);
        await p.waitForTimeout(holdMs);
        for (let i = 1; i <= 8; i++) {
          await touch("touchMove", x + (dx * i) / 8, y);
          await p.waitForTimeout(16);
        }
        await touch("touchEnd", x + dx, y);
        await p.waitForTimeout(300);
      };
      const card = p.locator(cardSel("t1"));
      await card.waitFor({ timeout: 8000 });
      const x0 = (await s.api("GET", "/api/canvases/hold0001")).body.items.find((i: { id: string }) => i.id === "t1").x;
      let b = (await card.boundingBox())!;
      // A thumb dragged across it at once: the canvas pans, the card stays where it is.
      await drag(b.x + b.width / 2, b.y + 10, 80, 0);
      const panned = (await card.boundingBox())!;
      assert.ok(Math.abs(panned.x - b.x - 80) < 12, `the view panned with the finger: ${b.x} to ${panned.x}`);
      assert.equal((await s.api("GET", "/api/canvases/hold0001")).body.items.find((i: { id: string }) => i.id === "t1").x, x0, "not moved");
      // Held still first: its outline grows, then a drag moves it.
      b = panned;
      await touch("touchStart", b.x + b.width / 2, b.y + 10);
      await p.waitForTimeout(200);
      assert.equal(await card.getAttribute("data-hold"), "pending", "the outline growing while held");
      const mid = await card.evaluate((e) => parseFloat(getComputedStyle(e).outlineWidth) * 0.12);
      assert.ok(mid > 0.5 && mid < 9, `growing: ${mid} screen pixels partway`);
      await p.waitForTimeout(400);
      assert.equal(await card.getAttribute("data-hold"), "ready", "held long enough: lifted");
      // Not subtle: a thick ring on screen, whatever the zoom (here 12%).
      const ring = await card.evaluate((e) => parseFloat(getComputedStyle(e).outlineWidth) * 0.12);
      assert.ok(ring >= 9, `a ring about 10 screen pixels thick: ${ring}`);
      for (let i = 1; i <= 8; i++) {
        await touch("touchMove", b.x + b.width / 2 + i * 10, b.y + 10);
        await p.waitForTimeout(16);
      }
      await touch("touchEnd", b.x + b.width / 2 + 80, b.y + 10);
      await until(async () => ((await s.api("GET", "/api/canvases/hold0001")).body.items.find((i: { id: string }) => i.id === "t1").x > x0 + 300 ? true : undefined), 5000, "moved by the drag after the hold");
      assert.equal(await card.getAttribute("data-hold"), null, "the outline gone once let go");
    } finally {
      await p.context().close();
    }
  });

  test("close in, held on its title, a drag moves it too", async () => {
    const p = await open("/c/hold0002", 390, 844, { touch: true, view: { x: 20, y: 120, scale: 1 } });
    try {
      const cdp = await p.context().newCDPSession(p);
      const touch = async (type: "touchStart" | "touchMove" | "touchEnd", x: number, y: number) =>
        cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
      const card = p.locator(cardSel("t1"));
      const head = card.locator(".card-head");
      await head.waitFor({ timeout: 8000 });
      const x0 = (await s.api("GET", "/api/canvases/hold0002")).body.items.find((i: { id: string }) => i.id === "t1").y;
      const hb = (await head.boundingBox())!;
      // The middle of the widest gap between the title row's buttons on screen (a touch lands on a button near it).
      const at = await head.evaluate((h) => {
        const r = h.getBoundingClientRect();
        const btns = [...h.querySelectorAll("button")].map((b) => b.getBoundingClientRect()).filter((b) => b.width > 0).sort((a, b) => a.left - b.left);
        const edges = [Math.max(r.left, 0), ...btns.filter((b) => b.left < 380).flatMap((b) => [b.left, Math.min(b.right, 380)]), Math.min(r.right, 380)];
        let best = { x: 0, w: 0 };
        for (let k = 0; k + 1 < edges.length; k += 2) if (edges[k + 1] - edges[k] > best.w) best = { x: (edges[k] + edges[k + 1]) / 2, w: edges[k + 1] - edges[k] };
        return best.w > 30 ? { x: best.x, y: btns[0] ? btns[0].top + btns[0].height / 2 : r.top + 12 } : null;
      });
      assert.ok(at, `a bare spot on the title: ${JSON.stringify(hb)}`);
      await touch("touchStart", at!.x, at!.y);
      await p.waitForTimeout(1200);
      assert.equal(await card.getAttribute("data-hold"), "ready", "lifted");
      for (let i = 1; i <= 8; i++) {
        await touch("touchMove", at!.x, at!.y + i * 20);
        await p.waitForTimeout(16);
      }
      await touch("touchEnd", at!.x, at!.y + 160);
      await until(async () => ((await s.api("GET", "/api/canvases/hold0002")).body.items.find((i: { id: string }) => i.id === "t1").y > x0 + 100 ? true : undefined), 5000, "moved down");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-PICK-HINT: the selection bar mentions Shift only where there's a keyboard", () => {
  test("on a touch screen, no Shift-drag hint", async () => {
    for (const touch of [false, true]) {
      const p = await open("/c/pkhn0001", 2400, 1400, { touch });
      try {
        await p.locator(cardSel("ms3")).waitFor();
        const a = (await p.locator(cardSel("ms2")).boundingBox())!;
        const b = (await p.locator(cardSel("ms3")).boundingBox())!;
        const from = { x: Math.max(a.x + a.width, b.x + b.width) + 30, y: b.y + Math.min(b.height / 2, 200) };
        await p.keyboard.down("Shift");
        await p.mouse.move(from.x, from.y);
        await p.mouse.down();
        for (let i = 1; i <= 8; i++) await p.mouse.move(from.x + (a.x + 60 - from.x) * (i / 8), from.y + (a.y + 60 - from.y) * (i / 8));
        await p.mouse.up();
        await p.keyboard.up("Shift");
        const bar = p.locator(".picked-bar");
        await bar.getByText("selected").first().waitFor();
        assert.equal(/Shift-drag/.test(await bar.innerText()), !touch, touch ? "no Shift on a touch screen" : "Shift with a keyboard");
      } finally {
        await p.context().close();
      }
    }
  });
});

describe("F-PICK: Shift-drag a box round things to delete them together", () => {
  test("picks what the box touches, deletes them in one go, and undo brings them back", async () => {
    const p = await open("/c/pick0001", 2700, 1000);
    await p.locator(cardSel("k3")).waitFor();
    const k2 = (await p.locator(cardSel("k2")).boundingBox())!;
    const k3 = (await p.locator(cardSel("k3")).boundingBox())!;
    // From empty canvas below the cards, up and across the last two.
    const from = { x: k3.x + k3.width + 20, y: Math.max(k2.y + k2.height, k3.y + k3.height) + 30 };
    await p.keyboard.down("Shift");
    await p.mouse.move(from.x, from.y);
    await p.mouse.down();
    for (let i = 1; i <= 8; i++) await p.mouse.move(from.x + (k2.x + 40 - from.x) * (i / 8), from.y + (k2.y + 40 - from.y) * (i / 8));
    await p.mouse.up();
    await p.keyboard.up("Shift");
    await p.locator(".picked-bar").getByText("2 selected").waitFor();
    await p.keyboard.press("Delete");
    await until(async () => {
      const hidden = (await state("pick0001")).filter((i) => i.hidden).map((i) => i.id);
      return hidden.length === 2 && hidden.includes("k2") && hidden.includes("k3");
    }, 5000, "the two deleted");
    assert.equal(await p.locator(".picked-bar").count(), 0);
    // The server has them hidden a moment before the page has the undo step: wait for that.
    await p.getByRole("button", { name: "Edit" }).click();
    await p.getByRole("menuitem", { name: /^Undo delete/ }).waitFor();
    if (process.env.SHOT_EDIT) {
      await p.emulateMedia({ colorScheme: "dark" });
      const m = (await p.locator(".tb-menu-list").boundingBox())!;
      await p.screenshot({ path: process.env.SHOT_EDIT, clip: { x: m.x - 120, y: 0, width: m.width + 240, height: m.y + m.height + 20 } });
      await p.emulateMedia({ colorScheme: "light" });
    }
    await p.keyboard.press("Escape");
    await p.keyboard.press("Control+z");
    await until(async () => (await state("pick0001")).every((i) => !i.hidden), 5000, "undo brings them back");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });

  test("everything taken off comes back with Ctrl+Z, even with the empty canvas's box in focus", async () => {
    const p = await open("/c/pick0002", 2700, 1000);
    await p.locator(cardSel("a2")).waitFor();
    const a1 = (await p.locator(cardSel("a1")).boundingBox())!;
    const a2 = (await p.locator(cardSel("a2")).boundingBox())!;
    await p.keyboard.down("Shift");
    await p.mouse.move(a1.x - 30, a1.y - 30);
    await p.mouse.down();
    for (let i = 1; i <= 8; i++) await p.mouse.move(a1.x - 30 + (a2.x + 100 - a1.x + 30) * (i / 8), a1.y - 30 + (a2.y + 60 - a1.y + 30) * (i / 8));
    await p.mouse.up();
    await p.keyboard.up("Shift");
    await p.locator(".picked-bar").getByText("2 selected").waitFor();
    await p.keyboard.press("Delete");
    await until(async () => (await state("pick0002")).every((i) => i.hidden), 5000, "both deleted");
    await p.getByRole("button", { name: "Edit" }).click();
    await p.getByRole("menuitem", { name: /^Undo delete/ }).waitFor();
    await p.keyboard.press("Escape");
    // The emptied canvas offers its start box, with the typing in it.
    await p.locator(".start-box input, .start-box textarea").first().focus();
    await p.keyboard.press("Control+z");
    await until(async () => (await state("pick0002")).every((i) => !i.hidden), 5000, "undo brings them back");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-FAR: zoomed far out, a hover box says what a press does", () => {
  // Opens a canvas at 10%, the way the page remembers a view.
  const farOpen = async (id: string, scale = 0.1) => {
    const p = await open(`/c/${id}`);
    await p.evaluate(([id, scale]) => localStorage.setItem(`librarian.view.${id}`, JSON.stringify({ x: 100, y: 150, scale })), [id, scale] as const);
    await p.reload();
    await p.locator(".far-box").first().waitFor({ state: "attached" });
    return p;
  };
  const at = async (id: string, cid: string) => (await state(cid)).find((i) => i.id === id) as CardItem;
  const drag = async (p: Page, from: { x: number; y: number }, dx: number, dy: number, shift = false) => {
    if (shift) await p.keyboard.down("Shift");
    await p.mouse.move(from.x, from.y);
    await p.mouse.down();
    for (let i = 1; i <= 8; i++) await p.mouse.move(from.x + (dx * i) / 8, from.y + (dy * i) / 8);
    await p.mouse.up();
    if (shift) await p.keyboard.up("Shift");
  };

  test("under 40%, the card is only its title: no Select text (its words aren't there to see), no Move label; it's all Move", async () => {
    const p = await farOpen("far00001");
    const card = p.locator(cardSel("f2"));
    const b = (await card.boundingBox())!;
    await p.mouse.move(b.x + b.width / 2, b.y + b.height * 0.8);
    await p.waitForTimeout(300);
    assert.ok(!(await card.locator(".far-move > span").isVisible()), "no Move label: it's all Move");
    assert.equal(await card.locator(".far-text").count(), 0, "no Select text");
    const move = (await card.locator(".far-move").boundingBox())!;
    assert.ok(Math.abs(move.height - b.height) < 4, "Move covers the card");
    await p.context().close();
  });

  test("Move (the top two thirds) drags the card; Select text (the bottom third) selects its words", async () => {
    // Between 35% and 60%: far, but its words are there.
    const p = await farOpen("far00001", 0.5);
    const card = p.locator(cardSel("f2"));
    const b = (await card.boundingBox())!;
    // Its title shows without a hover; what a press does shows on one.
    assert.ok(await card.locator(".far-title").isVisible(), "the title, always");
    assert.ok(!(await card.locator(".far-move > span").isVisible()), "Move only on hover");
    await p.mouse.move(b.x + b.width / 2, b.y + b.height * 0.3);
    await until(async () => card.locator(".far-move > span").isVisible(), 2000, "shown on hover");
    assert.match((await card.locator(".far-move").textContent())!, /Move/);
    assert.match((await card.locator(".far-text").textContent())!, /Select text/);
    // Which card it is, at a size that reads on screen (14px, at 10% drawn ten times as large).
    assert.equal(await card.locator(".far-title").textContent(), "Two");
    // It fills the card (it only stands for it), whole lines inside the card, never cut.
    const tb = (await card.locator(".far-title").boundingBox())!;
    assert.ok(tb.y >= b.y && tb.y + tb.height <= b.y + b.height + 1, "the title inside the card");
    const move = (await card.locator(".far-move").boundingBox())!;
    const text = (await card.locator(".far-text").boundingBox())!;
    assert.ok(Math.abs(move.height / (move.height + text.height) - 2 / 3) < 0.05, "Move takes two thirds");
    await drag(p, { x: move.x + move.width / 2, y: move.y + move.height / 2 }, 0, 200);
    await until(async () => (await at("f2", "far00001")).y > 300, 5000, "f2 moved down");
    assert.equal(await p.evaluate(() => String(window.getSelection())), "", "no words selected");
    assert.equal((await at("f1", "far00001")).y, 0, "the others stay");
    // Select text: the box steps aside, and the card's words are selected, all of them, at once
    // (too small to drag across at this zoom), with no offer to explain the whole card.
    const c1 = p.locator(cardSel("f1"));
    const b1 = (await c1.boundingBox())!;
    await p.mouse.move(b1.x + b1.width / 2, b1.y + b1.height * 0.3);
    const t1 = (await c1.locator(".far-text").boundingBox())!;
    await p.mouse.click(t1.x + t1.width / 2, t1.y + t1.height / 2);
    assert.equal(await c1.locator(".far-box").count(), 0);
    const all = await p.evaluate(() => String(window.getSelection()));
    assert.match(all, /People needed One/, "its words selected");
    assert.match(all, /A detail about One/);
    assert.equal(await c1.locator(".descend").count(), 0, "no Explain offer for the whole card");
    // A drag still changes what's selected.
    await drag(p, { x: b1.x + b1.width * 0.1, y: b1.y + b1.height * 0.5 }, b1.width * 0.8, b1.height * 0.2);
    assert.notEqual(await p.evaluate(() => String(window.getSelection()).trim()), "", "its words selected");
    assert.equal((await at("f1", "far00001")).y, 0, "and it didn't move");
    // The connecting circles sit above the box.
    const port = (await c1.locator(".port-right").boundingBox())!;
    const top = await p.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.className ?? "", { x: port.x + port.width / 2, y: port.y + port.height / 2 });
    assert.match(String(top), /port/);
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });

  test("a click on Move opens the card in the panel; Shift-click picks it; a Shift-drag box picks more; dragging one moves them all", async () => {
    const p = await farOpen("far00002");
    const first = (await p.locator(cardSel("g1")).boundingBox())!;
    await p.mouse.move(first.x + first.width / 2, first.y + first.height * 0.3);
    await p.mouse.click(first.x + first.width / 2, first.y + first.height * 0.3);
    await p.locator(".max-page").locator(cardSel("g1")).waitFor();
    assert.equal(await p.locator(".picked-bar").count(), 0, "opened, not picked");
    await p.keyboard.press("Escape");
    await p.locator(".max-page").waitFor({ state: "detached" });
    // The canvas may have slid so the card wasn't under the panel: measured again.
    await p.waitForTimeout(800);
    const g1 = (await p.locator(cardSel("g1")).boundingBox())!;
    const g2 = (await p.locator(cardSel("g2")).boundingBox())!;
    await p.mouse.move(g1.x + g1.width / 2, g1.y + g1.height * 0.3);
    await p.keyboard.down("Shift");
    await p.mouse.click(g1.x + g1.width / 2, g1.y + g1.height * 0.3);
    await p.keyboard.up("Shift");
    await p.locator(".picked-bar").getByText("1 selected").waitFor();
    // From inside the second card, a little way: the box touches only it.
    await drag(p, { x: g2.x + 10, y: g2.y + 10 }, 20, 20, true);
    await p.locator(".picked-bar").getByText("2 selected").waitFor();
    await p.mouse.move(g2.x + g2.width / 2, g2.y + g2.height * 0.3);
    await drag(p, { x: g2.x + g2.width / 2, y: g2.y + g2.height * 0.3 }, 0, 50);
    await until(async () => (await at("g1", "far00002")).y > 300 && (await at("g2", "far00002")).y > 300, 5000, "both moved");
    assert.equal((await at("g3", "far00002")).y, 0, "the one not picked stays");
    assert.equal((await at("g1", "far00002")).y, (await at("g2", "far00002")).y, "moved together, by the same amount");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-LINK-PAN: on a phone, a drag that starts on a link in a card moves the canvas", () => {
  test("the card moves under the finger", async () => {
    const p = await open("/c/chnk0001", 390, 844, { touch: true, view: { x: 20, y: 120, scale: 1 } });
    try {
      const card = p.locator(cardSel("pg"));
      await card.waitFor({ timeout: 8000 });
      await card.locator(".view-switch button", { hasText: "Page" }).tap();
      const link = card.locator("a.source-link");
      await link.waitFor({ timeout: 5000 });
      const b = (await link.boundingBox())!;
      const at0 = (await card.boundingBox())!;
      const cdp = await p.context().newCDPSession(p);
      const touch = async (type: "touchStart" | "touchMove" | "touchEnd", x: number, y: number) =>
        cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
      const x = b.x + Math.min(b.width, 60) / 2;
      const y = b.y + b.height / 2;
      await touch("touchStart", x, y);
      for (let k = 1; k <= 8; k++) await touch("touchMove", x + k * 4, y + k * 20);
      await touch("touchEnd", x + 32, y + 160);
      await p.waitForTimeout(500);
      const at1 = (await card.boundingBox())!;
      assert.ok(at1.y - at0.y > 100, `the canvas moved with the finger: ${at0.y} to ${at1.y}`);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-READ-HEADING: on a phone, a tap on a heading reads what it heads, not the heading alone", () => {
  test("Found by the librarian, with its pages", async () => {
    const p = await open("/c/hdng0001", 390, 844, { touch: true, view: { x: 10, y: 100, scale: 1 } });
    try {
      const h = p.locator(cardSel("hd1")).locator(".found h4");
      await h.waitFor({ timeout: 8000 });
      await h.scrollIntoViewIfNeeded();
      const b = (await h.boundingBox())!;
      await p.touchscreen.tap(b.x + Math.min(b.width, 120) / 2, b.y + b.height / 2);
      const reader = p.getByRole("dialog", { name: "Reading" });
      await reader.waitFor({ timeout: 3000 });
      await reader.getByText("a long page title number 40", { exact: false }).waitFor({ timeout: 3000 });
    } finally {
      await p.context().close();
    }
  });
});

describe("F-FOUND-BY-SITE: the pages found, grouped by site", () => {
  test("most pages first, one-page sites last together, each open; numbers kept", async () => {
    const p = await open("/c/site0001");
    try {
      const found = p.locator(cardSel("st1")).locator(".found");
      await found.waitFor({ timeout: 8000 });
      assert.equal(await found.locator("li").count(), 7, "all listed, in order");
      const by = found.getByRole("button", { name: "By site" });
      await by.click();
      assert.equal(await by.getAttribute("aria-pressed"), "true");
      const names = (await found.locator(".found-site > summary").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
      assert.deepEqual(names, ["a.org (3)", "b.org (2)", "Other sites (2)"]);
      assert.equal(await found.locator(".found-site[open]").count(), 3, "open");
      const a = found.locator(".found-site").first().locator("li");
      assert.deepEqual(await a.evaluateAll((ls) => ls.map((l) => (l as HTMLLIElement).value)), [2, 4, 7], "numbered as cited");
      await by.click();
      assert.equal(await found.locator(".found-site").count(), 0, "back to one list");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-COPY-PAGE: on a page's card, copy copies the tab that's showing", () => {
  test("on the Page tab, the page's own words; on Shapes, the shapes", async () => {
    const p = await open("/c/chnk0001");
    try {
      const card = p.locator(cardSel("pg"));
      await card.waitFor({ timeout: 8000 });
      await card.locator(".view-switch button", { hasText: "Page" }).click();
      await card.locator(".copy-btn").click();
      await card.locator(".copy-btn.ok").waitFor();
      const page = await p.evaluate(() => navigator.clipboard.readText());
      assert.match(page, /^# Ocean gyre\n\nhttps:\/\/example\.org\/gyre\n\nGyres are big circles of current\./);
      assert.match(page, /Ten countries emit most of it\.\n$/);
      await card.locator(".view-switch button", { hasText: "Shapes" }).click();
      await p.waitForTimeout(1600);
      await card.locator(".copy-btn").click();
      await until(async () => ((await p.evaluate(() => navigator.clipboard.readText())) !== page ? true : undefined), 5000, "the shapes copied");
      assert.doesNotMatch(await p.evaluate(() => navigator.clipboard.readText()), /Gyres are big circles/);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-MARK: bookmark a card, copy a card, color a card", () => {
  test("the bookmark is kept and listed; copy puts the card's text on the clipboard", async () => {
    const p = await open("/c/mark0001");
    const card = p.locator(cardSel("m1"));
    await card.waitFor();
    assert.equal(await p.locator(".bookmarks").count(), 0, "no list until something is bookmarked");
    await card.locator(".bookmark-btn").click();
    await until(async () => (await state("mark0001")).find((i) => i.id === "m1")?.kind === "card" && ((await state("mark0001")).find((i) => i.id === "m1") as CardItem).bookmarked === true, 5000, "bookmarked");
    await p.locator(".bookmarks button").first().click();
    await p.locator(".bookmarks-menu").getByText("Reconciliation").waitFor();
    await p.keyboard.press("Escape");
    await card.locator(".copy-btn").click();
    await card.locator(".copy-btn.ok").waitFor();
    const copied = await p.evaluate(() => navigator.clipboard.readText());
    assert.match(copied, /^# Reconciliation/);
    assert.match(copied, /## Why it exists\n1\. People needed Reconciliation/);
    assert.match(copied, /\[A reconciliation\]\(https:\/\/example\.org\/rec\)/);
    // Off again.
    await card.locator(".bookmark-btn").click();
    await until(async () => !((await state("mark0001")).find((i) => i.id === "m1") as CardItem).bookmarked, 5000, "unbookmarked");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });

  test("the panel: a card read beside the canvas, its spot marked there, everything on it working, until Esc closes it", async () => {
    const p = await open("/c/mark0001");
    const card = p.locator(cardSel("m1"));
    await card.waitFor();
    const before = await state("mark0001");
    await card.locator(".max-btn").click();
    const page = p.locator(".max-page");
    await page.waitFor();
    // A page over the canvas's left side, the canvas live beside it; the card keeps its controls but not its circle.
    const box = (await page.boundingBox())!;
    const vp = p.viewportSize()!;
    const stage = (await p.locator(".stage").boundingBox())!;
    assert.ok(box.x === 0 && box.width >= 380 && box.width <= 640 && box.width < vp.width, `docked on the left (${box.x}, ${box.width})`);
    assert.ok(Math.abs(box.y - stage.y) < 2 && Math.abs(box.y + box.height - vp.height) < 2, "from the canvas's top to the bottom");
    // Its place on the canvas is marked, with its name, the way a map marks the place you picked.
    const spot = p.locator(".stage .panel-spot");
    assert.equal(await spot.count(), 1);
    assert.match((await spot.textContent())!, /\S/);
    assert.equal(await page.locator(cardSel("m1")).count(), 1);
    assert.equal(await page.locator(".max-btn.on").count(), 1);
    assert.equal(await page.locator(".copy-btn").count(), 1);
    assert.ok(!(await page.locator(".port").first().isVisible().catch(() => false)), "no circle: linking is the canvas's");
    // Its words can still be asked about.
    assert.equal(await page.locator(".chat-input").count(), 1);
    // Keys over the panel are the panel's: Delete doesn't take the card off the canvas.
    await page.hover();
    await p.keyboard.press("Delete");
    await p.keyboard.press("Escape");
    await page.waitFor({ state: "detached" });
    // Its × closes the view, as a window's would: the card stays.
    await card.locator(".max-btn").click();
    await page.waitFor();
    await page.locator(".close-btn").first().click();
    await page.waitFor({ state: "detached" });
    await card.waitFor();
    const after = await state("mark0001");
    const was = before.find((i) => i.id === "m1") as CardItem, now = after.find((i) => i.id === "m1") as CardItem;
    assert.ok(!now.hidden && now.x === was.x && now.y === was.y, "back where it was on the canvas");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });

  test("a map in the panel keeps its spot on the canvas its own size, and the pad goes from where it is there", async () => {
    const p = await open("/c/spne0001", 1500, 1000);
    try {
      const map = p.locator('.stage [data-outline-id="smap"]');
      await map.waitFor();
      await p.waitForTimeout(500);
      const before = await map.evaluate((e) => ({ w: (e as HTMLElement).offsetWidth, h: (e as HTMLElement).offsetHeight }));
      await map.locator(".max-btn").first().evaluate((b) => (b as HTMLElement).click());
      const spot = p.locator(".stage .panel-spot");
      await spot.waitFor();
      const s = await spot.evaluate((e) => ({ w: (e as HTMLElement).offsetWidth, h: (e as HTMLElement).offsetHeight }));
      assert.ok(Math.abs(s.w - before.w) < 4 && Math.abs(s.h - before.h) < 4, `its spot its size on the canvas: ${JSON.stringify(s)} vs ${JSON.stringify(before)}`);
      // The PDF beside it, to the left.
      await p.locator(".max-page .panel-pad .pad-left").click();
      await p.locator(".max-page .doc-item").waitFor({ timeout: 5000 });
    } finally {
      await p.context().close();
    }
  });

  test("a card opened in the panel while zoomed out, never drawn whole, keeps its spot its height on the canvas", async () => {
    const p = await open("/c/padd0001", 1500, 1000);
    try {
      const card = p.locator(cardSel("pr"));
      await card.waitFor();
      await p.waitForTimeout(400);
      const h = await card.evaluate((e) => (e as HTMLElement).offsetHeight);
      // Zoomed out, far enough that its cards are drawn as their names only.
      await p.locator(".zoom-drop > button").click();
      await p.getByRole("dialog", { name: "Zoom" }).getByRole("slider", { name: "Zoom" }).fill(String(Math.log(0.05)));
      await p.keyboard.press("Escape");
      await p.waitForTimeout(1500);
      // Loaded that far out: drawn as their names from the first.
      await p.reload();
      await p.waitForTimeout(1000);
      await p.evaluate(() => {
        history.pushState({ saseo: { to: "pr", panel: "pr" } }, "", "#pr");
        dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
      });
      const spot = p.locator(".stage .panel-spot");
      await spot.waitFor();
      const s = await spot.evaluate((e) => (e as HTMLElement).offsetHeight);
      assert.ok(Math.abs(s - h) < 6, `its spot ${s} tall, as the card is ${h}`);
    } finally {
      await p.context().close();
    }
  });

  test("the panel's pad goes to the nearest card each way, and opens it in the panel", async () => {
    const p = await open("/c/padd0001", 1500, 1000);
    await p.locator(cardSel("pc")).locator(".max-btn").click();
    const page = p.locator(".max-page");
    const pad = page.locator(".panel-pad");
    await pad.waitFor();
    assert.equal(new URL(p.url()).hash, "#pc", "a click that opens a card puts it in the address");
    const names: Record<string, string> = { pc: "Middle", pr: "Right of it", pu: "Above it", pd: "Below it", pf: "Far right, up" };
    const subject = async () => names[(await page.locator("[data-card-id]").first().getAttribute("data-card-id"))!];
    assert.equal(await subject(), "Middle");
    assert.ok(await pad.locator(".pad-left").isDisabled(), "nothing to the left (a hidden card there isn't on the canvas)");
    await pad.locator(".pad-right").click();
    await until(async () => (await subject()) === "Right of it");
    await pad.locator(".pad-left").click();
    await until(async () => (await subject()) === "Middle");
    await pad.locator(".pad-up").click();
    await until(async () => (await subject()) === "Above it");
    await pad.locator(".pad-down").click();
    await until(async () => (await subject()) === "Middle");
    await pad.locator(".pad-down").click();
    await until(async () => (await subject()) === "Below it");
    assert.ok(await pad.locator(".pad-down").isDisabled(), "nothing below the last");
    // Alt and the arrow keys do the same, without the browser going Back.
    const url = p.url();
    await p.keyboard.press("Alt+ArrowUp");
    await until(async () => (await subject()) === "Middle");
    await p.keyboard.press("Alt+ArrowRight");
    await until(async () => (await subject()) === "Right of it");
    await p.keyboard.press("Alt+ArrowLeft");
    await until(async () => (await subject()) === "Middle");
    assert.equal(new URL(p.url()).pathname, new URL(url).pathname, "still on the canvas");
    // Each card read is a step in the tab's history: its address ends in #<card>, and Back and Forward go between them.
    assert.equal(new URL(p.url()).hash, "#pc");
    await p.goBack();
    await until(async () => (await subject()) === "Right of it");
    assert.equal(new URL(p.url()).hash, "#pr");
    await p.goBack();
    await until(async () => (await subject()) === "Middle");
    await p.goForward();
    await until(async () => (await subject()) === "Right of it");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });

  test("the timeline as a tree: one row per thing made, each under what it came from; a click goes to it", async () => {
    const p = await open("/c/padd0001", 1500, 1000);
    // Each pick closes the menu: it's opened again for the next.
    const menu = () => p.locator(".timeline-btn .tb-menu-toggle").first().click();
    await menu();
    await p.locator(".tl-toggle-tree").click();
    await menu();
    assert.equal(await p.locator(".tl-toggle-tree").getAttribute("aria-checked"), "true", "Tree is a toggle, on");
    await p.locator(".tl-toggle-list").click();
    await p.locator(".timeline-panel.below-tree").waitFor();
    await menu();
    await p.locator(".tl-toggle-list").click();
    await p.locator(".timeline-panel").waitFor({ state: "detached" });
    const tree = p.locator(".tree-tl");
    await tree.waitFor();
    // A card taken off since stays in the tree, marked gone (a click shows the canvas as it was then).
    assert.equal(await tree.locator('.tree-tl-box.gone[data-id="ph"]').count(), 1, "the hidden card, as gone");
    const boxes = await tree.locator(".tree-tl-box:not(.gone)").evaluateAll((bs) => bs.map((b) => ({ id: (b as HTMLElement).dataset.id, x: (b as HTMLElement).offsetLeft, y: (b as HTMLElement).offsetTop, w: (b as HTMLElement).offsetWidth })));
    assert.deepEqual(boxes.map((b) => b.id), ["pc", "pr", "pu", "pd", "pf"], "one row each, in the order they were made");
    assert.ok(boxes.every((b, i) => i === 0 || b.y > boxes[i - 1].y), "each on its own row, down");
    const at = Object.fromEntries(boxes.map((b) => [b.id, b]));
    assert.equal(at.pd.x - at.pr.x, at.pr.w / 2, "each cascades half a box past the one before");
    assert.equal(at.pc.x, (at.pr.x + at.pd.x) / 2, "pc centred over its children");
    assert.equal(await tree.locator(".tree-tl-lines path").count(), 2, "a line to each from what it came from");
    // The top third of the window, like a waterfall; the canvas live below.
    const tb = (await tree.boundingBox())!;
    assert.ok(Math.abs(tb.height - 1000 / 3) < 4, `a third of the window high (${tb.height})`);
    // Hovered, its card is ringed on the canvas; left, no longer.
    await tree.locator('.tree-tl-box[data-id="pc"]').hover();
    await p.locator(`${cardSel("pc")}[data-tl-hover]`).waitFor({ timeout: 2000 });
    assert.equal(await p.locator("[data-tl-hover]").count(), 1, "just that one");
    await p.mouse.move(5, 990);
    await p.locator("[data-tl-hover]").waitFor({ state: "detached", timeout: 2000 });
    await tree.locator('.tree-tl-box[data-id="pd"]').click();
    assert.equal(new URL(p.url()).hash, "#pd", "gone to it");
    await tree.locator('.tree-tl-box[data-id="pd"].on').waitFor();
    const card = (await p.locator(cardSel("pd")).boundingBox())!;
    assert.ok(card.y >= tb.y + tb.height - 2, "brought into view below the tree, not under it");
    assert.equal(await tree.count(), 1, "the tree stays open");
    assert.equal(await tree.locator("header").count(), 0, "just the tree, no preamble");
    // + and − zoom the tree; each step stays when it's opened again.
    const boxW = () => tree.locator('.tree-tl-box[data-id="pc"]').evaluate((b) => b.getBoundingClientRect().width);
    const w1 = await boxW();
    await tree.getByRole("button", { name: "Zoom the tree in" }).click();
    assert.ok(Math.abs((await boxW()) - w1 * 1.25) < 2, "zoomed in");
    await tree.getByRole("button", { name: "Zoom the tree out" }).click();
    await tree.getByRole("button", { name: "Zoom the tree out" }).click();
    assert.ok(Math.abs((await boxW()) - w1 * 0.8) < 2, "zoomed out");
    // Its bottom edge drags it taller; the canvas takes what's left.
    const grip = (await tree.locator(".tree-tl-grip").boundingBox())!;
    await p.mouse.move(grip.x + 300, grip.y + grip.height / 2);
    await p.mouse.down();
    await p.mouse.move(grip.x + 300, grip.y + grip.height / 2 + 150, { steps: 5 });
    await p.mouse.up();
    const taller = (await tree.boundingBox())!;
    assert.ok(Math.abs(taller.height - (tb.height + 150)) < 4, `taller by the drag (${taller.height})`);
    await tree.locator(".tree-tl-close").click();
    await tree.waitFor({ state: "detached" });
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });

  test("what's put on top stacks by when it was opened: the latest is on top, whatever it is", async () => {
    const p = await open("/c/padd0001", 1500, 1000);
    const onTop = (sel: string) =>
      p.evaluate((sel) => {
        const el = document.querySelector(sel)!;
        const r = el.getBoundingClientRect();
        const at = document.elementFromPoint(r.left + Math.min(r.width / 2, 60), r.top + Math.min(r.height / 2, 60));
        return Boolean(at && el.contains(at));
      }, sel);
    // The tree, then the side panel over the same corner: the panel on top.
    await p.locator(".timeline-btn .tb-menu-toggle").click();
    await p.locator(".tl-toggle-tree").click();
    await p.locator(".tree-tl-box").first().waitFor();
    await p.locator(cardSel("pc")).locator(".max-btn").click({ force: true });
    await p.locator(".max-page").waitFor();
    assert.ok(await onTop(".max-page"), "the panel, opened after, is over the tree");
    // The tree opened again: now it's over the panel.
    await p.locator(".timeline-btn .tb-menu-toggle").click();
    await p.locator(".tl-toggle-tree").click();
    await p.locator(".timeline-btn .tb-menu-toggle").click();
    await p.locator(".tl-toggle-tree").click();
    await p.locator(".tree-tl-box").first().waitFor();
    assert.ok(await onTop(".tree-tl"), "the tree, opened after, is over the panel");
    // The menu itself is above them all while it's open.
    await p.locator(".timeline-btn .tb-menu-toggle").click();
    assert.ok(await onTop(".tb-menu-list"), "a menu is over every pane");
    await p.locator(".timeline-btn .tb-menu-toggle").click();
    // Goals (a pane like Share, opened the same way), opened last, is over the tree.
    await p.getByRole("button", { name: /^Goals/ }).click();
    await p.locator(".goals-panel").waitFor();
    assert.ok(await onTop(".goals-panel"), "opened last, over the tree");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });

  test("a card's link puts its address in the address bar without moving the view, and opens there", async () => {
    const p = await open("/c/mark0001");
    const card = p.locator(cardSel("m1"));
    await card.waitFor();
    const before = await card.boundingBox();
    await card.locator(".link-btn").click();
    assert.equal(new URL(p.url()).hash, "#m1");
    const after = await card.boundingBox();
    assert.deepEqual([after!.x, after!.y], [before!.x, before!.y], "the view stays put");
    assert.equal(await card.locator(".link-btn").getAttribute("href"), "#m1", "a real link, to copy or open in a new tab");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });

  test("a card takes one of eight colors the reader picks, kept after a reload, and loses it again", async () => {
    const p = await open("/c/mark0001");
    const card = p.locator(cardSel("m1"));
    await card.waitFor();
    const bg0 = await card.evaluate((e) => getComputedStyle(e).backgroundColor);
    await card.locator(".swatch-btn").click();
    const picks = p.locator(".swatch-menu .swatch-pick[data-tint]");
    assert.equal(await picks.count(), 8);
    const colors = await picks.evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor));
    assert.equal(new Set(colors).size, 8, "eight different colors");
    await p.locator('.swatch-pick[data-tint="green"]').click();
    assert.equal(await p.locator(".swatch-menu").count(), 0, "picking closes it");
    await until(async () => ((await state("mark0001")).find((i) => i.id === "m1") as CardItem).tint === "green", 5000, "tinted");
    await p.reload();
    await card.waitFor();
    assert.equal(await card.getAttribute("data-tint"), "green");
    assert.notEqual(await card.evaluate((e) => getComputedStyle(e).backgroundColor), bg0, "the card is tinted");
    // The minimap shows it in its color too.
    const mini = p.locator('.minimap rect[data-tint="green"]');
    assert.equal(await mini.count(), 1, "tinted in the minimap");
    const fill = async (l: typeof mini) => l.evaluate((e) => getComputedStyle(e).fill);
    const green = await fill(mini);
    await card.locator(".swatch-btn").click();
    await p.locator(".swatch-none").click();
    await until(async () => !((await state("mark0001")).find((i) => i.id === "m1") as CardItem).tint, 5000, "untinted");
    await p.reload();
    await card.waitFor();
    assert.equal(await card.getAttribute("data-tint"), null);
    assert.equal(await p.locator(".minimap rect[data-tint]").count(), 0);
    assert.notEqual(await fill(p.locator(".minimap .mm-card").first()), green, "the minimap's color goes with it");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

/** A plain white PNG, w × h: enough of a photo to draw a box on. */
function whitePng(w: number, h: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, 255)]);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

describe("F-CHAT-EDIT: editing and retrying in a card's conversation", () => {
  test("your message can be edited and sent again, the reply retried; the move cursor is only where a card moves", async () => {
    const p = await open("/c/edit0001");
    const card = p.locator(cardSel("e1"));
    await card.locator(".chat-text").first().waitFor();
    const cursor = (sel: string) => card.locator(sel).first().evaluate((e) => getComputedStyle(e).cursor);
    assert.equal(await cursor(".card-head"), "move", "the head moves the card");
    assert.notEqual(await cursor(".chat-text"), "move", "the conversation doesn't");
    assert.notEqual(await cursor(".chat-input"), "move");
    // Retry the reply.
    llm.on(/conversation box on a card/, { kind: "answer", request: "x" });
    llm.on(/talking with a curious/, "Because it scales the vector.");
    await card.locator(".chat-assistant").last().hover();
    await card.getByRole("button", { name: "↻ Retry" }).click();
    await card.getByText("Because it scales the vector.").waitFor({ timeout: 10000 });
    assert.equal(await card.getByText("Because of the matrix.").count(), 0, "replaced");
    // Edit your message.
    llm.on(/talking with a curious/, "By its eigenvalue.");
    await card.locator(".chat-user").first().hover();
    await card.getByRole("button", { name: "Edit" }).click();
    await card.getByLabel("Edit your message").fill("By how much does it stretch?");
    await card.getByLabel("Edit your message").press("Enter");
    await card.getByText("By its eigenvalue.").waitFor({ timeout: 10000 });
    assert.deepEqual(await card.locator(".chat-text").allTextContents(), ["By how much does it stretch?", "By its eigenvalue."]);
    await p.context().close();
  });
});

describe("F-RESPACE: as cards grow, the machine makes room among what it placed", () => {
  test("a card in a grown card's way moves down; one you placed stays", async () => {
    const p = await open("/c/grow0001");
    await p.locator(cardSel("g4")).waitFor();
    const top = async (id: string) => ((await state("grow0001")).find((i) => i.id === id) as CardItem).y;
    const g1 = (await p.locator(cardSel("g1")).boundingBox())!;
    await until(async () => (await top("g2")) > 150, 8000, "the machine's card moved out of the way");
    const g2 = (await p.locator(cardSel("g2")).boundingBox())!;
    assert.ok(g2.y >= g1.y + g1.height, `below the grown card now (${g2.y} vs ${g1.y + g1.height})`);
    assert.equal(await top("g4"), 150, "yours stays where you put it");
    await p.context().close();
  });
});

describe("F-TURN: a photo taken sideways, turned", () => {
  test("is drawn at its own proportions and turned, never stretched; a box drawn on it lands on the pixels under it", async () => {
    // An 800 × 400 photo, shown 400 × 200, turned a quarter left: its footprint is 200 × 400.
    const form = new FormData();
    form.set("file", new Blob([new Uint8Array(whitePng(800, 400))], { type: "image/png" }), "sideways.png");
    for (const [k, v] of Object.entries({ x: 0, y: 0, w: 400, h: 200, naturalW: 800, naturalH: 400 })) form.set(k, String(v));
    const img = await (await fetch(`${s.url}/api/canvases/turn0001/images`, { method: "POST", body: form })).json();
    await s.api("POST", `/api/canvases/turn0001/images/${img.id}/rotate`, { turn: -1 });
    const p = await open("/c/turn0001");
    const el = p.locator(`img[data-image-id="${img.id}"]`);
    await el.waitFor();
    const css = await el.evaluate((e) => ({ w: (e as HTMLElement).offsetWidth, h: (e as HTMLElement).offsetHeight, t: getComputedStyle(e).transform }));
    assert.deepEqual([css.w, css.h], [400, 200], "drawn at the photo's own proportions");
    assert.notEqual(css.t, "none", "and turned");
    const b = (await el.boundingBox())!;
    assert.ok(Math.abs(b.width / b.height - 0.5) < 0.02, `on screen as tall as the turned photo (${b.width} × ${b.height})`);
    // A box over the top of the turned photo: that's the photo's right-hand end.
    llm.on(/./, "{}");
    await p.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.1);
    await p.mouse.down();
    await p.mouse.move(b.x + b.width * 0.8, b.y + b.height * 0.4, { steps: 6 });
    await p.mouse.up();
    await p.locator(".box-ask").getByRole("button", { name: "Explain this" }).click();
    const region = await until(async () => (await state("turn0001")).find((i) => i.kind === "region") as RegionItem | undefined, 8000, "the box");
    const r = region.rect;
    assert.ok(r.x >= 400 && r.x + r.w <= 800, `in the photo's right half (${JSON.stringify(r)})`);
    assert.ok(Math.abs(r.w - 240) < 8 && Math.abs(r.h - 240) < 8, `the size drawn, in the photo's pixels (${JSON.stringify(r)})`);
    // And it's drawn where it was drawn.
    const shown = (await p.locator(".region").first().boundingBox())!;
    assert.ok(Math.abs(shown.y - (b.y + b.height * 0.1)) < 4 && Math.abs(shown.x - (b.x + b.width * 0.2)) < 4, "shown where it was drawn");
    await p.context().close();
  });
});

describe("F-WORK: a photo of your work, looked at", () => {
  test("a photo goes on the canvas; a box on it asks: explain it, or look at the work; ideas become cards", async () => {
    llm.on(/own written work/, { problem: "Solving for x", steps: [{ latex: "2x = 8", sympy: "2*x = 8" }, { latex: "x = 5", sympy: "x = 5" }] });
    llm.on(/colleague's own work/, {
      opening: "You're solving a linear equation.",
      ideas: [{ name: "Inverse operations", lines: [1, 2], what: "Undoing a multiplication by dividing.", note: "Dividing 8 by 2 usually gives 4; you have 5.", differs: true }],
      invite: "What does dividing by 2 give?",
    });
    const p = await open("/c/phot0001");
    await p.locator(".empty .photo-btn input").setInputFiles({ name: "homework.png", mimeType: "image/png", buffer: whitePng(800, 600) });
    const img = p.locator("[data-image-id]").first();
    await img.waitFor();
    const b = (await img.boundingBox())!;
    const drag = async () => {
      await p.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.2);
      await p.mouse.down();
      await p.mouse.move(b.x + b.width * 0.6, b.y + b.height * 0.6, { steps: 6 });
      await p.mouse.up();
      await p.locator(".box-ask").waitFor();
    };
    await drag();
    // Not now: nothing is sent.
    await p.locator(".box-ask").getByRole("button", { name: "Cancel" }).click();
    assert.equal(await p.locator(".box-ask").count(), 0);
    assert.equal((await state("phot0001")).filter((i) => i.kind === "region").length, 0);
    await drag();
    await p.locator(".box-ask").getByText("Look at my work").click();
    const card = p.locator(".card-item").first();
    const idea = card.locator(".work-idea").first();
    await idea.waitFor({ timeout: 20000 });
    assert.match(await idea.innerText(), /Inverse operations/);
    assert.equal(await card.locator(".work-mark, .first-wrong").count(), 0, "nothing is graded");
    // Hovering an idea marks its lines.
    await idea.hover();
    assert.equal(await card.locator(".work-lines li.lit").count(), 2);
    // An idea becomes a card: asking for papers on it goes to the card's librarian.
    llm.on(/./, {});
    await idea.getByRole("button", { name: "Papers" }).click();
    await until(async () => ((await state("phot0001")).find((i) => i.kind === "card" && i.chat?.length) as CardItem | undefined)?.chat?.[0]?.text === "Find papers on Inverse operations", 5000, "asked for papers");
    // Ask…: your own question about the box, answered as the card's first message.
    llm.on(/asked a question of their own/, { subject: "Solving for x", transcription: "2x = 8", pageText: "", answer: "It's asking for **x**; dividing both sides by 2 gives it." });
    await drag();
    await p.locator(".box-ask").getByRole("button", { name: "Ask…" }).click();
    const q = p.getByLabel("Your question about the box");
    await q.fill("what is this asking for?");
    await q.press("Enter");
    const asked = p.locator(".card-item").filter({ hasText: "what is this asking for?" });
    await asked.getByText("dividing both sides by 2 gives it").waitFor({ timeout: 20000 });
    assert.equal(await asked.locator("strong", { hasText: "x" }).count(), 1, "bold shows as bold");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

export type { CardItem };

describe("F-MATH-EVERYWHERE: no TeX is ever shown as typed", () => {
  // Model-written words reach the page in many places (labels, titles, captions, notes); each one has to
  // go through the math renderer. Rather than catch them one at a time, every seeded canvas is opened
  // with its folds open, and any visible \\( \\[ or \\command{ outside drawn math fails here.
  test("on any seeded canvas, with every fold open", async () => {
    const index = JSON.parse(readFileSync(path.join(env.LIBRARIAN_DATA, "canvases", "index.json"), "utf8")) as { id: string }[];
    const raw: string[] = [];
    for (const { id } of index) {
      const p = await open(`/c/${id}`);
      await p.waitForTimeout(400);
      // Folds inside folds are built only once opened: open them a level at a time.
      for (let level = 0; level < 4; level++) {
        await p.evaluate(() => document.querySelectorAll("details:not([open])").forEach((d) => ((d as HTMLDetailsElement).open = true)));
        await p.waitForTimeout(150);
      }
      const found = await p.evaluate(() => {
        const out: string[] = [];
        const tex = /\\[()[\]]|\\[A-Za-z]{2,}\{/;
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          const el = n.parentElement;
          if (!el || el.closest(".katex, textarea, input, code, pre, script, style, noscript, [contenteditable], .cm-editor")) continue;
          if (tex.test(n.textContent ?? "")) out.push((n.textContent ?? "").trim().slice(0, 80));
        }
        return out;
      });
      raw.push(...found.map((t) => `${id}: ${t}`));
      await p.context().close();
    }
    assert.deepEqual(raw, []);
  });
});

describe("F-PDF-READING-LINE: a PDF and its reading are joined", () => {
  test("a line from the PDF to the reading beside it", async () => {
    const p = await open("/c/read0001", 1400, 900);
    try {
      await p.locator('path[data-reading="rcard"]').waitFor({ state: "attached", timeout: 8000 });
      const d = (await p.locator('path[data-reading="rcard"]').getAttribute("d"))!;
      assert.match(d, /^M600 40 /, "from the PDF's right side");
      // It's the PDF's child: collapsing the PDF folds the reading into its icon.
      await p.locator('.image-grip[data-image-id="rdoc"] .fold-btn').click();
      await until(async () => (await p.locator(cardSel("rcard")).count()) === 0, 6000, "the reading folded into the PDF's icon");
      assert.ok((await p.locator(".image-mini .mini .card-item").count()) >= 1, "drawn in the icon");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-PDF-DROP: a PDF dropped on the canvas", () => {
  test("opens where it was dropped, its reading beside it; a file that's neither a picture nor a PDF is said", async () => {
    const p = await open("/c/drop0001");
    try {
      await p.locator(".stage").waitFor({ timeout: 15000 });
      const bytes = [...makePdf(["Dropped page one", "Dropped page two"])];
      const drop = (name: string, type: string, data: number[]) =>
        p.evaluate(([name, type, data]) => {
          const dt = new DataTransfer();
          dt.items.add(new File([new Uint8Array(data as number[])], name as string, { type: type as string }));
          const stage = document.querySelector(".stage")!;
          const r = stage.getBoundingClientRect();
          stage.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 300, clientY: r.top + 200 }));
        }, [name, type, data] as const);
      await drop("notes.pdf", "application/pdf", bytes);
      const doc = await until(async () => (await state("drop0001")).find((i) => i.kind === "image" && i.doc) as ImageItem | undefined, 20000, "the PDF on the canvas");
      assert.equal(doc.doc!.pages, 2);
      assert.ok((await state("drop0001")).some((i) => i.kind === "card" && (i.origin as { doc?: string } | undefined)?.doc === doc.id), "its reading beside it");
      await drop("notes.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", [1, 2, 3]);
      await p.getByText(/Only pictures and PDFs go on the canvas: notes\.docx isn't one/).waitFor({ timeout: 5000 });
    } finally {
      await p.context().close();
    }
  });
});

describe("F-PDF-FIND: find it, don't explain it", () => {
  test("beside Explain, a button finds the paper the words cite and adds it beside the PDF", async () => {
    llm.on(/give the cited work's title/, { title: "Origami crease patterns" });
    llm.arxivFinds([{ id: "2402.00077", title: "Origami crease patterns", authors: ["A. Folder"], published: "2024-02-01" }]);
    llm.on(/Which one is the very work cited/, { pick: 1 });
    // The paper, already kept: adding it needs no network.
    mkdirSync(path.join(env.LIBRARIAN_DATA, "arxiv"), { recursive: true });
    for (const id of ["2402.00077", "2402.00077v1"]) writeFileSync(path.join(env.LIBRARIAN_DATA, "arxiv", `${id}.pdf`), makePdf(["Origami crease patterns"]));
    const p = await open("/c/pexp0001");
    try {
      await p.waitForSelector(".doc-sheet .textLayer span", { timeout: 15000 });
      await p.evaluate(() => {
        const span = [...document.querySelectorAll(".doc-sheet .textLayer span")].find((x) => /crease by crease/.test(x.textContent ?? ""))!;
        const r = document.createRange();
        r.selectNodeContents(span);
        window.getSelection()!.removeAllRanges();
        window.getSelection()!.addRange(r);
        document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
      });
      const find = p.getByRole("button", { name: "Find the paper this cites and add it" });
      await find.waitFor({ timeout: 5000 });
      assert.equal(await find.locator("i.bi-globe2").count(), 1);
      await find.click();
      const added = await until(async () => (await state("pexp0001")).find((i) => i.kind === "image" && i.doc && /2402\.00077/.test(i.doc.url)) as ImageItem | undefined, 20000, "the paper added");
      assert.ok(added.x > 600, "beside the PDF");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-PDF-HIGHLIGHT: words selected in a PDF can be highlighted, noted, or defined", () => {
  test("Highlight paints them on the page and keeps them; selected again they offer Remove highlight; Note leaves a note about them", async () => {
    const p = await open("/c/phil0001");
    try {
      await p.waitForSelector(".doc-sheet .textLayer span", { timeout: 15000 });
      const pick = () =>
        p.evaluate(() => {
          const span = [...document.querySelectorAll(".doc-sheet .textLayer span")].find((x) => /crease by crease/.test(x.textContent ?? ""))!;
          const r = document.createRange();
          r.selectNodeContents(span);
          window.getSelection()!.removeAllRanges();
          window.getSelection()!.addRange(r);
          document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
        });
      const doc = async () => (await state("phil0001")).find((i) => i.id === "hdoc") as ImageItem;
      await pick();
      await p.locator(".pdf-sel").getByRole("button", { name: "Highlight" }).click();
      const kept = await until(async () => (await doc()).highlights?.[0], 5000, "the highlight kept");
      assert.equal(kept.page, 1);
      assert.match(kept.text, /crease by crease/);
      assert.ok(kept.boxes.length >= 1 && kept.boxes.every((b) => b.w > 0 && b.h > 0 && b.x >= 0 && b.y >= 0), JSON.stringify(kept.boxes));
      await p.locator(".doc-sheet .pdf-hl").first().waitFor({ timeout: 3000 });
      // Kept across a reload, painted where the words are.
      await p.reload();
      await p.waitForSelector(".doc-sheet .textLayer span", { timeout: 15000 });
      const over = await p.evaluate(() => {
        const hl = document.querySelector(".doc-sheet .pdf-hl")!.getBoundingClientRect();
        const span = [...document.querySelectorAll(".doc-sheet .textLayer span")].find((x) => /crease by crease/.test(x.textContent ?? ""))!.getBoundingClientRect();
        return Math.abs(hl.top - span.top) < 4 && Math.abs(hl.left - span.left) < 4;
      });
      assert.ok(over, "painted over the words");
      // Selected again: take it off; undo puts it back.
      await pick();
      await p.locator(".pdf-sel").getByRole("button", { name: "Remove highlight" }).click();
      await until(async () => (await doc()).highlights?.length === 0 || undefined, 5000, "taken off");
      assert.equal(await p.locator(".doc-sheet .pdf-hl").count(), 0);
      await p.keyboard.press("Control+z");
      await until(async () => (await doc()).highlights?.length === 1 || undefined, 5000, "undo puts it back");
      // A note about the words, beside the PDF.
      await pick();
      await p.locator(".pdf-sel").getByRole("button", { name: "Note" }).click();
      const box = p.locator(".note-item textarea").first();
      await box.waitFor({ timeout: 3000 });
      await box.fill("Folding, step by step");
      await p.keyboard.press("Control+Enter");
      const note = await until(async () => (await state("phil0001")).find((i) => i.kind === "note") as NoteItem | undefined, 5000, "the note saved");
      assert.equal(note.on?.id, "hdoc");
      assert.match(note.on?.quote ?? "", /crease by crease/);
      assert.ok(note.x > 600, "beside the PDF");
      // Define: what the words mean, under them, kept in the canvas's glossary.
      llm.on(/asked what they mean/, { means: "Folding one fold at a time." });
      await p.mouse.click(5, 300);
      await pick();
      await p.locator(".pdf-sel").getByRole("button", { name: "Define" }).click();
      await p.locator(".doc-gloss").getByText("Folding one fold at a time.").waitFor({ timeout: 5000 });
      const def = await until(async () => (await doc()).defined?.[0], 5000, "kept on the PDF");
      assert.match(def.text, /crease by crease/);
      assert.equal(llm.askedFor(/asked what they mean/).at(-1)!.user.includes("crease by crease"), true);
      await p.keyboard.press("Escape");
      await p.getByRole("button", { name: /^Glossary · / }).click();
      await p.locator(".glossary-panel").getByText("Folding one fold at a time.").waitFor();
      // Or a question of your own about the words: typing it keeps the menu, and it's answered on a card.
      await p.keyboard.press("Escape");
      await p.mouse.click(5, 300);
      await pick();
      const askBox = p.locator(".pdf-sel .grow-ask input");
      await askBox.click();
      await askBox.fill("Why one at a time?");
      assert.equal(await p.locator(".pdf-sel").count(), 1, "still open while typing");
      await askBox.press("Enter");
      const asked = await until(async () => (await state("phil0001")).find((i) => i.kind === "card" && (i as CardItem).boxQuestion === "Why one at a time?") as CardItem | undefined, 15000, "asked on a card");
      assert.match(asked.selection ?? "", /crease by crease/);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-PDF-EXPLAIN: explaining words selected in a PDF", () => {
  test("words selected in the PDF reader are explained on their page, taken out", async () => {
    const p = await open("/c/pexp0001");
    try {
      await p.waitForSelector(".doc-sheet .textLayer span", { timeout: 15000 });
      // Select the words, as a reader does, and let go.
      await p.evaluate(() => {
        const span = [...document.querySelectorAll(".doc-sheet .textLayer span")].find((x) => /crease by crease/.test(x.textContent ?? ""))!;
        const r = document.createRange();
        r.selectNodeContents(span);
        const sel = window.getSelection()!;
        sel.removeAllRanges();
        sel.addRange(r);
        document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
      });
      const explain = p.locator(".pdf-explain");
      await explain.waitFor({ timeout: 5000 });
      assert.match(await explain.innerText(), /crease by crease/);
      await explain.click();
      const page = await until(async () => (await state("pexp0001")).find((i) => i.kind === "image" && i.pdf?.doc === "edoc") as ImageItem | undefined, 15000, "the page taken out");
      assert.equal(page.pdf!.page, 1, "the page the words are on");
      const region = await until(async () => (await state("pexp0001")).find((i) => i.kind === "region") as RegionItem | undefined, 15000, "the box around the words");
      assert.equal(region.imageId, page.id, "on the page taken out");
      assert.ok(region.rect.y / page.naturalH < 0.3, `near the top, where the words are (${JSON.stringify(region.rect)})`);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-PDF-CANVAS-BOX: shift-drag on a PDF's page on the canvas boxes part of it, as in the panel", () => {
  test("the box shows as it's drawn, the same menu is offered, and asking works it out on the page", async () => {
    const p = await open("/c/phil0001", 1400, 1000);
    try {
      const sheet = p.locator('.world .doc-item[data-image-id="hdoc"] .doc-sheet');
      await sheet.locator(".textLayer span").first().waitFor({ timeout: 15000 });
      const b = (await sheet.boundingBox())!;
      const before = new Set((await state("phil0001")).filter((i) => i.kind === "region").map((i) => i.id));
      await p.keyboard.down("Shift");
      await p.mouse.move(b.x + b.width * 0.1, b.y + b.height * 0.1);
      await p.mouse.down();
      await p.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.3, { steps: 8 });
      assert.equal(await p.locator(".world .region.drafting").count(), 1, "the box shows as it's drawn");
      await p.mouse.up();
      await p.keyboard.up("Shift");
      const menu = p.locator(".pdf-box-menu");
      await menu.waitFor({ timeout: 5000 });
      await menu.locator(".grow-ask input").fill("What does the arrow mean?");
      await p.keyboard.press("Enter");
      const region = await until(async () => (await state("phil0001")).find((i) => i.kind === "region" && !before.has(i.id)) as RegionItem | undefined, 15000, "the box");
      const y = region.rect.y / ((await state("phil0001")).find((i) => i.id === region.imageId) as ImageItem).naturalH;
      assert.ok(y > 0.05 && y < 0.15, `where it was drawn, a tenth of the way down (${y})`);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-IMAGE-BOX-BUTTON: on a phone, a finger on a picture moves the canvas; its box button makes the next drag draw a box", () => {
  test("a drag pans; pressed, a drag boxes part of the frame, once", async () => {
    const p = await open("/c/mbox0001", 390, 844, { touch: true, view: { x: 20, y: 140, scale: 0.5 } });
    try {
      const pic = p.locator('img.source-image[data-image-id="fb1"]');
      await pic.waitFor({ timeout: 8000 });
      const cdp = await p.context().newCDPSession(p);
      const touch = async (type: "touchStart" | "touchMove" | "touchEnd", x: number, y: number) =>
        cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
      // A real finger's drag across the picture.
      // Before it lets go: whether a box was being drawn.
      const drag = async () => {
        const b = (await pic.boundingBox())!;
        await touch("touchStart", b.x + 30, b.y + 30);
        for (let k = 1; k <= 6; k++) await touch("touchMove", b.x + 30 + k * 20, b.y + 30 + k * 12);
        const drawing = await p.locator(".region.drafting").count();
        await touch("touchEnd", b.x + 150, b.y + 102);
        return drawing;
      };
      const at0 = (await pic.boundingBox())!;
      assert.equal(await drag(), 0, "no box drawn");
      await p.waitForTimeout(600);
      const at1 = (await pic.boundingBox())!;
      assert.ok(Math.abs(at1.x - at0.x) + Math.abs(at1.y - at0.y) > 40, `the canvas moved: ${at0.x},${at0.y} to ${at1.x},${at1.y}`);
      const btn = p.getByRole("button", { name: "Box part of the picture" });
      await btn.tap();
      assert.equal(await btn.getAttribute("aria-pressed"), "true");
      assert.equal(await drag(), 1, "a box drawn");
      assert.equal(await btn.getAttribute("aria-pressed"), "false", "one box, then a finger moves the canvas again");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-PDF-BOX-BUTTON: on a phone, the box button in the panel's header makes a drag on a page draw a box", () => {
  test("the zoom and the box button sit beside the panel's button; pressed, a finger's drag boxes part of the page, once", async () => {
    const p = await open("/c/phil0001", 412, 900, { touch: true });
    try {
      await p.locator(".image-grip .grip-panel").first().click();
      const sheet = p.locator('.max-page .doc-scroll-page[data-page="1"]');
      await sheet.locator(".textLayer span").first().waitFor({ timeout: 15000 });
      const head = p.locator(".max-page .doc-head");
      // Off the pages, in the header: the zoom, then the box, right after the panel's button.
      const order = await head.locator(".doc-head-tools > *").evaluateAll((els) => els.map((e) => e.className.split(" ").find((c: string) => ["max-btn", "zoom-drop", "doc-box-btn"].includes(c)) ?? "").filter(Boolean));
      assert.deepEqual(order, ["max-btn", "zoom-drop", "doc-box-btn"]);
      const btn = head.locator(".doc-box-btn");
      await btn.click();
      assert.equal(await btn.getAttribute("aria-pressed"), "true");
      const scroll = p.locator(".max-page .doc-scroll");
      const top = await scroll.evaluate((e) => e.scrollTop);
      const b = (await sheet.boundingBox())!;
      // A finger dragged on the page: pointer events as a touch screen sends them.
      await sheet.evaluate((el, b) => {
        const steps: [string, number, number][] = [["pointerdown", b.x + b.width * 0.15, b.y + 60]];
        for (let k = 1; k <= 6; k++) steps.push(["pointermove", b.x + b.width * (0.15 + k * 0.08), b.y + 60 + k * 15]);
        steps.push(["pointerup", b.x + b.width * 0.63, b.y + 150]);
        // Let go near the bottom of the screen, where the menu would run off it.
        steps[steps.length - 1][2] = Math.min(innerHeight - 40, b.y + b.height - 10);
        for (const [type, x, y] of steps) (type === "pointerdown" ? el : window).dispatchEvent(new PointerEvent(type, { pointerType: "touch", isPrimary: true, button: 0, clientX: x, clientY: y, bubbles: true }));
      }, b);
      await p.locator(".pdf-box-menu").waitFor({ timeout: 5000 });
      // All of the menu on screen, and no keyboard brought up over it.
      const m = (await p.locator(".pdf-box-menu").boundingBox())!;
      assert.ok(m.y >= 0 && m.y + m.height <= 900, `the menu on screen: ${m.y}..${m.y + m.height}`);
      assert.notEqual(await p.evaluate(() => document.activeElement?.tagName), "INPUT", "its question box not focused");
      assert.equal(await sheet.locator(".doc-boxing").count(), 1, "the box drawn");
      assert.equal(await scroll.evaluate((e) => e.scrollTop), top, "the pages didn't scroll");
      assert.equal(await btn.getAttribute("aria-pressed"), "false", "one box, then the pages scroll again");
      // Explained over a slow network (a phone's): the page taken out comes before its picture does, and that waits.
      const before = new Set((await state("phil0001")).filter((i) => i.kind === "region").map((i) => i.id));
      await p.route("**/api/assets/**", async (r) => {
        await new Promise((ok) => setTimeout(ok, 1500));
        await r.continue();
      });
      await p.locator(".pdf-box-menu").getByRole("menuitem", { name: "Explain" }).click();
      await until(async () => ((await state("phil0001")).some((i) => i.kind === "region" && !before.has(i.id)) ? true : undefined), 20000, "the box sent and read");
      assert.equal(await p.locator(".error, .fail").filter({ hasText: "Couldn't send" }).count(), 0, "no error");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-PDF-PANEL-BOX: shift-drag on a page in the panel boxes part of it, as on a page taken out", () => {
  test("the box shows as it's drawn, then that part is explained on the page, taken out", async () => {
    const p = await open("/c/phil0001", 1400, 1000);
    try {
      await p.locator(".image-grip .grip-panel").first().click();
      const sheet = p.locator('.max-page .doc-scroll-page[data-page="1"]');
      await sheet.locator(".textLayer span").first().waitFor({ timeout: 15000 });
      const b = (await sheet.boundingBox())!;
      // Boxes already here (from other tests on this canvas): this one is the new one.
      const before = new Set((await state("phil0001")).filter((i) => i.kind === "region").map((i) => i.id));
      await p.keyboard.down("Shift");
      await p.mouse.move(b.x + b.width * 0.1, b.y + b.height * 0.1);
      await p.mouse.down();
      await p.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.3, { steps: 8 });
      // On top, where it's seen: nothing of the page covers its middle.
      const mid = await sheet.locator(".doc-boxing").evaluate((e) => {
        const r = e.getBoundingClientRect();
        (e as HTMLElement).style.pointerEvents = "auto";
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.classList.contains("doc-boxing");
        (e as HTMLElement).style.pointerEvents = "";
        return top;
      });
      assert.equal(mid, true, "the box shows as it's drawn, over the page");
      await p.mouse.up();
      await p.keyboard.up("Shift");
      // Nothing is made yet: first what to do with it, explained or a question of your own.
      const menu = p.locator(".pdf-box-menu");
      await menu.waitFor({ timeout: 5000 });
      assert.deepEqual(await menu.locator(".grow-shapes button").allInnerTexts(), ["Explain", "Say more", "Why?", "Then what?", "Steps", "Break it down", "Two ways", "For example"]);
      await new Promise((r) => setTimeout(r, 400));
      assert.equal((await state("phil0001")).some((i) => i.kind === "region" && !before.has(i.id)), false, "not explained before it's asked for");
      assert.equal(await sheet.locator(".doc-boxing").count(), 1, "the box stays drawn while you choose");
      await menu.locator(".grow-ask input").fill("What does the arrow mean?");
      await p.keyboard.press("Enter");
      await until(async () => (await p.locator(".pdf-box-menu").count()) === 0, 3000, "the menu gone");
      await until(async () => (await sheet.locator(".doc-boxing").count()) === 0, 3000, "the drawn box gone once chosen");
      const page = await until(async () => (await state("phil0001")).find((i) => i.kind === "image" && i.pdf?.doc === "hdoc") as ImageItem | undefined, 15000, "the page taken out");
      assert.equal(page.pdf!.page, 1);
      const region = await until(async () => (await state("phil0001")).find((i) => i.kind === "region" && !before.has(i.id)) as RegionItem | undefined, 15000, "the box");
      assert.equal(region.imageId, page.id, "on the page taken out");
      const asked = await until(async () => (await state("phil0001")).find((i) => i.kind === "card" && i.parentId === region.id) as CardItem | undefined, 5000, "its card");
      assert.equal(asked.boxQuestion, "What does the arrow mean?", "the question, answered on its card");
      const y = region.rect.y / page.naturalH;
      assert.ok(y > 0.05 && y < 0.15, `where it was drawn, a tenth of the way down (${y})`);
      // And stays on the page in the panel, as on the page taken out.
      await sheet.locator(`.doc-region[data-region-id="${region.id}"]`).waitFor({ timeout: 5000 });
    } finally {
      await p.context().close();
    }
  });
});

describe("F-SNAP: snap to grid, from Arrange", () => {
  test("on, a dragged card lands with its corner on the grid, and the dots become the grid", async () => {
    const p = await open("/c/snap0001", 1400, 900);
    try {
      await p.locator(cardSel("sn1")).waitFor();
      await p.getByRole("button", { name: "Arrange" }).click();
      await p.getByRole("menuitemcheckbox", { name: "Snap to grid" }).click();
      const head = (await p.locator(`${cardSel("sn1")} > .card-head`).boundingBox())!;
      // A bare spot on the head, not one of its buttons.
      const gx = await p.evaluate(([x0, w, y]) => {
        for (let x = x0 + w - 10; x > x0; x -= 8) if (!document.elementFromPoint(x, y)?.closest("button, a, input, select")) return x;
        return x0 + 5;
      }, [head.x, head.width, head.y + 10]);
      await p.mouse.move(gx, head.y + 10);
      await p.mouse.down();
      await p.mouse.move(gx + 93, head.y + 87, { steps: 6 });
      await p.mouse.up();
      const moved = await until(async () => (await state("snap0001")).find((i) => i.id === "sn1" && (i as CardItem).x !== 37) as CardItem | undefined, 5000, "moved");
      assert.equal(moved.x % 24, 0, `x on the grid: ${moved.x}`);
      assert.equal(moved.y % 24, 0, `y on the grid: ${moved.y}`);
      assert.match((await p.locator(".stage").getAttribute("style")) ?? "", /background-size/, "the dots follow the canvas");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-CANVAS-LINK: moved to a new canvas, linked both ways", () => {
  test("Arrange moves a card and what hangs off it; a link is left, the new canvas links back; undo brings them home", async () => {
    const p = await open("/c/mout0001", 1400, 900);
    try {
      await p.locator(cardSel("mo1")).waitFor();
      await p.locator(`${cardSel("mo1")} > .card-head`).click({ position: { x: 300, y: 12 } });
      await p.getByRole("button", { name: "Edit" }).click();
      await p.getByRole("menuitem", { name: "Move to a new canvas" }).click();
      const link = p.locator(".canvas-link");
      await link.waitFor({ timeout: 8000 });
      await until(async () => (await p.locator(cardSel("mo1")).count()) === 0 && (await p.locator(cardSel("mo2")).count()) === 0 && (await p.locator(cardSel("mo4")).count()) === 0, 5000, "the card, its child and what it found gone from here");
      assert.equal(await p.locator(cardSel("mo3")).count(), 1, "what didn't hang off it stays");
      assert.match(await link.innerText(), /Moved to[\s\S]*Squeezed light/i);
      // Undo brings them back and takes the link away; redo moves them again.
      await p.mouse.click(1200, 820);
      await p.keyboard.press("Control+z");
      await p.locator(cardSel("mo2")).waitFor({ timeout: 5000 });
      await until(async () => (await p.locator(".canvas-link").count()) === 0, 5000, "the link gone on undo");
      await p.keyboard.press("Control+Shift+z");
      await link.waitFor({ timeout: 5000 });
      await until(async () => (await p.locator(cardSel("mo1")).count()) === 0, 5000, "moved again on redo");
      const href = (await link.locator("a.canvas-link-name").getAttribute("href"))!;
      assert.match(href, /^\/c\/[\w-]+$/);
      // Followed: the new canvas has them, and a link back.
      await link.locator("a.canvas-link-name").click();
      await p.waitForURL(new RegExp(`${href}$`));
      await p.locator(cardSel("mo1")).waitFor({ timeout: 8000 });
      assert.equal(await p.locator(cardSel("mo2")).count(), 1);
      assert.equal(await p.locator(cardSel("mo4")).count(), 1, "what it found came along");
      const back = p.locator(".canvas-link.back");
      await back.waitFor();
      assert.match(await back.innerText(), /Came from[\s\S]*Many papers/i);
      if (process.env.MINI_SHOTS) await p.screenshot({ path: `${process.env.MINI_SHOTS}/canvas-link.png` });
      await back.locator("a.canvas-link-name").click();
      await p.waitForURL(/\/c\/mout0001$/);
      await p.locator(".canvas-link").waitFor();
    } finally {
      await p.context().close();
    }
    // Kept: the link, and what moved hidden here (not deleted).
    const items = await state("mout0001");
    assert.ok(items.some((i) => i.kind === "note" && (i as NoteItem).link && !i.hidden), "the link is kept on the canvas");
    assert.ok(items.filter((i) => i.id === "mo1" || i.id === "mo2").every((i) => i.hidden));
  });
});

describe("F-PDF-REF: words selected in a PDF's references are the work they point to", () => {
  test("the decision says they're a reference: the way to the work is offered, and explaining still is", async () => {
    // Asked with the words around them on the page: alone, a sentence of the paper's own can pass for a citation.
    let refAsked = "";
    llm.on(/part of a bibliography or reference list/, (a) => ((refAsked = a.user), /crease by crease/.test(a.user) ? { reference: true } : { reference: false }));
    // No link in it: found on arXiv, the model saying which result is the work.
    llm.on(/give the cited work's title/, { title: "Folding by hand" });
    llm.arxivFinds([{ id: "2401.00042", title: "Folding by hand, crease by crease", authors: ["A. Folder"], published: "2024-01-05" }]);
    // Asked first about the papers already on the canvas (none is it), then about what arXiv found.
    llm.on(/Which one is the very work cited/, (a) => (/1\. Folding by hand, crease by crease/.test(a.user) ? { pick: 1 } : { pick: null }));
    const p = await open("/c/pexp0001");
    try {
      await p.waitForSelector(".doc-sheet .textLayer span", { timeout: 15000 });
      // More than eight words: a reference is never short, so a few words aren't asked about.
      await p.evaluate(() => {
        const spans = [...document.querySelectorAll(".doc-sheet .textLayer span")];
        const a = spans.find((x) => /crease by crease/.test(x.textContent ?? ""))!;
        const b = spans.find((x) => /decides the shape/.test(x.textContent ?? ""))!;
        const r = document.createRange();
        r.setStartBefore(a);
        r.setEndAfter(b);
        window.getSelection()!.removeAllRanges();
        window.getSelection()!.addRange(r);
        document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
      });
      const ref = p.locator(".pdf-sel .pdf-ref");
      await ref.waitFor({ timeout: 8000 });
      assert.match(await ref.locator(".pdf-ref-entry").innerText(), /crease by crease/);
      const around = /"around":"((?:[^"\\]|\\.)*)"/.exec(refAsked)?.[1] ?? "";
      const selected = /"selected":"((?:[^"\\]|\\.)*)"/.exec(refAsked)?.[1] ?? "";
      assert.ok(selected && around.includes(selected), `asked with the words around them (here the page has no others): ${refAsked.slice(0, 300)}`);
      // No DOI or arXiv number in it: looked for, and found.
      await ref.getByRole("button", { name: "+ Add" }).waitFor({ timeout: 10000 });
      assert.equal(await ref.getByRole("link", { name: /Open it/ }).getAttribute("href"), "https://arxiv.org/abs/2401.00042v1");
      assert.match(await ref.locator(".ref-found").innerText(), /Found: Folding by hand, crease by crease/);
      assert.equal(await p.locator(".pdf-sel .pdf-explain").count(), 1, "explaining is still there");
      if (process.env.MINI_SHOTS) await p.screenshot({ path: `${process.env.MINI_SHOTS}/pdf-ref.png` });
      // Read here: it goes to the nearest clear room beside where it was asked for (any way: the user, 2026-12-29), not far down below.
      let asked: { x: number; y: number } | undefined;
      await p.route("**/api/canvases/pexp0001/sources", (route) => {
        asked = route.request().postDataJSON();
        return route.fulfill({ status: 500, body: "{}" });
      });
      const button = ref.getByRole("button", { name: "+ Add" });
      const pressY = (await button.boundingBox())!.y;
      const docBox = (await p.locator(".doc-item").first().boundingBox())!;
      await button.click();
      await until(async () => asked, 5000, "asked to add it");
      const scale = docBox.width / 600;
      assert.ok(asked!.x >= 600, `to the right of the PDF: ${asked!.x}`);
      assert.ok(Math.abs(asked!.y - ((pressY - docBox.y) / scale - 40)) < 600, `near the press: ${asked!.y}, pressed at ${(pressY - docBox.y) / scale}`);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-VIDEO-BAR: a video's map is an icon in its own bar", () => {
  test("the same map icon as a PDF's, in the video's bar; nothing hangs under the video", async () => {
    const p = await open("/c/ownv0001");
    try {
      const map = p.locator(".video-bar .video-map");
      await map.waitFor({ timeout: 8000 });
      assert.equal(await map.getAttribute("aria-label"), "Map it");
      assert.equal(await map.locator("i.bi-diagram-3").count(), 1, "the same icon as the PDF's");
      assert.equal(await p.locator(".map-it-btn").count(), 0, "no button under the video");
      assert.equal(await p.locator(".video-stop i.bi-chat-left-text").count(), 1, "Stop here and ask shows a speech bubble: what it does, not a pause");
      assert.equal((await p.locator(".video-stop").innerText()).trim(), "", "an icon like the map's beside it, no words");
      assert.equal(await p.locator(".video-stop").getAttribute("aria-label"), "Stop here and ask");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-VIDEO-SAID: what's being said is under the video, to select and ask about", () => {
  test("it follows the video; selected words offer Explain, which stops there and explains them from that moment", async () => {
    const p = await open("/c/said0001", 1400, 1000);
    try {
      const said = p.locator(".video-said");
      await said.waitFor({ timeout: 8000 });
      const v = p.locator(".video-own");
      await until(async () => (await v.evaluate((el: HTMLVideoElement) => el.readyState)) >= 1, 8000, "the video loaded");
      await v.evaluate((el: HTMLVideoElement) => (el.currentTime = 25));
      await said.locator(".said-line", { hasText: "the reflector shapes the hotspot" }).waitFor({ timeout: 5000 });
      assert.equal(await said.locator(".said-line", { hasText: "at low output" }).count(), 0, "nothing said after where it is");
      // Select "the hotspot" in the line, as a reader would.
      await p.evaluate(() => {
        const line = [...document.querySelectorAll(".video-said .said-line")].find((e) => e.textContent!.includes("hotspot"))!;
        const node = line.firstChild!;
        const i = node.textContent!.indexOf("the hotspot");
        const r = document.createRange();
        r.setStart(node, i);
        r.setEnd(node, i + "the hotspot".length);
        getSelection()!.removeAllRanges();
        getSelection()!.addRange(r);
        line.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
      });
      const ask = said.locator(".said-explain");
      await ask.waitFor();
      await ask.click();
      await until(async () => (await state("said0001")).some((i) => i.kind === "card" && (i as CardItem).selection === "the hotspot") || null, 20000, "the words explained");
      const items = await state("said0001");
      const frame = items.find((i) => i.kind === "image" && (i as ImageItem).moment) as ImageItem;
      assert.ok(frame, "stopped there: the moment is on the canvas");
      assert.ok(frame.moment!.t >= 20, "at the line the words are in, or after");
      const said0 = items.find((i) => i.kind === "card" && (i as CardItem).parentId === frame.id) as CardItem;
      const asked = items.find((i) => i.kind === "card" && (i as CardItem).selection === "the hotspot") as CardItem;
      assert.equal(asked.parentId, said0.id, "explained from what was said at that moment");
      assert.equal(await v.evaluate((el: HTMLVideoElement) => el.paused), true, "the video paused");
      assert.deepEqual(errorsOf(p), []);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-CROSSCHECK-AWAY: a cross-check opened in the panel goes with a tap outside it, undecided", () => {
  test("a tap elsewhere in the panel closes it; the check is still open, its mark still there", async () => {
    const p = await open("/c/xchk0001", 390, 844, { touch: true });
    try {
      const card = p.locator('.card-item[data-card-id="xc"]');
      await card.waitFor({ timeout: 8000 });
      await card.locator(".card-head").first().tap();
      const panel = p.locator(".max-page");
      const mark = panel.locator(".check-mark").first();
      await mark.waitFor({ timeout: 5000 });
      await mark.click();
      const pop = p.locator(".check-pop");
      await pop.waitFor();
      // Outside it, inside the panel: its top edge.
      const t = (await panel.boundingBox())!;
      assert.ok(await p.evaluate(([x, y]) => !document.elementFromPoint(x, y)?.closest(".check-pop") && !!document.elementFromPoint(x, y)?.closest(".max-page"), [t.x + 6, t.y + 4]), "a spot in the panel, outside it");
      await p.touchscreen.tap(t.x + 6, t.y + 4);
      await pop.waitFor({ state: "detached", timeout: 3000 });
      assert.ok(await mark.isVisible(), "its mark still there");
      const card0 = (await state("xchk0001")).find((i) => i.id === "xc") as CardItem;
      assert.equal(card0.checks?.[0].status ?? "open", "open", "nothing decided");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-CROSSCHECK: a background cross-check marks a piece and offers its fix (AXIOMS 27)", () => {
  test("the mark opens what's wrong, the evidence and the fix; Add the fix grows it beside the piece, which stays as it was", async () => {
    const p = await open("/c/xchk0001", 1400, 1000);
    try {
      const piece = p.locator('.card-item[data-card-id="xc"] [data-a="why-0"]');
      const mark = piece.locator(".check-mark");
      await mark.waitFor({ timeout: 5000 });
      const before = await piece.innerText();
      await mark.click();
      const pop = p.locator(".check-pop");
      await pop.waitFor();
      assert.match(await pop.innerText(), /came later/);
      assert.match(await pop.innerText(), /first needed around 1820/);
      // The wheel over it is its own, not the canvas's.
      const mA = (await mark.boundingBox())!;
      const pb = (await pop.boundingBox())!;
      await p.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2);
      await p.mouse.wheel(0, 200);
      await p.waitForTimeout(300);
      assert.equal((await mark.boundingBox())!.y, mA.y, "the canvas stayed put");
      // The canvas moved, it moves with its mark.
      const m0 = (await mark.boundingBox())!;
      await p.mouse.move(m0.x - 40, m0.y + 40);
      await p.mouse.wheel(0, 200);
      await p.waitForTimeout(300);
      const [m1, p1] = [(await mark.boundingBox())!, (await pop.boundingBox())!];
      assert.ok(Math.abs(m1.y - m0.y) > 50, `the canvas moved: ${m0.y} to ${m1.y}`);
      assert.ok(Math.abs(p1.y - (m1.y + m1.height + 6)) < 3, `the pop under its mark: ${p1.y} vs ${m1.y + m1.height}`);
      // Low on a short screen (a phone), it rises to keep its buttons in reach.
      await p.setViewportSize({ width: 1400, height: Math.round(m1.y + m1.height + 60) });
      await p.waitForTimeout(200);
      const p2 = (await pop.boundingBox())!;
      const vh = p.viewportSize()!.height;
      assert.ok(p2.y >= 0 && p2.y + p2.height <= vh + 1, `the pop on screen: ${p2.y}+${p2.height} in ${vh}`);
      assert.ok(await pop.getByRole("button", { name: /Add the fix/ }).isVisible());
      await pop.getByRole("button", { name: /Add the fix/ }).click();
      await pop.waitFor({ state: "detached", timeout: 3000 });
      await mark.waitFor({ state: "detached", timeout: 3000 });
      await p.locator('.card-item[data-card-id="xc"] .grown', { hasText: "first needed around 1820" }).waitFor({ timeout: 5000 });
      assert.equal((await piece.innerText()).split("\n")[0], before.split("\n")[0], "the piece itself unchanged");
      const card = (await state("xchk0001")).find((i) => i.id === "xc") as CardItem;
      assert.equal(card.checks?.[0].status, "added");
      assert.equal(card.sem?.why[0], "People needed Bridges", "the record kept");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-OFFSCREEN: cards out of view drawn empty, so a big canvas stays quick", () => {
  test("the far card is an empty box until it's in view; what's in view is drawn", async () => {
    const p = await open("/c/spd00001");
    const near = p.locator(cardSel("sn"));
    const far = p.locator(cardSel("sf"));
    await near.locator(".card-body").waitFor();
    await until(async () => ((await far.evaluate((e) => e.classList.contains("bare"))) ? true : null), 3000, "the far card, empty");
    assert.equal(await far.locator(".card-body").count(), 0);
    await p.mouse.move(800, 500);
    await p.mouse.wheel(0, 6000);
    await until(async () => ((await far.evaluate((e) => !e.classList.contains("bare"))) ? true : null), 5000, "the far card, drawn once in view");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

describe("F-CATEGORIZE-FAR: zoomed out, names stay clear of other kinds", () => {
  test("spread apart with room for a split's names; one dragged close has its name written inside", async () => {
    llm.on(/wants to see what kinds of things are on it/, { groups: [{ name: "Oceans and their currents", note: "" }, { name: "Measures", note: "" }, { name: "Everything else", note: "" }] });
    llm.on(/Put each thing in the group it fits best/, (a) => ({ groups: a.user.split("The things:\n")[1].split("\n").map((_, i, all) => (all.length === 2 ? i + 1 : Math.floor(i / 2) + 1)) }));
    llm.on(/wants it split up/, { groups: [{ name: "Tall ones", note: "" }, { name: "Short ones", note: "" }] });
    // A note left on a card: it keeps its place beside its card however the kinds are spread.
    await s.api("POST", "/api/canvases/catf0001/notes", { text: "Pinned here", on: { id: "cf2" } });
    const p = await open("/c/catf0001");
    await p.locator(cardSel("cf0")).waitFor();
    const offset = () =>
      p.evaluate(() => {
        const n = [...document.querySelectorAll<HTMLElement>("[data-note-id]")].find((e) => e.textContent?.includes("Pinned here"))!;
        const c = document.querySelector<HTMLElement>('[data-card-id="cf2"]')!;
        return { dx: n.offsetLeft - c.offsetLeft, dy: n.offsetTop - c.offsetTop };
      });
    await p.getByRole("button", { name: "Arrange" }).click();
    await p.getByRole("menuitemcheckbox", { name: "Categorize" }).click();
    await until(async () => ((await p.locator(".country").count()) === 3 ? true : null), 10000, "three kinds");
    await p.getByRole("status").waitFor({ state: "detached", timeout: 8000 }).catch(() => {});
    // One kind just under another, close, and split.
    const box = (id: string) => p.evaluate((sel) => { const e = document.querySelector<HTMLElement>(sel)!; return { x: e.offsetLeft, y: e.offsetTop, h: e.offsetHeight }; }, cardSel(id));
    const [a0, a1] = [await box("cf0"), await box("cf1")];
    const below = Math.max(a0.y + a0.h, a1.y + a1.h) + 160;
    await s.api("POST", "/api/canvases/catf0001/move", { moves: [{ id: "cf2", x: a0.x, y: below }, { id: "cf3", x: a1.x, y: below }] });
    await until(async () => ((await box("cf2")).y === below ? true : null), 5000, "moved under");
    const measures = p.locator(".country", { has: p.locator(".country-name", { hasText: "Measures" }) });
    await measures.getByRole("button", { name: "Split" }).click();
    await p.getByLabel("Split Measures by").fill("their height");
    await p.getByLabel("Split Measures by").press("Enter");
    await until(async () => ((await p.locator(".country-zone").count()) === 2 ? true : null), 10000, "split");
    await p.getByRole("status").waitFor({ state: "detached", timeout: 8000 }).catch(() => {});
    const look = () =>
      p.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>(".country")].map((c) => {
          const r = c.getBoundingClientRect();
          const h = c.querySelector(".country-head")!.getBoundingClientRect();
          return { inside: c.classList.contains("name-inside"), c: { l: r.left, t: r.top, r: r.right, b: r.bottom }, h: { l: h.left, t: h.top, r: h.right, b: h.bottom } };
        }),
      );
    const meet = (x: { l: number; t: number; r: number; b: number }, y: { l: number; t: number; r: number; b: number }) => x.l < y.r - 1 && y.l + 1 < x.r && x.t < y.b - 1 && y.t + 1 < x.b;
    const check = async (label: string) => {
      const all = await look();
      for (const [i, x] of all.entries())
        for (const [j, y] of all.entries())
          if (i !== j) {
            assert.ok(!meet(x.h, y.c), `${label}: a name on another kind`);
            assert.ok(!meet(x.c, y.c), `${label}: two kinds' borders overlap`);
          }
      return all;
    };
    await check("close");
    const closeOffset = await offset();
    await p.mouse.move(800, 500);
    await p.keyboard.down("Control");
    for (let k = 0; k < 10; k++) await p.mouse.wheel(0, 400);
    await p.keyboard.up("Control");
    await p.waitForTimeout(800);
    if (process.env.SHOT_FAR) await p.screenshot({ path: process.env.SHOT_FAR });
    await check("far");
    assert.deepEqual(await offset(), closeOffset, "the note on a card moved with it");
    // Inside a split, each kind's band grows up only into empty room: its name never on a card, or a kind, above it.
    const zones = await p.evaluate(() => {
      const box = [".world .card-item", ".country-zone", ".country-zone > .country-sub"].map((q) => [...document.querySelectorAll(q)].map((e) => e.getBoundingClientRect()).map((r) => ({ l: r.left, t: r.top, r: r.right, b: r.bottom })));
      return [...document.querySelectorAll(".country-zone")].map((z, i) => ({ zone: box[1][i], label: box[2][i], inside: z.classList.contains("name-inside"), cards: box[0] }));
    });
    assert.ok(zones.some((z) => z.inside), "far out, a stacked kind's name is written inside it");
    // Written inside, it's on a band of its color, so it reads over whatever is under it.
    const band = await p.locator(".country-zone.name-inside > .country-sub").first().evaluate((e) => getComputedStyle(e).backgroundColor);
    assert.ok(!/rgba\(0, 0, 0, 0\)|transparent/.test(band), `an inside kind's name has a band: ${band}`);
    // Far out, each name stays at the bottom of its own box: a kind beside or above it never pushes it up.
    for (const z of zones) assert.ok(Math.abs(z.label.b - z.zone.b) < 6, `a kind's name at its box's bottom: ${z.label.b} vs ${z.zone.b}`);
    for (const z of zones) for (const c of z.cards) if (c.b <= z.zone.t + 40) assert.ok(!meet(z.label, c), "a split kind's name on a card above it");
    for (const [i, a] of zones.entries()) for (const [j, b] of zones.entries()) if (i !== j) assert.ok(!meet(a.zone, b.zone), "two split kinds overlap");
    // Dragged by its name to just under the one above (kept where it's put, out of the spreading): its name goes inside.
    const name = (await measures.locator(".country-name").boundingBox())!;
    const above = (await p.locator(".country", { has: p.locator(".country-name", { hasText: "Oceans" }) }).boundingBox())!;
    const was = (await measures.boundingBox())!;
    await p.mouse.move(name.x + 10, name.y + 10);
    await p.mouse.down();
    await p.mouse.move(name.x + 10 + (above.x - was.x), name.y + 10 + (above.y + above.height + 6 - was.y), { steps: 8 });
    await p.mouse.up();
    await p.waitForTimeout(600);
    if (process.env.SHOT_FAR2) await p.screenshot({ path: process.env.SHOT_FAR2 });
    const after = await look();
    const m = after.find((x) => x.inside);
    assert.ok(m, "the dragged kind's name inside its border");
    assert.ok(m.h.t >= m.c.t - 1 && m.h.l >= m.c.l - 1, "inside its own border");
    assert.deepEqual(errorsOf(p), []);
    await p.context().close();
  });
});

// Screenshots of every panel's close, to compare by eye before and after a change to it. Run with SHOTS=<folder>.
describe("F-ACTION-SHOTS: remove, trash, delete, edit and duplicate, photographed", { skip: !process.env.SHOTS }, () => {
  const shot = async (p: Page, sel: string, name: string, hover = false) => {
    const el = p.locator(sel).first();
    await el.waitFor({ timeout: 8000 });
    if (hover) await el.hover();
    await p.waitForTimeout(400);
    const b = (await el.boundingBox())!;
    await p.screenshot({ path: `${process.env.SHOTS}/${name}.png`, clip: { x: Math.max(0, b.x - 16), y: Math.max(0, b.y - 16), width: Math.min(b.width + 32, 900), height: Math.min(b.height + 32, 160) } });
  };
  test("on a desk", async () => {
    let p = await open("/c/time0001", 1500, 1000);
    await shot(p, `${cardSel("t1")} > .card-head`, "card");
    await p.context().close();
    p = await open("/c/qual0001", 1500, 1000);
    await shot(p, `${cardSel("ql")} > .card-head`, "card-glyph");
    await p.context().close();
    p = await open("/c/tmap0001", 1500, 1000);
    await shot(p, '[data-outline-id="tm1"] .ol-head', "map");
    await p.context().close();
    p = await open("/c/lnam0001", 1500, 1000);
    await shot(p, '.image-grip[data-image-id="ln1"]', "image");
    await p.context().close();
    p = await open("/c/omap0001", 1500, 1000);
    await shot(p, '.region[data-region-id="mreg"]', "region", true);
    await p.context().close();
    p = await open("/c/grwn0001", 1500, 1000);
    await shot(p, ".grown", "grown", true);
    await p.context().close();
    p = await open("/c/glrd0001", 1500, 1000);
    await p.getByRole("button", { name: /Glossary/ }).first().click();
    await shot(p, ".glossary-row", "glossary", true);
    await p.context().close();
    p = await open("/c/note0001", 1500, 1000);
    await p.locator(`${cardSel("n1")} .card-head`).click({ position: { x: 60, y: 8 } });
    await p.keyboard.press("n");
    await p.locator(".note-edit").fill("Is the 1 really needed?");
    await p.keyboard.press("Control+Enter");
    await shot(p, ".note-item:not([data-note-id=draft])", "note");
    await p.context().close();
    p = await open("/c/mout0001", 1400, 900);
    await p.locator(`${cardSel("mo1")} > .card-head`).click({ position: { x: 300, y: 12 } });
    await p.getByRole("button", { name: "Edit" }).click();
    await p.getByRole("menuitem", { name: "Move to a new canvas" }).click();
    await shot(p, ".canvas-link", "canvas-link");
    await p.context().close();
    p = await open("/c/edit0001", 1500, 1000);
    await shot(p, ".chat-text >> nth=0", "chat", true);
    await p.context().close();
    p = await open("/c/diag0001", 1500, 1000);
    const goals = p.getByRole("button", { name: /^Goals/ });
    await goals.scrollIntoViewIfNeeded();
    await goals.click();
    await p.locator(".goal-new").click();
    await p.locator(".goal-add input").fill("Read the diagram");
    await p.keyboard.press("Enter");
    await shot(p, ".goal-row", "goals", true);
    await p.context().close();
    p = await open("/", 1500, 1000);
    await shot(p, ".canvas-row", "home", true);
    await p.context().close();
  });
});

describe("F-CLOSE-SHOTS: the closes, photographed", { skip: !process.env.SHOTS }, () => {
  const shot = async (p: Page, panel: string, name: string) => {
    const el = p.locator(panel).first();
    await el.waitFor({ timeout: 8000 });
    await p.waitForTimeout(400);
    const b = (await el.boundingBox())!;
    await p.screenshot({ path: `${process.env.SHOTS}/${name}.png`, clip: { x: b.x, y: b.y, width: b.width, height: Math.min(b.height, 120) } });
  };
  for (const [w, h, tag] of [[1500, 1000, "desk"], [412, 900, "phone"]] as const)
    test(`on a ${tag}`, async () => {
      let p = await open("/c/time0001", w, h);
      await p.locator(cardSel("t1")).locator(".max-btn").click();
      await shot(p, ".max-page", `${tag}-card-panel`);
      await p.context().close();
      p = await open("/c/tmap0001", w, h);
      await p.locator('[data-outline-id="tm1"] .max-btn').first().click();
      await shot(p, ".max-page", `${tag}-map-panel`);
      await p.context().close();
      p = await open("/c/padd0001", w, h);
      await p.locator(".timeline-btn .tb-menu-toggle").first().click();
      await p.locator(".tl-toggle-tree").click();
      await shot(p, ".tree-tl", `${tag}-tree`);
      await p.locator(".tl-toggle-tree").click();
      await p.locator(".tl-toggle-list").click();
      await shot(p, ".timeline-panel", `${tag}-timeline`);
      await p.context().close();
      p = await open("/c/diag0001", w, h);
      const goals = p.getByRole("button", { name: /^Goals/ });
      await goals.scrollIntoViewIfNeeded();
      await goals.click();
      await shot(p, ".goals-panel", `${tag}-goals`);
      await p.keyboard.press("Escape");
      await p.getByRole("button", { name: "Find on this canvas" }).click();
      await shot(p, ".find-bar", `${tag}-find`);
      await p.context().close();
      p = await open("/c/tmap0001", w, h);
      await shot(p, '[data-outline-id="tm1"] .ol-head', `${tag}-map-head`);
      await p.context().close();
      p = await open("/c/link0003", w, h);
      await p.locator(".add-menu .tb-menu-toggle").click();
      await p.locator(".canvas-add-btn").click();
      await shot(p, ".canvas-picker", `${tag}-picker`);
      await p.context().close();
    });
});

describe("F-TOOLBAR-GAPS: the toolbar's controls are evenly spaced, from Add to the end", () => {
  test("the gap between groups is the gap within one", async () => {
    const p = await open("/c/phil0001", 1600, 1000);
    try {
      await p.locator(".tb-group").first().waitFor();
      const gaps = await p.evaluate(() => {
        const r = [...document.querySelectorAll(".toolbar .tb-group > *")]
          .map((e) => e.getBoundingClientRect())
          .filter((b) => b.width > 0 && b.height > 0)
          .sort((a, b) => a.left - b.left);
        return r.slice(1).map((b, i) => Math.round(b.left - r[i].right));
      });
      assert.ok(gaps.length > 4, `controls found: ${gaps}`);
      assert.ok(gaps.every((g) => Math.abs(g - 6) <= 1), `every gap 6px: ${gaps}`);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-GHOST-FITS: a PDF on its way fits a phone's screen", () => {
  test("Fetching the PDF… isn't cut off at the right edge", async () => {
    const p = await open("/go?start=" + encodeURIComponent("https://example.org/fits.pdf"), 412, 900, { touch: true });
    try {
      // It never arrives: only what's shown meanwhile is looked at.
      await p.route("**/api/canvases/*/sources", () => {});
      const ghost = p.locator(".ghost-card").filter({ hasText: "Fetching the PDF" });
      await ghost.waitFor({ timeout: 10000 });
      const b = (await ghost.boundingBox())!;
      assert.ok(b.x >= 0 && b.x + b.width <= 412, `on the screen: ${JSON.stringify(b)}`);
    } finally {
      await p.context().close();
    }
  });
});

describe("F-TAP-READS: a tap on a PDF reads it in the panel", () => {
  test("on a phone, a tap on the page (not a link) opens the panel", async () => {
    const p = await open("/c/pexp0001", 412, 900, { touch: true, view: { x: 10, y: 80, scale: 0.6 } });
    try {
      const sheet = p.locator(".doc-item .doc-sheet").first();
      await sheet.waitFor({ timeout: 8000 });
      await p.locator(".doc-item .textLayer span").first().waitFor({ timeout: 8000 });
      const b = (await sheet.boundingBox())!;
      await p.touchscreen.tap(b.x + b.width / 2, b.y + 12).catch(() => {});
      await p.locator(".max-page").waitFor({ timeout: 4000 });
      assert.equal(await p.locator(".max-page .doc-sheet").count() > 0, true, "the PDF in the panel");
    } finally {
      await p.context().close();
    }
  });
});

describe("F-CLOSE-EDGE: the panel's × sits where the Find panel's does", () => {
  for (const [w, touch] of [[1400, false], [412, true]] as const) {
    test(`8px from the panel's edge, for a PDF, a card and a video (${w} wide)`, async () => {
      for (const [path, sel] of [["/c/pexp0001", ".image-grip .grip-panel"], ["/c/time0001", `${cardSel("t1")} .max-btn`], ["/c/ownv0001", ".image-grip .grip-panel"]] as const) {
        const p = await open(path, w, 900, { touch });
        try {
          await p.route(/youtube|ytimg/, (r) => r.abort());
          await p.locator(sel).first().click();
          const x = p.locator(".max-page .close-btn").first();
          await x.waitFor({ timeout: 8000 });
          const [b, panel, full] = [(await x.boundingBox())!, (await p.locator(".max-page").first().boundingBox())!, await p.locator(".max-page .full-btn").first().boundingBox()];
          const gap = panel.x + panel.width - (b.x + b.width);
          assert.ok(Math.abs(gap - 8) <= 1, `${path}: × ${gap}px from the edge`);
          if (full) assert.ok(full.x + full.width <= b.x, `${path}: full screen clear of ×`);
          if (process.env.MINI_SHOTS) await p.screenshot({ path: `${process.env.MINI_SHOTS}/close-${w}-${path.slice(3)}.png`, clip: { x: panel.x + panel.width - 300, y: panel.y, width: 300, height: 160 } });
        } finally {
          await p.context().close();
        }
      }
    });
  }
});

describe("F-PDF-BACK: back from a link in a PDF", () => {
  for (const [panel, w] of [[false, 1400], [true, 1400], [true, 412]] as const) {
    test(`shown only on the page a link went to${panel ? ", in the panel" : ""} (${w} wide)`, async () => {
      const p = await open("/c/pptr0001", w, 1000, { touch: w < 600 });
      try {
        if (panel) await p.locator(".image-grip .grip-panel").first().click();
        const root = panel ? p.locator(".max-page") : p.locator(".doc-item").first();
        const pageNo = root.locator(".doc-pageno input");
        const back = root.locator(".doc-retrace");
        const links = root.locator(".doc-sheet .textLayer a.pdf-pointer");
        await until(async () => ((await links.count()) >= 2 ? true : undefined), 15000, "pointers made links");
        assert.equal(await back.count(), 0, "nothing before a link is followed");
        await links.filter({ hasText: "Table 1" }).first().click();
        await until(async () => ((await pageNo.inputValue()) === "2" ? true : undefined), 5000, "turned to page 2");
        assert.equal((await back.innerText()).trim(), "Back to p. 1");
        // Room for it in the bar, on a phone too: nothing pushed out of it.
        const bar = root.locator(".doc-bar");
        assert.ok(await bar.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), "the bar holds it");
        if (process.env.MINI_SHOTS) await bar.screenshot({ path: `${process.env.MINI_SHOTS}/back-${w}-${panel}.png` });
        await back.click();
        await until(async () => ((await pageNo.inputValue()) === "1" ? true : undefined), 5000, "back on page 1");
        assert.equal(await back.count(), 0, "back where it began: gone, no forward");
        // Followed again, then turned past by hand: gone.
        await links.filter({ hasText: "Table 1" }).first().click();
        await back.waitFor({ timeout: 5000 });
        await pageNo.fill("3");
        await pageNo.press("Enter");
        await until(async () => ((await back.count()) === 0 ? true : undefined), 5000, "gone on another page");
      } finally {
        await p.context().close();
      }
    });
  }
});

describe("F-Y-END: what a Y's parts add up to sits apart from them", () => {
  test("further down, under a thin line", async () => {
    const p = await open("/c/togr0001", 1400, 1000);
    try {
      const card = p.locator(cardSel("tg1"));
      const end = card.locator(".sem-together");
      await end.waitFor({ timeout: 8000 });
      const parts = (await card.locator(".sem-part").first().boundingBox())!;
      const b = (await end.boundingBox())!;
      const scale = await p.evaluate(() => Number(getComputedStyle(document.querySelector(".stage-inner, .world") ?? document.body).scale) || 1);
      assert.ok((b.y - (parts.y + parts.height)) / scale >= 48, `room above it: ${b.y - (parts.y + parts.height)}px`);
      assert.equal(await end.evaluate((el) => getComputedStyle(el).borderBottomWidth), "1px");
      // Its stem as heavy as the lines meeting above it, as the plate draws it.
      const widths = await card.locator(".sem-lines path").evaluateAll((ps, top) => {
        const near = ps.filter((q) => {
          const r = q.getBoundingClientRect();
          return r.bottom <= top + 2 && r.bottom >= top - 60 && !q.closest("marker");
        });
        return near.map((q) => getComputedStyle(q).strokeWidth);
      }, b.y);
      assert.ok(widths.length >= 3 && new Set(widths).size === 1, `one weight for the Y's lines and stem: ${widths}`);
      if (process.env.MINI_SHOTS) await card.screenshot({ path: `${process.env.MINI_SHOTS}/y-end.png` });
    } finally {
      await p.context().close();
    }
  });
});

describe("F-GROWN-Y: the Y under grown parts, as its plate", () => {
  test("its stem a line as heavy as the lines meeting above it, not stretched wide; an arrowhead into what they make", async () => {
    const p = await open("/c/blks0001");
    try {
      const block = p.locator(`${cardSel("pb")} .grown-parts`).filter({ hasText: "Seven parts" });
      await block.waitFor();
      const lines = await block.locator(".grown-y line").evaluateAll((ls) => ls.map((l) => [getComputedStyle(l).strokeWidth, getComputedStyle(l).vectorEffect]));
      assert.equal(lines.length, 3 + 1, "a line from each of the last row's three parts, and the stem; none from the empty place");
      assert.ok(lines.length >= 2 && lines.every(([w, v]) => w === "2px" && v === "non-scaling-stroke"), `one weight, not stretched: ${JSON.stringify(lines)}`);
      const head = (await block.locator(".grown-y-head").boundingBox())!;
      const end = (await block.locator(".grown-together").boundingBox())!;
      assert.ok(Math.abs(head.x + head.width / 2 - (end.x + end.width / 2)) < 3 && head.y < end.y, "the arrowhead over what they make");
      if (process.env.MINI_SHOTS) await block.screenshot({ path: `${process.env.MINI_SHOTS}/grown-y.png` });
    } finally {
      await p.context().close();
    }
  });
});

describe("F-ASK-PANEL: a question waiting on a phone opens where it can be answered", () => {
  test("a tap on the question opens its card in the panel, choices and all, wrapped inside the box; not the copy to read", async () => {
    const p = await open("/c/askq0001", 412, 900, { touch: true });
    try {
      await p.locator(".offscreen.asking").click();
      const q = p.locator(`${cardSel("aq1")} .ask-question`);
      await q.waitFor();
      await p.waitForTimeout(600);
      const b = (await q.boundingBox())!;
      await p.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
      const ask = p.locator(".max-page .ask");
      await ask.waitFor({ timeout: 4000 });
      assert.equal(await p.locator(".reader").count(), 0, "no copy to read, which can't hold the choices");
      const box = (await ask.boundingBox())!;
      const choices = ask.locator(".ask-options button");
      assert.equal(await choices.count(), 4);
      for (const c of await choices.all()) {
        const r = (await c.boundingBox())!;
        assert.ok(r.x + r.width <= box.x + box.width + 0.5, `a choice inside the box: ${r.x + r.width} > ${box.x + box.width}`);
      }
      assert.equal(await ask.locator(".ask-own input").isVisible(), true);
      if (process.env.MINI_SHOTS) await p.screenshot({ path: `${process.env.MINI_SHOTS}/ask-panel.png` });
    } finally {
      await p.context().close();
    }
  });
});

describe("F-MAP-CHAT-STAYS: a map's Ask box stays at the panel's bottom", () => {
  test("on a phone, scrolled sideways or down, the Ask box stays put, across the panel, over what's under it", async () => {
    const p = await open("/c/tmap0001", 412, 700, { touch: true });
    try {
      const map = p.locator('[data-outline-id="tm1"]');
      await map.waitFor({ timeout: 8000 });
      await map.locator(".max-btn").first().click();
      const chat = p.locator(".max-page .sp-chat");
      await chat.waitFor();
      const body = p.locator(".max-page .card-body");
      const at = async () => ({ c: (await chat.boundingBox())!, b: (await body.boundingBox())! });
      const before = await at();
      const scrolled = await body.evaluate((e) => ((e.scrollLeft = 600), (e.scrollTop = 10000), { x: e.scrollLeft, y: e.scrollTop }));
      assert.ok(scrolled.x > 100, `the map scrolls sideways (${scrolled.x})`);
      await p.waitForTimeout(100);
      const after = await at();
      assert.ok(Math.abs(after.c.x - before.c.x) <= 1 && Math.abs(after.c.x - after.b.x) <= 1 && after.b.x + after.b.width - (after.c.x + after.c.width) <= 16, `across the panel, where it was: x ${before.c.x} → ${after.c.x}, ${after.c.x}+${after.c.width} in ${after.b.x}+${after.b.width}`);
      assert.ok(after.c.y + after.c.height <= after.b.y + after.b.height + 1, "inside the panel");
      await body.evaluate((e) => (e.scrollTop = 0));
      await p.waitForTimeout(100);
      const top = await at();
      if (scrolled.y > 0) assert.ok(Math.abs(top.c.y + top.c.height - (top.b.y + top.b.height)) <= 1, `at the bottom while the map runs under it (${top.c.y + top.c.height} vs ${top.b.y + top.b.height})`);
      assert.notEqual(await chat.evaluate((e) => getComputedStyle(e).backgroundColor), "rgba(0, 0, 0, 0)", "hides what scrolls under it");
      if (process.env.MINI_SHOTS) await p.screenshot({ path: `${process.env.MINI_SHOTS}/map-chat.png` });
      console.log("scrolled", JSON.stringify(scrolled));
    } finally {
      await p.context().close();
    }
  });
});
