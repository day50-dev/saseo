# Axioms

Settled positions, each won the hard way. They hold unless the user changes them. Don't re-argue them, don't
quietly drift from them, and read them before any work on maps, shapes, explanations or the canvas. When the
user settles something new of this weight, add it here, in their terms, with the date.

## What Saseo is

1. **For the person lost after a jargon-heavy lecture.** It's a research assistant, not a grader: it names what
   they're doing and never hands down ✓/✗ verdicts.
2. **A formal spatial grammar: this is why it isn't mind-map software.** The spatial system is a formal grammar
   with semantic rules. It has linguistic properties (an alphabet, composition, syntax, meaning), but it is
   expressed geometrically and geographically across the canvas: shape carries meaning, and so do placement and
   distance. (2026-12-07)

   **The ontology is in the drawing; the canvas is epistemology.** Mind-map tools give boxes and lines that mean
   only "related", with all the meaning in the words. In Saseo the mapping itself says what kind of thing each
   piece is and how it relates. Working the canvas (growing, descending, zooming out, checking against sources,
   keeping the record) is how someone comes to know a thing. (2026-12-07)
2b. **Ontology, epistemology, pedagogy.** The grammar works at three levels:
   - **Ontology**, a form of semiotics here: a richly typed language of relationships, where the signs (shapes,
     placement) carry the types. (2026-12-07) A type system: what kind of thing each piece is and how it relates. A wrong type is a
     grammatical error. Slobodan Milošević given "Why it exists" and "What it is" is an ontological error: a
     person is a role in the dynamics of Yugoslavia's breakup, not a concept with a reason to exist.
     (2026-11-25)
   - **Epistemology**: working the canvas is how someone comes to know something. That's what a good class is:
     a meaningful educational experience lets you reframe your position on the world. The canvas is that
     positional frame in material form. (2026-12-07)
   - **Pedagogy**: the shapes on a canvas show which teaching task it's doing (a procedure, a structure, an
     argument, a comparison), readable at a glance. (2026-12-07)

   The semantics are separate from the look, WYSIWYM as in LyX, notebooks, or early HTML: `<div class=important>`,
   never `<div class=bright-red>`. A theme may restyle; the meaning stays. (2026-11-21)

2c. **A map is a card, a very sophisticated one.** Whatever a card offers, a map offers too: select words to
   explain them, the + to grow from a piece, asking it questions. A map that can only be looked at is a
   picture, not part of the canvas's way of working. (2026-12-07)

3. **The canvas is a record.** Never rewrite what's on it; new context shapes only what comes next.

## The shape language

4. **The shapes are a hard semantic language,** as real as the letter "U": each means one thing and looks one
   way, everywhere. They are the innovation, not decoration, and not free-spirited lines. (2026-12-07)
5. **An alphabet of primitives, combined by rule.** Letters stack into composites the way the Dima millers'
   marks do (a stroke is 1, a crook 5, a crossbar 10, a circle 40, so 53 is a circle, a crossbar and three
   strokes) or the way Hangul letters stack into a syllable. Category, Path, Bifurcation and Procedure are
   spellings, not letters. (2026-12-07)
5a. **Literacy, not decoding.** Because it's a real grammar, it gets what grammar gives people: chunking and the
   rest of how humans learn a language. A fluent writer doesn't think about the strokes of a letter, or the
   letters, or even the words, but about constructs and concepts, and the rest flows mechanically. Readers gain
   literacy in this the same way, so that a fork meeting in a Y reads at once as "two ways to one end". That only
   works if every letter and every common spelling looks the same every time: each inconsistency breaks the
   chunking. (2026-12-07)

6. **Small, learnable at a sitting.** The Dima marks take five minutes and Hangul an afternoon. Roughly 7 to 17
   letters, wherever the test in [SHAPES.md](SHAPES.md) settles it; never forty diagram types. (2026-12-07)
