// F-PAPER-LINKS: a paper's "[74]" and "Fig. 2" read off its own text, to be made links.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { figuresOf, pdfAtPage, pointersIn, referenceHref, referencesOf, referencesSelected } from "../../shared/paperrefs.ts";
import { referencesInText } from "../../server/pdftext.ts";

describe("F-PAPER-LINKS: a paper's references and figures", () => {
  test("the reference list, numbered in brackets, run together, or by a number and a dot", () => {
    const paras = ["## Introduction", "Text [2].", "## References", "[1] A. Author. First. 2020. [2] B. Author. Second. arXiv:2301.01234, 2023.", "[3] C. Author. Third. doi:10.1145/3592433.", "## Appendix", "[9] not a reference"];
    const r = referencesOf(paras);
    assert.deepEqual([...r.keys()], [1, 2, 3]);
    assert.match(r.get(2)!, /^B\. Author\. Second/);
    assert.equal(referenceHref(r.get(2)!), "https://arxiv.org/abs/2301.01234");
    assert.equal(referenceHref(r.get(3)!), "https://doi.org/10.1145/3592433");
    assert.match(referenceHref(r.get(1)!), /^https:\/\/scholar\.google\.com\/scholar\?q=A\.%20Author/);
    assert.deepEqual([...referencesOf(["## Bibliography", "1. One.", "2. Two."]).entries()], [[1, "One."], [2, "Two."]]);
    assert.equal(referencesOf(["## Bibliography", "Unnumbered one.", "Unnumbered two."]).get(2), "Unnumbered two.");
  });
  test("figures: a caption's PDF page, or a web page's picture", () => {
    const f = figuresOf(["Text.", "Figure 2: The pipeline.", "Fig. 3. Results", "![Figure 4: A cat](https://x/cat.png)"], [1, 3, 5, 0]);
    assert.deepEqual(f.get(2), { page: 3 });
    assert.deepEqual(f.get(3), { page: 5 });
    assert.deepEqual(f.get(4), { src: "https://x/cat.png" });
    assert.equal(pdfAtPage("https://arxiv.org/abs/2512.01234", 3), "https://arxiv.org/pdf/2512.01234#page=3");
  });
  test("pointers in a sentence: each number in a list, and figures however written", () => {
    const t = "AnyUp [74] and NAF [7, 12] differ (Fig. 2-(a)); see Figure 5.";
    const got = pointersIn(t).map(([a, b, p]) => `${t.slice(a, b)}:${p.kind}${p.n}`);
    assert.deepEqual(got, ["74:ref74", "7:ref7", "12:ref12", "Fig. 2:fig2", "Figure 5:fig5"]);
  });
  test("a PDF's reference list, from its text: two columns out of order, wrapped lines, cited-on pages dropped, the appendix after it left out", () => {
    const body = Array.from({ length: 60 }, (_, i) => `Body line ${i} as in AnyUp [3].`).join("\n");
    const text = `${body}
[3] Thomas Wimmer, Prune Truong, and Jan Eric Lenssen. Anyup: Universal feature up-
sampling. In ICLR, 2026. 2, 3, 5
References
[1] Omar Alama and Sebastian Scherer. Radseg. In CVPR, 2026. 21, 34
[2] Honggyu An, Jaewoo Jung, and others. Learning compact
3d representations. In CVPR, 2026. 3, 6,
20
14
A Implementation details
[9] Not a reference, in the appendix.`;
    const r = referencesInText(text);
    assert.deepEqual(Object.keys(r).map(Number).sort(), [1, 2, 3, 9].filter((n) => n !== 9));
    assert.equal(r[3], "Thomas Wimmer, Prune Truong, and Jan Eric Lenssen. Anyup: Universal feature upsampling. In ICLR, 2026.");
    assert.equal(r[2], "Honggyu An, Jaewoo Jung, and others. Learning compact 3d representations. In CVPR, 2026.");
    assert.equal(r[1], "Omar Alama and Sebastian Scherer. Radseg. In CVPR, 2026.");
  });
  test("words selected in a PDF's reference list are known for the entries they're in", () => {
    const refs = {
      12: "Alexey Dosovitskiy, German Ros, Felipe Codevilla, Antonio Lopez, and Vladlen Koltun. CARLA: An open urban driving simulator. In CoRL, 2017.",
      13: "Haoqiang Fan, Hao Su, and Leonidas J. Guibas. A point set generation network for 3D object reconstruction from a single image. In CVPR, pages 605-613, 2017.",
      23: "Tongyan Hua, Dongli Wu, Jinjing Zhu, Yinrui Ren, Zhongcheng Hong. Sat2City v2: Native 3D city asset generation from a single satellite image. arXiv preprint arXiv:2606.24138, 2026.",
    };
    // A piece of one, across a line break and a hyphen, as a PDF's text layer gives it.
    assert.deepEqual(referencesSelected("CARLA: An open ur-\nban driving simulator", refs), [12]);
    // Several whole entries, with their numbers and the pages they're cited on.
    assert.deepEqual(referencesSelected("[12] Alexey Dosovitskiy, German Ros, Felipe Codevilla, Antonio\nLopez, and Vladlen Koltun. CARLA. 6, 35 [13] Haoqiang Fan, Hao Su, and Leonidas J. Guibas. A point", refs), [12, 13]);
    // Just the number and the first words.
    assert.deepEqual(referencesSelected("[23] Tongyan Hua", refs), [23]);
    // Words from elsewhere in the paper, or too few to tell.
    assert.deepEqual(referencesSelected("masked voxel completion", refs), []);
    assert.deepEqual(referencesSelected("We thank everyone at NAVER AI Lab", refs), []);
    assert.deepEqual(referencesSelected("In", refs), []);
  });
});
