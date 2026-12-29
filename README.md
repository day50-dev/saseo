# Saseo


https://github.com/user-attachments/assets/7857df35-0c39-43c1-8b1c-5ff456cdf81e


## A better way to unblock yourself

Saseo organizes your flow for learning with the web and AI 

A research librarian with unlimited time, on an infinite desk that never gets rearranged.

![The first page of an arXiv paper on monomial complete intersections, with two phrases boxed, each explained by a card drawn as a diagram](docs/screenshots/overview.png)

## The pain

You're curious about something hard. Maybe you're on a Zoom call watching a research talk, and slide 8 says the *Ampère tension field* is what keeps the *Chern-Simons-Schrödinger* system *well-posed in the energy class*. You can read every word. You understand none of it.

That isn't because the ideas are unknowable. Four things get in the way:

**The jargon loop.** Ask what a term means, and the answer uses harder terms, each defined by harder ones still. It's like sitting in Spanish I, asking what a word means, and being answered in Spanish II, then III, then IV, until you're holding a pile of words you don't know. Defining the general through the more specialized is always the wrong direction.

**You can't tell strict words from casual ones.** Mathematical writing switches without warning between terms with exact definitions ("energy space", "well-posed") and loose talk ("+ better", "the worst term", "rougher"). Even the symbols do it: put quote marks around ≲ and it means "roughly". Insiders hear the difference instantly. To an outsider they're all just English words. It's like a fan convention where someone quotes a line from season 4, episode 5, everyone laughs, and you're left asking what show this is.

**Nothing meets you where you are.** Textbooks start years before the slide you care about. Papers and Wikipedia start after it, and Wikipedia's mathematics is a Spanish–Spanish dictionary when you need Spanish–English. "Do I need to explain negative numbers to you?" is a false choice: the ask was never to explain everything, only to stop explaining down-the-hall ideas with across-town ones.

**The tools are built for skimming.** Tabs multiply and you lose the thread. A chat scrolls away into 500k tokens you'll never find again. Brilliant and Duolingo made learning engaging, but over a fixed, shallow curriculum, so people plateau at level 2.

Self-directed deep study does work somewhere: a library, with a good reference librarian who has time for you. That's what this is trying to be.