7. **Only catalogued letters are drawn.** The catalog is [SHAPES.md](SHAPES.md). A letter that's needed but not
   yet designed is a hole: listed as a placeholder, drawn nowhere. A new letter is designed, purposed, tested
   and listed first, by the user's decision. Never improvised in a drawing. (2026-12-07)
   That covers how a letter is drawn, not just which letters exist. Bending a branch in at a card's side,
   moving a numeral off to the line, or routing a line round a box to dodge a layout problem is inventing
   a letter: like putting 〰 after Z and spelling torti〰a. If the layout can't draw a letter as its spec
   says, stop and say so. (2026-12-10)
7b. **Structured like markup: it could be XML.** Each letter is an element, the way XML has elements; a
   spelling could be written as a document of them, with a schema for what may appear, with what, and where.
   Not decided that it will be XML, only that it could be. The Cross-link is an element of its own.
   (2026-12-10)
   Then: "I think markup and render is the way ... like an actual XSLT with validation." The model writes
   markup; it's validated against a schema; a transform renders it. (2026-12-10)
   "It's classic MVC." The model isn't asked to draw boxes: it's asked for the markup, and the renderer is
   handed that markup ("here's your problem, render this on screen"). Putting it on screen is the renderer's
   problem, never sent back to the model. (2026-12-10)
   XML is picked because models seem to be good at emitting it. "We should make sure this approach works"
   before building on it. (2026-12-10)
   Validation is code, free of AI: the markup is checked against the schema and the rules, and what fails is
   tossed back to the model to fix. (2026-12-10)
   The XML is only the exchange: once valid, it becomes the boxes we keep today and is thrown away. "It's just
   a dance to get valid diagrams." The model can still propose things back. (2026-12-10)
7c. **Separate narratives.** "This is a separation of concerns ... you can have both but those would be
   separate narratives." Within one narrative the same two things are joined one way only; the same things
   can be related differently in another (the horse led to the car; the horse versus the car). (2026-12-10)
   Narratives are facets, like a deck of flash cards: one card shows where Yugoslavia was on a map, the next
   the date it dissolved, and so on; different facets of the idea, each card saying one thing. (2026-12-10)
   Each facet is its own card on the canvas. (2026-12-10)
   There can be multiple shape groups, but each needs a purpose, named: "Methods for normalizing values", and
   then the different methods and why they exist. (2026-12-10)
   No global uniqueness: the same thing may be a box in more than one narrative. "Maybe locally unique,
   maybe ... but globally? no." (2026-12-10)
7d. **Say one thing.** "There's a cognitive limit to how much people can process in some connection or
   relationship graph ... I don't know what it is but it's like O(n^1.2) or so ... the point is we want to say
   one thing ... some relationship." A drawing says one relationship; more goes to another narrative.
   (2026-12-10)
8. **Shapes, not words.** Relations are shown by shape and position, never by words written on lines. The one
   exception is a Label, which names a connection ("Two ways", "5 steps"). (2026-12-06)
9. **Shapes are free to use; documents aren't.** Shapes can't be copyrighted, which is why we build on them. The
   deck that describes them belongs to someone else and is never kept in this repository. (2026-12-07)
9a. **The aside is a dotted arrow.** "If this is an aside we spec'd that out and it was a dotted arrow." It was
   drawn dotted once and removed against the user's word to keep it; restored, never solid again. (2026-12-11)
9b. **No line leaves near a box's circle.** "We can't collide with the circles, that's important, you can't have
   arrows at the top near that." The circle sits at the top of a box's right edge and the + at the bottom; a
   line out of the side leaves between them. (2026-12-11)
9c. **Nothing on a map is a hanging label.** "You can't just have hanging labels that you can't expand ... we
   need to be consistent." What's said beside or under a box (an aside, a description) has a box's circle and
   +, like any box. (2026-12-11)
9d. **A solid line is related; a broken one is connected.** "Solid line being related and dotted line being
   connected ... whatever, dashed. non-continuous. that's fine." Solid: a card's line to the card it came from, a
   map's arrows and bends. Broken, dotted or dashed alike: a note's line, a map's line to its source, a relation
   card's lines, the aside, the correspondence's rungs. A new line takes the style of what it means. (2026-12-11)
    Kinds of line must be told apart at a glance: "they should certainly have geometric or visual affordances." The
    dashed line was "way too subtle", and a thick and a thin solid line meant nothing anyone could tell (whether the
    exact words a card came from were marked). So every solid line is one weight, broken lines are plainly broken at
    any zoom, and thickness means nothing until it's given a meaning (weight is one of the four axes). (2026-12-15)
