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

The reference is the VizShapes deck, *Reference Implementation and Qualification* (Feb 2013). It isn't kept
in this repository. Page numbers below are that deck's. Where the deck gives a measurement (an alignment, a
padding, a bend), the deck wins over the code.

The grammar these letters belong to (syntax, semantics, composition, layout, open issues) is the versioned
specification, [LANGUAGE.md](LANGUAGE.md).

## The letters

| # | Letter | Means | Status |
|---|---|---|---|
| 1 | Node | a thing | built |
| 2 | Story arrow | leads to: then, therefore, causes | deck p. 2, 7; built |
| 3 | Bus | one into many: has these parts | deck p. 2, 3; built |
| 4 | Y | many into one: together make | deck p. 14; built |
| 5 | Fork | one into alternatives: two ways to the same end | deck p. 9; built |
| 6 | Description bend | is, is described as | deck p. 4–5; built |
| 7 | Aside bend | beside it: in passing, an example, a case | deck p. 11; built |
| 8 | Numeral | do in order: one step of a procedure | deck p. 16; built |
| 9 | Circle | about these words exactly | deck p. 12; built |
| 10 | Versus | set against: ⊣⊢, each into its own wall | the user, 2026-12-08; built ([drawing](#proposal-1-versus)) |
| 11 | Axis | when: placed in time | deck p. 10; not built |
| 12 | Return | comes back round to | a hole: placeholder until designed |
| 13 | Correspondence | stands in place of: one structure mapped onto another, pair by pair | provisional, 2026-12-08: dotted rungs with a ring at each end; built ([drawing](#proposal-5-correspondence-provisional)) |
| (14) | Cross-link | connects across separate lines | [on trial](#proposal-3-cross-link): it may just be a Story arrow at a distance |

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

The language can have holes. A needed letter that isn't designed yet is listed as a placeholder (like the
Return) and drawn nowhere until it's designed through [Proposing a letter](#proposing-a-shape).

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

## Proposals

The app draws four things today that have no deck entry. Each is written up below as a proposal, for the user
to accept or reject. Until one is accepted, it stays as it is in the code and isn't used anywhere new.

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

### Proposal 3: Cross-link
- **Means:** the source says these two connect (one causes, is part of, or is needed for the other), and
  they sit in separate lines of the map.
- **Why no listed shape says it:**
  - A Path joins steps within one line.
  - A Y-connector gathers several into a new idea.
  - An Aside hangs off its own source.
  - Nothing reaches across from one line of thought to another.
- **Uses:**
  - **A history essay:** what keeps a myth alive (the Pentagon's agency, real military networks) feeds the
    myth's own line.
  - **A math paper:** an appendix lemma used inside Part I's proof.
  - **The app:** a page map, between threads, wherever the page says so.
- **Not when:**
  - Both are in one line. That's a Path.
  - Several join into one thing. That's a Y-connector.
  - The link is the map's own guess rather than something the source says: then it isn't drawn at all.
- **Drawing:** ![Cross-link, reference diagram](shapes/cross-link.svg)
  - A thin dashed curve in the accent color, from the cause, the part, or what's needed first, into the
    other.
  - It leaves its source's bottom center and enters its target's top center (or bottom, going up), with one
    leading arrow at the target.
  - It carries no words. Why they connect is reached by descent: following the line opens the source's
    own sentence, with the words circled by a source connector.
  - At most a handful per map. Past that, the map is a tangle, and a Category or Y says it better.
- **Code today:** `src/ChunkMapView.tsx` draws it, with the link's reason written on the line (`cm-cross-why`).
  That breaks the no-words rule.
- **To list it:**
  - Drop the words.
  - Make following the line open the sentence.
  - Add a FEATURES row, plus a browser test checking that a cross-thread link draws a dashed curve with no
    text on it.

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

## Never in the alphabet

These were improvised in mockups (`docs/mockups/open-map/`, `docs/mockups/paper-trace/`) and are not shapes:
- a broken line with end caps
- a band that thickens as a story spreads, and a steady band under it
- a time axis with break marks
- a brace gathering things into one
- colored lane edges and chips
- a rows-by-columns grid
- dashed stand-in boxes for a part drawn elsewhere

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
