# Semantic shapes: the catalog

> **This is the innovation, and it is not negotiable.** The shapes and lines are a hard semantic language, as
> real as the letter "U": it means something, and it looks a certain way. A story arrow means one thing and is
> drawn one way, everywhere, every time, the way a letter is. They are not decoration, not free-spirited lines,
> not an illustration drawn to suit a page. Anything that draws a shape writes in this language, and anything
> not in this catalog isn't in the language.

The shapes are an alphabet. A letter asserts one kind of relation, and a reader learns it once and reads it
everywhere. Letters combine into larger shapes by fixed rules, the way the Dima millers' marks stack on one
stem (a stroke is 1, a crook 5, a crossbar 10, a circle 40, so 53 is a circle, a crossbar and three strokes),
or the way Hangul letters stack into a syllable block. Nothing gets drawn that isn't spelled from the letters
listed here, and no letter gets listed that hasn't passed [the test](#what-makes-a-letter).

**It's small on purpose.** The Dima marks take five minutes to learn and Hangul an afternoon. This language
should be learnable at that scale: roughly 7 to 17 letters, wherever the test settles it, never a catalog of
forty diagram types.

The reference is the deck, *Reference Implementation and Qualification* (Feb 2013). It isn't kept
in this repository. Page numbers below are that deck's. Where the deck gives a measurement (an alignment, a
padding, a bend), the deck wins over the code.

The grammar these letters belong to (syntax, semantics, composition, layout, open issues) is the versioned
specification, [spec.html](spec.html).

## The letters