*Saseo (사서) is Korean for librarian. The code lives at [day50-dev/saseo](https://github.com/day50-dev/saseo).*

**Try it: [saseo.app](https://saseo.app).** Free, unlimited, no account needed. Sign in only if you want to keep your canvases.

## What it does

Bring whatever's confusing you:

- **A screenshot or a photo** of a slide, a page, a figure or your own working: drop or paste it, or take one with **Photo** or **Camera**, then drag a box over the part you care about. The box offers **Explain this**, **Look at my work** (it names what you're doing in each step, without grading it), and **Ask…**, for your own question about what's in the box.
- **A link** to a Wikipedia page or an article: it's read whole and drawn as shapes. First an overview of the whole page, then **the whole page, section by section**, restructured into shapes without losing anything: every claim, number, name and example is carried by some piece, each piece points at the paragraphs it came from (¶), the page's figures sit with the text they illustrate, and anything the restructuring missed is kept as written. You can flip to the page's own text at any time.
- **An arXiv paper:** paste its link, or search arXiv from **+ Add**, and lay its pages out on the canvas.
- **A question** typed in your own words.
- **A YouTube lecture**, which plays right on the canvas (see below).
- **A Google Doc** your team plans in: Saseo reads it, follows it as people edit, and writes to it on your OK (see below).

![A photo of handwritten working on eigenvalues, boxed, and a Look at my work card naming each step: the characteristic polynomial, then the null space](docs/screenshots/work.png)

The home page has one-click examples: a Stanford lecture on evaluating large language models, Wikipedia's eigenvectors page, a tutorial on spectral clustering, the Hamiltonian, the breakup of Yugoslavia, the synaptic vesicle cycle, and Renaissance paintings. Each opens as your own copy of a canvas that's already been explored, so you can see what a few minutes of asking looks like and carry on from there.

The librarian may first ask one short question about where you're coming from and what you're after, and pitches everything after to your answer. Then it **looks for introductory material first** (lecture notes, textbook chapters, Khan Academy, Britannica) and draws an explanation beside what you pointed at, starting with *why the thing exists* and citing what it found. Each page it found has a **+ Add** button that puts the page itself on the canvas, beside the card.

When a question is answered by several approaches side by side (how past CO2 is known from ice cores, leaf stomata and ocean sediments, say), it opens as a row of cards, one per approach. If you've picked a goal, every card is written toward it.

Explanations are drawn as diagrams, not paragraphs: why it exists as a chain of steps, what it is, a formula split into its parts and joined back together, how it's used on this page (or, for a question, how it unfolds), and what its name means. Math is rendered properly, and selecting a formula sends its LaTeX.

**Explanations descend toward what you know, never climb.** Select any words in an explanation, or click a dotted-underlined term, to go one level further down. A fast decision model checks each draft for climbing into harder jargon than the thing it explains, and asks for a rewrite if it does.

### Grow the diagram from any piece

Every piece of a diagram, and every section heading, has a **+**. Pick the shape you want more in, drawn from the shape language: **Say more** (an aside), **Why?** (a path of reasons), **Then what?**, **Steps** (a numbered procedure), **Break it down** (parts and what they add up to), **Two ways** (a fork), or **For example**. Or just say what you want, and the librarian picks the shape that answers it. Select words in the piece first to grow from those words. Whatever grows has its own +, so you can keep going as deep as you like.

### It points at the page

When an explanation says "the second equation" or "the diagram", the part of the slide it means is cut out and shown right under that piece. Hover it and the spot lights up on the slide itself.

### Stop a lecture where it loses you

Paste a YouTube link and the video plays on the canvas. When something goes by that you don't follow, press **Stop here and ask**: the exact frame lands beside the video, sharp enough to read the board, with what the lecturer was saying around that moment. Box anything in the frame or select words from the transcript to go down, and the explanation knows what was being said. Each moment's **▶** takes the video back there. Videos whose owners don't allow embedding play from the librarian's own copy instead (720p at most), with the download shown as it goes. Drag a video's corner to resize it.

### The camera

**Camera** puts your camera on the canvas, and it works like a video there: **Stop here and ask** snaps the frame into a photo beside it, ready to box, and **Flip** switches cameras. Point your phone at a whiteboard or your notebook. With the same canvas open on your laptop, the photos show up there too.

### PDFs

Paste a link to a PDF (an arXiv paper, or any `.pdf`) and it lands on the canvas whole, one page at a time, with a pager: previous and next, a page number to type, the arrow keys and the wheel. A box in its bar finds words anywhere in the PDF and marks them on the page. **Take this page out** puts that page beside the PDF as its own page, sharp at any zoom, with its real text: drag across words to select a paragraph and explain it, worded exactly as the PDF has it, or drag around a figure or an equation to box it, as on any image. The whole PDF is read too, so its card's conversation can find things anywhere in it.

![An arXiv paper on the canvas with its pager, page box and Take this page out, beside its reading drawn as shapes](docs/screenshots/pdf.png)

### Pictures

Ask a card for pictures ("show me paintings from before and after perspective") and you get a gallery, found on the web and on Wikimedia Commons, each picture looked at and captioned. Every picture can go on the canvas to box and ask about.

![A gallery of Renaissance paintings in date order, each captioned, with Put on the canvas and its source](docs/screenshots/gallery.png)

### Card sets

![A card set: nine British post-punk bands, three across, each with its Wikipedia photo, a line on who they were, and why they matter](docs/screenshots/set.png)

Ask for a collection to look through ("who were the top talents of the era? list some so I can look at them", "the key albums", "the main figures") and it comes as a **set of cards**: tiles three across, up to nine. The model picks the entries and says why each belongs; each is then checked against its Wikipedia article, which supplies the picture, the description, the opening paragraph (on hover) and the link. One with no article stays, marked "Not checked". **Explain** on a tile opens an explanation of it. Videos are a set too: the same grid. Playing one puts it on the canvas beside the set, as a video like any other, so you can stop it where it loses you and ask.

### Notebooks

Ask for an example in a notebook ("can you give me an example of this in a Jupyter notebook?", in a card's chat or out loud on a call) and a notebook opens beside the canvas. The librarian looks for a real one first: notebooks people wrote and ran, found on GitHub, course sites and nbviewer, of which it keeps the cells that make a focused example, word for word, credited and linked. Only if none fits does it write one, and the notebook says so.

Python notebooks run right there, in the browser (Pyodide: numpy, scipy, matplotlib, sympy, pandas, scikit-learn and more), and you can edit and re-run any cell (Shift+Enter). Notebooks in other languages (Julia, R…) show the results their author got, with a link to run the original live on Binder. The notebook also sits on the canvas as a card, next to what it's about.

### Call the librarian

Press **Call** and just talk while you work: there's no button to hold. The microphone stays open and hears when you start and stop speaking, so your hand stays on the canvas. Point at any piece of a diagram, a card, or words you've selected while you ask out loud: "break this down", "why is that?", "what does this word mean?". The librarian answers in a sentence or three, out loud, and changes the canvas as it talks: it grows the piece you're pointing at in the shape your question calls for, opens a deeper card on a phrase, finds videos, reading, papers, a set or an example notebook (or draws a diagram) and puts them beside what you're on, connects two cards with a relation card ("connect these two"), leaves a note, or takes cards off the canvas ("get rid of those two diagrams"; Undo brings them back), several of these in one go if you ask for several ("can you find some videos about eigenvectors?"). When something it tried doesn't work, it says what. Select words and "this part right here" means them: the selection goes over with the sentence it's in, even if a click cleared it just before you spoke. The piece you're pointing at is outlined while you're on a call, so "this" is never ambiguous; notes count too, so it can read yours. Talking over the librarian stops it, and **M** mutes.

Your words show in the call bar as you say them, and go to the librarian only once you've paused. A bar beside **Mute** runs down over that pause; keep talking and it waits, and **−** and **+** make it shorter or longer (half a second to ten) for when you need to think mid-question. Click the bar to send at once.

To show it something you can't say, like a link, type or paste it into the box in the call bar. It appears as `[text 1: …]` and goes along with the next thing you say, so you can then say "I sent you a link, can you open it as a new card?". It opens links (pages, PDFs, YouTube) and questions as **+ Add** does.

You can talk about a video on the canvas too. The librarian reads what the video says, with times, so "does this video go over X?" and "what were the main findings?" are answered from the whole thing. Ask "where do they talk about X?" and it finds every place, plays the first, and moves through the rest when you say "no, the next one". The video's own sound isn't mistaken for your voice. A call can also look through the camera when your words need it ("what's this I'm holding up?").

Calls use the browser's own speech recognition and voice where it has them (Chrome, Edge and Safari do): words show as you say them and the answer starts speaking at once. A natural voice can be picked in the call bar when the server has one, and browsers without recognition (Firefox) send audio to the server's. Both are optional. The voice is set under **Speech** in Settings; `LIBRARIAN_TTS_URL` and `LIBRARIAN_VOICE` from older setups are its defaults. Recognition is set with `LIBRARIAN_STT_URL` (a `/transcribe` endpoint that takes raw audio and returns `{"text"}`, such as [faster-whisper](https://github.com/SYSTRAN/faster-whisper) behind a few lines of Python). Without them, calls use only the browser's speech.

### Where an idea is taught

Each explanation notes the courses that teach its subject, and those that assume it, found among the pages it searched: say *MIT 18.06* and *Purdue MA262* for eigenvectors, at an intro undergraduate level. The sightings build up across every canvas into a map of where ideas sit in the curriculum, the start of flagging explanations that reach ahead of you.

### It tells you which words are strict and which are loose

![A card opening with a "Term of art" banner that says what the selected phrase means, its math typeset](docs/screenshots/register.png)

Before explaining what you selected, the librarian decides whether it's a **term of art**, an **insider idiom**, **informal language**, or **loosened notation**. For loose language it says what's actually meant. Its own plain-language stand-ins ("small push", "tiny bits") are tagged with the real term they replace, so you learn the vocabulary as you go. Strict terms get a dotted underline.

![A card for a phrase selected on a paper, listing the phrases in the selection by register: "weak Lefschetz property", a term of art](docs/screenshots/terms.png)

When you box part of a page, it lists the phrases in your selection by register before it explains anything.

### Ask how two things are related

![A dashed relation card hung from two explanation cards, saying how the weak Lefschetz property and monomial complete intersections connect](docs/screenshots/relation.png)

Drag from the dot on any card's edge onto another card, and pick what you're asking: are they **related**, how are they **different**, where do they **disagree**, how does one **lead to** the other, or is one **part of** the other. You aren't claiming any of it; you're asking. A relation card appears between them with the answer, or an honest "they're distinct concepts" when the link is weak. Each kind has its own line, so the canvas shows what was asked.

### Ask about anything, right where it is

![A conversation at the foot of a card: "Is 'maximal rank' a strict term here, or just a loose way of saying the map is as big as it can be?" and the answer](docs/screenshots/conversation.png)

Every card has an "Ask about this" box. The conversation stays on that card, and the model gets everything the card knows: the page, how you got there, the explanation, and its sources. No scrolling back through one endless chat.

Ask it to change the card and it does: a step reworded, a mistake corrected, a dead source replaced with a page that loads. When you say something is wrong, it checks first, and if the card was right it says why and leaves it. The card keeps how it was before each change.

### The desk stays put

- **Nothing moves unless you move it.** The canvas never reshuffles. Drag cards and images anywhere, and everything hanging off them comes along. An explanation can sit on any side of what it explains, just not on top of it.
- **Nothing is lost.** Every change is an event in an append-only log. Undo and Redo cover adding, moving, removing, collapsing and restacking. Removing hides; it never deletes.
- **Failures fix themselves when they can.** A card that fails tries again by itself, up to five times, waiting longer each time (2 seconds, then 4, 8, 16, 32), and counts down to the next try; **Retry now** doesn't wait. Work a server restart interrupts starts over by itself.
- **Notes.** Press **N** (or **✎ Note**) to leave a note: about the selected card or image, joined to it by a dotted line, or loose on the canvas. The librarian leaves them too, when you ask it to note something on a call or in a card's chat. A note is just words, but it remembers who left it, when, what it's about and what led to it: **History** shows its earlier wordings, what happened on the canvas before it was left, and what has happened since.
- **Goals are the lens.** A goal is why you're reading: "gain an understanding of Chebyshev's inequality", "see how old tropes get repurposed for a new scapegoat". Pick one and everything written next is written for it: explanations, the +, definitions, searches, the call. The same question gets a different answer through a different goal. Write a goal and it's picked; click another to look through it instead, or the picked one again to look through none. The toolbar names the goal you're looking through. Goals aren't finished or checked off, and they aren't a filing system; they frame the exploration. You can reword one (what it was is kept), add a narrower goal under it ("what it needs", which is read together with the one above), or clear it. Until you set a goal, the librarian guesses at what you're after from what you look into, and writes lightly toward that guess. A goal you set always takes precedence over a guess.
- **Figures.** Ask a card (or a call) for data, a plot or a graph. Data becomes a table read off real pages, credited, flagged when any of it came from the model's memory; it charts itself and copies as CSV. A plot draws functions, curves in t and points on axes, with the key points called out and values under the cursor. A graph draws nodes and edges: layered when it's a hierarchy, in its standard drawing when it's a named graph, and you can drag the nodes. The model writes each as data and the math is parsed, never run. Asking again on the card ("log scale", "add cos x") changes it, and the earlier one can be brought back.
- **Maps.** Ask for a map ("map the places in Lagrange's life, in order"). The model only names the places, says why each matters, and picks countries or regions to outline; OpenStreetMap's geocoder places them and its boundaries draw the outlines. A place the geocoder can't find, or finds far from where the model expected, is put where the model thought and marked "roughly placed". Routes are numbered and joined in order; click a place in the list to go to it.
- **Walk the tree.** Collapse any card or image to fold away everything below it. Untangle pushes overlapping cards apart. Bring to front and send to back work as you'd expect. Shift-drag a box around things to pick several, then move or delete them together.
- **Your own colors.** A dot in a card's head colors it one of eight hues. It means nothing to Saseo; it's for your own sorting.
- **The minimap.** The whole canvas, small, in the bottom-right corner, with the part on screen outlined. Click or drag on it to look somewhere else; nothing on the canvas moves.
- **The timeline.** Everything that happened on the canvas, in order. Pointing at a step outlines what it touched and fades what came after. Clicking one shows the whole canvas as it was then, removed things included; **Put it back like this** makes it look that way again, as a new step, so undo or the timeline brings now back.
- **Zoom far out** (to 10%) to see a whole line of inquiry. When cards are too small to read, hovering one shows its title big enough to read, and offers **Move** or **Select text**.
- **Named canvases with stable URLs** at `/c/<id>`, so you can bookmark a line of inquiry and come back to it. A canvas you don't name is named after what you started it with.
- **You can see it working.** A selection being explained is highlighted where you made it, a placeholder shows where its card will land, and work happening out of view gets a pointer at the edge of the screen. A card being written shows the tokens coming in and the seconds so far.
- **It works on a phone,** with pinch to zoom and one-finger panning. Photo and Camera sit right after the logo in the toolbar.

### Share a canvas

**Share** makes a link to the canvas that lets whoever has it add and change things, or only look, with a QR code to open it on a phone. Every open copy of a canvas sees changes as they happen, whether it's a friend's or your own phone. Everything is recorded with who did it, and coming back, a bar says who changed how much since you last looked, with Undo or Keep for each.

### Google Docs

Paste a Google Doc link into **+ Add** and it becomes a card that follows the doc: its text drawn in shapes, who last edited it, and **What changed**, listing who added and took out which paragraphs. The card's conversation knows that history ("what did Ana change most recently?"). **Write to the doc** drafts what you ask for, shows you the words and where they'll go, and adds nothing until you click **Add to the doc**. Saseo uses its own Google account, so nobody links theirs. Setting that account up is in [docs/GOOGLE-DOCS.md](docs/GOOGLE-DOCS.md).

### Zotero

Link your [Zotero](https://www.zotero.org) library from the home page, by Zotero's own sign-in or with a key you make at zotero.org. Your library is listed and searchable, and any item in it opens on a new canvas. **Ⓩ** beside what the librarian finds adds it to a **Saseo** collection in your library. Saseo only ever adds; it never changes or deletes what's there. Details are in [docs/ZOTERO.md](docs/ZOTERO.md).

### Your models, your sources

![Settings: an OpenAI-compatible language model, a System One decision model, and web searchers](docs/screenshots/settings.png)

- **Inference model:** a base URL, an API key, a model, and the protocol the server speaks: **OpenAI-compatible** (chat completions: OpenAI, OpenRouter, LiteLLM, Ollama, vLLM, llama.cpp, Groq, Together, and nearly everything else) or **Anthropic** (the Messages API, at `https://api.anthropic.com/v1`). It needs to read images.
- **Decision model (optional):** a System One endpoint such as TypeSafe's Jev, for the fast typed checks: does this climb, is this word strict or casual, is this paper actually about what was asked. arXiv answers a search it can't match with anything sharing a word, so papers it returns are kept only when they're on the topic. When none are (arXiv barely covers history or law), the card offers scholarly reading from the web instead.
- **Diagram model (optional):** another model to draw the SVG diagrams you ask for, since some models draw far better than they write, with its own protocol. Leave its base URL blank to use the inference model's server, key and protocol with just a different model name.
- **Speech (optional):** the librarian's voice on a call. Any OpenAI-compatible text-to-speech server (`POST /audio/speech`): [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) run yourself (e.g. `http://localhost:8880/v1`, voice `af_heart`), or OpenAI (`https://api.openai.com/v1`, model `gpt-4o-mini-tts`, voice `alloy`). Left blank, calls use the browser's own voice.
- **Searchers:** Keenable works with no key. SearXNG, Brave, Exa, Perplexity Sonar, Parallel, You.com and Tavily take your keys.

Keys stay on your machine in `data/config.json` (mode 600, gitignored). The browser never sees them.

**Your own model, per person.** On a shared server, anyone signed in can set their own model on their **Profile**: a base URL for a server that speaks OpenAI's or Anthropic's API (OpenRouter, say, a faster model, or a proxy of their own), a model, and a key if the server needs one. The model is any name, passed on as written; **List its models** fills a list from the server's own `/models` when it has one. It's used in place of the system default for everything they ask for, on any canvas, including someone else's they've joined; the diagram model follows it. **Try it** checks it first, and **Use Saseo's default** goes back and forgets the key. The base URL can be any public address, http or https on any port, since gateways and proxies come in every shape; but never an address inside the server's own network, checked again every ten minutes, and model requests never follow a redirect. An http address with a key gets a warning that the key travels unencrypted. Keys are kept in `data/user-models.json` (mode 600); the browser only ever sees the last four characters. Deleting an account forgets its key.

## Run

```bash
npm install
npm run dev
```

Videos need [yt-dlp](https://github.com/yt-dlp/yt-dlp), a recent one since YouTube's protections change often. With [uv](https://docs.astral.sh/uv/) installed, Saseo keeps its own copy in its data folder and updates it daily, whatever the machine has; without uv it uses the `yt-dlp` on the PATH, and `LIBRARIAN_YTDLP` names one to use instead. They also need [ffmpeg](https://ffmpeg.org) on the server, and Node for yt-dlp's JavaScript runtime. YouTube sometimes refuses servers as bots ("Sign in to confirm you're not a bot"); then stopping a lecture fails until the server has cookies from a browser signed in to YouTube: export them in Netscape format (yt-dlp's [guide](https://github.com/yt-dlp/yt-dlp/wiki/Extractors#exporting-youtube-cookies)) to `data/youtube-cookies.txt`, or point `LIBRARIAN_YTDLP_COOKIES` at the file. It's picked up within a minute, no restart needed.

Then open http://localhost:5173, set up a model under **Settings**, and press **Test**. Settings asks for the administrator password: the server makes one on first start, prints it, and keeps it in `data/admin-password` (or set your own with `ADMIN_PASSWORD`). It's there so that if you share your copy with someone, they can't read your API keys or point them at their own server. You can change it at the bottom of Settings. For a production build, run `npm run build && npm start`, which serves everything from port 8787.

Tests: `npm test` runs the unit, API and browser tests (headless Chrome), all against a fake model, so nothing leaves the machine. `npm run test:live` checks the real model's judgment. What each feature does, and which test checks it, is in [docs/FEATURES.md](docs/FEATURES.md).

Shortcuts: **+** to start something new, **N** for a note, **M** to mute on a call. Hold **Space** to pan. Ctrl+scroll zooms. **Ctrl+Z** and **Ctrl+Shift+Z** undo and redo. **Ctrl+]** and **Ctrl+[** restack, and adding Shift goes all the way to the front or back.

## Hosting it for other people

Run locally, Saseo has no accounts: it's yours. To put it on a server for others, turn accounts on. Visitors can then use everything straight away without signing in; signing in (anyone can sign up) is only for keeping their canvases, and whatever they made before comes with them. Each person sees only their own canvases, and only admins can see or change the models and searchers that everyone shares.

```bash
npm install && npm run build
LIBRARIAN_AUTH=on \
BETTER_AUTH_URL=https://saseo.example.org \
BETTER_AUTH_SECRET=$(openssl rand -hex 32) \
ADMIN_PASSWORD='something long' \
npm start
```

- **Email and password** sign-up works immediately, with no email service.
- **GitHub and Google** sign-in buttons appear when you set `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`, or `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Both are free OAuth apps. Register their callback URLs as `https://<your domain>/api/auth/callback/github` and `.../google`.
- **A domain with HTTPS** is needed for the OAuth providers. The server listens on 127.0.0.1:8787, so put a reverse proxy in front of it. With [Caddy](https://caddyserver.com), which handles certificates itself, this is the whole config:

  ```
  saseo.example.org {
      reverse_proxy 127.0.0.1:8787
  }
  ```

- **Limiting sign-ups**, if you want to: set `SIGNUP_EMAILS` to a comma-separated list, and only those emails can create an account. Visitors who don't sign in can still use it.
- **Admins** are whoever gives the administrator password at `/settings` (`ADMIN_PASSWORD`, or the one kept in `data/admin-password`), signed in or not. That browser stays unlocked for 30 days, or until it's locked again from Settings or the password changes. Admins set up the models and searchers. Canvases from before accounts were turned on belong to the admins. The Settings link only shows for an admin.
- **Accounts** are kept in `data/auth.db` (SQLite), created on first start. Accounts use [Better Auth](https://better-auth.com).
- **Searching for everyone:** Keenable's free keyless use is limited per IP address, which every user on a server shares. Give it a free key, or run your own [SearXNG](https://docs.searxng.org).
- **Google Docs** needs Saseo's own Google account, a free service account with no billing, as `data/google-account.json` ([docs/GOOGLE-DOCS.md](docs/GOOGLE-DOCS.md)).
- **Zotero** works with no setup: readers paste a key they make. For a sign-in button instead, register a free Zotero app and put its key and secret in `data/zotero-app.json` ([docs/ZOTERO.md](docs/ZOTERO.md)).

## The explainer video

A short video of what Saseo is for and how it works, made from the real app with Kokoro narration, is on the home page. How it was made, and the tools to remake it, are in [docs/explainer/](docs/explainer/README.md).

## Design

The principles, the worked examples from the talk that started this (Jason Zhao's *The Cauchy problem for Manton's Chern-Simons-Schrödinger equation*), prior art, and the roadmap are in [docs/DESIGN.md](docs/DESIGN.md).

## Data

Everything Saseo keeps is in one folder: `$XDG_DATA_HOME/saseo`, which is `~/.local/share/saseo` unless that's set, or wherever `LIBRARIAN_DATA` points. `data/` below means that folder. It can be a symlink to a bigger disk.

- Canvases live in `data/canvases/<id>.jsonl`, one append-only log each, named in `data/canvases/index.json`.
- Images are stored by content hash in `data/assets/`.
- Videos' details, captions and any copies the librarian had to fetch are in `data/videos/`.
- The course map is `data/curriculum.jsonl`, shared by every canvas; `GET /api/curriculum` returns it.
- Each reader's Zotero link is in `data/zotero/<user>.json`, never sent to the browser or the model.
- Each reader's own model and key, if they set one, is in `data/user-models.json` (mode 600); only the key's last four characters are ever sent to the browser.
- All of `data/` is gitignored.

## License

[MIT](LICENSE). Copyright (c) 2026 DA`/50.
