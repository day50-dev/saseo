# The Saseo shape language: specification

**Version 0.4, working draft, 2026-12-10.** Changes are listed in [§13 Versions](#13-versions); the full history
is this file's git log. A version goes up with every change the user decides: the minor number for a
decided rule, the major number when a decision changes what an existing letter means or how it's drawn.

This file, its figures in [language/](language/) and the reference diagrams in [shapes/](shapes/) are edited
in the repository like code. Figures are SVG, so they can be edited by hand or in any vector editor, and
diffed.
 This document defines the shape language the way a design language or a
programming language is defined. It covers what the language is for, its vocabulary, its grammar, what each
form means, and how each form is drawn. It is the agenda for designing the rest, as well as the record of what
is settled.

Every rule here carries its authority:
- **[user, date]** decided by the user.
- **[deck p. N]** from the VizShapes reference deck (*Reference Implementation and Qualification*, Feb 2013).
  The deck isn't kept in this repository (axiom 9).
- **[axiom N]** settled in [AXIOMS.md](AXIOMS.md).
- **[OPEN-N]** not decided. It's listed in [§12 Open issues](#12-open-issues). Nothing marked open may be built,
  drawn or improvised until it's decided.

Where the code does something no rule here allows, the code is wrong. Those places are listed in [§9 Where
the code departs from this specification](#9-where-the-code-departs-from-this-specification).

[SHAPES.md](SHAPES.md) stays the catalog: the deck-style entry for each letter and spelling. This document is
the grammar those entries belong to. Where the two disagree, the user decides, and both are corrected.

---

## 1. Purpose

### 1.1 What the language is for
Saseo is for the person lost after a jargon-heavy lecture [axiom 1]. The language lets them see what a piece
of writing says and how it's put together, at a glance. It shows what each piece is and how the pieces relate,
in shape and position rather than in words [axioms 2, 8].

### 1.2 What it is
A formal spatial grammar with semantic rules. It has the properties of a language (an alphabet, composition,
syntax, meaning), expressed geometrically: shape carries meaning, and so do placement and distance
[axiom 2, user 2026-12-07]. It is not a diagramming tool and not a mind map. In a mind map a line means only
"related" and all the meaning is in the words. Here the drawing itself states what kind of relation holds
[axiom 2].

### 1.3 What it works at
- **Ontology.** A typed language of relations. The signs carry the types, and a wrong type is a grammatical
  error [axiom 2b].
- **Epistemology.** Working the canvas is how someone comes to know a thing [axiom 2b].
- **Pedagogy.** The shapes on a canvas show which teaching task it's doing (a procedure, a structure, an
  argument, a comparison), readable at a glance [axiom 2b].

### 1.4 Design principles
These are settled. Every later section must be consistent with them.
1. **Hard semantics.** Each letter means one thing and looks one way, everywhere, every time, as the letter
   "U" does [axiom 4].
2. **An alphabet combined by rule.** Larger forms are spelled from letters by fixed rules, as the Dima
   millers' marks stack on one stem or Hangul letters stack into a syllable [axiom 5].
3. **Literacy.** Fluent readers chunk: a fork meeting in a Y reads at once as "two ways to one end". That only
   works if every letter and every common spelling looks the same every time. Each inconsistency breaks the
   chunking [axiom 5a].
4. **Small.** Roughly 7 to 17 letters, learnable at a sitting [axiom 6].
5. **Closed.** Only catalogued letters are drawn. That covers how each is drawn, not only which exist. A
   layout that can't draw a letter as specified stops and says so; it never invents a form [axiom 7, user
   2026-12-10].
6. **Shapes, not words.** No words on lines. A Label is the one exception [axiom 8].
7. **Semantics apart from look.** A theme may restyle; it never moves anything, and the meaning stays
   [axiom 2b; deck p. 2, 10, 17].
8. **The content's own structure.** Never a template. A map that would look the same for a different source
   is wrong [axiom 10].
9. **Different structures look different.** Seen from far back, the Krebs cycle must not look like the
   breakup of Yugoslavia [axiom 12].
10. **Scale is generalization.** Each zoom level picks its own features from the same alphabet, as maps do
    [axiom 14].

---