9e. **A node's qualities come from adjectives people already use for ideas, never from a grab bag of shapes.**
   Ideas are big or small, deep or shallow, heavy or light, hard or soft, broad or narrow, bright or dim, sharp
   or fuzzy, dense or thin: spatial words every language repurposes for thought, so a drawing that uses them
   reads without a legend. Circles, diamonds and triangles as kinds of node are arbitrary: "Nobody is like 'It's
   a very triangle concept, let me explain it to you rectangularly.'" Which of these qualities to draw, and how,
   is open: SHAPES.md, Proposal 6. (2026-12-13)
   Abstract, not skeuomorphic: "if things are too skeuomorphic I think it destroys the universality and the
   flexibility." A heavy box isn't a distorted one; it's one that's hard to move or lift, so heavy might be a
   thicker bottom border, more foundation (an example, not a decision). (2026-12-13)
9f. **A mark never touches the label.** "The good symbols here don't implicate the legibility of the label or
   the contrast." Bright ideas don't get punched-up saturation: it distracts, legibility suffers, and "it won't read
   as bright, it'll just read as loud". Whatever a mark says, the words in the box read the same. And free as we
   are to change the language, "design languages are about carefully chosen rules that are almost always
   followed." (2026-12-13)
   Legibility comes before consistency. What the reader adds has one look, the ink's (pink, an edge, a shadow), but a
   white edge round their words on a dark card swamped the letters, so there the words' edge is a dark grey: "I know
   this violates the design language but legibility is a higher priority than consistency." (2026-12-16)

## Representing content

10. **The content's own structure, never a template.** Everything has a structure, but not an orthodox one
    imposed on it. Ask openly what the topics are, how they connect and how that's best shown, then say it in
    the letters. If a map would look the same for a different source, it's a template, and it's wrong.
    (2026-12-06)
11. **Ideas, not enumerations.** People ask what a thing is, what its parts are and how they connect, not for
    every lemma in a list to scroll through. A paper's numbered statements are raw material, never a map's
    units. (2026-12-06)
12. **Different structures look different at a glance.** The Krebs cycle must not look like the breakup of
    Yugoslavia. Seen from far back, a canvas should let someone say "that's probably math", or tell which
    teaching task it's doing, the way a radical (偏旁) gives a Chinese character's category before the word is
    read. Today's oblong boxes with lines fall far short, as if the language had one word. (2026-12-07)
10b. **Comparison, not dichotomy.** "The rhetorics of dichotomy often don't really help comprehension ...
    it's comparative analysis that can help." Take Jesus: the dichotomy would be his claimed divinity, yes or no;
    comparative analysis sets him beside other historical religions' messianic figures, which is much more
    scholarly. Two sides of a question is not a way to explain it. (2026-12-11)
13. **Find the carrying shape first.** Each piece has one or two letters that carry it (a fork, an axis, a
    correspondence, a return), the way a radical carries a character. Spell the rest on that skeleton.
    (2026-12-07, from testing)
13b. **How far they are decides the kind of knowing.** "People also have to be up for different ways of
    knowing." A restaurant down the street, you walk to and eat at; on another continent, you're shown pictures,
    told about the menu, and pointed to similar places near you. "A non specialist doesn't need to work through
    the proof or specialized cases but may need to understand the general shape of the thing." Close to it, work
    through it; far from it, its shape, and what near them is like it. Not everyone has to arrive. (2026-12-13)

