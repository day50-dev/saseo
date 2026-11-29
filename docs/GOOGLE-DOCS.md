# Google Docs: Saseo as one more collaborator on a shared doc

Many teams plan in a shared Google Doc. Saseo doesn't ask them to move. One person pastes the doc's
link into **+ Add**, and Saseo reads the doc, follows it as others edit, says who changed what, and
writes into it when that person asks and approves. Nobody links their own Google account: Saseo has
its own, and opens the doc the way anyone holding the link would.

## What it does

- **Reads the doc.** A `docs.google.com/document/d/…` link becomes a card with the doc's text, drawn in
  shapes like any linked page, and the doc's recent history (who saved which versions, and what they
  changed).
- **Follows it.** While the canvas is open, it asks Google every minute whether the doc changed. When it
  has, the card takes in the new text and records who changed what. The shapes stay as drawn, marked as
  from an earlier version, until you click **Redraw them**.
- **Who changed what.** **What changed** on the card lists each change, newest first, with the
  paragraphs added and taken out. The card's conversation knows it too: "what did Ana change most
  recently?"
- **Writes to it, with your OK.** **Write to the doc**, then say what to add ("the three methods,
  under Methods"). Saseo shows the words and where they'll go, which you can edit. Nothing is written
  until you click **Add to the doc**. It adds; it never rewrites what's there.

## Setting up Saseo's Google account (once, on the server)

1. In the [Google Cloud console](https://console.cloud.google.com), make a project (signed in as the
   Google account you want Saseo to use). **Don't attach a billing account**: then only the free quotas
   apply and Google can never charge anything. At worst Saseo is asked to slow down.
2. Turn on the **Google Docs API** and the **Google Drive API** for the project.
3. Make a **service account** (IAM & Admin → Service accounts), then **Keys → Add key → JSON**. Google
   downloads a key file.
4. Put it on the server as `data/google-account.json` (readable only by the server's user:
   `chmod 600`). It's read each time, so no restart is needed.

An ordinary Google account works instead of a service account: put
`{"client_id", "client_secret", "refresh_token", "email"}` in the same file, from an OAuth client of
the same project.

## Sharing a doc with Saseo

Either set the doc to **Anyone with the link → Editor** (or Viewer, to only read it), or share it with
Saseo's address: the `client_email` in the key file. If Saseo can't open a doc, the card says which
address to share it with. A doc shared to view only can be read and followed, but not written to.

Whether a service account can open a doc shared only by link, without being invited by its address, is
untested against Google itself; if it can't, invite the address.

## Limits (free)

The Docs API allows, per minute, 3,000 reads and 600 writes for the project, and 300 reads and 60 writes
per user. All of Saseo is one user to Google. Saseo checks the doc's last-changed time (a Drive request,
with much larger limits) and reads the doc only when it changed, so a dozen people following docs at
once is well within this. See [usage limits](https://developers.google.com/workspace/docs/api/limits).
