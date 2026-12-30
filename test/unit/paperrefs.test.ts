// F-PAPER-LINKS: a paper's "[74]" and "Fig. 2" read off its own text, to be made links.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { citationsIn, citedEntry, figuresOf, pdfAtPage, pointersIn, referenceHref, referencesOf, referencesSelected, shortAuthors, entryParts } from "../../shared/paperrefs.ts";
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
  test("a web address broken where the PDF's lines wrapped is joined up again; what follows it isn't taken in", () => {
    const e = "Guohao Li. Camel. In NeurIPS, 2023. URL https://proceedings.neurips. cc/paper/2023/hash/a3621ee907def47c1b952a de25c67698-Abstract-Conference. html.";
    assert.equal(referenceHref(e), "https://proceedings.neurips.cc/paper/2023/hash/a3621ee907def47c1b952ade25c67698-Abstract-Conference.html");
    assert.equal(referenceHref("URL https://openreview.net/forum? id=abc123."), "https://openreview.net/forum?id=abc123");
    assert.equal(referenceHref("See https://example.org/a. Accessed 2023."), "https://example.org/a");
    assert.equal(referenceHref("https://github.com/foo/ bar. 2021."), "https://github.com/foo/bar");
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
    const got = pointersIn(t).map(([a, b, p]) => `${t.slice(a, b)}:${p.kind}${"n" in p ? p.n : ""}`);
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
  test("a supplement after the list isn't part of its last entry, nor are the supplement pages it's cited on", () => {
    const text = [
      ...Array(40).fill("Body text."),
      "References",
      "[61] Xingyilang Yin, Qi Zhang, and Xiaodong Cun. GSFixer: Improving 3D gaussian splatting. arXiv preprint arXiv:2508.09667, 2025. S4",
      "[62] Yuyang Yin, Chenjie Cao, and Chunchao Guo. WorldExpand: Building",
      "coherent 3D worlds via sparse joint panoramic expansion.",
      "arXiv preprint arXiv:2611.34810, 2026. S6",
      "",
      "11",
      "",
      "\fTerraWeld: Persistent 3D Worlds from Imperfect Generated Views",
      "Supplementary Material",
      "Table S1. Reconstruction time on NVIDIA H20 GPUs. Mean",
      "and median are minutes per scene.",
    ].join("\n");
    const r = referencesInText(text);
    assert.equal(r[61], "Xingyilang Yin, Qi Zhang, and Xiaodong Cun. GSFixer: Improving 3D gaussian splatting. arXiv preprint arXiv:2508.09667, 2025.");
    assert.equal(r[62], "Yuyang Yin, Chenjie Cao, and Chunchao Guo. WorldExpand: Building coherent 3D worlds via sparse joint panoramic expansion. arXiv preprint arXiv:2611.34810, 2026.");
    // Without the pages it's cited on, the supplement's heading alone ends it.
    const plain = referencesInText(text.replace(" 2026. S6", " 2026."));
    assert.equal(plain[62], r[62]);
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

  test("author-year citations, each in a group its own, and the entry each is to by first author and year", () => {
    const pdf = [
      "References",
      "Achiam, J.; Held, D.; and Abbeel, P. 2017. Constrained Policy Optimization. In Proceedings of",
      "Machine Learning Research, 22–31. PMLR.",
      "Fu, Y.; Huang, H.; Jiang, K.; Liu, J.; Jiang, Z.; Zhu, Y.; and",
      "Zhao, D. 2026. Revisiting On-Policy Distillation. arXiv:2603.25562.",
      "Huang, C.; Zhang, H.; and Koniusz, P. 2026a. Concentrated Gradients Amplify Forgetting.",
      "Huang, W.-P.; Yu, C.-E.; and Lee, H.-y. 2026b.",
      "Rethinking Entropy Minimization in Test-Time Adaptation. arXiv:2605.08186.",
      "",
      "Kang, B.; Jie, Z.; and Feng, J. 2018. Policy Optimization with",
      "Demonstrations. In Proceedings of the 35th International",
      "Conference on Machine Learning, 2469–2478. PMLR.",
      "Kang, Z.; Liao, C.; and Xu, H. 2025. Entropy Regularizing Activation. arXiv:2510.08549.",
    ];
    const r = referencesInText([...Array(40).fill("Body text."), ...pdf].join("\n"));
    assert.equal(Object.keys(r).length, 6, "Zhao, D. 2026 runs on from Fu's entry, not one of its own");
    assert.match(r[2], /^Fu, Y\..*Zhao, D\. 2026\. Revisiting/);
    const refs = new Map(Object.entries(r).map(([k, v]) => [Number(k), v]));
    const text = "autoregressive entropy decompositions (Kang, Jie, and Feng 2018; Huang et al. 2026b), as Kang et al. (2025) show; (e.g., Achiam et al. 2017).";
    const cites = citationsIn(text);
    assert.deepEqual(cites.map(([a, b]) => text.slice(a, b)), ["Kang, Jie, and Feng 2018", "Huang et al. 2026b", "Kang et al. (2025)", "e.g., Achiam et al. 2017"]);
    const entries = cites.map(([, , p]) => (p.kind === "cite" ? citedEntry(refs, p.name, p.year) : undefined));
    assert.match(entries[0]!, /^Kang, B\..*Policy Optimization with Demonstrations/);
    assert.match(entries[1]!, /^Huang, W\.-P\./);
    assert.match(entries[2]!, /^Kang, Z\./);
    assert.match(entries[3]!, /^Achiam/);
    assert.equal(citedEntry(refs, "Huang", "2026c"), undefined, "no such letter");
    assert.deepEqual(citationsIn("an interval (0, 2018) and (see below)"), []);
    assert.equal(pointersIn("Text [2] (Kang et al. 2025).").length, 2);
  });
  test("an entry with many authors is shown with its first three and et al.; a few are left as they are", () => {
    const many = Array.from({ length: 200 }, (_, i) => `Author${i} Name`).join(", ");
    assert.equal(shortAuthors(`${many}, and Yang You. DeepSeek-V3 technical report, 2024.`), "Author0 Name, Author1 Name, Author2 Name, et al. DeepSeek-V3 technical report, 2024.");
    assert.equal(
      shortAuthors("Lakshya A Agrawal, Shangyin Tan, Dilara Soylu, Noah Ziems, Rishi Khare, Krista Opsahl-Ong, Arnav Singhvi, Herumb Shandilya, Michael J Ryan, Meng Jiang, et al. GEPA: Reflective prompt evolution. In ICLR, 2026."),
      "Lakshya A Agrawal, Shangyin Tan, Dilara Soylu, et al. GEPA: Reflective prompt evolution. In ICLR, 2026.",
    );
    assert.equal(
      shortAuthors("Kang, B.; Jie, Z.; Feng, J.; Li, A.; Bo, C.; Du, D.; Ek, E.; Fo, F.; and Go, G. 2018. Policy Optimization with Demonstrations. In ICML."),
      "Kang, B.; Jie, Z.; Feng, J., et al. 2018. Policy Optimization with Demonstrations. In ICML.",
    );
    assert.equal(shortAuthors("A. Author, B. Author, C. Author, D. Author, E. Author, F. Author, G. Author, H. Author, I. Author. Title. In X, 2020."), "A. Author, B. Author, C. Author, et al. Title. In X, 2020.");
    for (const e of ["Kang, B.; Jie, Z.; and Feng, J. 2018. Policy Optimization. In ICML.", "Anthropic. Claude Code, 2026a. URL https://claude.com/product/claude-code.", "Thomas Wimmer, Prune Truong, and Jan Eric Lenssen. Anyup. In ICLR, 2026."]) assert.equal(shortAuthors(e), e);
  });
  test("an entry in its parts, whatever its style: its title, its authors (shortened past eight), where and when", () => {
    const many = Array.from({ length: 52 }, (_, i) => `Author${i} Name`).join(", ");
    assert.deepEqual(entryParts(`${many}, and Yang You. AAAWorld: How far are we from generating AAA games with a single prompt?, 2026. URL https://arxiv.org/abs/2611.38800v2.`), {
      title: "AAAWorld: How far are we from generating AAA games with a single prompt?",
      authors: "Author0 Name, Author1 Name, Author2 Name, et al",
      rest: "2026. URL https://arxiv.org/abs/2611.38800v2.",
    });
    assert.deepEqual(entryParts("Xiuhui Zhang, Yi Chen, and Binhang Yuan. GameASG-Bench: Benchmarking autonomous software generation for game development. arXiv preprint arXiv:2609.21293, 2026b."), {
      title: "GameASG-Bench: Benchmarking autonomous software generation for game development",
      authors: "Xiuhui Zhang, Yi Chen, and Binhang Yuan",
      rest: "arXiv preprint arXiv:2609.21293, 2026b.",
    });
    assert.deepEqual(entryParts("Kang, B.; Jie, Z.; and Feng, J. 2018. Policy Optimization with Demonstrations. In ICML."), { title: "Policy Optimization with Demonstrations", authors: "Kang, B.; Jie, Z.; and Feng, J.", rest: "In ICML, 2018." });
    assert.deepEqual(entryParts("Anthropic. Claude Code, 2026a. URL https://claude.com/product/claude-code."), { title: "Claude Code", authors: "Anthropic", rest: "2026a. URL https://claude.com/product/claude-code." });
    assert.equal(entryParts("Huzita, H. Axiomatic development of origami geometry. 1989."), null, "not told apart: shown as written");
  });
  test("a running header between entries, an entry with a long list of authors, a URL broken at a line's end, then an appendix", () => {
    const body = Array(40).fill("Body text.").join("\n");
    const authors = Array.from({ length: 50 }, (_, i) => `Author${String.fromCharCode(65 + (i % 26))} Name${i}`).join(", ");
    const pages = [
      `3DGameAgentBench\n${body}`,
      `3DGameAgentBench\n${body}`,
      "3DGameAgentBench\nReferences\nXiuhui Zhang, Yi Chen, and Binhang Yuan. GameASG-Bench: Benchmarking autonomous software generation.\narXiv preprint arXiv:2609.21293, 2026b.\n\n16\n",
      `3DGameAgentBench\n\nPengfei Zhou, ${authors},\nand Yang You. AAAWorld: How far are we?, 2026. URL https://arxiv.org/abs/2607.051\n55.\n\n17\n`,
      "A\n\nB ENCHMARK C ONSTRUCTION AND TASK I NVENTORY\nWe split 100 tasks into disjoint sets.\nA. Evaluation Protocol and Scoring\nVerdict sources. The original evaluation reports, 2026.",
    ];
    const r = referencesInText(pages.join("\f"));
    assert.equal(Object.keys(r).length, 2, JSON.stringify(r));
    assert.match(r[1], /^Xiuhui Zhang, .*2026b\.$/, "no running header in it");
    assert.match(r[2], /^Pengfei Zhou, /, "an entry of its own after the header, its year past 600 letters");
    assert.match(r[2], /https:\/\/arxiv\.org\/abs\/2607\.05155\.$/, "the URL whole, and nothing of the appendix");
  });
  test("a list by full names under a heading in small capitals (\"R EFERENCES\"), and citations that find their entries by last name", () => {
    const pdf = [
      "R EFERENCES",
      "Lakshya A Agrawal, Shangyin Tan, Dilara Soylu, Noah Ziems, et al. GEPA: Reflective prompt",
      "evolution can outperform reinforcement learning. In International Conference on Learning Representations, volume 2026, pp. 8479–8565, 2026.",
      "Anthropic. Claude Code, 2026a. URL https://claude.com/product/claude-code.",
      "Product page; accessed September 26, 2026.",
      "Anthropic. Introducing Claude Opus 4.8, 2026b. URL https://www.anthropic.com/ne",
      "ws/claude-opus-4-8.",
      "ARC Prize Foundation. ARC-AGI-3: A new challenge for frontier agentic intelligence, 2026. URL",
      "https://arxiv.org/abs/2603.24621.",
      "Irving John Good. Speculations concerning the first ultraintelligent machine. In Advances in computers, volume 6, pp. 31–88. Elsevier, 1966.",
    ];
    const r = referencesInText([...Array(40).fill("Body text."), ...pdf].join("\n"));
    assert.equal(Object.keys(r).length, 5, JSON.stringify(r));
    assert.match(r[1], /^Lakshya A Agrawal, .*learning\. In International Conference/);
    assert.match(r[2], /^Anthropic\. Claude Code, 2026a\..*Product page/);
    const refs = new Map(Object.entries(r).map(([k, v]) => [Number(k), v]));
    assert.match(citedEntry(refs, "Agrawal", "2026")!, /^Lakshya A Agrawal/);
    assert.match(citedEntry(refs, "Anthropic", "2026b")!, /Opus 4\.8/);
    assert.match(citedEntry(refs, "Good", "1966")!, /^Irving John Good/);
  });
});
