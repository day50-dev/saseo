// A message about something that went wrong: its plain words, a link to where it's fixed, and the technical
// details folded away under "Details" (shared/problem.ts). A plain message shows as it is.
import { readProblem } from "../shared/problem.ts";

export function ProblemText({ text }: { text: string }) {
  const p = readProblem(text);
  return (
    <>
      {p.plain}
      {p.fix && (
        <>
          {" "}
          <a className="problem-fix" href={p.fix.href}>
            {p.fix.label}
          </a>
        </>
      )}
      {p.details && (
        <details className="problem-details">
          <summary>Details</summary>
          <pre>{p.details}</pre>
        </details>
      )}
    </>
  );
}