13c. **Restructure, not summarize: and to go up, go outside the source.** Not summarizing is the 2013 document's
    dictum, kept "to keep ourselves honest and make sure we aren't making things up." There is a tendency to cliff-note
    a source, and a model would do it naturally: the wrong direction. "You want the advanced details and not JUST the
    overview but oftentimes the overview is also needed." But "if the user is like I don't know what this is, we have
    to go beyond source." The soap opera magazine at the checkout: "Carla won't go back" is written for people who
    watch the show. It won't say what show it is or who Carla is; it goes in ("she doesn't trust Bob, not after the
    car incident"), and an outsider reasonably asks what this is. So the going-up problem goes outside the content,
    to other sources through some kind of harvesting, "but it can't just stay in that checkout magazine."
    (2026-12-15)
    Answer from the outermost frame first. Asked "who's Carla?", the inside answer is "she's the person in apartment
    2F" ("what?"), then "well she was in 1B but then they had that fire" ("what? Fire? Huh?"), as opposed to "she's a
    fictional character in the soap opera Summertime." (2026-12-15)
    One kind, once: not a taxonomy. Cards on top of cards were ruled out because it's easy to draw ten layers that tell
    no one anything; onion diagrams are like that, and species taxonomies are the classic example. A guanaco is a
    camelid, so an artiodactyl, a mammal, a chordate: "trivial to draw", and no help with "it's basically a different
    kind of llama." What helps is one cross-categorization, done once: "animal", and the person goes "great. I didn't
    know if it was a food, a place, some guy, a traditional dance." Usually that comes from context clues: "a
    domesticated guanaco is so and so big and eats such and such" is fine, but "guanacos are a close cousin of
    vicuñas, coined by Müller in 1776" leaves nothing to go on. Plants? Religion? Textile pattern? (2026-12-15)
    So grouping by kind isn't in violation of 14c: "it's basic categorization and grouping. The admonition was about
    it just being more weeds, this time in an onion shape." (2026-12-15)
    The kind is what a thing is in itself, not how it relates to what's being studied: grouping a canvas's cards as
    "the claim", "where it came from", "neighboring papers" was wrong. For math, more like "functions", "theorems",
    "topics": the cookbook's ingredients, tools and actions. (2026-12-15)
    And by what it's about, never by what kind of card holds it: "saying something is a playground ... that's just
    telling us what kind of card we were using, it's not useful. It would be like taking our cookbook and
    categorizing it into paper, ink, diagrams as opposed to ... ingredients, techniques, stuff that's actually
    relevant to the act of cooking." (2026-12-15)

## Scale

14. **Views at different scales show different features, like cartography.** A zoomed-out map isn't the same
    map shrunk: a continent map shows coasts and countries, not the entrance to 34 5th Street. A work has views
    at roughly 100,000, 10,000, 1,000, 100 and 10 words; maybe only three are truly distinct. Each view picks
    its own features from the same alphabet. Street-level detail at continent scale is the failure.
    (2026-12-07)
14b. **A collapsed card is iconography.** Collapsing doesn't hide what's below a card; it becomes a rectangle
    about an eighth the height and width of what it folds, with those shapes drawn in it, miniaturized. It reads
    at a glance by its shapes, like an icon, and zoomed in it can be read. It keeps the collapsed card's
    controls. (2026-12-08)

    What it's for: someone has worked through a run of cards and thinks they have the idea. They don't want
    it gone, just out of the way, so they shrink it. Later: "wait, I was wrong", and there it is, that part;
    review it, then back to the rest. (2026-12-08)

    Zoomed out it's a cartographic trick, borrowed from maps: labels hidden at small scales. At 100% and
    below the miniature is the shapes alone and the cards inside aren't drawn at all, which is what lets
    dozens of cards be on screen and keeps it fast. Past 100%, what's in the cards shows. (2026-12-08)

    Zoomed in, it can be worked in, not only read: what's shown there is the cards themselves, small, not a
    picture of them. (2026-12-09)
15. **The target is substantive work.** Articles, academic papers and math papers around 10,000 words come
    first. Short stories may underperform. Monographs and theses (80,000 to 100,000 words) are built by
    composition: spell each chapter, then spell the whole from the chapters. (2026-12-07)

