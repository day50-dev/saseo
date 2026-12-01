# Zotero: your library on the canvas, and what you find saved back to it

Researchers keep their reading in [Zotero](https://www.zotero.org). Saseo links a reader's library so
they can open what's in it on a canvas, and add what the librarian finds back into it. Each reader
links their own library; nobody else on the server sees it.

## What it does

- **The Zotero page** (`/zotero`, linked from the home page) lists the library's papers, books and
  pages, most recently changed first, with a search box. Notes and attachments aren't listed. **Open on a new canvas**
  starts a canvas from an item: its link is read as a page, or its title is asked about if it has no link.
- **Ⓩ** ("Add to Zotero") sits beside every source the librarian finds and every paper it lists. It adds the
  item to the reader's library, in a collection called **Saseo**, which is made the first time it's
  needed. An arXiv paper goes in as a preprint with its authors, date and abstract; anything else as a
  web page. Something already in the library (the same address, or the same title) isn't added again:
  the button turns to Ⓩ✓, and its title says "Already in Zotero".
- **Disconnect**, on the Zotero page, makes Saseo forget the library. Nothing in it is deleted.

Saseo only ever adds items. It never changes or deletes what's in someone's library.

## Two ways to link a library

**1. Zotero's own sign-in (OAuth 1.0a).** This is the smoothest, and it needs the server registered as
a Zotero app once:

1. At [zotero.org/oauth/apps](https://www.zotero.org/oauth/apps), register an app with the callback
   `https://<your site>/api/zotero/callback`.
2. Put its client key and secret on the server as `data/zotero-app.json`, readable only by the
   server's user (`chmod 600`):
   `{"key": "…", "secret": "…"}`. Or set `ZOTERO_CLIENT_KEY` and `ZOTERO_CLIENT_SECRET`.
   The file is read each time, so no restart is needed.

The Zotero page then shows **Connect your Zotero library**. Zotero asks the reader to let Saseo
read and write their library, and makes a key for Saseo. Disconnecting deletes that key at Zotero
too, so nothing is left with access.

**2. A key the reader makes.** This always works, with or without a registered app. The page says how:
make a key at [zotero.org/settings/keys/new](https://www.zotero.org/settings/keys/new) with
**Allow library access** checked (and **Allow write access**, to add to it), and paste it in. Saseo
asks Zotero whose key it is and what it may do:

- A key that can't read the library is turned away, with what to check.
- A read-only key lists and opens the library, but Saseo hides **+ Zotero** and says it can only read.
- Disconnecting forgets the key but leaves it at Zotero: it's the reader's own, to delete there.

## What's kept

Each reader's link is in `data/zotero/<user>.json`, readable only by the server: the key, their
Zotero user ID and name, the Saseo collection's key, and whether the key was pasted or may write.
It's never sent to the browser or to the model. When an anonymous reader signs up, their link
comes with them.

If a reader revokes Saseo's key at zotero.org, the next request is refused. Saseo then forgets the
link, and the page asks them to connect again.

## Being a good client

Every request sends `Zotero-API-Version: 3` and the key in the `Zotero-API-Key` header, never in
the address. Lists are one page of up to 30 items at a time.

## Not built yet

- Search the library from **+ Add**, beside "Search arXiv for papers".
- Mark a card's source as "in your library", and have the librarian look in the library first.
- Bring an item's Zotero notes beside it, and its PDF from Zotero's storage. Today, a PDF comes from
  the item's link.
- Group libraries.
- Honor Zotero's `Backoff` and `Retry-After` headers.

## Tests

`test/api/zotero.test.ts` runs against a fake Zotero that checks every OAuth signature. It covers:
linking, a sign-in that can't be finished twice, listing, adding a preprint and a page into the
Saseo collection without duplicates, disconnecting, and turning Zotero down. It also covers pasted
keys: a malformed or unknown key, a read-only key, and a key that may write.
`test/browser/zotero.test.ts` links with a pasted key on a server with no registered app.
