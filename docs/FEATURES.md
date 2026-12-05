# Features, and the tests that check them

Each feature has an ID. The tests carry the same ID in their `describe` names, so `grep -rn "F-CALL" test/` finds them.

## How the tests work

| Suite | Command | What it runs against | Time |
|---|---|---|---|
| Unit | `npm run test:unit` | Modules imported directly, with a fake model where they ask one | under a second |
| API | `npm run test:api` | The real server (`server/index.ts`) on a free port, with a throwaway data folder and a fake model | about a minute |
| Browser | `npm run test:browser` | The built client in headless Chrome, served by the real server, with a fake model | about 30 s |
| Live | `npm run test:live` | The real server and **the real model** in `data/config.json` | a few minutes; costs model calls |

`npm test` runs the unit, API and browser suites, building the client before the browser suite. None of them leave the machine. Web search is off, and the fake model answers by matching each request's system prompt.

**The fake model** (`test/helpers/fakeLlm.ts`) is an OpenAI-compatible endpoint and also stands in for the speech servers. A test tells it, for example, "when the system prompt says *You plot mathematics*, answer with this plot". It records every request, so a test can check what was asked as well as what came back.

**What the fake checks, and what the live suite checks.** Tests with the fake check what Librarian does with an answer: what it keeps, what it rejects, where the card goes, and what reaches the page. The live suite checks whether a real model's answers are good: does it ask before removing when two cards fit, and does "plot y = x³" become a plot? Run it after changing a prompt.

**Starting state** comes from `test/helpers/seed.ts`, which writes the same files the server keeps: an index of canvases, and one append-only log each.

**Browser tests** use the system Chrome at `/usr/bin/google-chrome`; set `CHROME` to use another. Headless Chrome has no speech service, so the test plays the reader's speech recogniser.

---

## F-START: bringing what's confusing you

