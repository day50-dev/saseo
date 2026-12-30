// Something that went wrong, as it's shown: in plain words first, with what can be done about it (a link to
// where it's fixed), and the technical details for whoever wants them (the user, 2026-12-30: "an explainer WITH
// THE TECHNICALS if someone wants to see", "and a way to address it"). It travels as one string, so every error
// path that carries a message carries this too: the parts joined by an invisible separator.

/** Between the parts: U+2063, an invisible separator, never typed. */
const SEP = "\u2063";

export interface Problem {
  /** What happened and what it means, in plain words. */
  plain: string;
  /** The technical details: what was asked, what came back. */
  details?: string;
  /** Where it's fixed. */
  fix?: { href: string; label: string };
}

/** A problem as one string, for an Error's message or a stored error. */
export function problemText(p: Problem): string {
  return [p.plain, p.details ?? "", p.fix ? `${p.fix.href} ${p.fix.label}` : ""].join(SEP).replace(new RegExp(`${SEP}+$`), "");
}

/** A message read back into its parts; a plain message is all plain. */
export function readProblem(text: string): Problem {
  const [plain, details, fix] = text.split(SEP);
  const at = fix?.indexOf(" ") ?? -1;
  return {
    plain,
    ...(details ? { details } : {}),
    ...(fix && at > 0 ? { fix: { href: fix.slice(0, at), label: fix.slice(at + 1) } } : {}),
  };
}

/** Whether a message already says what happened and what to do. */
export const isProblem = (text: string) => text.includes(SEP);
