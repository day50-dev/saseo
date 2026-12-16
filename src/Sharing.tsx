// Sharing a canvas, and coming back to what others changed on it.
// - ShareDialog: opens on a link's QR code (made on the spot), then who it lets do what, then the
//   link to copy; and who has joined (the owner can take them off).
// - ChangesPanel: what other people did since you last looked, one line per thing, each with Show,
//   Undo (where there's a plain way back) and Keep. The same changes are marked on the canvas.
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import type { AccessRequest, Change, Member, ShareLink } from "../shared/canvas.ts";
import { when } from "./Note.tsx";
import { stub } from "./router.ts";

/** A colour per person, the same every time, for their changes on the canvas and in the list. */
const COLOURS = ["#d9480f", "#7048e8", "#0b7285", "#c2255c", "#2b8a3e", "#e67700"];
export function colourFor(id: string): string {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COLOURS[h % COLOURS.length];
}

/** The link, with the canvas's name after the token so it says what it opens. */
const linkUrl = (token: string, name: string) => {
  const words = stub(name);
  return `${location.origin}/s/${token}${words ? `/${words}` : ""}`;
};

/** The link as a QR code, to open it on a phone by pointing its camera at the screen. */
function LinkQr({ url }: { url: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    let live = true;
    QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" }).then((s) => live && setSvg(s), () => {});
    return () => {
      live = false;
    };
  }, [url]);
  return <div className="share-qr-code" role="img" aria-label="QR code of the link" dangerouslySetInnerHTML={{ __html: svg }} />;
}

/**
 * Share opens on the QR code of a link, made on the spot if there isn't one yet; below it, who the
 * link lets do what (adding and changing things, unless you pick only looking), then the link itself.
 */