## 2. Conformance and terms

### 2.1 Who must conform
- **Writer.** Whatever produces a spelling: the model today, or a person. Its output MUST be a well-formed
  spelling (§4).
- **Checker.** Whatever finds what's wrong in a spelling and sends it back to the writer (`drawingFaults` in
  `server/spelling.ts`). It MUST cite only rules in this document.
- **Renderer.** Whatever draws a spelling (`layoutSpelling` in `shared/spelling.ts`, `src/Grow.tsx`,
  `src/SemShapes.tsx`, `src/PaperMapView.tsx`, `src/ChunkMapView.tsx`). It MUST draw each letter only as §6
  specifies. When it can't, it MUST say so (§8), never draw something else.

MUST, MUST NOT and MAY are used as in RFC 2119.

### 2.2 Terms
- **Node.** A thing the writing is made of, at the size a reader would name it: an event, a claim, a step, a
  move, an idea. It's drawn as a box with its name and what it says.
- **Letter.** One kind of relation among nodes, with one drawing. It's the unit of the alphabet.
- **Stroke.** A mark letters are drawn with: a story arrow, an angular bend, a bus, a leading arrow, a bended
  arrow [deck p. 2]. A stroke isn't a letter. The same stroke may serve several letters.
- **Spelling.** Nodes and the letters that join them: one source written in the language.
- **Standard spelling.** A spelling common enough to have its own name and drawing rules: Category, Path,
  Bifurcation, Procedure, and so on [axiom 5; deck]. It's a word, not a letter.
- **Label.** The one words-on-a-shape exception, naming a connection: "Two ways", "5 steps" [deck p. 17].
- **Carrying letters.** The one or two letters that carry a piece's overall shape, the way a radical carries
  a Chinese character [axiom 13].
- **Map.** A drawn spelling on the canvas. A map is a card, with everything a card offers [axiom 2c].

---

## 3. The alphabet

### 3.1 The letters
| # | Letter | Means | Authority | Status |
|---|---|---|---|---|
| 1 | Node | a thing | deck | built |
| 2 | Story arrow | leads to: then, therefore, causes | deck p. 2, 7 | built |
| 3 | Bus | one into many: has these parts | deck p. 2, 3 | built |
| 4 | Y | many into one: together make | deck p. 14 | built |
| 5 | Fork | one into alternatives: two ways to the same end | deck p. 9 | built |
| 6 | Description bend | is, is described as | deck p. 4–5 | built |
| 7 | Aside bend | beside it: in passing, an example, a case | deck p. 11 | built |
| 8 | Numeral | do in order: one step of a procedure | deck p. 16 | built |
| 9 | Circle | about these words exactly | deck p. 12 | built |
| 10 | Versus | set against | user 2026-12-08 | built |
| 11 | Axis | when: placed in time | deck p. 10 | not built |
| 12 | Return | comes back round to | needed; not designed | a hole |
| 13 | Correspondence | stands in place of, pair by pair | user 2026-12-08, provisional | built, provisional |
| (14) | Cross-link | connects across separate lines | proposal | on trial |

Whether each of these passes the letter test (§3.2) hasn't been checked letter by letter. **[OPEN-1]**

### 3.2 The letter test
A letter is in the alphabet only if it is all three of these [SHAPES.md, user 2026-12-07]:
1. **Irreducible.** It can't be spelled from the other letters.
2. **Needed.** It shows up in at least two different kinds of material.
3. **Distinct.** It keeps its own silhouette when small.

### 3.3 Holes
A letter that's needed but not designed is a hole. It's listed, has a placeholder, and is drawn nowhere
[axiom 7]. A relation the writing really has that no letter says is also recorded as a hole in the spelling,
in words, under the map.

### 3.4 Names in the code
The code's letter names differ from the catalog's. This mapping is descriptive, not a decision:

| Code (`shared/spelling.ts`) | Catalog |
|---|---|
| `story` | Story arrow |
| `bus` | Bus (in the Category spelling) |
| `y` | Y |
| `fork` | Fork (in the Bifurcation spelling) |
| `describe` | Description bend |
| `aside` | Aside bend |
| `steps` | Numeral (in the Procedure spelling) |
| `versus` | Versus |
| `axis` | Axis |
| `return` | Return (a hole) |
| `correspond` | Correspondence |
| `hole` | a hole in the spelling (§3.3) |
| none | Circle, which marks a node's source words, not a relation between nodes |