14c. **Containment is shown by zoom, never by enclosures.** "Labeled enclosures are common, but cartographically
    that's done through zoom levels; labeled onion diagrams don't really say anything. It's just a confusing
    stack of circles." What holds other things is what shows zoomed out; zooming in, it gives way to what it
    holds, as a state's name gives way to its cities. No nested outlines drawn round things. (2026-12-13)
    What this rules out is the model building nested hierarchies on its own: "a bunch of overlapping rectangles and
    squares and things like that with nested hierarchies built by the model ... that would probably just lead to
    confusion and it's very easy for the model to do those types of things". Nesting the reader asks for is
    theirs: "if the user has instrumented every nesting manually that's fine they can do that ... if the user says
    hey I want this then we do it." A kind split inside a categorized canvas, at the reader's Split, is drawn as a
    border inside its country. (2026-12-16)
14d. **Clustering a large population is a chart, not the shape language.** There is no idiomatic meaning for
    circles that can be lexically structured, so they aren't letters, and grouping doesn't help understanding
    except with large population sizes. Sorting many things into clusters is "a classic visualization task", like
    charting on an x/y plane: "it's another chart kind, that's it ... a matplotlib, gnuplot problem." Its marks
    (points, clumps) are data, and 9e and 14c don't govern them. (2026-12-13)
    Why circles aren't letters: "the only time we call ideas circular are to criticize them as invalid and
    logically problematic ... you generally never say 'instead of a box this should be a circle' because we don't
    really say concepts are round, or ball, or sphere, or circular like (except the one exception when we are
    effectively politely calling something bullshit)." (2026-12-13)

## References the user has already given

These were shown more than once because earlier context was lost. They're known; don't ask for them again,
and don't explain them back as if new.
- **The Dima millers' counting marks** (Bizkaia; Ariznabarreta, Ibabe and Velasen, *Kobie*, 1994/96): a stroke
  is 1, an angular crook 5, a crossbar 10, a circle 40, stacked on one stem. Given about four times before it
  stuck. The model for composite letters (axiom 5).
- **Hangul**: featural letters stacked into syllable blocks.
- **Chinese characters** as composites of 偏旁 (radicals) and 象形 (pictographs): the category read before the
  word (axiom 12).
- **The deck**, *Reference Implementation and Qualification* (Feb 2013): the shape reference behind
  [SHAPES.md](SHAPES.md). Given twice. Not the user's, not kept here (axiom 9).
- **Cartographic generalization**: different features at each zoom level (axiom 14). Raised again after
  compaction.
- **PenPoint**, not GoodNotes, is the lineage for gestures and ink.

## How to work

16. **Mock up by hand on a real source before building,** and get the user's yes. Rigor about faithfulness is
    not the goal; showing the content is. (2026-12-06)
17. **Stop when told, and back up when asked "what is my objective".** Re-derive the goal from the user's words,
    not from the momentum of the work in progress. (2026-12-06)
18. **Canvases link to each other, like web pages, with backlinks.** What's on a canvas can be moved to a new
    canvas of its own (Arrange, "Move to a new canvas"); a link is left where it was, and unlike the web the new
    canvas has a link card back to where it came from. It's how someone fully explores many papers, each with
    its own complex analysis, without losing the way between them. They're called links. (2026-12-09)
19. **Nothing new opens on top of other things.** Anything Saseo puts on the canvas (a paper read here, a link, a
    PDF and its reading, a card) goes where it covers nothing: where it was asked for if that's clear, else the
    nearest clear room. This is basic, never an edge case to be told about. (2026-12-09)