| ID | Feature | Checked by |
|---|---|---|
| F-START | A link is told apart from a typed question. YouTube links are recognised in every form (watch, youtu.be, shorts, embed, live), as are arXiv and `.pdf` links. | `unit/text` |
| F-START-1 | A screenshot is stored once by its content hash and served back. Only image types are accepted, and paths can't escape the folder. Boxing part of it makes a region and a card, and the boxed crop goes to the model as an image. A table in what the box reads (a LaTeX `tabular`, which KaTeX can't draw, or a Markdown pipe table) is shown as a table, with its rules and bold numbers. | `unit/store` F-DESK-4, `api/canvas` F-START-1, `unit/tex` |
| F-VIDEO | Moments in a lecture: clock times, and what was said around a moment (with what came after marked). | `unit/text` |
| F-PDF | arXiv abs and pdf links, and links to `.pdf` files, are recognised; arXiv ids are read in both styles. Pages are named after the PDF's title; a file with no title of its own is named after its arXiv title, never after the next line of its details. | `unit/text` |
| F-PDF-READ | A PDF added to the canvas gets its reading beside it, as a linked page does: the whole text (an arXiv paper from arXiv's HTML version, with its real headings and formulas; any other PDF with pdftotext), without the references, each paragraph knowing its page; then its shape and its sections. Its passages are embedded in the background (Settings file: `embed`, an Ollama-style endpoint), and its conversation is given the outline and the passages that bear on what's asked, found by keywords and meaning together, each marked with its pages, so answers say "p. 7". Asking it for cards on its concepts opens one on each (3 to 6), hung from the reading, none stopping to ask a question first. A PDF and its reading are one undo step. A PDF added before readings existed gets one when the server starts, beside it on free space. | `unit/pdfread`, `api/pdfread` |
| F-ARXIV | arXiv search is part of **+ Add**, not a button of its own. Under the box, "Search arXiv for papers" opens the search, already searching for whatever words you typed. A pasted arXiv link is just added, like any PDF. | `browser/app` |
| F-ADD-FOUND | Each page the librarian found (a card's "Found by the librarian" list, and a reading card's links) shows its site and a **+ Add** button. It puts that page on the canvas beside the card, read and drawn as shapes like any linked page, then shows "Added ✓". The search service that found it isn't shown. | `browser/app` |
| F-PAPERS | A papers card keeps only papers genuinely about what was asked for. The decision model calls each one yes or no when it's set up; otherwise the language model picks them. arXiv's fallback matches any single word, which for topics it barely covers (history, law) brings back things like blockchain papers for "federal". When none are on the topic, the card says arXiv had none and shows scholarly reading from the web instead. If that finds nothing either, it says so and doesn't retry by itself. | `unit/papers` |
| F-SET | **Card sets.** A collection to look through, drawn as a grid of tiles three across (3×3 at most; two across for four or fewer). Ask a card or a call for "the top talents", "the key albums", "list some so I can look". The model names up to 9 entries and says why each belongs. Each is then checked against its Wikipedia article: the picture (its lead image, or else its first real figure), description, opening paragraph (on hover) and link come from there, and a disambiguation page is passed over for a search hit, and an article only vouches for an entry when its title is that thing (a near miss, like "Quantum field theory" for "charged particle in a magnetic field", leaves the entry not checked). An entry with no article stays, marked "Not checked"; the same article twice is shown once. **Explain** on a tile opens an explanation card on it. Videos are one kind of set: the same grid. **▶ Play on the canvas** puts a video beside the set as a video of its own, playing, so it can be stopped where it loses you and asked about, like any other (if it's already on the canvas, it goes there instead). | `api/sets`, `browser/app` |
| F-VIDEOS | **Finding videos.** Searched in the field's own words when depth is wanted (up to three searches). Each video found is judged on its own against what was asked, from what it really is: its channel, length, description and stretches of its captions, not its title alone. Those that don't fit are left out; when none fit, or none could be checked, the card says so rather than showing them anyway. A complaint on the card ("these aren't about X") redoes it with what was wanted. | `unit/videos` |
| F-SURVEY | **A question answered by several approaches opens as a row.** For a typed question, the model decides from the question and what the sources say whether its answer is several approaches side by side (methods, lines of evidence, schools: how past CO2 is known from ice cores, leaf stomata, boron isotopes). If so, the answer card only frames the question, and each approach gets a card of its own in a row to its right, on a category bus out of the framing card with a drop and arrow into each; once they are written, a card under them for what they add up to, joined by a Y-connector. A question with one answer gets one card, as before; cards opened on words of the question are never split. A row, and the card under it, go only where their whole width is free, never on top of what is there. Asking a card for "a card on each" opens them the same way, in a row on a bus, taking them from the conversation when that is where they were named. | `api/survey`, `browser/app` |
| F-START-SHAPE | **What you type to start can be more than one card.** The model first picks the structure the query asks for, from a short list, then splits the query into it. "Compare Riemann zeta and GRH" opens a card on each, side by side, and once both are written, a card under them on how they differ, hung from both. "How does entropy relate to information" opens the same three cards, the third on how they connect. "Noether, Artin and Hilbert" opens a card on each, in a row. "Explain the logistic map with a playground" explains the logistic map, and makes the playground beside it. The parts are named in full ("GRH" becomes "Generalized Riemann Hypothesis"). Anything else, or a split that doesn't fit, is one card, as before. | `api/startshape` |
| F-CANVAS-LINK | **Another of your canvases, put on this one.** Add, Another canvas, lists the canvases you can open; the one picked becomes a card that stands for it: what it's about (its threads' subjects first, its open goals), shown as it is now, and a way to open it. The librarian reads what it holds, so it can be related to the cards around it or talked about on a call. | `api/canvaslink`, `browser/app` |
| F-FAR | **Zoomed far out, a hover box says what a press does.** Below 40% a card's words are too small to read, so hovering a card shows a light grey box with the card's title in a size that reads at that zoom, then **Move** on the top two thirds (drag to move it with what hangs off it; a click picks it, to delete or move with others) and **Select text** on the bottom third (the box steps aside until the pointer leaves, and all the card's words are selected at once, since they're too small there to drag across; a drag then changes what's selected). The connecting circles and the width grip sit above it. A Shift-drag box can start on a card there too, and dragging any one of the things picked moves them all. Not on touch screens, where a finger pans. | `browser/app` |
| F-TINT | **Color a card your own way.** A dot in the card's head opens eight colors, one per hue, and a "no color" choice. The card takes a light wash of the color and a band along its top; it's kept, undoable, and means nothing to Saseo: it's only for the reader's own sorting. | `browser/app` |
| F-TIMELINE | **The timeline.** Timeline in the toolbar opens everything that happened on the canvas as a list, oldest at the top, under day headings: added, removed, put back, moved, changed, asked, goals, with the time and (when others share it) who. A card's writing and a run of drags fold into the step that began them. Pointing at a step outlines what it touched on the canvas and fades everything that came after it, so going down the list replays the canvas without reading times; the arrow keys step through. Clicking a step shows the whole canvas as it was then, removed things included (a removal is shown just before it), read-only, with **Back to now** and **Put it back like this**. Putting it back shows what was removed since, hides what was added since and moves things back, as a new step, so undo returns to now; nothing written is unwritten. Steps about something removed since say so. No times are put on the cards. | `unit/timeline`, `api/timeline`, `browser/app` |
| F-GO | **saseo.app/go**, where the trailer's QR code leads: a fresh canvas opened for a phone, with three big ways in: Hop on a call, Add something (the start box, focused) and Open camera. Picking one takes them away. | `browser/app` |
| F-MINIMAP | **The minimap.** The whole canvas, small, bottom right: cards, images and notes, the selected one darker, and the part on screen outlined. Clicking or dragging on it puts that spot in the middle of the screen; nothing on the canvas moves. Hidden on narrow screens. | `browser/app` |
| F-CAMERA | **The live camera on the canvas.** Camera in the toolbar (or in a call) puts your camera on the canvas, built like a YouTube video there, so it's one thing to learn: the picture, and the same **⏸ Stop here and ask** bar under it. That snaps the frame into a photo to its right (below earlier ones), selected, to box what you want explained, as with any photo. **⟲ Flip** switches cameras (back first, the one facing your paper; the front one shows as in a mirror). It resizes from its right edge, keeping its shape. Whoever opens the canvas sees their own camera in it; opening a canvas never turns a camera on by itself (it waits for **Turn on the camera**). **Turn off** stops it; the × in its title line, above the picture, closes it (Ctrl+Z brings it back). | `browser/app` |
| F-LIVE | **One canvas, open in two places.** Every open copy of a canvas (your phone and your desktop, or a shared canvas's other readers) hears what changes on it as it happens, over server-sent events, and shows it at once: no reloading, no waiting for a poll. A camera on the canvas, while another copy is open, shares a still about once a second (kept in memory only, the newest per camera); the other copies show it in the camera's frame, "From your other device, a picture a second", with a link to use their own camera instead. **Stop here and ask** there snaps that still. A call on a device with no camera of its own looks at the newest still from another (so: hold your phone over the paper, ask on the desktop). | `api/live`, `browser/app` |

**Not covered automatically:** reading a linked page and restructuring it section by section; fetching a video, its captions and frames (needs yt-dlp and YouTube); slicing a PDF into pages (needs poppler); searching arXiv.

## F-SHAPES and F-DESCEND: explanations as diagrams, going one level down

| ID | Feature | Checked by |
|---|---|---|
| F-SHAPES | An explanation draws as a diagram of pieces (why, what, details, how it's used), each with a **+**. | `browser/app` |
| F-COURSES | A concept is one key however it's written ("The Biot–Savart law", "biot-savart LAW"), so the course map gathers its sightings together. | `unit/text` |
| F-DESCEND | Selected words become a new card hanging from the card they're in, carrying the sentence around them. An empty selection or an unknown card is refused. | `api/canvas` |
| F-LOOK | What a piece points at on its image ("the diagram", the slide's title) is shown under the piece about as big as it is on the canvas (1.5×), never at the image's full resolution, and never wider than half a card: a 1920-pixel video frame shown 640 wide doesn't turn a slide title into a banner. The librarian is told never to point at a page's title or headings, which only name the topic. Crops have their colour pulled down to a fifth (their contrast kept, so they stay legible) so they never outshout the words, and come back in full colour on hover. | `browser/app` |
| F-BOX-ASK | A box drawn on a photo, page or frame offers **Explain this**, **Look at my work** and **Ask…**. Ask… opens a box for your own question about what's in it ("which of these are open on Sundays?"); Enter sends it. The librarian reads the box and answers your question, saying when it goes beyond what the box shows. The card shows what the box reads, with your question and the answer as its conversation's first messages, so you follow up as on any card. | `api/work`, `browser/app` |
| F-PAGE-TEX | A page's own LaTeX commands (`\newcommand`, `\DeclareMathOperator`, as books written for MathJax define them) are expanded in its math as it's read, with their arguments and nested, and the definitions are dropped. Bare display environments (`\begin{equation*}`…) go between `\[ \]`. LibreTexts' `\PageIndex{…}` becomes its number. | `unit/text` |
| F-ARCHIVE | A page that can't be reached (the site errs, refuses, times out, or the page is gone) is read from its latest copy in the Internet Archive, and its source says it's an archived copy and from when. Its address stays the original's. | `unit/text` |
| F-WIKI-LINK | Words picked from a Wikipedia article that are a link there (by the words, or by the linked article's title; dashes, case and plurals aside) lead to the linked article first: it heads the card's sources, with its opening lines, and can be put on the canvas with **+ Add** like any found page. | `unit/text` |
| F-DESCEND-ROLE | Selecting a particular person, place, group, event or work frames the card as its role in what the page is about ("Slobodan Milošević's role in the breakup of Yugoslavia"), so the card's questions (why it exists, what it is, how it unfolds) make sense of it. The selection itself is still shown. | `api/canvas` |

**Not covered automatically:** the quality of explanations; the register check (strict term, idiom, casual or notation); the System One climb check and its rewrite; which spot on the page a piece points at; course sightings on cards. They need real model judgment, and none of them has a live test yet.

## F-GROW: grow the diagram from any piece

| ID | Feature | Checked by |
|---|---|---|
| F-GROW | A picked shape grows from a piece, and the model is told what that piece says. Steps, parts with what they add up to, and a fork that must have two branches. What grows has its own pieces, which grow in turn, with the chain of pieces sent along. Taking a shape away takes what grew from it, and Undo restores it. A vague "more" gives more of the same kind; other words let the model pick the shape. Asking a piece for a *thing* ("can you plot the stretch?") makes that thing on its own card, hung from the piece's words. | `api/grow-goals` |

## F-ASK: ask about anything, right where it is

| ID | Feature | Checked by |
|---|---|---|
| F-ASK | A question on a card is answered there, with the card's explanation sent to the model. An empty message is refused, and so is a second one while the first is still being answered. A model failure is said on the card. In the page, Enter sends and the answer appears on the card. | `api/conversation`, `browser/app` |
| (live) | A message is routed to the right kind of answer: a plot, a graph, a map, a table, or words. | `live/judgment` |

## F-FIG: figures (tables, plots, graphs)

| ID | Feature | Checked by |
|---|---|---|
| F-FIG | Asking a card for a figure makes it on its own card beside the card, linked from the conversation. Asking the figure card for a change redoes it in place, with the previous figure sent to the model. The earlier one can be brought back, and swapped again. A question about what the card holds is answered in words, not redone. A figure that can't be made says why on its card. | `api/conversation` |
| F-FIG-1 | **Tables:** cells are read as numbers where they hold one; years stay years. A table is charted as a line over numbers and as bars over names. Rows are trimmed to the columns. A table not read off any page is flagged as from the model's memory. In the page, rows and sources are listed, **Chart it** charts it, and **Copy as CSV** copies it. | `unit/figureMath`, `unit/figures`, `browser/app` |
| F-FIG-2 | **Plots:** the model's math is parsed, never run, including implicit multiplication, `sin^2(x)`, `x!`, a curve in t, and θ. Anything else is refused, including names on `Object.prototype`. Ticks fall on round numbers, and curves break at asymptotes. Series that can't be read are dropped, backwards ranges are ignored, and marks need numbers. In the page, curves draw, marks are labelled, and values show under the cursor. | `unit/expr`, `unit/figureMath`, `unit/figures`, `browser/app` |
| F-FIG-3 | **Graphs:** a hierarchy is drawn in layers, parents above children. A cycle or an undirected graph uses springs instead, laid out the same way every time, inside the box, with nodes kept apart. The model's own drawing is used only when every node has a place. Duplicate nodes and edges to nowhere are dropped. In the page, nodes can be dragged and **Reset layout** puts them back. | `unit/figureMath`, `unit/figures`, `browser/app` |

## F-MAP: maps

| ID | Feature | Checked by |
|---|---|---|
| F-MAP | Places come from the geocoder, which is told who is asking. A hit more than 600 km from the model's guess, or no hit at all, falls back to the guess, flagged as approximate. Places with neither go under "Couldn't find", as do areas with no outline. A route keeps its order. In the page, places are listed in order, the roughly placed one says so, and clicking a place goes to it. | `unit/figures` (geocoder stubbed), `browser/app` |

## F-CALL: calling the librarian

| ID | Feature | Checked by |
|---|---|---|
| F-CALL | Noise gets no answer and costs nothing. A number on its own ("two", "the second one") picks a numbered thing. | `unit/text`, `api/conversation` |
| F-CALL-1 | The glance is small: what they point at (a piece, a selection with its sentence, a part of a figure in the figure's own terms, or nothing), the last eight turns, what they said, and the reader's notes. The rest of the canvas is left out. | `unit/call` |
| F-CALL-2 | "This" and "that" mean what the pointer was on as each word was said, so "compare this … with that" names two things in order. | `unit/call` |
| F-CALL-3 | Look-ups happen only when the model asks for them, at most two rounds: `cards` (with which are on screen and which is pointed at), `card` (its pieces by key), `recent`, and `goals`. | `unit/call` |
| F-CALL-4 | What it does on the canvas: grow the piece pointed at (an unknown shape becomes an aside); open a card on the selection or a phrase; find something beside what's pointed at, about that piece (or beside the newest card); remove only cards that exist (a made-up id is admitted to aloud). At most three actions per turn. Plain words are spoken; junk is not. Over HTTP: removing hides cards and showing undoes it, finding puts a card beside the pointed card, and a failed turn is said briefly. | `unit/call`, `api/conversation` |
| F-CALL-SHOW | Asked where something is ("where did I put the bit about…"), it goes there: the canvas glides to that card, note or picture and it blinks, and the librarian says where it is. Found by id or by what it's called; one that isn't on the canvas is admitted to aloud. | `unit/call` |
| F-CALL-5 | When more than one thing fits, it numbers them on screen and asks, removing nothing. Only cards that exist are numbered, at most five. Marks still showing are in the next glance. A pick is given as the answer to its question, and the picked card is labelled. In the page, numbered badges and call-bar chips appear, clicking one removes that card, and the numbers go. | `unit/call`, `browser/app` |
| F-CALL-6 | A card opened from a call goes to the right of its card, below anything already there. | `unit/call` |
| F-CALL-7 | **Typing into a call.** The call has a small box for a link or a passage. Enter shows it in the call as `[text 1: …]`, marked "the librarian will see this the next time you speak". Nothing is sent until you talk; then every typed text goes with your words, numbered, with the new ones flagged. You can refer to one as "the link", "what I sent" or "text 2". Asking to "open it as a new card" puts it on the canvas as **+ Add** would: a page is read, a YouTube link plays, a PDF becomes its pages, and words are explained. It goes beside what you're pointing at (otherwise to the right of everything), and the canvas moves to show it. | `api/notes`, `browser/app` |
| F-CALL-8 | **What you say, as you say it, and a pause you set.** Your words show in the call as you speak, wrapping and growing, with the part still being recognized in grey. Nothing is sent until you've paused for the chosen time. A bar beside Mute shrinks to nothing over that pause; talking again stops it, and what you add joins the same turn. Use − and + to change the pause, from 0.5 to 10 seconds (it's remembered); a longer one leaves room to think mid-question. Clicking the bar while it runs sends at once. Without the browser's own recognizer, the pause is how long a silence ends what you said. | `browser/app` (browser recognizer only) |
| F-CALL-9 | **Connecting two things from a call.** "Connect these two cards" (or link, relate, compare) makes the same relation card as dragging the circle on one card's right edge to another card. It hangs from both with a Y connector, explains how they're related, goes below and between them, and comes into view. The librarian uses the ids it was given, or else what you pointed at as you said "this" and "that". | `api/notes` |
| F-CALL-10 | **When the librarian names a card loosely.** If it writes "papers" or a title instead of a card's id (in removing, numbering, connecting or looking up), that means the one card of that kind or with that title; when more than one fits, nothing is done. When an action fails, it says which and why ("I couldn't tell which card to take off (papers)") rather than just "something didn't work", and the server log records it. | `unit/call`, `unit/papers` |
| F-CALL-11 | **The camera on a call.** Camera in the call bar puts the live camera on the canvas (F-CAMERA), or brings the one there into view. While you talk, the newest frame from it is kept (once a second), so it shows where your pen or finger was as you spoke, and it goes with your words. The librarian is told the camera is on and looks at the frame only when your words are about what's in front of it ("is this right?", "this part I circled", "tell me more about this step") and nothing on the canvas is pointed at; it says briefly what it sees. When it looked, the frame shows beside its answer in the call. There is no video model: it is one still image, sent only when needed. | `unit/call`, `browser/app` |
| F-CALL-12 | **Talking about a video on the canvas.** The call knows the videos on the canvas (which is on screen or pointed at, how far in, playing or not) and can read what one says, line by line with times (YouTube's captions, else what was heard of our copy). So "does this go over X?" or "what were the main findings?" is answered from the whole video. "Where do they talk about X?" finds every place, says how many, and plays one: the video waits at that moment while the librarian says what it is, then plays (brought into view if it's off screen). "Not that one, the next" plays another of the places found; it can also go back, skip ahead or play from a time. While a video plays, what the microphone hears of it (its words around where it's at) is taken out of what you said, as the librarian's own voice is; if the video still gets through, it gets no answer. | `unit/call`, `unit/echo`, `browser/app` |
| (live) | A real model answers a pointed question directly with no look-ups. It numbers and asks for "get rid of the graph" with two graphs, and for "take the chart off" with a plot and a table. A pick removes the one picked. | `live/judgment` |

**Not covered automatically:** a real microphone and speech recognition; talking over the librarian; mute.

## F-SPEECH: the server's voice and ears

| ID | Feature | Checked by |
|---|---|---|
| F-SPEECH | `/api/me` says whether the server has a voice and ears. Words become speech (wav). Speech becomes words, primed with the canvas's subjects. What a recogniser invents from room noise ("Thank you.", "[Music]") is dropped. | `api/conversation` |

## F-RELATE: how two things are related

| ID | Feature | Checked by |
|---|---|---|
| F-RELATE | Each card and image has one circle, on its right edge; dragging it to another card or image asks how the two are related. A relation card between two cards (or images) depends on both: removing either one removes it. A card can't be related to itself. | `api/canvas` |

## F-DESK: the desk stays put

| ID | Feature | Checked by |
|---|---|---|
| F-DESK-1 | Canvases can be named, renamed, trashed and restored, duplicated with everything on them, and deleted for good, each at a stable `/c/<id>`. An untitled canvas is named after what it was started with, once; a name someone chose is never replaced. An unknown canvas is "not found" on every route. Reader notes keep the last twelve. | `unit/store`, `api/canvas` |
| F-DESK-2 | Nothing is lost. Every change is a numbered line in the log, and replaying the log after a restart gives the same state. Removing hides and showing brings it back; collapse and restack work too. Work in progress is shown but never written. Concurrent edits don't overwrite each other. A card left mid-flight by a restart is marked failed, and an interrupted chat says so. In the page, × removes a card, Ctrl+Z brings it back, and Ctrl+Shift+Z removes it again. | `unit/store`, `api/canvas`, `browser/app` |
| F-DESK-3 | Nothing moves unless you move it. What goes with what: an image takes its boxes, a box its cards, a card the cards below it, and a relation goes with either side. Removing the only card on a box removes the box too. An explanation can sit on any side of what it explains, but not on it. Moves are checked and rounded, and only cards change width, within limits. | `unit/store`, `api/canvas` |
| F-PHONE | A canvas opens at phone width without the page scrolling sideways. The toolbar is one row that scrolls sideways, with Photo, Camera and the rest of what you add right after the logo, before the canvas's name, so they're in reach at once. | `browser/app` |

**Not covered automatically:** Untangle; pinch-to-zoom and panning; the pointer at the screen's edge for work out of view.

## F-GOALS: goals are the lens

A goal is why the reader is reading, in their words, and it frames everything written for them. It is never finished or checked off, and it isn't a filing system.

| ID | Feature | Checked by |
|---|---|---|
| F-GOAL-PICK | The reader picks the goal to look through. A goal they write is picked as they write it; clicking another picks it; clicking the picked one picks none. The toolbar names the picked goal. Picking is a step of its own, undone like any other. | `api/lens` |
| F-GOAL-LENS | Everything written is written through the picked goal and the goals above it: explanations, descents, the +, searches and the call. With none picked, the goals the reader wrote that the card serves are used. If the reader has set no goal at all, the librarian's guess at the goal the card serves stands in, and the model is told it's a guess. A goal the reader set always takes precedence over a guess. A goal they cleared is no lens. | `unit/goals`, `api/lens` |
| F-GOALS | Goals form a tree: a narrower goal can go under one (read together with it). Rewording keeps what it was. A goal never goes under itself or one of its own. Each new card is noted under a goal (where none fits, the librarian guesses one), which is what lights up when a goal is hovered. Undo puts a goal back exactly as it was. | `api/grow-goals` |

## F-RETRY: failed work tries again by itself

| ID | Feature | Checked by |
|---|---|---|
| F-RETRY | A card that fails tries again by itself, waiting longer each time (2, 4, 8, 16, then 32 seconds), up to 5 tries. The card counts down to the next try ("Trying again in 6 s, try 2 of 5"). After the last, it says so and waits for **↻ Retry**, which tries at once and gives back all 5 tries. A card a server restart interrupted starts over by itself within a second, and a card waiting for your answer to its question just keeps waiting. Tries that were due when the server stopped are picked up again when it starts. A box on a slide is retried by the page, which draws its crop. A failure trying again can't fix (a linked page too large to read, a PDF, a link that can't be opened here) says so once and doesn't retry by itself. | `api/retry` |

## F-NOTES: notes, from you or the librarian

| ID | Feature | Checked by |
|---|---|---|
| F-NOTES-1 | **Leaving a note.** Press N, or use ✎ Note in the toolbar. With a card or image selected, the note is about it: it lands beside it, below any earlier notes there, joined to it by a dotted line. With nothing selected, it's a loose note in the middle of the screen. Ctrl+Enter or clicking away saves it, and Escape drops an empty one. Undo takes a note away. | `api/notes`, `browser/app` |
| F-NOTES-2 | **What a note keeps.** Its words as written (line breaks kept), who left it (you or the librarian), when, and where from: the canvas, a call, or a card's conversation. It also keeps what had just been said, and what it's about: a card, a piece of one, and the words there. A note on a box goes on the image. | `api/notes` |
| F-NOTES-3 | **History.** A note can just sit there, or you can look into it. History shows how it came to be, then its earlier wordings, each with who wrote it and when. "Before it" is what happened on the canvas up to the moment it was left. "Since" is what has happened to the note, and to what it's about, after that. Double-click or Edit rewords it, and the earlier wording is kept. | `api/notes`, `browser/app` |
| F-NOTES-4 | **Notes the librarian leaves.** On a call it can leave a note: when you ask it to note or remember something, or when something is worth keeping for later. The note goes beside what you're pointing at, or is loose if you're pointing at nothing. Asking a card's conversation to note something, or growing a piece with "note this", leaves a note beside the card instead of an answer. | `api/notes` |
| F-NOTES-6 | **The librarian reads notes on a call.** Pointing at a note, or selecting words in one, tells it what the note says. Its look-ups list notes with the cards and read one by id, so "what did I write about the book?" works too. It's told never to claim to see what it wasn't shown. | `api/notes`, `browser/app` |
| F-NOTES-5 | **A note goes with what it's about.** Dragging the thing moves its notes too; removing it removes them, and bringing it back brings them back. A note can also be moved on its own. | `api/notes` |

**Not covered automatically:** whether a real model chooses to leave a note when it should (and only then); growing a piece with "note this" (it goes through the same decision as a card's conversation, but no test drives it).

## F-SETTINGS and F-HOST: your models; hosting it for others

| ID | Feature | Checked by |
|---|---|---|
| F-SETTINGS | Keys never reach the browser; it only sees whether a key is set, and a hint of it. Models are listed from the endpoint, and the endpoint can be tested. Changing a setting keeps the key unless a new one is given. The model client strips `<think>` sections, streams (or falls back when the server doesn't), suggests `/v1` on a 404, pulls JSON out of prose and code fences, asks once more when the JSON is malformed (saying why), and doubles LaTeX backslashes the model forgot to. | `api/canvas`, `unit/llm`, `unit/text` |
| F-PROTOCOL | The inference and diagram models each speak OpenAI's protocol (chat completions) or Anthropic's (the Messages API, through the official SDK). With Anthropic's, the system prompt goes on its own, images go as image blocks, only the key from Settings is sent (never one from the server's environment), replies stream, and models are listed. | `unit/llm` |
| F-OWN-MODEL | Someone signed in can set their own model on their Profile (OpenAI's or Anthropic's protocol, base URL, a free-form model name, and an optional key); the endpoint's own model list can be fetched to pick from, before a model is named. The work they ask for uses it in place of the system's, and the diagram model follows it; the system's isn't asked. The admin's settings still show and test the system's. The key never comes back to the browser, only its last four characters; saving without a key keeps the one saved. The base URL may be http or https on any port, but must be public (not localhost, private, link-local or cloud metadata addresses, nor carry a username), checked on saving and every ten minutes after; model requests refuse redirects. Anonymous visitors can't set one. Going back to the default, or deleting the account, forgets the key. | `unit/ownmodel`, `api/ownmodel`, `browser/app` |
| F-TTS | Speech on a call comes from the endpoint under Speech in Settings: `POST /audio/speech` with its model, voice and key, and it can be tested. `LIBRARIAN_TTS_URL` and `LIBRARIAN_VOICE` are its defaults. | `unit/llm` |
| F-ADMIN | The models, searchers and keys take the administrator password, whether or not accounts are on: `ADMIN_PASSWORD`, or one made on first start and kept in `data/admin-password` (readable only by its owner). Without it the config, model list, tests and search are refused. A wrong guess waits a second, one at a time. Unlocking sets a signed cookie for 30 days. Changing the password (not when `ADMIN_PASSWORD` sets it) locks out browsers that had the old one. | `api/canvas`, `api/accounts` |
| F-HOST | With accounts on: nobody signed in is asked to sign in. A visitor can use it straight away and keeps what they made when they sign up. Each person sees only their own canvases, on every route. Only admins (with the administrator password) see or change the models and searchers. Sign-ups can be limited to a list. Signing in again finds the same canvases. | `api/accounts` |
| F-DIAGRAM | Diagrams a model drew are cleaned before they're kept. Scripts, event handlers, outside links, embedded HTML and `url()` styles are removed. A diagram still being written draws what's finished. Its title and caption come from the drawing itself. A drawing is shown with its frame widened to hold everything it draws, so a label past the edge isn't cut off. | `unit/text`, `browser/app` |
| F-MATH | Math that real LaTeX reads but KaTeX doesn't is mended before it's shown raw: an accent on a macro, as Wikipedia writes it (`\dot\boldsymbol{q}`), is braced (`\dot{\boldsymbol{q}}`). A closing `\)` or `\]` left in plain text with nothing to close (models move delimiters when restructuring) is dropped. | `unit/tex` |

**Not covered automatically:** GitHub and Google sign-in; finding videos, reading, papers and notebooks (they need web search); running a notebook in the browser (Pyodide).

## F-GDOC: a shared Google Doc, followed and written to

How to set up Saseo's Google account: [GOOGLE-DOCS.md](GOOGLE-DOCS.md).

| ID | What it does | Tests |
|---|---|---|
| F-GDOC | **Reading.** A Google Doc link in **+ Add** becomes a card read through Saseo's own Google account: the doc's text with its headings and lists, drawn in shapes like a linked page, under a bar saying when it was last edited and by whom, with a link to open it. Its recent saved versions give who changed what before it was followed. Without Saseo's account the card says Google Docs isn't set up; a doc Saseo can't open says which address to share it with, or to share it by link. | `unit/gdocs`, `api/gdocs`, `browser/gdocs` |
| F-GDOC-2 | **Following.** While the canvas is open (and the tab in view), the card asks every minute whether the doc changed, at most every 30 seconds per doc on the server. A change is taken in: the new text, and who added and took out which paragraphs (a moved paragraph isn't a change). The shapes stay as drawn, marked "The doc has changed since these shapes were drawn", with **Redraw them**. **What changed** lists the changes, newest first. The card's conversation is told who changed what. | `api/gdocs`, `browser/gdocs` |
| F-GDOC-3 | **Writing, with your OK.** **Write to the doc** (only when Saseo may edit it): say what to add; Saseo drafts the words, in the doc's own style and using the canvas, and where they go (the end of a section, or of the doc). You see and can edit them; nothing is written until **Add to the doc**. Lines starting "## " become headings and "- " list items. It is merged with others' typing, then recorded as Saseo's change, for you. A doc Saseo may only read refuses, saying whose access to give. | `api/gdocs`, `browser/gdocs` |

## F-ZOTERO: your Zotero library

| ID | What | Tests |
| --- | --- | --- |
| F-ZOTERO | **Linking.** The Zotero page links a reader's own library: with Zotero's sign-in where the server is registered as a Zotero app (Saseo's key is deleted at Zotero on Disconnect), or always with a key they make at zotero.org and paste in. Zotero is asked whose a pasted key is and what it may do: one that can't read the library is turned away with what to check; a read-only one reads it, and Saseo doesn't offer to add to it; Disconnect leaves a pasted key at Zotero, as the reader's own. See docs/ZOTERO.md. | `api/zotero`, `browser/zotero` |
| F-ZOTERO-2 | **Using it.** The page lists the library (papers, books and pages; most recently changed first; searchable) and opens any of it on a new canvas. **Ⓩ** beside what the librarian finds adds it to a "Saseo" collection (an arXiv paper as a preprint), never twice. | `api/zotero` |

## F-SHARE: sharing a canvas, and coming back to what others changed

| ID | What | Tests |
| --- | --- | --- |
| F-SHARE | The owner makes a link from Share (the token, then the canvas's name as words, so the link says what it opens; the words are ignored when it's opened), with a QR code of it to open it on a phone, letting whoever has it add and change things, or only look. A visitor opening it sees who shared what, gives a name, and joins; the canvas is then in their list. Only the owner makes or removes links, takes people off, trashes or deletes. A viewer can't change anything, and sees no controls for it. | `api/sharing`, `browser/sharing`, `unit/stub` |
| F-SHARE-BY | Every change is recorded with who made it, including the librarian's work done for their request. Notes say who left them. | `api/sharing`, `browser/sharing` |
| F-SHARE-SINCE | Coming back, a bar says who changed how much since you last looked. Going through them lists each (added, moved, removed, put back, changed), outlines it on the canvas in that person's colour, and offers Undo where there's a plain way back (remove what was added, put back what was removed or moved) and Keep. Your own changes are never news; something added and removed meanwhile isn't either. | `api/sharing`, `browser/sharing` |

| ID | What | Tests |
| --- | --- | --- |
| F-MOMENT-HEARD | Stopping a video at a moment brings what was said around it. YouTube's captions are used when it gives them; when it doesn't (it often refuses servers), the stretch from 45 s before to 10 s after is cut from our own copy of the video and heard by the speech recogniser, marked with the stretch it covers. A video someone puts on the canvas is copied and heard whole in the background, thirty seconds at a time, once per video and kept, so stopping it later is instant; a stretch not yet heard is heard on the spot. When the recogniser doesn't answer, hearing stops at that piece and carries on the next time the video is stopped or added: a failure is never kept as silence. | `unit/moments` |
| F-MOMENT | A stopped moment's frame and what was said at it are joined by the semshapes description connector (a 45° bend off the frame, a straight bus, an arrowhead into the words), not a descent's soft curve; it follows either when moved, out of the frame's side when the words sit beside it. | `browser/app` |