| # | Letter | Means | Status |
|---|---|---|---|
| 1 | Node | a thing | built |
| 2 | Story arrow | leads to: then, therefore, causes | deck p. 2, 7; built |
| 3 | Bus | one into many: has these parts | deck p. 2, 3; built |
| 4 | Y | many into one: together make | deck p. 14; built |
| 5 | Fork | one into alternatives: two ways to the same end | deck p. 9; built |
| 6 | Description bend | is, is described as | deck p. 4–5; built |
| 7 | Aside bend | beside it: in passing, an example, a case | deck p. 11; dotted, the user, 2026-12-11; built |
| 8 | Numeral | do in order: one step of a procedure | deck p. 16; built |
| 9 | Circle | about these words exactly | deck p. 12; built |
| 10 | Versus | set against: ⊣⊢, each into its own wall | the user, 2026-12-08; built ([drawing](#proposal-1-versus)) |
| 11 | Axis | when: placed in time | deck p. 10; not built |
| 12 | Return | comes back round to | the user, 2026-12-10: a J hook out of the box's bottom, never the side, looping back up to what it returns to, entering wherever it reaches it; not built ([drawing](shapes/return.svg)) |
| 13 | Correspondence | stands in place of: one structure mapped onto another, pair by pair | provisional, 2026-12-08: dotted rungs with a ring at each end; built ([drawing](#proposal-5-correspondence-provisional)) |
| 14 | Cross-link | by the way, and also: across separate lines | the user, 2026-12-10; a dashed curve, no arrowhead, no words; not built ([drawing](#proposal-3-cross-link)) |

Rules for every letter (deck p. 2, 10, 17):
- **No words on lines.** Connectors carry no labels. The one exception is a Label, the punctuation that
  names a connection ("Two ways", "5 steps").
- **Weight shows level.** Thick strokes are category level and thin strokes are description level. There are
  only three bus widths.
- **Position is meaning.** A theme may change colors and weights, but never moves anything.
- **Each keeps its silhouette when small.** A fork must not read as a Y at a distance.
- Which transformations are valid (recoloring, rotating, how heads scale with size) is still open in the
  deck: its p. 2 note says it isn't written down yet. Until it is, draw each letter as its reference diagram.

## What makes a letter

A letter is in the alphabet only if it passes all three tests. The count is whatever survives them.
1. **Irreducible.** It can't be spelled from the other letters. A Path is story arrows and nodes, so it's a
   spelling, not a letter.
2. **Needed.** It shows up in at least two different kinds of material. The Return earns its place from the
   Krebs cycle and the water cycle, and Correspondence from a retelling and from teaching by analogy; a shape only one diagram uses doesn't.
3. **Distinct.** It keeps its own silhouette when small, so it can't be mistaken for another letter at a
   glance.

The language can have holes. A needed letter that isn't designed yet is listed as a placeholder (as the Return
was until 2026-12-10) and drawn nowhere until it's designed through [Proposing a letter](#proposing-a-shape).

## Spellings

Everything larger is a spelling: letters in fixed positions. Different structures spell differently, so they
look different from far back. Some examples from real material:
- **The Krebs cycle:** eight nodes joined by story arrows and closed by a Return, with asides for what goes
  in and comes out at each step.
- **The breakup of Yugoslavia:** an Axis, with one node opening by a Bus into many at points along it, and
  Versus between the forces pulling apart and holding together.
- **A math paper (two ReLU layers suffice):** a chain of story arrows, a Fork into two proofs, a Y where they
  meet at the theorem.
- **A history essay (was the Internet built to survive a nuclear attack?):** an Axis, two chains of story
  arrows (the myth and the record) with Versus between them, the sources checked with a Circle.
- **A retelling (*Pascarella*, Cinderella remade):** two chains of story arrows (her study, his courting) meeting
  in a Y on the hilltop, a Versus (republic against monarchy), story arrows to the end; and under it all a
  Correspondence to the original, pair by pair (godmother to telescope, slipper to vellum, wedding to a sack
  of gold).
- **A literature paper (virgins, mothers and whores):** a Bus into three types, a Versus of two characters in
  each, and a Y into the thesis.

The deck's compositions below are the standard spellings, with its drawing rules. They're kept for those
rules: they're words in the language, not letters.

### The strokes

The marks the letters are drawn with:

| Stroke | Looks like | Deck | Code |
|---|---|---|---|
| Story arrow | a fat block arrow, pointing down (may rotate) | p. 2, 7 | `StoryArrow` in `src/Grow.tsx`; `storyArrow` in `src/ChunkMapView.tsx` |
| Angular bend | a straight diagonal stroke, three weights | p. 2, 4 | `src/SemShapes.tsx` (the description bend) |
| Bus | a straight line, three widths, vertical or horizontal | p. 2, 3 | `src/SemShapes.tsx`; `.grown-facts-col` |
| Leading arrow | a straight line ending in a head | p. 2 | `src/SemShapes.tsx` (the heads) |
| Bended arrow | a curved arrow, entering its target travelling right | p. 2, 8 | `BendArrow`, `AsideArrow` in `src/Grow.tsx` |

## Standard spellings

### Category (horizontal)
- **Means:** this thing has these parts, side by side, of equal standing.
- **Deck:** p. 3, completed. A bus from the parent, a leading arrow into each category. Categories at
  one depth have the same height, and the parent needn't be centered over them.
- **Code:** `PartsRows` in `src/Grow.tsx`; the parts row in `src/SemShapes.tsx`.

### Category (vertical)
- **Means:** this thing has these parts, listed down.
- **Deck:** p. 4, completed. The edge leaves the parent at the middle of its last line, bends down and left
  (the description bend), then runs a bus with an arrow to the first line of each child.
- **Code:** `src/SemShapes.tsx` (title to categories).

### Description
- **Means:** these lines say what this category is. They're its descriptions, not its parts.
- **Deck:** p. 5, in progress. It's a vertical category with a thinner bus. The deck leaves the paragraph
  spacing and bend length to be decided.
- **Code:** `src/SemShapes.tsx` ("Category with Descriptions"); the `facts` extension in `src/Grow.tsx`.

### Box of things
- **Means:** a list of things that are members, not descriptions: authors, keywords, names, tags. "It's a box of
  things." Nothing in it says anything about what it's under (AXIOMS 35).
- **Deck:** not in the deck. The user's design, 2026-12-26: a label over a box, the things run together inside,
  separated by commas; each one is its own, and dragging one out of the box ("you take the one you are interested
  in out of the box") makes it a card.
- **Mockup:** [docs/mockups/box-of-things](mockups/box-of-things/index.html).
- **Code:** the `box` extension in `src/Grow.tsx`.

### Category card (a kind of thing)
- **Means:** a kind of thing, not a single idea: a property or class things have or belong to (holomorphic, a
  prime number, a parliamentary system), or a field among its neighbors (epidemiology beside virology). Asked
  what holomorphic dynamics was, the reader wanted "holomorphic refers to…", some examples, and how to tell
  (the user, 2026-12-16); a concept's "Why it exists" is the wrong type for a kind (AXIOMS 2b).
- **Spelling:** no new letter. Four tags off the title's bus, in order: *What makes one*, a Description;
  *Examples*, a dotted Aside bend into each (near-misses, never decided, are spec OPEN-28); *How to tell*, the angular bend and a Numeral per step; *Its neighbors*, a horizontal Category,
  each neighbor with how it differs and an example. Comparison, not dichotomy (AXIOMS 10b).
- **Mockup:** [docs/mockups/category-card](mockups/category-card/index.html), on the holomorphic card.
- **Code:** the "kind" shape: `cleanSem` in `server/explain.ts`, `KIND_SECTIONS` in `src/SemShapes.tsx`.

### Brief answer (words, no shape)
- **Means:** a question a few plain sentences answer well (AXIOMS 32). The model chooses it, held to 90 words; then
  it's expanded on, told what the reader was told.
- **Spelling:** no letter: its words under the title, in line with the tags and clear of the spine. What expands on
  it follows in its own spelling.
- **Code:** the "brief" shape: `cleanSem` and `expandBrief` in `server/explain.ts`; `briefAnswer` in `src/Card.tsx`.

### Intro
- **Means:** an opening that orients before the parts: a center bus from the title, with the
  first-depth lines along it, then the categories below.
- **Deck:** p. 6, completed.
- **Code:** not built.

### Path (vertical)
- **Means:** one thing leads to the next: events in order, or a chain of reasoning.
- **Deck:** p. 7–8, completed. A story arrow from the category into the first step, then a bended arrow
  into each next one, stepping right.
- **Code:** the `why` and `then` extensions in `src/Grow.tsx`; the why/here sections in `src/SemShapes.tsx`.
- **Notes:** the archived slides (p. 22–23) show the same path for events and for logic ("therefore").

### Path (vertical) bifurcation
- **Means:** two ways from one place: two methods, two outcomes, two routes to the same end.
- **Deck:** p. 9 and 21, completed. The path centered over its parent, then a fork into two columns. The
  left column is right-aligned, and the arrows sit a constant distance from the text. A label may name the
  split ("Two ways"), and a head may name each way ("Hard way", "Easy way").
- **Code:** the `split` extension and `ForkArrow` in `src/Grow.tsx`; `Fork` in `src/PaperMapView.tsx`.

### Path (horizontal)
- **Means:** first-depth categories in order, along a line: a sequence or timeline across the page.
- **Deck:** p. 10, in progress. A grey "timeline" line through the categories, one color whatever the group
  colors, with globally unique heads and no labels. It's only used at the first depth.
- **Code:** not built.

### Aside
- **Means:** said in passing, off to the side of a line: a remark, a special case, an example. It's not
  the main line of thought.
- **Deck:** p. 11, completed. The aside bend starts half its width out from the source, and turns down to
  each aside with a bended arrow. Asides are a second column of descriptions.
- **Drawing (the user, 2026-12-11):** dotted. It leaves the box's right edge between its circle and its +,
  never near the circle. Each aside has a box's circle and +: no hanging labels.
- **Code:** the `aside` and `example` extensions (`AsideArrow`) in `src/Grow.tsx`; cases in
  `src/PaperMapView.tsx`.

### Source connectors: circle and bracelet
- **Means:** what follows is about these particular words, not the whole line.
- **Deck:** p. 12–13, completed. The circle goes round words inline and never wraps. The bracelet takes in
  a whole span; its details are still TODO in the deck.
- **Code:** the circle is `.grow-circle` (an extension's `focus`). The bracelet isn't built.

### Y-connector
- **Means:** these, together, add up to one thing.
- **Deck:** p. 14–15, completed. A line from each source meets at a point, with one leading arrow down to
  the connecting idea. The destination's height stays the same, and the bend deepens as sources spread.
- **What they make:** set well below the sources, for room and focus, under a thin line, 1px (the user,
  2026-12-30: "the line on the bottom should be smaller and the centered text should be pulled down lower";
  smaller meaning thinner).
- **Code:** `PartsRows` (`.grown-y`) in `src/Grow.tsx`; `Y` in `src/PaperMapView.tsx`; parts in
  `src/SemShapes.tsx`.

### Procedure
- **Means:** do these in this order: numbered steps.
- **Deck:** p. 16, completed, and p. 20 horizontal, a sketch. A label ("5 steps"), the angular bend, then a
  curved numeral per step, aligned with its text.
- **Code:** the `steps` extension (`.grown-numeral`) in `src/Grow.tsx`.

### Label
- **Means:** the name of a connection: "Has 3 types", "Two ways", "5 steps". It's the one place words sit
  on a shape.
- **Deck:** p. 17, in progress. Always one line, the same size as the content it leads to, and the line's
  color.
- **Code:** `.grown-label` in `src/Grow.tsx` ("Has N parts", "Two ways", "N steps", "For example").

### Document height style
- **Means:** depth is shown by level: the title, then each level of category, with the same indent.
- **Deck:** p. 18, in progress (TODO).
- **Code:** partly, as section headings and `sem-cat` tags.

### Viewport, Document flow
- **Deck:** p. 19–20. Titled but empty in the deck.
- **Code:** nothing to build until they're defined.

### The reader's marks (what the reader adds)
- **Means:** the reader put this here: their ink, and their own words on a card (a question asked of a piece, or the
  words of the button they used). Everything else on the canvas is Saseo's. One look for all of it, so the reader's
  voice is told from Saseo's at a glance, at any zoom (the user, 2026-12-16: "a unified design language of 'user
  added content'").
- **Look:** a loud pink nothing else uses (#ff2d6f; #ff5c8d on a dark canvas), an edge, and a soft shadow. Ink: a
  thumb-wide stroke with a white edge (chosen 2026-12-05). Words: a handwriting face, Mali semibold, the white edge
  drawn behind the letters on a light card; on a dark card the edge is dark grey (#3a3a3a), because white swamped the
  letters: "legibility is a higher priority than consistency" (AXIOMS 9f). No palette, no brushes, no other color.
- **Not:** a kind of node, a letter or a relation. It says who, not what: the marks keep their meaning in the
  alphabet. And while typing, the reader's words are in the ordinary font; the look is for what's been asked.
- **Mockups:** [docs/mockups/reader-voice](mockups/reader-voice/ink.png) (fonts), ink-dark.png and ink-grey.png (the
  edge on a dark card).
- **Code:** `--user-ink`, `--user-ink-edge`, `--user-words-edge` and `--user-ink-shadow` in `src/styles.css`;
  `.ink-item` (ink) and `.grown-ask` (words).

## Proposals

The app draws four things today that have no deck entry. Each is written up below as a proposal, for the user
to accept or reject; Proposal 6 is research notes for a need, with nothing drawn. Until one is accepted, it stays as it is in the code and isn't used anywhere new.

### Proposal 1: Versus
- **Means:** these two are set against each other. They're at the same level, neither leads to the other, and
  neither is part of the other.
- **Why no listed shape says it:**
  - A Bifurcation is two ways out of one place, toward the same end; it doesn't say they oppose each other.
  - A Category is parts of a whole.
  - A Path is order.
  - None of them says "one against the other".
- **Uses:**
  - **A history essay:** the popular story set against the documented record (*Was the Internet Designed to
    Survive a Nuclear Attack?*).
  - **A literature paper:** within one type, two characters set against each other (Amaranta against Férula).
  - **The app:** a page map's threads, where the page says two of its parts contrast; and a relation card
    for "how are they different?" or "where do they disagree?".
- **Not when:**
  - One replaces the other later in time, as a correction or a successor. That's a Path.
  - They're two methods to the same end. That's a Bifurcation.
  - They're a point-by-point comparison. That's the relation card's two columns, a Bifurcation.
- **Drawing:** ![Versus, reference diagram](shapes/versus.svg)
  - The two sit side by side, tops aligned, at the same depth and the same height.
  - Between them is ⊣⊢ (decided 2026-12-08, replacing the word *vs*): from each box a line runs into its own
    wall, and the two walls stand face to face in the middle of the gap, never touching. As a 10×10 glyph:
    lines (0,5)–(4.5,5) and (4.5,0)–(4.5,10), then (5.5,5)–(10,5) and (5.5,0)–(5.5,10).
  - No line joins them: the walls keep them apart, and the side-by-side position carries the rest.
  - The gap is the same as between categories at that depth.
- **Code today:** the shape map (`shared/spelling.ts`, the `versus` letter) and `src/ChunkMapView.tsx`, between
  adjacent chunks of one thread with a "contrasts with" link: ⊣⊢ 30 px down, walls 12 px apart and 36 px tall,
  line weight 3; no story arrow.
- **To list it:**
  - Make one `Versus` component, used by the page map and by the relation card for differs and disputes.
  - Add a FEATURES row, plus a browser test checking that a contrast draws *vs* and no story arrow.

### Proposal 2: The relation marks are not shapes
- **What they are:** ⟷ ≠ vs → ⊂ in a relation card's question line ("You asked: How are they related? A ⟷ B").
  They're symbols in a sentence, standing in until the librarian names the relation.
- **Proposal:** don't list them as shapes. They're typography, like "+" in a formula, and nothing on a
  canvas reads them as structure. Record them here so nobody mistakes them for shapes later.
- **Code today:** `RELATION_MARK` in `shared/canvas.ts`, used once in `src/Card.tsx` (`RelationAsked`).
- **To settle it:** nothing to build. Accepting this moves them to a short "Typography, not shapes" note.

### Proposal 3: Cross-link (taken 2026-12-10)
- **Means:** by the way, and also: a relevant connection between two things in separate lines of the map,
  not part of either line's structure (the user, 2026-12-10).
- **Example:** a geometry term in one line; elsewhere, that the word is German for "round".
- **Unlike an Aside,** which is said in passing beside its own thing, this joins two things already on the map.
- **Not** causes, part of, or needed for: those are a story arrow, a bus, a Y.
- **No arrows:** neither leads to the other (the user, 2026-12-10).
- **Drawing:** ![Cross-link, proposal](shapes/cross-link.svg) a thin dashed curve, no arrowhead, no words. Taken by
  the user, 2026-12-10. The chunk map (`src/ChunkMapView.tsx`) still draws it with a head and words.

### Proposal 4: Category node, with names from the content
- **What it is:** the colored tags (`.sem-cat`): "Why it exists", "What it is", "Its parts", "How it's used
  here" on an explanation; "What it shows", "Where it lands", "Around it" on maps.
- **Proposal:**
  - The tag as drawn is the deck's Category node (p. 3: a colored node with a bottom border; colors
    inherited and overridden), so list it under Category as that node.
  - Separate the node from its names. The shape is the node; the names are content.
  - An explanation's four sections are the product's explanation design (DESIGN.md), and they keep their
    names.
  - The maps' fixed names ("What it shows", "Where it lands", "Around it") are the template rejected on
    2026-12-06. Under this proposal, a map's category names come from its source.
- **Code today:** `.sem-cat` in `src/SemShapes.tsx`, `src/OutlineView.tsx`, `src/ChunkMapView.tsx`,
  `src/PaperMapView.tsx`; the four colors in `src/SemShapes.tsx`.
- **To list it:**
  - Write the node into Category's entry, including the four section colors as the default theme.
  - Changing the maps' names is a separate product change, decided on its own.

### Proposal 5: Correspondence (provisional)
- **Means:** one structure mapped onto another, pair by pair: a retelling and its original, an analogy and its
  source, each part of a system and the test that checks it. Neither leads to the other, and they aren't set
  against each other (that's Versus).
- **Status:** provisional. Three designs were drawn (rungs, a mirror, twin marks); the user, 2026-12-08: "all wrong
  ... A is close just do that for now". So it's drawn as A until a better design comes.
- **Drawing:** ![Correspondence, provisional](shapes/correspondence.svg)
  - Each pair is joined by a dotted rung, a ring at each end: no arrowheads, since neither side leads.
  - The rung joins the pair's nearer sides (side by side) or bottom to top (one above the other).
  - A box that's only in the correspondence sits in its partner's row, just beside it, so rungs stay short.
- **Code today:** the `correspond` letter in `shared/spelling.ts` (`rings`, dotted paths), drawn by
  `src/SpellingView.tsx` (`.sp-rung`, `.sp-ring`).

### Proposal 6: Node adjectives (open: research notes, nothing decided)
- **The need:** the edges say a lot; the nodes say nothing. Every thing is the same box, "as if the language had
  one word" (AXIOMS 12). AXIOMS 9e sets where to look: the spatial adjectives people already use for ideas.
- **The idea:** the letters are nouns and verbs (a thing; leads to; has parts; set against). These would be
  adjectives: qualities of a node, not new kinds of node, so the alphabet stays small.
- **Why they'd read without a legend:** conceptual metaphor. Lakoff and Johnson, *Metaphors We Live By* (1980),
  and Grady's primary metaphors (1997): important is big, understanding is seeing, difficulty is weight. Other
  languages say the same: heavy is important (Chinese 重要, Latin *gravis*, Sanskrit *guru* "heavy", whence
  teacher, against *laghu* "light"); deep is hard or profound (Chinese 深奥 against 浅显, German *tief*, Korean
  깊다); heavy is difficult (German *schwer*); hard and soft are rigorous and loose (hard science, Japanese 固い).
  To be checked against those sources before anything is drawn (references over recall).
- **Candidates,** each with the visual variable that could carry it (Bertin, *Sémiologie graphique*, 1967):

  | Quality | Said of ideas | Could be drawn by |
  |---|---|---|
  | Importance | big, central, heavy, major | size |
  | Difficulty | deep, shallow, heavy, dense | depth: sunk or raised |
  | Complexity | dense, tangled, convoluted, intricate | texture: a finer grain |
  | Accuracy, certainty | solid, sharp, fuzzy, shaky, clear, murky | the edge: crisp or soft |
  | Applicability | broad, narrow, wide-ranging | width, if it can be told from size |
  | Rigor | hard, soft | corners: square or rounded |
  | How well the reader understands it | bright, dim, clear, obscure | ~~value: brighter as it comes clear~~ ruled out (AXIOMS 9f): it changes the label's contrast and reads as loud, not bright |

- **Deforming the box (the user, 2026-12-13, brainstorm: "no bad ideas"):** keep the node a quadrilateral and
  let its sides carry the adjective, so it's still plainly a thing.
  - Convex or concave sides: full or hollow ("a hollow argument"); or inflated, overstated ("puffed up") against
    underdeveloped. Which of those readings wins needs testing.
  - Slump: a sagging top edge, for a claim that doesn't hold up, sags, is propped up; upright for one that
    stands up, is well supported. A support or robustness quality not in the table above.
  - Taut or slack sides: a tight argument against loose reasoning.
  - Lean: tilted for slanted, skewed, biased; level for balanced (orientation, one of Bertin's variables).
- **Some adjectives have one pole (the user, 2026-12-13):** a challenge is "hard", but something easy isn't
  "soft"; it's "not hard". Hard for difficulty is marked and its opposite is plain (soft means loose, as in soft
  science, not easy; "softball" is the odd exception). So difficulty may be drawn only where it's present, the
  way a map marks mountains and leaves flat land plain; and hard can't be one scale for both difficulty and
  rigor. Deep and shallow is two-sided ("a shallow treatment"), so depth may carry difficulty better.
- **Other languages, from recall (to be checked against sources):** difficulty is a two-sided pair of *weight*
  far more often than of hardness: German *schwer*/*leicht*, Russian тяжёлый/лёгкий (лёгкий is both light and
  easy), English heavy going and light reading, French *léger* (slight, thin). Hard and soft mostly mean rigid and
  flexible, firm and lenient, robust and vulnerable: Chinese 硬骨头 (a hard bone: a tough job) against 软柿子 (a soft
  persimmon: an easy mark), 硬实力/软实力 (hard and soft power); Japanese 頭が固い (a hard head: stubborn) against
  頭が柔らかい (a soft head: flexible-minded, praise); French *dur* is hard and difficult, but *mou* is limp, not
  easy. So weight may carry difficulty, both poles drawn; hardness belongs with rigor and rigidity.
- **Difficulty is already drawn, by sedimentation (the user, 2026-12-13):** "we put easier things on the top,
  harder things in the body, which is where sedimentation would put such things." Light settles on top and
  heavy sinks: an explanation starts plain and goes deeper going down, and a card explained further sits below
  what it came from. So depth is vertical position, already spent, and consistent with weight in every language
  above. A node adjective for difficulty would say it twice; the adjectives are free for the other qualities.
- **Up is also harder (the user, 2026-12-13):** "lower and upper level coursework." Schooling builds: foundations,
  basics, groundwork at the bottom; higher math and upper-level courses on top; you build on what you know. That
  runs against sediment, where harder is deeper. Both put harder further from where you start (the ground or the
  surface). And "a high-level view" means the easy overview, the opposite again. Which way the canvas runs is
  settled by what it already does (plain on top, deeper below); the clash is worth knowing when choosing words.
- **Near is related (the user, 2026-12-13):** "proximity is certainly readily comprehensible": call two ideas
  close or far apart and nobody is confused. English has it as idiom too: closely related, distantly related, a
  far cry from, neighboring fields. It needs no mark, only care in placement: something put somewhere just
  because there was room reads as related to what's beside it.
- **Can the models judge them? (tested 2026-12-13):** two qualities, from the user's example (in material on the
  French Revolution, Marx's *Eighteenth Brumaire*: hard, and hardly needed): **effort**, what it takes a general reader
  to understand a term well enough to use it, and **need**, how much understanding the topic depends on it (not
  whether it's on the same subject). 22 pairs across eight subjects, graded by hand. Asked for labels, the main model
  matched on need 18 times and on effort 13, every effort miss one step lighter: it judged getting the gist, the hand
  grades working with it. Asked for scores from 0 to 10, it put the terms in the hand order: rank correlation 0.86 for
  need, 0.87 for effort. Every term graded aside scored need 0 or 1. The user: aside needs no label of its own; it's
  the low end of need, so the score answers it. The fast decision model's yes/no on need ran the wrong way (-0.55: it
  answered how specialist the term is), so need is the main model's call; its effort ran with the hand order (0.78).
- **Difficulty is a line's, not a box's (the user, 2026-12-13):** "line difficulty = arbitrary difficulty - fluency
  in related things": Taiwanese in Han characters is hard, but not for someone fluent in Chinese; "the 4th language is
  easier to learn than the 2nd". What a thing costs depends on where the reader starts, so the cost belongs to the step
  from what they know, and lacking what comes before it compounds along the route. Need stays with the pair (topic,
  term), the same for every reader. Both can be distance, from two places, as a map gives distance to the destination
  and distance from you: need, from the topic; cost, from the reader. Tested the same day: 12 terms, three readers (a
  humanities reader, a Mandarin reader from Taiwan who is a nurse, a software engineer). Scored one reader a call, the
  costs drifted between calls and a reader sometimes cost more than someone who knew nothing. Scored together (from
  nothing, then each reader, in one call), the reader with what carries over came out cheapest in all 9 cases it
  should (Japanese kanji 10 to 6 for the Mandarin reader, recursion 6 to 0 for the engineer, Kant 6 to 3 for the
  humanities reader), and it found carry-over that hadn't been planned (the nurse and the Calvin cycle). Costs to
  compare are judged in one call.
- **Cost has four levels (the user, 2026-12-13, decided):** seconds, minutes, hours, days. "Days == years arguably in
  that you aren't going to get a deep understanding the next hour by clicking around Saseo." It's a dimension
  to encode in the layout: expressed symbolically in how things are generated and placed, not a menu of actions.
- **Abstract, not skeuomorphic (the user, 2026-12-13):** too literal destroys universality and flexibility; the
  slump and the bulges risk it. A heavy box isn't distorted, it's hard to move or lift: perhaps a thicker bottom
  border, more foundation. Maps went the same way, from little pictured hills to hachures and contour lines.
  Note the node's bottom border is already the deck's (constant); thickening it must not read as category level.
- **What's already taken:** position is meaning; stroke weight is level (thick category, thin description);
  dotted is an aside and dashed a cross-link (AXIOMS 9d). So "heavy" can't be a heavier outline, and "fuzzy"
  can't be dashed.
- **Open questions:** how many at once (likely two or three, not seven); which the model judges and which the
  reader sets ("optionally semantic"; understanding is the reader's own and changes as they work); each must
  pass [the test](#what-makes-a-letter) and keep its silhouette when small.

## Never in the alphabet

These were improvised in mockups (`docs/mockups/open-map/`, `docs/mockups/paper-trace/`) and are not shapes:
- a broken line with end caps
- a band that thickens as a story spreads, and a steady band under it
- a time axis with break marks
- a brace gathering things into one
- colored lane edges and chips
- a rows-by-columns grid
- dashed stand-in boxes for a part drawn elsewhere
- arbitrary geometric shapes as kinds of node: circles, diamonds, triangles, the flowchart grab bag (AXIOMS 9e;
  not to be confused with the Circle letter, which rings words)
- nested outlines drawn round things to show containment: onion diagrams (AXIOMS 14c)

Some may point at a real need, such as a timeline (see Path, horizontal) or a comparison across two
sources. If so, they come back through a proposal.

## Proposing a shape

A new letter comes in as a proposal, and must pass [the test](#what-makes-a-letter). It gets listed only when all of these are done:
1. **Meaning**: the one relation it asserts, and why no listed shape already says it.
2. **Use**: real sources that need it (at least two different kinds), and when *not* to use it.
3. **Reference diagram and drawing rules**: anatomy, alignments, weights and spacing, in the deck's style.
4. **Built** in one place, and used by every view that needs it.
5. **Tested**: a row in `docs/FEATURES.md` and a browser test that checks it's drawn where it should be.
6. **Listed** here, with its deck-style entry.

The user decides; nothing is added on the fly.
