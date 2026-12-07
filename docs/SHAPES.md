# Semantic shapes: the catalog

The shapes are an alphabet. A shape asserts one kind of relation, and a reader learns it once and reads it
everywhere. So nothing gets drawn that isn't listed here, and nothing gets listed that hasn't been designed,
given a purpose and tested. If a source seems to need a shape that isn't here, say so and propose it under
[Proposing a shape](#proposing-a-shape). Don't draw it.

The reference is the VizShapes deck, *Reference Implementation and Qualification* (Feb 2013). It isn't
kept in this repository. Page numbers below are that deck's. Where the deck says a
measurement (an alignment, a padding, a bend), the deck wins over the code.

Each entry gives:
- **Means**: the one relation it asserts.
- **Deck**: its page and status there.
- **Code**: where it's drawn.
- **Notes**: where the code departs from the deck, or what's still open.

Rules that hold for every shape (deck p. 2, 10, 17):
- **No words on lines.** Arrows and connectors carry no labels. The single exception is the
  [Label](#label), which is its own shape with its own rules.
- **Weight shows level.** Thick strokes are category level and thin strokes are description level. There are
  only three bus widths.
- **Position is meaning.** A theme may change colors and weights, but never moves anything.
- Which transformations are valid (recoloring, rotating, how heads scale with size) is still open in the
  deck: its p. 2 note says it isn't written down yet. Until it is, draw each shape as its reference diagram.

## Primitives

These are the strokes that compositions are built from. On their own they mean nothing; they're listed so
that every composition is built from the same parts.

| Primitive | Looks like | Used in | Deck | Code |
|---|---|---|---|---|
| Story arrow | a fat block arrow, pointing down (may rotate) | Path, Intro, sections | p. 2, 7 | `StoryArrow` in `src/Grow.tsx`; `storyArrow` in `src/ChunkMapView.tsx` |
| Angular bend | a straight diagonal stroke, three weights | Category (vertical), Description, Procedure | p. 2, 4 | `src/SemShapes.tsx` (the description bend) |
| Bus | a straight line, three widths, vertical or horizontal | Category, Description, Procedure | p. 2, 3 | `src/SemShapes.tsx`; `.grown-facts-col` |
| Leading arrow | a straight line ending in a head | into each child of a bus | p. 2 | `src/SemShapes.tsx` (the heads) |
| Bended arrow | a curved arrow, entering its target travelling right | Path steps, Aside | p. 2, 8 | `BendArrow`, `AsideArrow` in `src/Grow.tsx` |

## Compositions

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

## Drawn in the code but not in the deck

These are in the app today without a deck entry. Each one needs a decision: list it properly here, or take
it out.

- **"vs" between two things**: a contrast. In `src/ChunkMapView.tsx` (a page map's threads), and among the
  relation marks in `shared/canvas.ts` `RELATION_MARK`.
- **Relation marks ⟷ ≠ → ⊂**: `RELATION_MARK` in `shared/canvas.ts`. These are placeholders shown
  between two names while the librarian works out the relation's own name, so they aren't really shapes.
- **A dashed line between threads, with words on it**: `src/ChunkMapView.tsx`. It breaks the no-words rule.
- **Colored category tags** ("Why it exists", "What it is"…): `.sem-cat`. These may be the deck's category
  node, but the fixed set of section names is a template, not a shape.
- **The four section colors**: `src/SemShapes.tsx`. A theme matter, allowed by the deck (p. 3, item 12),
  but not written down anywhere.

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

A new shape comes in as a proposal. It gets listed only when all of these are done:
1. **Meaning**: the one relation it asserts, and why no listed shape already says it.
2. **Use**: real sources that need it (at least two different kinds), and when *not* to use it.
3. **Reference diagram and drawing rules**: anatomy, alignments, weights and spacing, in the deck's style.
4. **Built** in one place, and used by every view that needs it.
5. **Tested**: a row in `docs/FEATURES.md` and a browser test that checks it's drawn where it should be.
6. **Listed** here, with its deck-style entry.

The user decides; nothing is added on the fly.
