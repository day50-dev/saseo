// Open-ended: what are the topics, how do they connect, how should that be shown. No schema, no slots; prose back.
// Run: node --import tsx docs/mockups/open-map/ask.mts <text.json> <title> <out.md>
import { readFileSync, writeFileSync } from "node:fs";
import { loadConfig } from "../../../server/config.ts";
import { chatStream } from "../../../server/llm.ts";

const [, , SRC, TITLE, OUT] = process.argv;
const { text } = JSON.parse(readFileSync(SRC, "utf8")) as { text: string };
const llm = { ...(await loadConfig()).llm, timeoutSeconds: 1800 };
const t0 = Date.now();
const answer = await chatStream(llm, [
  {
    role: "system",
    content: `You'll read a piece of writing in full. Someone is trying to understand it and is lost. Answer three questions about it, in its own terms:

1. What are its topics? As many or as few as it really has, named the way the writing itself would name them, each with what it actually says (its content, not a description of the section).
2. How do they connect? However they really do: in time, by cause, by contrast, as cases of one thing, as steps, as a hunt, as a reversal, anything. Say it plainly and specifically.
3. What's the appropriate way to display this, so the structure is seen at a glance rather than read? Describe the picture: its form, what goes where, what the eye follows. Choose it for this piece, not a general format.

Don't fill a standard outline. If something doesn't apply to this piece, leave it out.`,
  },
  { role: "user", content: `${TITLE}\n\n${text}` },
], () => {});
writeFileSync(OUT, `# ${TITLE}\n\n${answer.replace(/^[\s\S]*<\/think>\s*/, "").trim()}\n`);
console.log(OUT, `${Math.round((Date.now() - t0) / 1000)} s`);
