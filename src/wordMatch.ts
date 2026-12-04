const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A pattern that finds any of these phrases as whole words, longest first ("magnetic field" wins
 * over "field"), for splitting text on: the phrase is the captured part. Never inside a word, so
 * "a function" isn't found in "zeta function".
 */
export function wholeWords(phrases: string[]): RegExp {
  const alt = [...phrases].sort((a, b) => b.length - a.length).map(escapeRe).join("|");
  return new RegExp(`(?<![\\p{L}\\p{N}])(${alt})(?![\\p{L}\\p{N}])`, "giu");
}