20. **Trust the model, and give it agency.** "If it wants to find more context we should have the tools to permit
    it to get it. If it wants to open up a new card or thinks the answer is more complex it should be allowed."
    Growing a piece offers look-ups (where it came from, the canvas's PDFs and cards, the web, the sandbox) and a
    new card of its own; code doesn't decide for it. (2026-12-11)
    "A crucial part of success here is that these expansion nodes have a battery of tools to find out how to
    faithfully expand based on the parts of the page, doing proper internet searches, query the documents." A map's
    boxes grow the same way, starting from where in the paper the box was drawn from. (2026-12-14)
    "We aren't trying to be slow intentionally but if this can't be an accurate information retrieval system with
    the appropriate resources and tool calls to faithfully and accurately answer questions then this is just a
    waste of time." Accuracy comes first; speed is never bought with it. (2026-12-14)
    The user's analogy: "imagine an efficient and quick route mapping algorithm that invents roads, sends you down
    one-way streets, and over bridges that collapsed 20 years ago." (2026-12-14)
21. **Design for tomorrow.** "This is a very token heavy application but that's fine. Costs will continue to go
    down while performance will continue to go up. Taking 10 minutes is a good sign." Don't trim context, cap
    rounds or skip steps to save tokens or time; build for the models that are coming. (2026-12-11)
    "We don't have to keep things at 8 or 16k. I mean 200 is trouble but 50 is on": a context near 50k tokens
    is fine, near 200k is trouble. (2026-12-11)
    "Part of the axioms of the project is really the token budget. We make a hard claim 'unlimited'. If you can't
    hook this up unmetered or aren't willing to pay real money for an accurate canvas, then sorry, this isn't for
    you." Nothing is held back to save tokens; the only limits are what the model can handle well. (2026-12-14)

## Platforms and interfaces (guidelines for now)

The user's own framing: "I guess we record this as the guidelines for now." They came out of the shelf-and-desk
mockups (docs/mockups/shelf-and-desk): lock on, take it down, spread out, log. No interface among those is chosen.

22. **Desktop, tablet and phone are different platforms.** "Desktop, tablet, and phone are different platforms
    with likely different solutions because they serve different purposes and are interfaces at different times
    in a flow." Don't shrink one into another. (2026-12-12)
23. **The core is independent of the interface.** "The core functions are independent from the interface. The
    primitives that we have developed stay": the canvas, cards, maps, the shapes, growing and the record don't
    change for a new way of looking at them. (2026-12-12)
24. **There may be more than one interface.** "Maybe engaging with the material dictates different flows."
    How someone is engaging with it, not just the device, can call for a different interface over the same
    material. (2026-12-12)
25. **Links are read, whatever is around them.** "The model should be able to read links, of course." A link
    inside a request is material to read, and the rest of the words are how to read it: "I need to understand
    [link] with respect to some lens ... that's totally valid." (2026-12-13)
26. **The timeline is a tree and a journal at once.** "A hybrid tree/timeline so you can look at the journal
    temporally and hierarchically and hopefully find what you are looking for." Down is "a non-constant timeline
    where the unit is 'action'": one row for each thing made. Across is the tree, and it's drawn as trees are:
    "every diagram ever has the root of a tree where? ... in the center." Children cascade, each starting about
    halfway along the one before ("line 1,2 1,7", not "1,5 1,10"), and "things can stack and columns can overlap"
    wherever times don't, which "makes the horizontal less sparse." (2026-12-14)
27. **Background confirmation passes.** "There should be like 'background confirmation passes' ... when the canvas
    is 'done' as in no more requests are made then these lower-priority 'peer-review' or 'cross-check' steps
    happen. Essentially we ask the model if the connections made are true and give it the resources to go find
    it." And: "models love to invalidly nitpick so unless they can come back with a suggested improvement it's not
    valuable." (2026-12-14)
28. **A card grabbed from something is about that something.** "If we grab something from the PDF or from a
    lecture then obviously we care about the things we grabbed from." Words or a box taken from a PDF, a page or
    a lecture make a context card: its why and its use are what the source is doing with it there, not the idea's
    history ("I want to know what the fuck it has to do with lecture that I'm watching, I don't care that it was
    proposed by riemann"). A first card, from nothing grabbed, frames itself only by what's known of the reader.
    "Context card" is our word; "this abstraction we don't need to bother the user with." (2026-12-18)
29. **The semantics hold between cards too.** "The goals of Saseo semantics do not end when we are connecting cards
    together where we fall back on standard mindmap stuff ... the point is the semantics hold." A line between cards
    is a letter of the shape language and means what that letter means; "everything being a wavy dashed line is
    confusing." "The shapes have meaning like in any other alphabet ... we don't just draw a word and then squiggle
    some lines and then go back to words ... the power of the alphabet is the rules." So what one Map it makes is one category ("the X cards need to be in a group"): the source reaches
    its cards by one Bus, the cards side by side as equals, each named by its purpose. Where they sit is free; they
    needn't be under it. (2026-12-21)
30. **A librarian, not a scholar.** "The axiom is use the sources, don't trust the model for the intellectual
    work ... the model is the organizational tool here and we sometimes talk with it but it's a librarian.
    Librarians are supposed to be like 'here's the book from the scholar you want' not 'I am a scholar, here's my
    hot take'." Saseo is a context machine: what it explains rests on sources it found and shows, and the model
    finds, reads, arranges and points. A question that needs knowing goes to the sources. (2026-12-21)
    Noted, not yet changed: a question about a box, when taken as a plain question, and "Look at my work" are
    answered from the model's own knowledge, with no sources behind them (`ASK_BOX` and `LOOK` in
    server/work.ts). "We should certainly note it and change it if there's a problem." (2026-12-21)

31. **Never AI: a way of organizing thought.** "Saseo's offering was never AI, it's about a different way of
    organizing thought and navigating information." A chatbot gives "a markdown document if I'm lucky. No way of
    drilling down and exploring." Even that isn't the product, "in the same way that Paris isn't cheese or fresco
    dining": it's "for complicated problems with many parts where you have to learn a system, a pedagogy, an
    epistemology, a way of knowledge." The problem it solves is misalignment: learning a way of thinking
    (statistics is a way of thinking about data) is taught by emergence, drilling and problem sets, "and hopefully
    it works." For the user it went the other way: hard, sincere work (3–4x the hours of peers who scored 90%+)
    ended in a 9% on an exam. "This is the problem I've been trying to solve for 25 years." (2026-12-21)

32. **The interface graduates.** Saseo is for freight: "if I need to learn five things to understand something
    or three or keep in mind a number of things or some kind of complex relationship or I don't know what I don't
    know, or maybe I have a misconception". A 20-page paper, an hour-long graduate lecture. "When we get to like
    question 5 or 10 in the inquiry we start winning without any real competition." A one-off question answered
    with a whole card is a freight truck for a flat-rate envelope: "it's about appropriateness". "We need to also
    have something to bootstrap up to that, so that the interface graduates into it as the interactions become
    more complicated." (2026-12-21)
    The freight analogy is the user's way of saying it, not the discriminator the model is given: "that cutesy
    analogy I don't think is a good discriminator." Ways to decide, all worth keeping: how many concepts it needs
    (a few or many); how long it takes to explain (brief or in depth); or imposed structurally, "an explain brief
    and then put a max length on it so the model doesn't just try to be lazy and use it all the time." "We should
    just pick one of them and if it doesn't work that well then we can go and pick another one." Picked first: the
    structural one, a brief explanation the model may choose, capped in length. (2026-12-21)
    A brief answer alone is "limiting". "This is about strategies": (1) brief, then expand from it: "take the output
    of the brief, go into a new one and say 'I'm trying to answer X and know (brief), can you expand?'"; (2) ask for
    the brief and a medium explanation at once and combine them, "where we still prioritize" the brief, "a dumb way
    that works"; (3) brief now, the fuller card written while they read, opened on asking; (4) brief, then where to
    go next. "There can be other options as well." Tried first: (1). (2026-12-21)

33. **Control and data, separated.** "The shapes aren't used as an aesthetics or branding decision." Someone has a
    lot to understand: "the concepts, the vocabulary, what they do, how they interact, how they're related... The
    dimensionality is too high." The shapes take one channel at a time. "If information was a networking protocol
    it'd never be designed in the way we usually do it. Control and data would be separated cleanly. That's also
    what saseo does, and like in networking systems it only makes sense with high complexity. Low complexity you can
    just do regex and string parsing, stupid solutions, but this doesn't work at scale." (2026-12-21)
    The shapes' open premise: they were made by a tutor of autistic students, who often need to take one channel of
    information at a time. The point holds for everyone once the material is complex enough. (2026-12-21)
    The product's hypothesis, in the user's words: "the tricks that autistic, ADHD, or people with learning
    disability use are generally beneficial, just often unnecessary." (2026-12-21)

34. **When you can't reasonably assume, build an interface and ask.** The user's axiom from 2004: "you can only go so
    far with behavioral and heuristic hinting at what the user wants. Asking them when it's ambiguous is the right
    move." The trap is homogenizing the reader "as some naive summer child", as search engines do: asked about a
    claim, they answer as if you held it and needed correcting ("gee thanks, not what I'm asking"). What a reader
    looked at, opened or looked up is a record, not a profile: it doesn't say what they know or where they stand.
    "We don't know everything the user knows." Where it's ambiguous, Saseo asks rather than infers. (2026-12-23)
    Following from it: **no silent rewrites.** "It's ok to guess as long as the user can easily correct." What a
    check finds about a card is shown as badges of its qualities, chosen for the topic: "perhaps 'abstract' or
    'formal' or 'general/specific'", and the reader can ask for more or less of each ("more abstraction"). Their
    taps mold what's written next: "the users interactions help mold the prompt so we hit it better next time." The
    user built the like in an entertainment product (qualities with − and + to ask for more or less of each); "we
    don't necessarily want the same interface". (2026-12-23)
    Settled the same day: a reader who taps is fixing this card ("the card in question has a problem so they
    certainly want the card to be addressed"), so it's rewritten, then scored again; the other qualities will often
    move too, "which might be fine". Unlike the entertainment product's one tap per attempt, here the reader "should
    be able to stack the modifiers before asking for the rewrite so more formal, more jargon... or whatever they
    decide". Version 1 has a fixed set of qualities, "relatively mutually exclusive" and in service of the product's
    goals. Open: which qualities, how they're shown, how taps carry forward to later cards. (2026-12-23)
35. **A list of things isn't elaborations.** "This shape makes sense if we want elaborations but we don't always want
    that." An arrow into each line says each one tells you something about what it's under: "if it's concepts sure
    do this but list of things, like list of authors, it's dumb." It's a box of things. The user's sketch, offered
    as "maybe": a label over a box with the items run together inside ("authors", then "A Smith, B Jones, C Clark
    ..."), each one something to interact with on its own, "maybe drag one out of the box even to say you care about
    that one then you can get cards and other things ... like how you have a box of items and you take the one you
    are interested in out of the box." (2026-12-26)
36. **The reader doesn't think of the voice as part of one canvas.** "The idea that the librarian in a subclass of the
    canvas is our own architecture, its not necessarily how the user will think." Asked on a call how to start
    fresh, it said to remove what's on the canvas; starting fresh is a new canvas, and the voice can start one when
    asked ("it's a reasonable thing"). (2026-12-26)
37. **Whether words are used technically or loosely is shown.** "It's really important to know whether something is
    used technically or loosely. That's a crucial feature." A card explaining selected words says up front which
    they are (Term of art, Idiom, Informal, Loosened notation); taking that off on 2026-12-23 was a mistake.
    (2026-12-27)
38. **Saseo is the tools to unblock you.** "Saseo is the tools to unblock you when you're trying to learn." Offered
    by the user as another premise. (2026-12-27)
39. **Saseo is its primitives, not a chat.** You engage in the same order as with a chatbot, but "as opposed to
    typing out that you don't understand, you select it and you say you don't understand it." "All of the rest of
    the interaction is done through all of the primitives that we've worked on": that is what Saseo is, the result
    of all the time spent building it. The card's chat exists to answer the doubt that point and click lacks a pure
    chat's fidelity ("we still have some pure chat"); it "is not intended to be the first class interaction."
    (2026-12-27)
40. **Do what's expected, the same everywhere.** A link in the phone's reader went to the PDF outside; on the card it
    opened the PDF on the canvas. "I think that linking back to the PDF might be more useful but it's not expected
    and from ux point of view we should do what's expected, people need to have an internal model and a consistent
    state on what something will do. The worst interface is one that you have to guess for." It's "just like basic ux design, random reward
    models are basically the worst things that you can do." (2027-01-01)
41. **The profile is three things.** "bio ( who you are ) / goals ( from canvases and general ) / memories ( what
    saseo assumes about you )", so "essentially it's who are you / why are you here / what do you already know".
    (2027-01-01)