Whether `steps` is a letter or a spelling of Numerals is unsettled. Axiom 5 calls Procedure a spelling, but
the writer is given `steps` as one letter. **[OPEN-2]**

---

## 4. Abstract syntax

### 4.1 Form
A spelling is a set of nodes N and a list of letters L. Each letter has one of these signatures, where `n`
is a node and `n⁺` is one or more distinct nodes:

```
spelling   ::= nodes letters glance
node       ::= id name says [where-in-source]
letter     ::= story(from: n, to: n)
             | bus(from: n, to: n⁺)
             | y(from: n⁺, to: n)
             | fork(from: n, to: n⁺)
             | describe(of: n, by: n⁺)
             | aside(of: n, by: n⁺)
             | steps(of: n, steps: n⁺ ordered)
             | versus(a: n, b: n)
             | axis(at: (n, when)⁺)
             | return(from: n, to: n)
             | correspond(pairs: (n, n)⁺)
             | hole(between: n*, says: text)
```

### 4.2 What the code enforces today
These are mechanical and hold now. `cleanSpelling` drops anything that breaks them:
- Every node a letter names exists.
- No letter joins a node to itself.
- A node's id is unique.

### 4.3 What the writer is told today, not yet decided
The writer's instructions (`LETTERS` and `SPELL` in `server/spelling.ts`) also say the following. None of it
is ratified as grammar. Each needs the user's decision, and then it belongs in §4.4. **[OPEN-3]**
- Every node is joined by some letter.
- A pair of nodes is joined by one letter only.
- Two letters never say the same thing about the same nodes.
- The ways of a fork that arrive at one end join with a Y into it, never as separate story arrows.
- The order of the text is never a story arrow.
- A chain of more than 5 story arrows means retelling: group it.
- Things that each supply what the other lacks, and together make something, are a Y, never a Versus.

### 4.4 Well-formedness rules
Decided rules on which letters may combine with which go here. None are decided yet. The collisions found in
real maps are the first cases to decide (§7.2).

---

## 5. Semantics

Each letter asserts one relation about what the writing is about, not about the text's order. What each
asserts is settled, from the catalog. The algebraic properties in the third column follow from those
meanings, but they haven't been stated by the user. **[OPEN-4]**

| Letter | Asserts | Properties to confirm |
|---|---|---|
| story(a, b) | a leads to b: then, therefore, causes | directed; no loops without a Return |
| bus(a, B) | a has the parts or kinds B, side by side, of equal standing | directed, one to many; B are siblings |
| y(A, b) | A, together, add up to b | directed, many to one; b is new, not one of A |
| fork(a, B) | from a, the separate ways B to the same end | directed; B are alternatives, not parts |
| describe(a, B) | B say what a is | B aren't parts of a |
| aside(a, B) | B are said in passing beside a: a remark, an example, a case | not on the main line of thought |
| steps(a, S) | do S in this order, to do a | ordered; the order is the meaning |
| versus(a, b) | a and b are set against each other, at the same level | undirected; neither leads to nor is part of the other [SHAPES.md] |
| axis(at) | each node is placed at a time | ordered by time |
| return(a, b) | the content itself loops back from a to b | closes a cycle |
| correspond(P) | one structure is mapped onto another, pair by pair | undirected; not opposed |
| hole(N, t) | a relation the writing has that no letter says | — |

**When not to use a letter.** The catalog states this for Versus and Cross-link. For the other letters it
isn't written down yet. Each needs its "not when", from real material. **[OPEN-5]**

---

## 6. Concrete syntax: the visual design language

### 6.1 Strokes [deck p. 2]
| Stroke | Looks like | Deck |
|---|---|---|
| Story arrow | a fat block arrow, pointing down (may rotate) | p. 2, 7 |
| Angular bend | a straight diagonal stroke, three weights | p. 2, 4 |
| Bus | a straight line, three widths, vertical or horizontal | p. 2, 3 |
| Leading arrow | a straight line ending in a head | p. 2 |
| Bended arrow | a curved arrow, entering its target traveling right | p. 2, 8 |

