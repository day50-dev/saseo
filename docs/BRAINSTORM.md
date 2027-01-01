# Brainstorm

Ideas still being worked out. Each topic says what problem it's for, what we know, the options, and
what's still open. When a topic settles, its decision moves into [DESIGN.md](DESIGN.md) and its notes
here shrink to a pointer.

A standing note on scope: this is an experiment, not a product. Don't spend effort on quotas, rate
limits, abuse protection or terms-of-service caution unless something is actually on fire.

Topics:

- [Video lectures: the side quest and the way back](#video-lectures-the-side-quest-and-the-way-back)
- [Course level: noticing when an explanation reaches ahead](#course-level-noticing-when-an-explanation-reaches-ahead)
- [Email the librarian](#email-the-librarian)
- [Measuring comprehension, unattended](#measuring-comprehension-unattended)
- [Knowing the reader: a profile built over time](#knowing-the-reader-a-profile-built-over-time)
- [A feed of long listens and watches](#a-feed-of-long-listens-and-watches)
- [The inquiry is lost: Saseo keeps answers, not questions](#the-inquiry-is-lost-saseo-keeps-answers-not-questions)
- [Suggest: what to look into next, found by trying ways in](#suggest-what-to-look-into-next-found-by-trying-ways-in)
- [Teams: canvases shared with a group, by default](#teams-canvases-shared-with-a-group-by-default)

---

## Video lectures: the side quest and the way back

*Status: first version built (2026-11-22). Open questions below still stand.*

### What's built

- Paste a YouTube link in the start box: the video plays on the canvas (YouTube IFrame Player
  API, `src/VideoPlayer.tsx`). It's an image item with `video` set, so it moves, folds and undoes
  like a slide; its asset is the thumbnail.
- **⏸ Stop here and ask** pauses it and calls `POST /videos/:id/moments`. The server
  (`server/video.ts`) asks yt-dlp for a 1080p H.264 stream URL (kept for an hour) and has ffmpeg
  seek into it for that one frame, about 1 s (4 s for a video's first moment). No download.
- The frame lands beside the video as an image with `moment` set, so boxing works as on any slide.
  Under it, a card holds what was said from 60 s before to 15 s after, from the captions (human if
  there are any, else automatic; fetched once per video and cached in `data/videos/`). Select
  words in it to go down.
- Explanations of a moment, boxed or selected, are told it's a paused lecture, its title and
  channel, the time, and the transcript window (`momentNote` in `server/explain.ts`). Tested on
  3Blue1Brown's "Vectors": boxing the vector sum at 6:40 gave an explanation that used the
  lecture's own tip-to-tail, steps-right-and-up framing and worked the example on screen.
- A moment's label has **▶ 6:40**: it brings the video into view and plays from there.
- Videos whose uploader doesn't allow embedding play from **our own copy**. yt-dlp reports it up
  front (`playable_in_embed`), and the YouTube player reports it too (errors 101/150); either way
  the server fetches the video at 720p at most (enough to read a board; a 10-minute lecture is
  about 15 MB) into `data/videos/`, serves it with byte ranges, and the canvas plays it in a plain
  `<video>` with the same Stop and ▶. Frames still come from YouTube's 1080p stream when it gives
  one, else from the copy. Studying a lecture a frame at a time is a textbook case of fair use.
- yt-dlp needs `--js-runtimes node` for YouTube now, and a recent yt-dlp to solve its URL
  challenge (an eight-month-old one got 403s).

Answered by this version: pause-then-capture is one button; the window is a fixed 60 s before and
15 s after (lines after the pause are marked); the transcript is read only around the moment, so
nothing is spoiled; moments stack beside their video, so the way back is the ▶ on each.

Next: Whisper for videos without captions; letting the model correct caption mishearings
("Morse" heard as "more"); the whole lecture as shapes with pieces anchored to time ranges.

### The moment

Someone is watching a lecture (say, on higher-dimensional orientable surfaces). Something goes by
and they think: wait, what is that? They need to stop the video, take a side quest to find out, and
come back. Today that is a pain, and it's squarely what the librarian is for.

### Why it's hard now, and why it's ours

- **What stopped you is spread across three things**: a frame (what's on the board), a span of speech
  (what the lecturer said while writing it), and a moment in time. A screenshot alone loses the
  sentence; "then we glue along the boundary" is meaningless without the picture, and the picture is
  half-meaningless without the sentence.
- **A video doesn't wait.** A paper sits where you left it. A video forces you to pause, remember the
  timestamp, search for jargon you can only spell by ear, get lost three levels deep, then scrub back
  and rewind two minutes to recover the thread. The way back is half the pain.
- That is principles 2 and 3 failing together: no stable place to return to, and no record of the
  detour.
- **Speech is heavy on register (principle 9).** "This guy", "morally", "glue these up", "it's
  basically a donut with handles": casual words standing in for strict terms, which a transcript lets
  the librarian flag.

### What it could look like

- The video is a placed object on the canvas (principle 4), playing inline.
- At the moment something stops you: pause (or a key), and a **moment card** lands, pinned to that
  timestamp, holding the frame and the transcript around it (say ±30 s).
- Box part of the frame, or select words in the transcript, and descend as usual.
- The moment card is also the **bookmark**: clicking it resumes the video there, with the detour
  sitting beside it.
- A lecture watched this way leaves a trail of timestamped cards: a map of the lecture made of the
  places where it lost you. Time becomes one axis of the graph.
- Possibly: the lecture's transcript restructured into shapes, like a linked page, with each piece
  anchored to a time range instead of a paragraph.

### Pieces and options

**1. Timestamped transcript (ASR)**

- YouTube captions, both human and auto-generated, come with timestamps and can be fetched for free
  (the timedtext endpoint, or yt-dlp `--write-auto-subs`). Auto-captions are rough on math words.
- No captions, or bad ones: run Whisper (or a faster variant such as faster-whisper or
  whisper.cpp) on the audio. That needs the audio (yt-dlp) and compute; word-level timestamps are
  available.
- Maybe: let the language model correct the transcript using the lecture's topic ("Morse" heard as
  "more"), keeping the timestamps.

**2. Playing and pausing**

- The YouTube IFrame Player API embeds the player and gives play, pause, seek and the current time.
  That's enough for moment cards and bookmarks.
- Other hosts (Vimeo, university lecture sites, a local file): later, case by case.

**3. Frames**

- The catch: the browser can't read pixels out of an embedded YouTube player (it's cross-origin).
- Options:
  - The server fetches the video (yt-dlp) and cuts the frame at the timestamp (ffmpeg). Sharpest,
    and it works on any frame. The cost is downloading the video; caching it once per lecture is
    fine.
  - YouTube's storyboard thumbnails: no download, but too small to read a board.
  - The user shares their screen or tab (`getDisplayMedia`) and we grab the frame: works for any
    site, but needs a permission prompt each session.
  - Play the downloaded file ourselves in a `<video>` element (same-origin), so the browser can grab
    frames directly, and skip the YouTube embed entirely.
- Leaning: server-side yt-dlp + ffmpeg, since the download is also the source of the audio for ASR.

**4. What the librarian gets**

- The frame (as an image, like a slide), the transcript window, the lecture's title and description,
  and the trail so far.
- Maybe the slides or notes, when the lecture links to them, as a better source than frames.

### Open questions

- Pause-then-capture, or one key that does both?
- How wide a transcript window: fixed ±30 s, or cut at sentence or topic boundaries?
- Should the whole transcript be read up front (so the librarian knows what's coming), or only up
  to the moment (so it doesn't spoil, and answers from what's been said so far)?
- Where does the video sit on the canvas while you're off on a side quest, so the way back is one
  click and nothing moves (principle 2)?
- Frames from a talk with slides versus a blackboard lecture: the same pipeline, or different?

---

## Course level: noticing when an explanation reaches ahead

*Status: step 1 built (2026-11-22): sightings are gathered and shown. The "reaches ahead" flag is next.*

### What's built (step 1)

- After each explanation is written (and each linked page is shaped), `mapCourses` in
  `server/explain.ts` runs one more search aimed at course material ("X syllabus lecture notes"),
  adds those hits to the sources already found, and has the model classify which are course pages:
  institution, code as written, title, level band, and whether the course introduces or assumes the
  concept (`server/curriculum.ts`).
- Sightings go to `data/curriculum.jsonl`, shared by every canvas on the server, keyed by a
  normalized concept name. `GET /api/curriculum` returns the whole map so far.
- Cards show **Taught in** and **Assumed known in** as course chips (one per course, each linking to
  where it was seen) with the usual level. Cards written before this get looked up when their canvas
  opens.
- Early results: the Biot-Savart law was found at Muhlenberg (Physics 122), Oxford, Houston (ECE 3318)
  and Purdue (ECE 604, graduate); the Hardy-Littlewood-Sobolev inequality at MIT 18.S997, UCSD 240C and
  Rutgers 640:521 (graduate), and assumed known in UCLA 247a.

Next: look up the explanation's own terms (`sem.terms`) in the map and flag the ones whose usual
level is later than the subject's ("reaches ahead"), and feed that to the climb check.

### The problem

Spanish I words shouldn't be defined in Spanish II language. In maths: if a topic is taught in
Berkeley's Math 44A, and its explanation leans on ideas that first appear in Math 44D, the
explanation has reached ahead of where the reader probably is. That isn't always wrong (the order
of teaching isn't sacred, and sometimes the later idea is the clearest way in), but it should be
**noticed**, so the librarian can choose to pivot rather than do it by accident.

This is principle 1 (descend, never climb) with evidence behind it. Today the System One check asks
a model "does this climb?" and gets a hunch. Course data would let it say *why*: "this uses
*eigenvector*, which is usually taught a term after *linear map*".

### Where the evidence comes from

- **What we already fetch.** Every search returns pages, and many of them are course pages: lecture
  notes, syllabi, problem sets, slides (`math.berkeley.edu/~…/44A/`, MIT OCW 18.06, a Stanford
  201C handout). Each is a free sighting: *concept X appears in course Y*.
- **What people feed in.** Slides and papers dropped on canvases often say which course they're
  from (a title slide, a footer, the URL of the PDF).
- **Asking on purpose (later).** A "where is this taught?" search on the subject ("X syllabus
  lecture notes") when nothing is known yet.
- It fills in opportunistically: every explanation adds sightings, and the map gets better the
  more Librarian is used.

### What gets stored

A store shared across canvases (not per canvas), something like:

- **Course**: institution, code as written ("MATH 44A", "18.06", "201C"), title, URL, level hints
  (lower or upper division, graduate), listed prerequisites. Kept as found; no attempt to force one
  naming scheme.
- **Sighting**: concept, course, where it was seen (URL, a short quote), when. Whether the course
  *introduces* the concept or *uses* it already is the key distinction, and the quote is what
  tells them apart.
- **Order**: within one institution, which course comes before which (from prerequisites, or from
  the sequence itself: 44A, 44B, 44C, 44D).

### Lining institutions up

There's no shared schema for course names, so courses are lined up by content, not name:

- Within an institution, order comes from prerequisites and numbering.
- Across institutions, two courses are the same *stage* when they teach the same concepts with the
  same prerequisites, whatever they're called. Berkeley 44A ≈ Stanford 201C is a judgement made
  from their topic lists (a model can make it; embeddings can help).
- Out of that comes a rough global band for each concept (intro undergraduate, upper undergraduate,
  graduate, research), plus the specific courses as evidence. It's one-to-many: a concept has many
  sightings, and they may disagree.

### What the reader sees

- On a card, quietly: **Usually taught in** Berkeley Math 44A · MIT 18.06 (about 2nd-year
  undergraduate), each linking to where it was seen.
- When the explanation's own terms come from a later stage than its subject, a flag: **Reaches
  ahead**, with a list like "*eigenvector* (usually Math 44D, after this)". The librarian can then
  rewrite it from the earlier stage, or keep it and say why ("this is easiest to see with
  eigenvectors; here is the one idea you need").
- Never a block: a flag is information.

### How it fits what exists

- The explanation already lists its own terms of art (`sem.terms`) and stand-ins; those are what
  get looked up.
- The climb check can take the flags as input, and the rewrite prompt can name the later terms to
  avoid.
- Sightings can be gathered in the search step that already runs for every card, classified
  cheaply ("is this a course page? which institution, course and level?").

### Open questions

- Introduces versus uses: how reliably can a model tell from a syllabus line or a page of notes?
- How many sightings before a concept's level is trusted, and what to show before that?
- Sightings that disagree (taught early at one school, late at another): show the spread, or the
  earliest?
- Does the map belong to one Librarian server, or should it be shareable (an open dataset that
  grows across instances)?
- Beyond maths: the same idea works for any sequenced subject (languages, physics, chemistry), but
  course codes are maths-heavy evidence. What plays that role elsewhere?


## Email the librarian

A brainstorm (2026-12-05); nothing is built.

On a tablet, many apps won't save a file anywhere useful, but almost all of them can share it, and
Mail is always in the share sheet. Downloading and uploading again is a pain. So: email the file to
Saseo, with a line like "put this on my most recent canvas," and it lands there.

### How it could work

- **Receiving.** Mailgun already sends Saseo's mail, and it can also receive: a route takes mail to
  an address and posts it, already parsed, with its attachments, to a URL of ours. So we wouldn't
  parse MIME ourselves. (Check what inbound costs on our plan first: no metered services.) The
  other way is our own: an MX record, a small SMTP server and a MIME parser on the server, with
  port 25 open inbound.
- **Who it's from.** The account's own email address decides whose canvas it is. A From line can be
  forged, but the worst that does is put a document on someone's canvas, where it can be removed
  like anything else, and Saseo's reply goes to the real owner anyway. Not worth guarding against
  for now.
- **What it means.** The body goes to the model with a few tools: list the reader's canvases, put
  these files on one, make a new canvas. With no words at all, it goes on the most recent canvas.
  Saseo replies with a link to where it landed, or a question when it isn't sure.
- **Size.** Mail limits attachments (about 25 MB is common). Bigger files usually arrive as a
  cloud link instead; follow the link when it's one we can read (Google Drive is close to what the
  Google Docs work already does), or reply with a link to upload it.

### Also

- Android can list an installed web app in its share sheet (Web Share Target), which would skip
  email there. iPad Safari doesn't support it, so email is the way on the iPad.

---

## Measuring comprehension, unattended

A brainstorm (2026-12-08); nothing is built.

It started with the embeddings model: should search over a paper's passages use
qwen3-embedding:8b instead of 0.6b? Bigger isn't simply better. Smaller embedding models tend to
be better with literals, bigger ones with abstractions, and a search that treats a specific term
as a fuzzy generality returns a sea of garbage. Which is right depends on what the search is for in
the product. And what it's for isn't finding passage 37; it's the person understanding. So the
measure has to be comprehension, not retrieval accuracy, and it has to be as conclusive as masked
words, so it can run on its own and become a flywheel.

### The measure: cloze, as it was first meant

Cloze began as a measure of how well a text is understood (Wilson Taylor, 1953), before masked
words were a training trick.

- **A reader:** a deliberately small model, standing in for the lost person. It gets only Saseo's
  explanation, never the paper.
- **The test:** sentences from the paper the explanation didn't quote, with their content words
  masked, the ones that need understanding rather than grammar ("the upsampler attends across
  ___ views").
- **The score:** how many blanks the reader fills. The paper is the answer key, so no model or
  person judges.
- **Controls:** the same reader with no explanation (what it already knows) and with the raw
  passages (the ceiling). Comprehension is how far the explanation lifts it above the first,
  toward the second.

Anything upstream is then judged by its effect on that score: the embeddings model, keyword weight,
how many passages, the prompts, the shapes. It runs on every paper read with no one labeling, so
the evidence grows with use.

It measures the explanations, never the person: Saseo stays a research assistant, not a grader.

### Retrieval tests with answer keys (secondary)

Useful to see where retrieval itself fails, each labeled by the document:

- **A sentence's home:** take a sentence out of a passage and search for the passage it came from
  (the Inverse Cloze Task; Lee, Chang and Toutanova, ORQA, ACL 2019).
- **The author's pointers:** "by Lemma 3.2", "as in Eq. (5)", "see Section 4": the sentence is the
  query, the passage stating it is the answer. Close to what Explain on a selection does.
- **Defined terms:** each later use of a term the paper defines, against the defining passage; the
  later uses are the hard distractors.
- **Shared citations:** two papers on a canvas citing the same work (the reference list now gives
  each [n] a DOI or arXiv id) make a conclusive pair for connecting cards.

From real use: which passages an explanation actually cited ("p. 7") against where they ranked, and
the decision model choosing between two rankings, unlabeled. Both need readers' queries kept in a
log on the server.

### The kinds of search to cover

- **Explain on a selection:** the reader's literal words and their sentence, within one paper.
- **A typed question or request:** a reader's plain words, abstract.
- **The model's own, while it builds:** connecting two cards, across everything on the canvas
  (PDFs, videos, web pages), maybe the papers behind the reference links too, when they aren't
  trash (the model's judgment, not a rule).

### What we have so far

A first retrieval run (60 questions written by the model in a lost student's words, 5 papers, each
searched within its own paper):

| | top 1 | top 8 | MRR |
|---|---|---|---|
| keywords only | 17% | 48% | 0.30 |
| 0.6b alone | 30% | 70% | 0.42 |
| 0.6b + keywords (as the app searches) | 30% | 68% | 0.43 |
| 8b alone | 37% | 78% | 0.51 |
| 8b + keywords (as the app searches) | 33% | 68% | 0.45 |

On abstract questions 8b is better, and blending keywords in drags it back to 0.6b's level. That's
one kind of query only, and questions a model writes may favor the abstract model. Speed isn't a
factor: both take about 0.4 s a call once warm. The default stays 0.6b until comprehension decides.

### Open questions

- Which model plays the reader: weak enough not to know these fields, which the no-explanation
  control shows.
- How to pick the blanks so they test the idea, not the vocabulary.
- Whether keyword weight should depend on the kind of search rather than the model.

---

## Knowing the reader: a profile built over time

*Status: a first version is built (2026-12-09): `server/profile.ts`, the profile page's "What Saseo
assumes about you" (`src/AboutYou.tsx`). Evidence so far: words explained, clarifying answers, goals
written, what a canvas started from; not yet "read past", questions asked, or collapsing. Cards don't
show the assumption they leaned on. To iterate.*

Explorations should be guided by who's exploring. What Saseo assumes about someone belongs on their
profile page, where they can see it; the open part is how to understand them better.

### What's known now

Very little, and only per canvas:

- **Goals** (`server/goals.ts`): why they're reading, in their words or the librarian's guess. They
  are the lens every explanation is written through (`goalLens`), never said back to the reader.
- **Clarifying answers** (`askFirst`, `readerNotes` in `server/explain.ts`): before explaining, the
  model may ask one short question about their goal or background; up to four answers are kept in
  the canvas's info and go into later prompts.

Nothing carries to their next canvas, and the profile page shows only their name, how they sign in,
and settings.

### The profile: assumptions, each with its evidence

A short list of plain sentences, each with what it rests on, for example:

- "Comfortable with calculus. Read past *derivative* and *integral* on 9 cards without asking."
- "Reading physics papers, likely for research. Brought 4 arXiv papers in quantum optics."
- "New to linear algebra. Asked what *eigenvalue* means on 3 canvases."

On the profile page each one has **that's right** and **not right**. Confirmed, it becomes something
they've told us; rejected, it's gone and stays gone. The list is theirs to see, correct, delete and
download (no lock-in).

What it never holds: a grade. Assumptions describe what they know and why they're reading, never a
score of how well they're doing (a research assistant, not a grader).

### Where the evidence comes from

Mostly from what they already do; no questionnaire.

| Signal | What it suggests |
|---|---|
| Words they select to explain | Gaps |
| Terms in their cards they read past | What they already know |
| Goals they write, clarifying answers | Why they're here (stated, so strongest) |
| What they bring: papers, slides, videos | Their field, how far along |
| Questions they type or say | How they think about it, their words for it |
| Collapsing a run of cards, reopening it later | "I have it", then "wait, I was wrong" |

"Read past" is the weakest: not asking isn't knowing. It counts only as it accumulates, and stated
evidence outweighs it.

### How it's kept

A model pass in the background, after cards finish: it gets the new evidence and the current
assumptions, and adds, revises or retires assumptions, each pointing at its evidence (cards,
canvases, answers). The model judges; code only gathers the evidence (trust the model). It runs on
our own server, so nothing is metered. Signed-out readers have one too, tied to the browser like
their canvases, and it moves with them when they sign up.

### How it guides

- Into prompts beside the goal, as background: goals say why they're reading this canvas, the
  profile says who's reading. The goal wins where they disagree.
- The clarifying question stops asking what the profile already answers, and asks what would most
  change explanations for them.
- Searching and picking material: the level of sources (a survey before the paper, or the paper
  itself).

### Understanding them better

1. **A built-in measure of fit.** How many words a reader selects to explain from a card written
   for them. A card that sends them down five times was pitched wrong for them; one they read and
   move on from fit. It's unattended, so it can compare explanations written with and without the
   profile, and it ties to [measuring comprehension](#measuring-comprehension-unattended).
2. **Showing the assumption leaned on.** A card could carry one small line: *"Written assuming
   you know calculus · not right?"*, and a click corrects the profile at the moment it matters.
   This goes against how goals work now (never said back), so it's a decision to make.
3. **Asking at the right time.** A question about them only when an assumption is uncertain and
   would change what's written, never a survey.

### Open questions

- Whether a card shows the assumption it leaned on (2 above), or the profile page alone does.
- How much "read past" can be trusted, and how fast an assumption fades without new evidence.
- What's per person and what's per canvas: someone can be an expert on one canvas and lost on the
  next; field-specific assumptions may belong to the field, not the person.
- On a shared canvas, whose profile writes the explanation: the one who asked.
- How it's shown on the profile page: a list, or drawn with the shape language (what they know as
  a map).

---

## A feed of long listens and watches

Raised 2026-12-14. The user: "getting a feed together for a user to subscribe to. Conceptually the goal is
to recommend longer form audio and video content that could be relevant to what they've been digging
into".

### What it's for

Someone working through a hard paper has hours away from the desk: a commute, a walk, the gym. A lecture
or a long conversation about exactly what they're stuck on can turn that time into progress, but finding
one is its own research project. The feed does that research for them.

### What it reads from

What they've been digging into is already on their canvases: the papers, the questions they asked, their
goals (which orient everything, AXIOMS 15), and where they got stuck: what they grew, asked again, or
descended into. That's the "you are here" heat map read the other way: not what they know, but where the
ground runs out. A feed shaped by goals and sticking points finds someone explaining wave packets in the
setting of the paper they're reading, not "harmonic analysis podcasts".

### Where things come from

Nothing metered, so free sources:

- YouTube: yt-dlp and caption pulling are already in server/video.ts and server/call.ts. That's where long
  lectures live: institute and university channels, conference talks, recorded courses.
- Podcasts: the iTunes search API (free, keyless) and Podcast Index (free with a key).

### Checked, not guessed

This is AXIOMS 20 again: recommending from a title is the route planner that invents roads. Each
candidate is checked against what it actually says, its transcript: captions for a video, the speech
recognizer on vastie for podcast audio (heavy, which AXIOMS 21 says is fine). That also lets an item point
at the part that matters, "34:10 to 41:00 builds the wave packet you got stuck on in step 2", which is
what makes a two-hour lecture worth starting. It would run in the background when things are quiet, like
the cross-checks (AXIOMS 27).

Podcast episodes now go on a canvas (an mp3 link, or a page that plays one), heard and mapped like a video.
The user, 2027-01-01: "the primary use case that immediately comes to mind is it can help people see if they
should listen to an episode or not", and "the objective is to pinpoint the source material": both in an mp3
and in a video, a backlink to the timestamp, as a PDF's is to its page.
The overall objective, the same day: to change "what used to require like an engaged 40 minutes down to a casual"
40 seconds.

### Talks coming up, not only recordings

The user: "If somebody is really looking into a paper maybe one of the lead authors has a seminar coming
up that's on zoom somewhere let's say at UCLA or who knows University of Chicago And so the person can be
like oh great I can just listen to that person talk maybe it'll give me some insights and into what's
going on".

So the feed also looks ahead: the people behind what they're reading (a paper's authors first, then the
authors it leans on), and where those people are speaking soon, especially online and open to anyone.
Hearing the author explain their own work, and maybe asking them a question, is something no recording
gives.

The user, who has been to these: "there's usually like 10 people max they're really small", and then:
"I'm not saying there's 10 slots available what I'm saying is that not many people attend you know, some
analysis of the cauchy inequality by a Berkeley phd student".

So the point is that these talks are obscure. They're narrow, often given by graduate students and
postdocs, announced on a department page and attended by a handful. Almost nobody who would get
something out of one ever hears it exists, which is exactly why a feed that knows what someone is working
on is worth having: it finds the one talk out there on the thing they're stuck on. That widens who to
watch beyond a paper's authors to anyone speaking on the topic, a PhD student included.

And the people giving them are reachable. The user: "these spaces and people are generally very
accessible they're just live a life where nobody understands or cares what they're working on. It's like
"oh you publish math stuff"". Someone who shows up having actually worked through their kind of problem
is welcome, not an intrusion. So the feed isn't only a listening list: it puts a reader in the room, and
in touch, with the few people who care about the same thing they do.
The user: "it's like your aren't Ramanujan but you probably do have his level of access by default".
Ramanujan wrote to Hardy cold and was answered. Anyone can still do that, and almost nobody knows it.

- Where talks are listed, for free: researchseminars.org (seminars across fields, many online, with
  calendar feeds), department seminar pages and their calendars, conference programs, and authors' own
  pages, which often list upcoming talks.
- Checked like everything else: the talk is really by that person (names collide), and its title or
  abstract bears on what the reader is working on, said in a line ("a talk on the method of the paper
  you're reading, by its second author, Thursday 3pm your time, Zoom link on the page").
- Times are shown in the reader's own time zone. A talk is only worth knowing about before it happens,
  so these come early and drop off once it's over, pointing at the recording afterward if one goes up.
- A calendar feed (iCal) beside the RSS one would put the talk in whatever calendar they use, the same
  no-lock-in way.

### Subscribing

- A private RSS feed per person, which drops into whatever podcast app or reader they already use: no
  lock-in, and it connects their setup rather than replacing it. Each item's notes carry why it's there
  and where to start.
- Inside Saseo, an item can go onto the canvas as a video card (already supported), so what they heard
  joins the work it was for.
- By email, as an errand. The user, 2027-01-01: "ideally you'd like to have something like find other episodes
  and go read them and then email me with what you think is interesting. I mean that's a very agentic task And the
  scaffolding that we have is like basically there arguably. For these types of requests generally it's just a small
  amount of work to sort of like map out the task and then do the calls necessary."
  How, in their words: "There are known patterns for doing this type of agentic work ... You have to create some
  kind of document and then you have to plan it out with calls and then you just go through it like a script."

### Open questions

- Where it lives: an RSS feed in their own apps, a shelf in Saseo, or both.
- Scope: one feed across everything they're working on, or one per canvas or goal.
- Grain: whole episodes, or always a stretch with a reason.
- Audio: transcribe podcasts on vastie to check them, or start with YouTube, whose captions come free. (Episodes are
  now heard on vastie and mapped, 2027-01-01.)
- Upcoming talks: whether in-person talks nearby count, which needs to know where they are.
- What it learns from: whether something they listened to, skipped or put on the canvas changes what
  comes next.


## Fundamentals: the base under a goal, found rather than guessed

*Status: idea (2026-12-15). The user has a way to place the reader on the map (the "you are here" heat map,
2026-12-13), but it only works if the fundamentals can be mapped first. This is that gate.*

### The martial arts picture

The user, from years of it: there's a lot of nuance in Kodokai or Roppokai, "but within a few hours someone
could absolutely do a lousy version of the techniques," and the same with Kyokushin karate. "Nobody is breaking
ice blocks on day 1": realistically a few weeks. "There's certainly a base people need and if they aren't
garbage then they can access it in a day or so."

So there are two clocks:

- **The base**: small and finite, reachable in days or weeks. A lousy but real version.
- **The nuance**: unbounded. "Being less than garbage after 15 years is somewhat aspirational."

"Learn anything. Fast." holds when it promises the first and keeps company through the second.

### Transfer, not known/unknown

"A judoka doesn't know karate stances but after that most things are pretty transferable." The heat map isn't
two colors: it's what they know, what carries over (balance, distance, timing, falling), and the specific holes.
In math: someone who multiplies matrices in code but has never heard of the determinant has one named hole, not
an empty map.

"If a concept requires linear algebra and the person has never heard of the determinant, it narrows our path to
success, it lowers the bar of expectation and it increases the perceived difficulty for the learner."

### Two steps

"Really there's like fundamental identification and then some check to see what's going on."

1. **Identify the fundamentals** of the goal. "That's where the challenge is. There needs to be empirical
   foundations based on web searching. I don't really trust the model's guess necessarily." (See
   references over recall.) Places where people have already said what comes first:
   - syllabi and their "prerequisites" lines
   - textbook prefaces ("we assume the reader knows…")
   - what a paper's introduction doesn't bother to explain
   - grading syllabi in martial arts, which list what comes before what

   The course map above (Taught in / Assumed known in) is the start of this: "assumed known in" is a vote on
   what's fundamental.
2. **Check where they are** against those fundamentals: watched, not graded, the way a teacher watches someone
   move for a minute. Never ✓/✗ (research assistant, not a grader).

### Goals first, and revisited

"Every now and then someone walks off the street and is like 'hey I've got a month to know this' and we gotta say
'alright what are you trying to do'." The goal decides which clock they're asking about, so revisiting goals and
purpose is part of the method, as it is in a dojo.

### Open questions

- The user's idea for placing the reader: to hear once the fundamentals can be mapped.
- How fundamentals are mapped from sources: what counts as evidence, how many sources agree before something is
  "the base", and how that's shown (shapes, not lists).
- What happens when the base for a goal is genuinely large and the time is short: said early, kindly, with a
  route.

## Sources matched to the reader, not ranked by quality

*Status: idea (2026-12-15). Came out of the Mizohata–Takeuchi canvas, where the starting card restructured English
Wikipedia and hit the jargon wall again.*

### Not quality: audience

The user: English math Wikipedia is "good and correct... The audience is just someone already in mathematics,
already in that branch, already in that sub branch, who keeps up with the literature and teaches classes on it.
Which is fine for the 4 people on the planet that have those traits." The user goes to the foreign-language
articles every time and machine-translates them back. "But who knows, maybe somebody finds it perfectly reasonable
and a great resource."

So the ranking is fit, not quality:

- **Correctness is a floor** every source has to clear.
- **Above it, who the source is written for**, read off what it explains and what it takes for granted (the same
  signal as the fundamentals step above), **against where the reader stands** (the heat map; AXIOMS 13b, distance
  decides the kind of knowing).

"Quality here isn't measured by how many abstractions you can pack in a sentence but by how useful something is
generally to learn from." Someone already in the sub-branch is a good match for English math Wikipedia; nothing
special-cases them.

### Other languages

"Once you switch languages... articles are written normally"; "Chinese and Russian are particularly good."
Technical translation of descriptive material is "relatively solved". Checked 2026-12-15:

- Cauchy problem: Russian opens with a process, its law of change and its starting state (data at t=0, the solution
  for t>0), then the four questions (exists? how far? unique? continuous in the data?). English opens with
  "conditions given on a hypersurface in the domain".
- Determinant: Russian and Chinese open with the stretching or squeezing of space; English with "a scalar-valued
  function of the entries", the meaning in its fifth paragraph.
- Chinese was sometimes the English translated (Cauchy problem, well-posed problem), so editions are judged, not
  ranked by a fixed language order.
- Frontier topics have none: the Mizohata–Takeuchi article exists in English and one other language. The hack serves
  the base underneath, not the frontier.

Wikipedia is read in one place (server/pages.ts). It rate-limits quickly (HTTP 429), so fetch politely.

### How it might work

- **Side by side, not scored alone.** The model compares candidates (three editions of one article; lecture notes, a
  survey and a blog post on one topic) for this reader, rather than giving each a number.
- **The unit is narrower than a domain:** a source in a subject (en.wikipedia for math is not en.wikipedia for
  history), and language editions apart.
- **The reader's own preference** on top of the default: learned from what they open, replace or go and find
  themselves, and said where a card's sources are listed ("less of this kind"). "We didn't have a UX for it but we can
  certainly rank things and can certainly store domains."
- **Always said:** a card drawn from Russian Wikipedia, translated, says so and links the English one too.

## Borders: a canvas zoomed out, its cards as countries

*Status: mocked up (2026-12-15), docs/mockups/borders, on the real "Copy of Mizohata–Takeuchi conjecture" canvas.
Not built.*

### Why

Zoomed out, the canvas was a spider: every line meant "I selected words here and opened a card", the record of the
order things were clicked, not how the ideas relate. "This cloud of cards isn't telling me anything useful and I was
hoping to get more information from the structure. That's what the semantic shapes promises at least - that just a
group of labeled boxes with lines isn't helpful and here we are doing it."

The cookbook: someone who has never cooked asks "what's eggs?", "what's a balloon whisk?", "what's sauté?", and
gets cards. Zoomed back, a "national boundaries" view: eggs and butter are ingredients, whisk and pan prepare food,
sautéing and whisking are actions done to the ingredients. "It's basically the clustering system we already built but
this time for the cards."

### What the countries are

- **What each thing is in itself** (AXIOMS 13c): for math, more like functions, theorems, topics. Not its relation to
  the subject: a first try grouped by "the claim", "where it came from", "neighboring papers", and that was wrong.
- **By what it's about, never by the kind of card.** A playground, a notebook, a PDF or a paper list goes where its
  subject goes: "paper, ink, diagrams" is the wrong cut for a cookbook.
- **Coarse, on purpose.** "We make an effort to give category terms but we don't try to necessarily pinpoint things."
  One categorization, once; not a taxonomy (the guanaco).
- **A partition, never nested** (AXIOMS 14c): side by side like countries; zooming in, a country's name gives way to
  its cards, as a state's name gives way to its cities.

### Split by what's useful to them

"We can start there and then people can go into the details if they want to." The gross categories are a start; the
reader subdivides them by what matters to them. Of the ingredients, someone might want:

- how they're stored (which need refrigeration)
- their seasonality (can the dish be made right now)
- cost, or whether they're vegan

So: "some kind of facility where the user can subdivide the gross categories into specifics that are useful for them."
The cluster chart's Split already has the model divide a group into the kinds among its things; here the reader says
by what ("by how they're stored"), and that is the lens (goals are the lens).

### Categorize: a toggle that moves the cards (2026-12-15)

A separate chart of the canvas was the wrong call. "Choosing restrictions is important in interface design. You also
need opinions, the 'right' opinions." Untangle moves the cards; categorizing should too, but then the person can't have
the category view and their own personal view, so categorize is a toggle:

- **On:** the cards go into their categories and the borders show.
- **Off:** "we try to put them back and accommodate for new ones if there are any." Click it on, see the borders,
  click it off, the cards go back.
- **Kept on, it decides where new cards go,** so the canvas stays organized. "This is why the splitting as the user
  dictates is important."
- **Not a taxonomy, not exclusive.** A card goes in its best category; the other categories it belongs to get links to
  it, as "Move to a new canvas" leaves links.

"Category is effectively partially managed placement": while it's on, Saseo decides which country a card is in and
where new ones go; the reader still moves things within it, and drags a whole country by its name.

### Open questions

- Where the view lives: the canvas past a zoom threshold (the sticky detent from "zoom out is the way up"), or a
  view of its own.
- What a card's kind is read from: an outside card already records the one kind it is; other cards would be sorted
  by the model.
- The zoomed-in level: in the mockup, card names collide with each other and with the country names.
- Whether the reader's splits are kept, and whether they're the heat map's layer (what they know, by country).

---

## The inquiry is lost: Saseo keeps answers, not questions

*Status: open (2026-12-16). Nothing proposed for building. "This isn't patchwork, this is a fundamental layer" (the user).*

### The oversight

"Saseo isn't a questions app, it's an answers app. The questions are still relegated to a conventional chat window."
And: "Even in our + stuff the user selects or types and then that gets tossed in the transformer's context window and
out spits a card as the only record; the inquiry is lost." (the user, 2026-12-16)

The canvas is a record, but only of answers. A question asked on a card's conversation or on a call ends up in chat
history; a selection or a + becomes a card. What was asked, why, what's still open, and what was never answered
leave no mark.

### A layer, not a feature

"I mean this isn't patchwork, this is a fundamental layer." (the user, 2026-12-16)

So no questions panel, no question card, no "keep the ask" field. Every way in is an inquiry: a selection, a +, a
typed ask, a question on a call or in a card's conversation, the home page's first question. Today each is input,
used once and dropped, and the answer is the only thing that persists. As a layer, the inquiry persists too, and
answers hang from the inquiries that asked for them: the record is two layers, what was asked and what came back.

It belongs to the core, not to an interface (AXIOMS 23): the canvas, cards, maps, growing and the record would gain
it, and every interface (AXIOMS 22, 24) would show it its own way. The places listed under Open are ways of showing
one layer, not alternatives to choose between.

### Beside the material, in the reader's own look

"My feeling is they should live in proximity to the material being interrogated, and right now it doesn't."
"Imagine if we had user generated and Saseo generated content interplaying and we stylize the user generated
differently. I mean we kind of do with the italics but not enough that I immediately realized it." (the user,
2026-12-16)

- **Proximity:** an inquiry sits next to what it asks about (a phrase on a page, a piece of a card, a box of a map),
  the way a question in handwritten notes sits under its line. Near is related (SHAPES.md, Proposal 6), so where it
  sits already says what it's about.
- **Two voices, told apart at a glance:** what the reader wrote and what Saseo made, interleaved on the canvas, never
  confused. Italics can't carry it: Saseo's own text is italic too (asides, "told", the "via" line, peeks,
  `src/styles.css`), so italic means nothing about who wrote it.
- **A separate font:** "choosing a separate font is a reasonable attempt, it signifies without emphasizing" (the
  user, 2026-12-16), rather than the ink's look, which is loud. Same size, weight and color as Saseo's text; only the
  family differs, so nothing the reader wrote shouts. Which font is open: a mockup compares four on one
  piece of a paper (docs/mockups/reader-voice, 2026-12-16). The sans faces (Atkinson Hyperlegible, Nunito) are too
  close to Saseo's own to register; the serifs (Source Serif 4, Lora) register but sit near the paper's own type.
  Then the user: "try something like this", Indie Flower, a handwriting face. Compared the same way, with the
  x-height matched to Saseo's text: Indie Flower, Patrick Hand, Kalam, Architects Daughter. Handwriting registers at
  once against both the paper and Saseo, without being bigger or bolder. Kalam slants, and so reads close to italic,
  which Saseo uses; the loose faces (Indie Flower, Architects Daughter) need more line height, or their descenders
  touch the line below.
  Then (the user, 2026-12-16): "the bold and font choices still aren't working ... on the drawing feature we have this
  fuchsia style color and white border ... let's copy that for the font and then we have a unified design language of
  'user added content'." The reader's words on a card take the ink's look: its pink, a white edge behind the letters,
  its soft shadow, in their hand; one set of colors (--user-ink) for everything the reader adds.
  Its letters were then hard to read: Mali, semibold, chosen from ten handwriting faces in that look
  (docs/mockups/reader-voice/ink.png); and on a dark card the words' edge is dark grey, #3a3a3a, not white
  (ink-dark.png, ink-grey.png): "legibility is a higher priority than consistency" (AXIOMS 9f). The drawing ink keeps
  its white edge.
  Before that: Indie Flower, with a line height of 1.5rem, self-hosted. Not for the conversation
  window or a call, which keep the normal font: "This is more about in a card. Imagine in our shapes some of them are
  questions and notes from the user." Built for the one place the reader's words show in a card today, a typed +.
- **The reader's pieces in the shapes:** a card's shapes holding the reader's own questions and notes as pieces,
  in their hand, among Saseo's: a question under the line it asks about, a note beside a part. Where such a piece
  sits matters: a question about one line goes under it; one that follows from a whole group, like the friend's
  "→ thread discussion in realtime?" off the bottom of a bracketed list, goes after the group's last item. A + today
  always grows right under the piece, before whatever is drawn beneath it (on a section's heading it already goes
  after the section's lines). Not built. Georgia is already Saseo's for a source's own words (`.cm-words`), so it's out.

### What's kept today

- A + grown from the reader's own words shows them in quotes above what grew (`ask` on an extension,
  `src/Grow.tsx`). A caption on the answer, not the inquiry: a shape picked from the menu keeps nothing of why.
- A card's conversation and a call keep their messages, in the conversation's own place, not on the canvas.
- The home page opens with a question ("What's confusing you?"), and the question is gone once it's answered.

### Where it came from

A friend's handwritten meeting notes (two pages, 2026-12-16), read against the shape language. Their questions sit
on the page under the thing they're about ("require in Airtable?" under the member directory form, "is this
helping??" under sharing a month of data), stay there unanswered, and are part of the record. "??" is more open than
"?". Most of the margins are the note-taker's own voice: questions and plans ("What data do I need? ↳ how is it
going?", "MEASURE: joined = x, engaged = y"), set apart from what was said in the meeting.

### Why it matters here

- **You are here:** the heat map shows known ground and routes to the goal. Open questions are the edge of the
  known ground; without them on the canvas, the frontier can't be shown.
- **The reader's voice:** the asking side of the page is the reader's; the answers are the source's and the model's.
  The canvas doesn't tell them apart.
- **Goals are the lens:** a question is a small goal, and it can outlive its first answer.

### Open

- How the layer is shown: on the canvas in place, beside what it's about (as on paper); in the timeline (a tree and
  a journal, AXIOMS 26), each ask a row; in a margin or notebook column (the two-portrait setup, docs/SETUPS.md); or
  an interface of its own (AXIOMS 24). Possibly all of these, over the one layer.
- What an inquiry holds: the words, what was selected, where, when, what it led to, whether it's still open.
- One question, several answers; one answer, several questions.
- Whether open and answered are the reader's to say or the model's (never a verdict: research assistant, not grader).
- How it's drawn, if on the canvas: nothing in the shape language says "asked" yet; any mark comes in as a proposal.

---

## Suggest: what to look into next, found by trying ways in

Raised a few times; the user found a material way to do it on 2026-12-16. The question: given a person's interests,
or the canvases they've opened, what might they like to look into next?

### The idea: an ensemble of ways in

The user's example is a canvas on *Attention Is All You Need*. Places a person might go next:

- **Back, along its references:** attention itself came before it, in an earlier paper. The user remembered it as
  2013; it's likely Bahdanau, Cho and Bengio, 2014, and the lookup settles it, not memory.
- **Forward, along what cites it:** BERT (Google), among the most cited papers built on it.
- **Sideways, among the heavily cited:** ResNet, or the classic CNN paper.
- **A syllabus:** if the topic is taught at a university, what's taught before it and after it.
- **A sequence:** a YouTube series or a textbook it's part of. If it's video 7 of "Diving into AI in 15 videos",
  then 6 and 8 are reasonable next steps.

The user: "an ensemble of techniques to go prod around and find out things that are adjacent to the canvas at hand."

### How it runs

1. There's a list of strategies (the ways in above, and more later).
2. The model judges which look most fruitful for this canvas and this person. That could be the decision model or
   the main one (trust the model).
3. The most promising strategy is tried for real: references and citations looked up, a syllabus or series found.
4. If what comes back is judged good, it's the suggestion. If not, the next strategy is tried, until they run out.
5. If every strategy comes back empty-handed, Saseo still offers the best it has, with a caveat.

### What it rests on

- **Checked, not guessed:** every suggestion comes from something looked up (a reference list, a
  citation graph, a syllabus page, a playlist), never from the model's memory of what's related.
- **Sources, free:** OpenAlex gives references, what cites a work, and citation counts, with no key. It's already
  used in server/findref.ts. Crossref and arXiv are also there. Syllabi and series come from the web search already
  in Settings and from YouTube (yt-dlp, server/video.ts).
- **Goals orient it:** "fruitful" is judged against what the person is after, so the same paper
  suggests different next steps for someone building models and someone learning the history.
- **Related:** the feed of long listens and watches is a different output from the same kind of search; the
  syllabus strategy is close to the course-level topic.

### It takes a while, so it comes by email

The user: "this is time consuming ... couple minutes at least maybe 10 minutes maybe even 15 because we could be rate
limited and have to try things later. So it's probably like just email me with recommendation".

So the search runs in the background, with no hurry: a strategy that gets rate limited is tried again later. When it
has something, the person gets an email with the recommendation. Saseo already sends mail (Mailgun, server/mail.ts).

### What's built (2026-12-17)

server/suggest.ts, with these defaults the user agreed to: it starts after real time spent on a canvas, at most one
email a day, one suggestion an email saying which way in found it and why it fits, and its link opens it as a new canvas.
It's off until turned on in the profile. Live on an attention canvas: with no goals, it went forward to DETR (cites it);
with a note about where attention came from, it went back to Bahdanau, Cho and Bengio (2014). The syllabus and series
ways in found CS224n's lectures just before and after the Transformer one, on its syllabus and its YouTube playlist.

### Open

- What else starts it: a new goal, or a regular schedule.
- How many suggestions an email holds, and whether each one says which way in found it ("cited by 90,000 papers that came
  after", "lecture 8 of the series this is lecture 7 of").
- Whether a suggestion's link opens it as a new canvas, or adds it to the canvas it came from.

---

## Teams: canvases shared with a group, by default

*Status: an idea (2026-12-29). Nothing decided, nothing built.*

### What the user said

"let's have a team abstraction ... there should be membership and a number of reasons for doing it: by default
[canvases] share with some set of permissions; if a team member shares the canvases then it can go out to everyone in
the team ... the user can see team canvases ... that's a start."

### What's there today

Sharing is per canvas, and nothing sits above one canvas. A canvas has an owner. It's shared with people one at a time,
each as an editor or a viewer, or through a link that lets whoever has it join (`members` and `links` on a canvas,
shared/canvas.ts; the Share dialog, src/Sharing.tsx).

### Open

- **Joining.** How someone gets into a team: an invite link (like a canvas's share link), added by the team's owner, or
  both. Whether one person can be in more than one team.
- **The default.** Whether a member's new canvas is shared with the team at once, or only when they choose to share it
  with the team; and whether the team gets it as editors or as viewers.
- **Roles in the team.** Whether a team has an owner or admins who add and remove people, or everyone is equal.
- **Leaving.** When someone leaves, they lose the team's canvases; whether the canvases they own stay with the team or
  go with them.
- **Where they show.** My proposal, not decided: a Team section on the home page, beside your own canvases.

## Goals across canvases

*Status: raised by the user, 2027-01-01; no design chosen.*

The user: "right now we have a glossary terms for a canvas and then glossary terms for the account so we separate those
because we know that things are going to cross over. It stands to reason that this will be true of goals as well and on
any particular canvas I will probably have goals similar to what I had on other canvases."

The glossary's panel already has **This canvas** and **Your other canvases**; the goals panel has only the canvas's own.

## The same card asked for twice

*Status: raised by the user, 2027-01-01; no design chosen.*

Asked for "Pass@k metric" from two places, the canvas had two cards of it, nothing between them. The user: "look i
asked for this twice ... shouldn't we do something there? like maybe just use one? make a link? connect them? I mean
something should signify it." Whether two are the same is the model's call: "saseo should determine if it's the same
card, you can't just go based on string match you have to ask the model." When it is: "probably one? I mean this is
more generalizable, maybe htere should be a latent check to connect cards after they're generated".