export function ShareDialog(props: {
  name: string;
  links: ShareLink[];
  members: Member[];
  /** Assistants that read it through a share link. */
  aiReaders?: { name: string; at: string; pages: number }[];
  onAddLink: (role: ShareLink["role"]) => Promise<void>;
  onRemoveLink: (token: string) => Promise<void>;
  onRemoveMember: (id: string) => Promise<void>;
  /** People asking to join, and the owner's answer: edit, look, or not. */
  requests?: AccessRequest[];
  onAnswer?: (id: string, role: "editor" | "viewer" | null) => Promise<void>;
  onClose: () => void;
}) {
  const [role, setRole] = useState<ShareLink["role"]>("editor");
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const [making, setMaking] = useState(false);
  // One link per setting is made for you, once: removing it doesn't make another until you ask.
  const asked = useRef(new Set<ShareLink["role"]>());
  const link = props.links.find((l) => l.role === role);
  const others = props.links.filter((l) => l !== link);
  const make = async (r: ShareLink["role"]) => {
    asked.current.add(r);
    setFailed(false);
    setMaking(true);
    try {
      await props.onAddLink(r);
    } catch {
      setFailed(true);
    } finally {
      setMaking(false);
    }
  };
  useEffect(() => {
    if (!link && !asked.current.has(role)) void make(role);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, link]);
  const url = link ? linkUrl(link.token, props.name) : "";
  // The same link for an assistant, as a connector (MCP): it reads the canvas, and with a link to edit, adds to it.
  const aiUrl = link ? `${location.origin}/mcp/${link.token}` : "";
  const [aiCopied, setAiCopied] = useState(false);
  const copyAi = async () => {
    try {
      await navigator.clipboard.writeText(aiUrl);
      setAiCopied(true);
      setTimeout(() => setAiCopied(false), 1500);
    } catch {
      // Selectable in its box.
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // No clipboard (an insecure page): the link is selectable in its box.
    }
  };
  return (
    <div className="panel-backdrop" onClick={props.onClose}>
      <div className="share-dialog" role="dialog" aria-label="Share this canvas" onClick={(e) => e.stopPropagation()}>
        <div className="share-head">
          <h2>Share “{props.name}”</h2>
          <button type="button" className="link" onClick={props.onClose} aria-label="Close">
            ×
          </button>
        </div>
        <div className="share-main">
          {link ? <LinkQr url={url} /> : <div className="share-qr-code share-qr-wait">{making ? "Making a link…" : failed ? "Couldn't make a link." : "No link yet."}</div>}
          <p className="muted small">Point a phone's camera at it to open the canvas there.</p>
          <label className="share-role-pick">
            Anyone with the link can{" "}
            <select value={role} onChange={(e) => setRole(e.target.value as ShareLink["role"])}>
              <option value="editor">add and change things</option>
              <option value="viewer">only look</option>
            </select>
          </label>
          {link ? (
            <div className="share-link-row">
              <input readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Share link" />
              <button type="button" className="secondary" onClick={copy}>
                {copied ? "Copied ✓" : "Copy"}
              </button>
            </div>
          ) : (
            !making && (
              <button type="button" onClick={() => make(role)}>
                Make a link
              </button>
            )
          )}
          {link && (
            <>
              <p className="muted small share-ai-say">
                For an AI assistant, add this as a connector (MCP): it can read the canvas{role === "editor" ? ", and leave notes and add documents to it" : ""}.
              </p>
              <div className="share-link-row">
                <input readOnly value={aiUrl} onFocus={(e) => e.target.select()} aria-label="Link for an AI assistant" />
                <button type="button" className="secondary" onClick={copyAi}>
                  {aiCopied ? "Copied ✓" : "Copy"}
                </button>
              </div>
            </>
          )}
          {link && (
            <button type="button" className="link share-remove" title="Whoever joined with it stays" onClick={() => props.onRemoveLink(link.token)}>
              Stop this link working
            </button>
          )}
        </div>
        {others.length > 0 && (
          <>
            <h3>Other links</h3>
            <ul className="share-links">
              {others.map((l) => (
                <li key={l.token} className="share-link-row">
                  <span className="share-role">{l.role === "editor" ? "Can edit" : "Can view"}</span>
                  <input readOnly value={linkUrl(l.token, props.name)} onFocus={(e) => e.target.select()} aria-label="Other share link" />
                  <button type="button" className="link" title="Stop this link working (whoever joined with it stays)" onClick={() => props.onRemoveLink(l.token)}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {props.requests && props.requests.length > 0 && (
          <>
            <h3>Asking to join</h3>
            <ul className="share-members share-requests">
              {props.requests.map((r) => (
                <li key={r.id}>
                  <span className="who-dot" style={{ background: colourFor(r.id) }} />
                  <b>{r.name}</b> <span className="muted small">asked {when(r.at)}</span>
                  <span className="share-answer">
                    <button type="button" className="small" onClick={() => void props.onAnswer?.(r.id, "editor")}>
                      Let them edit
                    </button>
                    <button type="button" className="secondary small" onClick={() => void props.onAnswer?.(r.id, "viewer")}>
                      Let them look
                    </button>
                    <button type="button" className="link small" onClick={() => void props.onAnswer?.(r.id, null)}>
                      Decline
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
        <h3>People and AI</h3>
        {props.members.length === 0 && !props.aiReaders?.length ? (
          <p className="muted small">Nobody has joined yet.</p>
        ) : (
          <ul className="share-members">
            {props.aiReaders?.map((r) => (
              <li key={`ai-${r.name}`}>
                <i className="bi bi-robot ai-dot" aria-hidden />
                <b>{r.name}</b>{" "}
                <span className="muted small">
                  read it · {when(r.at)}
                  {` · ${r.pages} page${r.pages === 1 ? "" : "s"}`}
                </span>
              </li>
            ))}
            {props.members.map((m) => (
              <li key={m.id}>
                <span className="who-dot" style={{ background: colourFor(m.id) }} />
                <b>{m.name}</b> <span className="muted small">{m.role === "editor" ? "can edit" : "can view"} · joined {when(m.joinedAt)}</span>
                <button type="button" className="link" onClick={() => props.onRemoveMember(m.id)}>
                  Take off
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

const VERB: Record<Change["what"], string> = {
  added: "added",
  removed: "removed",
  restored: "put back",
  moved: "moved",
  changed: "changed",
  goal: "changed",
};

/** "Ana", "Ana and Vic", "Ana, Vic and 2 others". */
export function names(changes: Change[]): string {
  const all = [...new Map(changes.map((c) => [c.by.id, c.by.name])).values()];
  if (all.length <= 2) return all.join(" and ");
  return `${all.slice(0, 2).join(", ")} and ${all.length - 2} other${all.length > 3 ? "s" : ""}`;
}

/** Whether a change has a plain way back. */
export const undoable = (c: Change) => c.what === "added" || c.what === "removed" || (c.what === "moved" && Boolean(c.before));

export function ChangesPanel(props: {
  changes: Change[];
  onShow: (c: Change) => void;
  onUndo: (c: Change) => Promise<void>;
  onKeep: (c: Change) => void;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  return (
    <aside className="changes-panel" aria-label="What changed while you were away">
      <div className="changes-head">
        <h2>Since you were here</h2>
        <button type="button" onClick={props.onDone}>
          Done
        </button>
      </div>
      {props.changes.length === 0 ? (
        <p className="muted small">You've been through everything.</p>
      ) : (
        <ul>
          {props.changes.map((c) => {
            const key = `${c.what}:${c.id}`;
            return (
              <li key={key} style={{ borderLeftColor: colourFor(c.by.id) }}>
                <div>
                  <b>{c.by.name}</b> {VERB[c.what]} <button type="button" className="link change-label" disabled={c.what === "removed" || c.what === "goal"} onClick={() => props.onShow(c)}>{c.label}</button>
                </div>
                <div className="change-actions">
                  <span className="muted small">{when(c.at)}</span>
                  {undoable(c) && (
                    <button
                      type="button"
                      className="secondary"
                      disabled={busy === key}
                      title={c.what === "added" ? "Remove it (it can be brought back)" : c.what === "removed" ? "Put it back" : "Put it back where it was"}
                      onClick={async () => {
                        setBusy(key);
                        try {
                          await props.onUndo(c);
                        } finally {
                          setBusy(null);
                        }
                      }}
                    >
                      Undo
                    </button>
                  )}
                  <button type="button" className="secondary" onClick={() => props.onKeep(c)}>
                    Keep
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}