### 6.2 Rules for every letter [deck p. 2, 10, 17]
- No words on lines, except a Label.
- Weight shows level: thick strokes are category level and thin strokes are description level. There are only
  three bus widths.
- Position is meaning. A theme may change colors and weights, but never moves anything.
- Each letter keeps its silhouette when small. A fork must not read as a Y at a distance.
- Valid transformations (rotation, how heads scale) aren't written down in the deck. Until they are, each
  letter is drawn as its reference diagram, untransformed. **[OPEN-6]**

### 6.3 Each letter's drawing
As specified by its deck page and the catalog entry in [SHAPES.md](SHAPES.md).

Reference diagrams in the repository, as SVG:

| Versus (decided) | Correspondence (provisional) | Cross-link (proposal) |
|---|---|---|
| ![Versus](shapes/versus.svg) | ![Correspondence](shapes/correspondence.svg) | ![Cross-link](shapes/cross-link.svg) |

The deck's letters, redrawn as our own SVGs from each page (2026-12-10). The shapes are the deck's; the words
in them are placeholders of ours. The deck itself is IP and stays out of the repository [axiom 9]. These are
to be checked by the user against the deck. **[OPEN-17]**

| | |
|---|---|
| **Strokes** (p. 2): base, rotated, sizes. Story arrows carry no labels. A bus has only three widths; the numbers beside them on the page read 2, 4.75 and 3.5, and which belongs to which isn't legible. | ![Strokes](shapes/strokes.svg) |
| **Story arrow**, in a Path (p. 7): a story arrow into the first step, then a bended arrow into each next one, stepping right. The story arrow is as tall as the leading arrow; a bended arrow as tall as a story arrow; its left margin is set from half the width of the box it leaves. | ![Story arrow](shapes/story-arrow.svg) |
| **Bus**, in a Category, horizontal (p. 3): a bus from the parent, a leading arrow into each part. Parts at one depth are one height; the parent needn't be centered. | ![Bus](shapes/bus.svg) |
| **Description bend** (p. 4, p. 5): leaves the parent on the left, at the middle of its last line, bends down and left, then a bus with an arrow to the middle of each child's first line. The arrow into each is as long as the bend is wide. Thick for parts (p. 4), thinner for descriptions (p. 5). | ![Description bend](shapes/description-bend.svg) |
| **Aside bend** (p. 11): starts half its own width out, bounded like the description bend, and turns down to each aside with the Path's bended arrow, rotated. Asides are a second column of descriptions. | ![Aside bend](shapes/aside-bend.svg) |
| **Y** (p. 14–15): a line from each source meets at a point, then the same leading arrow as a Category's, down to what they make, which sits at a different height from the sources. Its height stays the same; wider apart, the bend deepens. | ![Y](shapes/y.svg) |
| **Fork**, in a Path, bifurcation (p. 9): centered over its parent, splitting into two curved arrows; the left column right-aligned, and the text a constant distance from its arrow. | ![Fork](shapes/fork.svg) |
| **Numeral**, in a Procedure (p. 16): a Label ("2 Steps"), the angular bend, then a curved numeral per step, level with the step's text. The curve: a right and bottom border, the bottom-right corner fully round. | ![Numeral](shapes/numeral.svg) |
| **Circle**, a source connector (p. 12): round the words inline, never wrapping, with breathing room so a line can leave its bottom. | ![Circle](shapes/circle.svg) |
| **Label** (p. 17): one line, the size of what it leads to, the line's color, adding the same height under every shape. | ![Label](shapes/label.svg) |
| **Axis**, a Path, horizontal (p. 10, in progress): a grey timeline through first-depth categories, one color whatever the groups' colors, its heads unlike any other arrow's, no labels. | ![Axis](shapes/axis.svg) |

Summarized:
- **Story arrow** [deck p. 7]: a story arrow from the category into the first step, then a bended arrow into
  each next one, stepping right (Path, vertical).
- **Bus** [deck p. 3]: a bus from the parent, a leading arrow into each part. Parts at one depth have the same
  height. The parent needn't be centered over them.
