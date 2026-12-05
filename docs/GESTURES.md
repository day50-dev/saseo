# Gestures: what to match from GoodNotes

Students already study in GoodNotes: slides on the laptop, an iPad and a Pencil for their own marks and notes. When one gets stuck they bring a page into Saseo, get unblocked, and go back. To make that work, Saseo should take the gestures they already know, where those gestures mean the same thing here, and leave the rest to GoodNotes. We aren't building a notebook.

The rule for each gesture is one of three:

- **Match.** The same motion does the same thing, so it needs no learning.
- **Adapt.** The same motion, aimed at what Saseo does.
- **Leave.** It belongs to note-taking, which is GoodNotes' job.

Everything here comes from GoodNotes' own help pages (sources at the end), read 2026-12-02. None of it has been tried on an iPad yet.

## Where it applies

On anything brought in: a picture, a slide, a PDF page, a camera frame. A card's own text keeps text selection, which already works with a long press.

Pen and finger have different jobs, as in GoodNotes: **the pen marks and points, fingers move.** One finger drags the canvas, two fingers pinch and pan, and the pen never pans.

## The gestures

| GoodNotes | What it does there | Saseo | What it does here |
|---|---|---|---|
| **Circle to Lasso**: draw a closed circle with the pen, lift, then long-press the circle stroke. It turns dotted, and that's a selection. On by default. | Selects handwriting or content without switching tools. Tap it for the object menu. | **Match** | The circle is ink until you long-press it. Then it's a selection of what's inside, the same as dragging a box today, and on a tablet it replaces the box. This gives us "optionally semantic" for free: a circle is for you until you say otherwise. |
| **Lasso, then the AI icon** in the object menu (or long-press any object, then AI) | Sends just that selection to Goodnotes AI to ask about. | **Adapt** | The menu on a selection leads with **Explain**, then **Ask…** for your own question. That's our main verb, in the place they already reach for it. |
| **Scribble to erase**: a tight zigzag, or back-and-forth lines, over strokes with the pen | Erases the strokes under it. | **Match** (ink only) | Erases your own ink. It never touches a card, a slide, or anything Saseo wrote. Like every removal here it's only hidden, so undo brings it back. |
| **Two-finger double tap** = undo, **three-finger double tap** = redo, anywhere on the page | Undo and redo without reaching for a button, while keeping the pen in hand. | **Match** | The same, across everything undo covers here (adding, removing, moving, tints, ink). The buttons and Ctrl+Z stay. |
| **Pinch** to zoom, **two fingers** to pan | Navigation. | **Have it** | Already works. |
| **Draw and hold**: finish a stroke and hold, and it snaps to a clean shape you can scale and turn before letting go | Neat lines and shapes. | **Adapt, later** | Only for the circle: hold at the end and it snaps to a neat oval around what it caught. Nice, not needed. |
| **Highlighter** on a page | Marks text in color. | **Match, later** | A highlight is ink: kept, shown, ignored by the model until asked about. Long-pressing a highlight could select it, like a circle. |
| **Squeeze** (Apple Pencil Pro) | Opens the floating tool palette. | **Leave** | Safari doesn't give web pages the squeeze, barrel roll or double-tap on the Pencil. Only a native app could. |
| **Pencil hover** | Previews the stroke before touching. | **Maybe** | Safari may pass hover through as pointer events. Check on a device before designing anything around it. |
| **Tape tool**: tape over something, tap it with a finger to reveal | Hides answers for active recall. | **Leave** | Self-testing on their own notes is GoodNotes' ground. |
| **Edit Handwriting**: reflow, straighten, recolor | Tidies handwriting. | **Leave** | Note-taking. |
| **Shapes, connectors, quick diagramming** | Hand-built diagrams. | **Leave** | Saseo draws its own semantic shapes; the reader doesn't build them by hand. |
| **Read-only mode** | Navigate without editing. | **Have it** | View-only canvases. |
| **Zoom window** | Writes large into a strip that lands small. | **Leave** | Note-taking. |

## The minimum to build

1. Pen ink on brought-in things (pen only; fingers still move the canvas), saved in the canvas's log like everything else.
2. Circle, long-press, selection, with **Explain** first in the menu that follows.
3. Scribble to erase, on ink only.
4. Two- and three-finger double taps for undo and redo.

That's enough for someone coming from GoodNotes to circle what lost them and ask, without being taught. The rest can wait until someone misses it.

## Later: a gesture is offered, never carried out

A note for later (from the user, 2026-12-05). Nothing here is built yet.

Eventually ink gets read for what it might mean (latent semantic parsing of the strokes). The lineage is PenPoint (GO, 1991–92), whose pen gestures did everything: you deleted an object by drawing an X on it. That was clever and universal, but it meant you couldn't draw an X anywhere without deleting something.

People often just want to draw on paper, for their own reasons. They aren't trying to operate a computer. So in Saseo a stroke is always kept as the ink it is. When one looks like a gesture (an X on a card, a circle around a term), a small offer appears beside it: do the thing, or ignore it and keep drawing. Ignoring it costs nothing, and the X stays an X. ("Cool, thanks, I'm just drawing an X here.")

This is "optionally semantic" applied to ink: marks are for the reader until the reader says otherwise. The circle-then-long-press above already works this way.

## About Goodnotes AI

Correcting what I said earlier from its marketing page: Goodnotes AI does more than summarize. You can lasso something and ask about it in a chat, and **AI for Math** (built on Wolfram|Alpha) has **Solve**, with expandable steps, and **Teach Me**, with guided hints, for handwritten or PDF math problems. So "explain this" is already there for math, behind a lasso, in a chat beside the page.

What it doesn't have is what Saseo is built on: the reader's goal as the lens, explanations laid out as shapes in place on a canvas that keeps everything, descents to plain terms, playgrounds, chosen sources, and subjects beyond math. The gesture is the same; what you get back is different.

## Sources

- [Pen Gestures (Goodnotes)](https://goodnotes-team.notion.site/Pen-Gestures-26fb740273d281e4b3f6cb20cad4590e)
- [Select content with the Circle to Lasso pen gesture](https://support.goodnotes.com/hc/en-us/articles/7443556793103)
- [Quick gestures for Undo and Redo](https://support.goodnotes.com/hc/en-us/articles/14069931315983)
- [Draw shapes and build diagrams](https://support.goodnotes.com/hc/en-us/articles/13682939148943)
- [Utilize the new features of Apple Pencil Pro](https://support.goodnotes.com/hc/en-us/articles/9757771783823)
- [Edit and reflow handwriting with the Lasso tool](https://support.goodnotes.com/hc/en-us/articles/10779441732111)
- [Use the Tape Tool to hide and reveal content](https://support.goodnotes.com/hc/en-us/articles/9489290046607)
- [Preview strokes with Apple Pencil Hover](https://support.goodnotes.com/hc/en-us/articles/9756420431759)
- [A guide to Goodnotes AI](https://support.goodnotes.com/hc/en-us/articles/10779112528399)
- [Goodnotes AI for Math](https://support.goodnotes.com/hc/en-us/articles/13683534670223)
