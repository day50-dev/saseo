# Playgrounds: a picture with knobs

Some ideas only make sense once you can push on them. In the quadratic formula, the parts that
matter are what *a*, *b* and *c* do to the curve, and a slider shows that faster than a paragraph.
A **playground** is a card for that: a picture, a few knobs, and numbers that update as you turn
them.

The first part is built: ask a card to let you play with something ("let me play with a, b and c") and a
playground card is made beside it. See **What's built** at the end. The rest is still a plan, written
against the six cases below. A framework is only
right if it handles all six without special cases, and it should say plainly what it can't do.

## Why a new card, not a better template

Every explanation card has the same frame: why, what, parts, together, here. That works for a
concept. For a formula, it puts the formula last and pads the slots that don't fit. In the
quadratic formula card on ee07cdb5, "the full formula" was listed as a part of itself, and
"together" said nothing.

Google's answers for formulas show two shapes:

- **A playground**, for formulas with knobs: the quadratic formula, Coulomb's law, Ohm's law.
- **Formula, then each symbol, then when it holds**, for the rest: Faraday's law, Gauss's law,
  the Schwarzschild metric, Baker–Campbell–Hausdorff.

Those playgrounds look prepared in advance, one per popular topic. Saseo can't do that, and
shouldn't try. It needs one framework the model fills in for whatever subject comes up, including a
join of two cards nobody prepared for.

Card shapes, then, become a choice the model makes for each subject:

| Shape | For |
|---|---|
| The current frame (why, what, parts, here) | a concept |
| Formula, each symbol, when it holds | a formula without useful knobs |
| **Playground** | anything with knobs and a picture that answers them |
| Free-form | whatever fits none of these |

Existing cards keep their shape. The canvas is a record, and nothing is re-made.

## What a playground is

Three parts. Only the first is code.

### 1. Knobs: data

Each knob has a name, a meaning and a type. Saseo draws the controls the same way every time, so
every playground looks and works alike.

```jsonc
{ "id": "r", "label": "r", "meaning": "how hard the population grows", "type": "range",
  "min": 0, "max": 4, "step": 0.001, "value": 2.8 }
{ "id": "n", "label": "n", "meaning": "the number of dimensions", "type": "whole",
  "min": 1, "max": 24, "value": 2 }
{ "id": "solve", "label": "Solve for", "type": "choice", "options": ["V", "I", "R"], "value": "V" }
```

Units go with the knob (`"unit": "µC"`) and show beside the value. Knobs are data rather than
lines in the script, for two reasons. First, a join can see that two cards turn the same thing (see
**Joining**). Second, the knobs keep working, with the reset button and the address remembering
where you left them, even when a picture fails.

### 2. Views: small drawing scripts, in a locked box

A view is a short script the model writes. It gets the knob values and a canvas, and draws. A
playground has one view or a few stacked ones, and each view can say which knob values it covers:

```jsonc
{ "id": "spheres", "when": "n <= 3", "script": "…" }
{ "id": "density", "script": "…" }   // always shown
```

When no view covers the current knobs, the card says so instead of drawing something false (see
**Honest gaps**).

Each script runs in a **sandboxed frame**, with scripts allowed and nothing else: no same-origin,
no network, no forms, no pop-ups, no storage. It can't see the page, the reader's account or the
canvas, and it can't send anything anywhere. It receives the knob values by message and returns
nothing but pixels. A script that throws or runs too long (say 200 ms per frame) is stopped, and
the view says it couldn't be drawn.

Notebooks already run model-written Python in the reader's browser, so the risk isn't new. The
locked box is what makes it acceptable to run without asking.

A small helper library inside the frame keeps scripts short and consistent: axes with labels, a
function plot, points with labels, arrows, a vector field, a time loop for animation, and the
theme's colors (so dark mode works). The model draws with these. That's the "polish" over a bare
notebook.

### 3. Readouts: numbers that follow the knobs

There are two kinds:

- **Computed**, from a formula in the knobs, with Saseo's own math reader (the one plot cards use).
  No code. Examples: `b^2 - 4*a*c` as "Discriminant", or the force in Coulomb's law with its
  sign as "repulsive" or "attractive".
- **Looked up** in a table of known results, keyed by a knob. Each value carries where it came
  from: found on a page (credited) or from the model's memory (flagged), as table cards already
  work. Example: the densest known packing in *n* dimensions, and whether it's proven.

Readouts can also show their working, as Google's Ohm's law card does:
`V = I × R = 2.00 A × 6.0 Ω = 12.0 V`.

### Around it

Above the playground: the formula, set properly, and one line for each symbol saying what it does,
in plain words. Below it, a line or two on what to try ("push r past 3 and watch it split").
Sources are listed as on every card. Words in it can be opened into cards of their own, as
anywhere else.

## Joining

When two playgrounds are joined, Saseo compares their knobs by meaning (the model judges this,
with the ids as hints). Knobs that mean the same thing become **one knob**, and the joined card
stacks both cards' views on the shared axis. The model writes the joined card's own views when
stacking isn't enough.

The two cards stay as they were. The joined card is new, like every relation card.

## Honest gaps

Some things can't be drawn, and some numbers aren't known. The card says so plainly:

- "Nobody can draw 7 dimensions. Here's what's known: …"
- "No proof yet. This is the best packing found so far."

A card never shows a smooth curve through values nobody has measured, and never fills a gap with
a guess dressed as a fact.

## The six cases

**1. The quadratic formula.** Knobs *a*, *b* and *c* (ranges, starting at 1, −2 and −3). One view:
the parabola, with its roots and lowest point marked, and the axis of symmetry. Computed readouts:
the discriminant, the roots, and "two roots / one root / no real roots". The formula and what each
coefficient does sit above it.

**2. Ohm's law and Coulomb's law.** Ohm: the "Solve for" choice, plus V, I and R. Changing what
you solve for changes which knobs show. That's a view rule plus knob visibility (`"shownWhen"`),
the one addition this case asks for. Readout with working: `V = I × R = …`. Coulomb: knobs q₁, q₂
and distance. Views: the two charges with force arrows sized to the force, and a plot of force
against distance with the current distance marked. Readout: the force, repulsive or attractive.

**3. Faraday's law.** Knobs: the magnet's speed, the number of turns in the coil, and a choice of
pushing in or pulling out. View: a time loop where the magnet moves through the coil, the current
meter swings while it moves and rests when it stops, and the needle reverses on the way out.
Readout: the voltage made. The formula with each symbol (∇ × E, ∂B/∂t) sits above. The picture
shows the idea, not the vector calculus. That's fine, and the card says the picture is a
simplification.

**4. The logistic map, joined with the Lyapunov exponent.** Logistic card: knob *r* (0 to 4) and
the starting *x*. Views: the time series, and the cobweb between the parabola and the diagonal.
Lyapunov card: knob *r* again. View: λ against *r*. Joined: one *r*, with the bifurcation
diagram stacked over λ on the same axis and a line through both at the current *r*. You can see λ
touch zero at each split and go positive where the diagram turns to noise.

**5. Sphere packing in *n* dimensions.** Knob *n* (whole, 1 to 24). Views: "n ≤ 3", drawing the
spheres (coins, then oranges), and "always", density against *n*, jagged, with *n* marked. Readouts:
looked up, not computed. These are the density, the kissing number, and whether the result is
proven (8 and 24, Viazovska and others, 2016–17) or only the best known. Each one is credited.
Past 3, the honest-gap line explains that the spheres can't be drawn.

**6. Something ridiculous: a 4-torus.** Here we see how far it stretches. Knobs: two angles to
rotate the slice, and a position along the fourth axis. View: a 3-D slice of the flat 4-torus,
with something moving through it, wrapping around on every axis. Maybe a path whose ends
re-enter, maybe the classic picture of a doughnut seen as a square with its edges glued. This may
not come out well. The point of trying is to learn where the helper library runs out. When a
case like this fails, the knobs, readouts and words still work, and the view says it couldn't be
drawn.

## What gets built first

1. The knobs, the readouts and the locked box with its helper library, shown on a card. Start with
   the quadratic formula (case 1).
2. The logistic map (case 4, alone). It needs loops, so it proves the scripts are worth having over
   plain plots.
3. The model choosing a playground when a subject has knobs, and the formula-and-symbols shape when
   it doesn't.
4. Joining (case 4, joined).
5. Looked-up readouts and view rules (case 5).

Cases 2, 3 and 6 are the tests along the way.

## What's built (December 1, 2026)

- **The card** (`src/Playground.tsx`): the formula, each symbol, the pictures, the readouts, then the knobs
  (ranges and whole numbers with a slider and a box, choices as buttons, switches in a row), Reset, and
  "Try this". Turning knobs is yours alone: nothing is saved to the canvas.
- **The locked box** (`shared/playbox.ts`): a sandboxed frame (scripts only, no same-origin) whose
  content policy allows no network except two files from Saseo itself: **JSXGraph** (math: curves, points,
  gliders, geometry) and **D3** (graphs, trees, networks). A script can also draw on a plain canvas. These
  replaced a drawing kit of our own: libraries the model has seen many times beat a vocabulary it learns
  from one paragraph. The script gets `kit.board()`, `kit.svg()` or `kit.canvas()`, the page's colors,
  `kit.say` for numbers under the picture, and `kit.set` so a click or drag can turn a knob. It can return
  a function to follow the knobs without being rebuilt.
- **When a script hangs:** the frame reports in every half second, and one that goes quiet for 2.5 seconds is
  removed, with **Try again**. Chrome runs sandboxed frames in a process apart from Saseo's, so Saseo keeps
  working, but the frames on one page share that process: one stuck picture stops the others too. Firefox
  and phone browsers aren't checked yet.
- **Making one** (`server/playground.ts`): a "playground" request in a card's conversation (or a call). The
  reply is checked: bad knobs and readouts Saseo can't read are dropped, and scripts must parse. A script
  that doesn't parse gets one more try, with the error.
- **Tests:** the quadratic formula, the logistic map and Königsberg, written by hand in
  `test/helpers/playgrounds.ts`, run in a real browser (F-PLAY), along with a script that never ends and
  one that tries the network.

Not yet: the model choosing a playground on its own, joining two playgrounds, looked-up readouts, and the
other card shapes.