- **Y** [deck p. 14–15]: a line from each source meets at a point, with one leading arrow down to the idea
  they make. The destination's height stays the same, and the bend deepens as sources spread.
- **Fork** [deck p. 9, 21]: the path centered over its parent, then a fork into two columns. The left column
  is right-aligned, and the arrows sit a constant distance from the text. A Label may name the split.
- **Description bend** [deck p. 4–5]: the edge leaves the parent at the middle of its last line and bends down
  and left. A thinner bus then runs with an arrow to each line.
- **Aside bend** [deck p. 11]: starts half its width out from the source and turns down to each aside with a
  bended arrow.
- **Numeral, in Procedure** [deck p. 16]: a Label ("5 steps"), the angular bend, then a curved numeral per
  step, aligned with its text.
- **Circle** [deck p. 12]: goes round words inline and never wraps.
- **Versus** [user 2026-12-08]: the two side by side, tops aligned, at the same depth and height. Between them
  is ⊣⊢: a line from each into its own wall, the walls face to face, never touching. No line joins them.
- **Correspondence** [user 2026-12-08, provisional]: a dotted rung between each pair, a ring at each end, no
  heads. A box only in the correspondence sits beside its partner.
- **Axis** [deck p. 10, in progress]: a grey timeline line through first-depth categories. Only at the first
  depth. Not built.
- **Label** [deck p. 17]: one line, the same size as what it leads to, in the line's color.

### 6.4 Attachment points
Where each letter's strokes leave and enter a node (top center, side, beside the text) is given by the deck
for some letters: the description bend leaves the middle of the last line, a bended arrow enters traveling
right, a numeral aligns with its step's text. For the others, and for every node that more than one letter
enters, it isn't specified. **[OPEN-7]**

---

## 7. Composition

### 7.1 Standard spellings
Category (horizontal and vertical), Description, Intro, Path (vertical), Bifurcation, Path (horizontal),
Aside, Y-connector and Procedure are standard spellings, with drawing rules in the deck and in
[SHAPES.md](SHAPES.md). Spellings of whole works, from real material:
- **The Krebs cycle:** eight nodes joined by story arrows, closed by a Return, with asides for what goes in
  and comes out at each step.
- **The breakup of Yugoslavia:** an Axis, with one node opening by a Bus into many at points along it, and
  Versus between the forces pulling apart and holding together.
- **A math paper (two ReLU layers suffice):** a chain of story arrows, a Fork into two proofs, a Y where they
  meet at the theorem.
- **A history essay (was the Internet built to survive a nuclear attack?):** an Axis, two chains of story
  arrows (the myth and the record) with Versus between them, the sources checked with a Circle.
- **A retelling (*Pascarella*):** two chains of story arrows meeting in a Y, a Versus, story arrows to the end,
  and a Correspondence to the original underneath.
- **A literature paper (virgins, mothers and whores):** a Bus into three types, a Versus of two characters in
  each, and a Y into the thesis.

### 7.2 Where letters meet: undecided
The grammar doesn't yet say which letters may share nodes, or how. These collisions occur in real maps (count
from the 42 maps saved on the server, 2026-12-10). Each needs a decision: well-formed or not, and if
well-formed, how it's drawn.

| | Collision | Maps | Example | Question |
|---|---|---|---|---|
| **[OPEN-8]** | A Y whose target also has a story arrow coming in | 9 | ECOS: collapse → ECOS, and flux + Taylor together make ECOS | Both enter the top center. Is it allowed? If so, where does each enter? |
| **[OPEN-9]** | Story arrows between steps of one Procedure | 1 | DreamLite2: steps 1–5, and arrows 1 → 2 → 3, 4 → 5 | The order is said twice. Ill-formed, or do the arrows add something? |
| **[OPEN-10]** | A Versus whose two are joined by a chain of arrows | 1 | ECOS: ExOPSD → collapse → ECOS, and ExOPSD versus ECOS | Side by side and one above the other at once. A contradiction, or can a thing be set against what it led to? |
| **[OPEN-11]** | A Bus or Procedure branch whose straight line down meets another node | — | DreamLite2, step 3 | Allowed, and if so, drawn how? |
| **[OPEN-12]** | A Y whose straight lines to the meeting point cross another node | — | ECOS: flux and Taylor lines behind the collapse card | Same. |

