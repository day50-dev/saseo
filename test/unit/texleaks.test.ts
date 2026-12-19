// arXiv's HTML (LaTeXML) leaves commands it couldn't run as text: a paper's page setup comes out as paragraphs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseHTML } from "linkedom";
import { withoutTexLeaks } from "../../server/pages.ts";

test("a paper's leaked page setup goes; its prose stays, without the stray command names; a bare-number heading goes", () => {
  const { document } = parseHTML(`<html><body>
    <div class="ltx_para"><span class="ltx_ERROR undefined">\\setlist</span>
      <p class="ltx_p">[itemize]leftmargin=18pt,noitemsep,topsep=2pt <span class="ltx_ERROR undefined">\\captionsetup</span>[figure]position=bottom,skip=6pt</p></div>
    <h2 class="ltx_title ltx_title_section"><span class="ltx_tag">1 </span></h2>
    <p class="ltx_p">0pt10pt plus 2pt minus 2pt3pt plus 1pt <span class="ltx_ERROR undefined">\\titlespacing</span>*</p>
    <h2 class="ltx_title ltx_title_section"><span class="ltx_tag">2 </span>Related work</h2>
    <p class="ltx_p">To explain the results in <span class="ltx_ERROR undefined">\\cref</span>sec:results, we analyze performance across four dimensions of the benchmark.</p>
    <p class="ltx_p">A paragraph with nothing wrong in it at all.</p>
  </body></html>`);
  withoutTexLeaks(document as unknown as Document);
  const text = document.body.textContent!.replace(/\s+/g, " ").trim();
  assert.doesNotMatch(text, /leftmargin|0pt10pt|\\/);
  assert.match(text, /2 Related work/);
  assert.doesNotMatch(text, /^1 /);
  assert.match(text, /To explain the results in sec:results, we analyze/);
  assert.match(text, /A paragraph with nothing wrong in it at all\./);
});

test("a page that isn't LaTeXML's is left alone", () => {
  const { document } = parseHTML(`<html><body><p class="ltx_p">leftmargin=18pt</p><h2 class="ltx_title">1</h2></body></html>`);
  withoutTexLeaks(document as unknown as Document);
  assert.match(document.body.textContent!, /leftmargin=18pt/);
});