**The cases, as the renderer draws them today.** These are evidence for the open issues above, not reference
diagrams: they include the departures in §9. Each is drawn from a real map's saved spelling in
[language/cases/](language/cases/) by `npx tsx docs/language/render.ts`. The screenshot is what the user saw.

*ECOS (OPEN-8, OPEN-10, OPEN-12).* Seen 2026-12-09, before that day's changes, then drawn today:

![ECOS as seen](language/figures/ecos-seen-2026-12-09.png)

![ECOS as drawn today](language/figures/ecos.svg)

*DreamLite2 (OPEN-9, OPEN-11).* Seen 2026-12-10, then drawn today. Step 3's branch runs straight through
"Full Attention" before bending in at the side.

![DreamLite2 as seen](language/figures/dreamlite2-seen-2026-12-10.png)

![DreamLite2 as drawn today](language/figures/dreamlite2.svg)

All twelve kinds of letter: story 143 uses, bus 39, versus 39, y 36, describe 29, aside 26, steps 9,
return 7, fork 5, correspond 2, hole 2, axis 1.

---

## 8. Layout

### 8.1 What's settled
- Position is meaning [deck p. 2]. Layout is part of the language, not a free choice.
- A story arrow points down, and may rotate [deck p. 2]. Which rotations are allowed is [OPEN-6].
- Versus pairs sit side by side, tops aligned [user 2026-12-08].
- Parts at one depth have the same height [deck p. 3].
- A Y's destination height stays the same as its sources spread [deck p. 14–15].
- Different scales show different features [axiom 14]. A collapsed card shows its shapes in miniature, as
  iconography [axiom 14b].

### 8.2 What isn't
- How rows and columns are assigned in general. **[OPEN-13]**
- What happens when a well-formed spelling can't be drawn to spec: one letter's required position conflicts
  with another's, or a stroke's required path meets a node. **[OPEN-14]** Until it's decided, the renderer
  MUST NOT draw a substitute form. Today it says the undrawn relation in words under the map. That fallback
  is itself unratified.

---

## 9. Where the code departs from this specification

Found 2026-12-10. Each is to be removed, or brought through the design process and ratified:

| Departure | Code | Since |
|---|---|---|
| A Procedure or Bus branch with a node in its way bends in at the target's side, with the numeral by the line | `shared/spelling.ts` (`blocked`, `side`) | 76bb993, 2026-12-08 |
| Numerals sit at the box's top-left, not aligned with the step's text, and there's no "N steps" Label | `shared/spelling.ts` (steps `marks`) | map renderer |
| A Y's lines route around nodes with right-angle detours | `shared/spelling.ts` (y, `boxesOn`) | 2026-12-09 |
| A Y's stem moves off center when another arrow enters the same node | `shared/spelling.ts` (y, `intoTop`) | 2026-12-09 |
| A Versus pair joined by arrows is placed by the arrows, and the Versus is said under the map | `shared/spelling.ts` (`sideBySide`) | 2026-12-09 |
| The checker sends back a Versus pair joined by arrows, a rule nobody decided | `server/spelling.ts` (`drawingFaults`) | 2026-12-09 |
| Arrows that would climb, and rungs that would cross a node, are dropped and said under the map | `shared/spelling.ts` | 2026-12-09 |
| A branch bent in at the side can run through another node on its way down (DreamLite2, step 3 through Full Attention) | `shared/spelling.ts` (`side`) | 76bb993, 2026-12-08 |
| Story arrows between nodes not straight above each other are drawn as curves, not the deck's bended arrow | `shared/spelling.ts` (story) | map renderer |

**Crossings, measured 2026-12-10.** In the 42 saved maps as the renderer lays them out today, 21 have lines
that cross: 63 crossing pairs in all, up to 7 in one map. In 7 maps a line runs through a box. Crossings are
what hurts reading most (Purchase 1997, §10b). Measured with `npx tsx docs/language/crossings.ts <folder of
spellings>`; any layout design (OPEN-13, OPEN-14) is measured the same way.

Whether the map renderer's other forms match their deck pages hasn't been audited, letter by letter.
**[OPEN-15]**

---

## 10. Scale
Views of one work exist at roughly 100,000, 10,000, 1,000, 100 and 10 words, and maybe only three are truly
distinct. Each picks its own features from the same alphabet [axiom 14]. A monograph is spelled by
composition: each chapter, then the whole from the chapters [axiom 15]. Which letters appear at which scale,
and how a spelling at one scale relates to the next, isn't specified. **[OPEN-16]**

---

## 10b. Evidence

What published research says about this kind of language is gathered in
[research/semantic-shapes-literature.md](research/semantic-shapes-literature.md) (2026-12-10): about 35
sources, empirical studies flagged, with gaps noted. It informs decisions on the open issues; it decides
nothing by itself. In brief:
- Best supported: position is meaning, and forms that mirror their relation (a Y converges, a bus diverges).
- For layout: crossings hurt reading most; bends matter less; a chain should run straight; a line that bends
  away from its target and back is misread or slow (OPEN-11, OPEN-12, OPEN-14).
- Untested anywhere: relations typed by stroke shape with no words on lines, against the same links labeled.
  The nearest precedent (Dansereau's knowledge maps) typed links with letter labels.
- Literacy has to be taught: readers learn to read a notation; iconic forms help the first reading,
  simple and distinct forms help fluent reading.

## 11. Changing the language

A new letter, a new drawing for a letter, or a new composition rule comes in as a proposal [SHAPES.md]:
1. **Meaning:** the one relation it asserts, and why nothing listed already says it.
2. **Use:** real sources that need it, at least two different kinds, and when *not* to use it.
3. **Reference diagram and drawing rules:** anatomy, alignments, weights and spacing, in the deck's style.
4. **Built** in one place, and used by every view that needs it.
5. **Tested:** a row in `docs/FEATURES.md` and a test that it's drawn where it should be.
6. **Listed** in [SHAPES.md](SHAPES.md) and here.

The user decides. Nothing is added on the fly [axiom 7].

---

## 12. Open issues

| # | Issue | Section |
|---|---|---|
| OPEN-1 | Check each listed letter against the letter test | §3.1 |
| OPEN-2 | Is Procedure's `steps` one letter, or a spelling of Numerals? | §3.4 |
| OPEN-3 | Ratify or reject each rule the writer is told today | §4.3 |
| OPEN-4 | Confirm each letter's properties (direction, arity, loops) | §5 |
| OPEN-5 | "Not when" for every letter, from real material | §5 |
| OPEN-6 | Valid transformations: rotation, head scaling | §6.2 |
| OPEN-7 | Attachment points for each letter, and for a node more than one letter enters | §6.4 |
| OPEN-8 | A Y and a story arrow into one node | §7.2 |
| OPEN-9 | Story arrows between the steps of one Procedure | §7.2 |
| OPEN-10 | A Versus whose two are joined by a chain of arrows | §7.2 |
| OPEN-11 | A Bus or Procedure branch whose path meets a node | §7.2 |
| OPEN-12 | A Y whose lines meet a node | §7.2 |
| OPEN-13 | How rows and columns are assigned | §8.2 |
| OPEN-14 | What to do when a well-formed spelling can't be drawn to spec | §8.2 |
| OPEN-15 | Audit the map renderer against each deck page | §9 |
| OPEN-16 | Which letters at which scale | §10 |
| OPEN-17 | Check the redrawn reference diagrams in `docs/shapes/` against the deck | §6.3 |

---

## 13. Versions

| Version | Date | Change | Decided by |
|---|---|---|---|
| 0.4 | 2026-12-10 | Crossings measured in the saved maps (§9), with the script that measures them | draft, for the user |
| 0.3 | 2026-12-10 | Evidence: a survey of the research literature, linked in §10b | draft, for the user |
| 0.2 | 2026-12-10 | The deck's letters redrawn as SVGs in `docs/shapes/` (OPEN-17 now: check them) | draft, for the user |
| 0.1 | 2026-12-10 | First draft: what's settled gathered from SHAPES.md, AXIOMS.md and the code; 17 open issues; the code's departures listed | draft, for the user |
