# How much can a node-link graph carry? Empirical evidence

## Bottom line

- **No published study gives an exponent such as e ≈ n^1.2.** I found no study that fits comprehension limits as a power law in nodes and edges. The best controlled data (Yoghourdjian et al. 2021) is too coarse to fit one: node counts step by 25 and there are only three densities. Nothing contradicts n^1.2 either. The data simply cannot test it.
- **The best graph-visualization evidence is a breakdown point, and it sits far above the sizes Saseo draws.** In that study, people answered shortest-path questions wrong or "unsure" more than half the time at about 100 nodes and 200 edges (sparse), 75 nodes and 300 edges, or 50 nodes and 300 edges (dense). The break comes at roughly 200–300 edges in every case, which looks more like a fixed edge budget than a growth exponent. Edge crossings were the best single predictor of difficulty.
- **Graph-visualization research barely studies small diagrams.** A survey of 152 studies calls graphs under 20 nodes "small" and gives a "200 nodes, 10% density" threshold for detailed tasks. The authors say that threshold rests on researchers' intuition, not on experiments.
- **The relational-complexity line (Halford) fits the user's rule much better.** Its finding is that a relation binding four variables is the limit people can process at once, and five is at chance. People get past the limit by splitting a problem into parts that are processed one after another, or by chunking. That supports "a drawing says one relationship" plus "split into separate narratives" directly. It does not support any size formula for graphs.
- **A mathematical argument (not empirical) points to a linear edge budget, not n^1.2.** A graph with no crossings has at most 3n−6 edges. Above about 4n edges, crossings are forced and grow like e³/n². Combine that with the evidence that crossings are what hurt readers (Purchase 1997; Yoghourdjian 2021), and a ceiling of e = O(n) without crossings is defensible. The user's n^1.2 is inside that ceiling for any realistic n, so it is not wrong. It just is not what the evidence measures.

## Graph-visualization studies

1. **Yoghourdjian, Yang, Dwyer, Lee, Wybrow, Marriott (2021).** Scalability of Network Visualisation from a Cognitive Load Perspective. *IEEE TVCG* 27(2):1677–1687. doi:10.1109/TVCG.2020.3030459 · [arXiv 2008.07944](https://arxiv.org/abs/2008.07944)
   - **Method:** 22 participants, within-subjects. Task: find the shortest path between two nodes and count its length. Stimuli were 42 small-world graphs with 25–175 nodes (steps of 25) and density e/n = 2, 4 or 6. Measures were accuracy, time, self-rated difficulty, EEG and heart rate.
   - **Finding:** More than 50% wrong or unsure at ≥100 nodes (density 2), ≥75 nodes (density 4) and ≥50 nodes (density 6). At density 6 with ≥75 nodes, accuracy was about 16.7%, which is chance. Physiological load rose with difficulty and then fell, read by the authors as people giving up.
   - **Predictors:** The best single predictors of difficulty were the number of nodes and the global crossing count or crossing angle. Path length and straightness predicted poorly.
   - **Authors' conclusion:** Path-finding is "only reasonable" below 100 nodes for sparse graphs and below 50 for dense ones. They did not fit an exponent.
   - **For the rule:** There is a hard ceiling, and it is set by global clutter (crossings), not by the path being read. Even the reader's one relation fails if the rest of the drawing is busy.

2. **Yoghourdjian, Archambault, Diehl, Dwyer, Klein, Purchase, Wu (2018).** Exploring the limits of complexity: A survey of empirical studies on graph visualisation. *Visual Informatics* 2(4):264–282. doi:10.1016/j.visinf.2018.12.006 · [arXiv 1809.00270](https://arxiv.org/abs/1809.00270)
   - **Method:** Survey of 152 user studies.
   - **Finding:** Most tested graphs are small and sparse (129 of 152 studies used density below 20%). Size categories cut at 20, 50 and 200 nodes. The authors state that the "200 nodes and 10% density" threshold reflects researchers' intuition, not empirical research.
   - **Pilot results from cited studies:** 120 nodes at linear density 2.5 was the most people could finish in 2 minutes (Kobourov et al.). Graphs beyond 6 nodes were too hard to memorize (Marriott et al.).
   - **For the rule:** The field has no measured limit for small diagrams. It openly calls for one.

3. **Ghoniem, Fekete, Castagliola (2004; 2005).** INFOVIS 2004:17–24, doi:10.1109/INFVIS.2004.1. Journal version: *Information Visualization* 4(2):114–135, doi:10.1057/palgrave.ivs.9500092.
   - **Method:** Controlled experiment on random graphs with 20, 50 or 100 nodes and density 0.2, 0.4 or 0.6 (share of possible edges), up to about 100 nodes and 3,600 edges.
   - **Finding:** Node-link diagrams beat matrices only on small, sparse graphs. Above about 20 nodes, or as density rises, matrices win on most tasks. Path-finding is the exception and favors node-link throughout.
   - **Verification note:** The per-condition numbers come from secondary summaries (Okoe et al.; Yoghourdjian 2021). I could not open the original full text.
   - **For the rule:** A node-link picture stops paying off at a few dozen nodes once it is dense.

4. **Okoe, Jianu, Kobourov (2019).** Node-Link or Adjacency Matrices: Old Question, New Insights. *IEEE TVCG* 25(10):2940–2952. doi:10.1109/TVCG.2018.2865940 · [arXiv 1709.00293](https://arxiv.org/abs/1709.00293)
   - **Method:** Crowdsourced, between-subjects. 864 people across 14 tasks and two real networks, one of 258 nodes and 1,090 edges (e/n ≈ 4.2).
   - **Finding:** Node-link did better on topology and path tasks, matrices on some cluster tasks. The study does not vary size, so it gives no threshold.
   - **For the rule:** Only indirect relevance. Even at about 250 nodes, people can do local connectivity tasks with interaction.

5. **Ren, Marshall, Laurienti et al. (2019).** Understanding node-link and matrix visualizations of networks: A large-scale online experiment. *Network Science*. doi:10.1017/nws.2019.6
   - **Method:** Large online experiment on social networks of 20 or 50 nodes.
   - **Finding:** Node-link was best overall, but its advantage shrank at 50 nodes.
   - **For the rule:** Comprehension is already slipping between 20 and 50 nodes.

6. **Purchase (1997).** Which aesthetic has the greatest effect on human understanding? *Graph Drawing (GD '97)*, LNCS 1353. doi:10.1007/3-540-63938-1_67
   - **Method:** Small online experiments measuring time and errors.
   - **Finding:** Cutting edge crossings matters far more than other layout choices. Fewer bends and more symmetry matter less.
   - **For the rule:** Crossings are the cost to avoid, which ties into the crossing-count argument below.

7. **Soni, Lu, Hansen, Purchase, Kobourov, Maciejewski (2018).** The Perception of Graph Properties in Graph Layouts. *Computer Graphics Forum* 37(3):169–181. doi:10.1111/cgf.13410
   - **Method:** 588 crowd participants.
   - **Finding:** How precisely people judge density and clustering follows Weber's law (a proportional, just-noticeable difference) on graphs of about 100 nodes.
   - **For the rule:** People read density as an overall texture, not as countable relations. Beyond a few edges, extra edges stop being "said" and become texture.

8. **Huang, Eades, Hong (2009).** Measuring effectiveness of graph visualizations: A cognitive load perspective. *Information Visualization* 8(3):139–152. doi:10.1057/ivs.2009.10
   - **Content:** A framework that combines mental effort with performance ("visualization efficiency"). The precursor is Huang, Hong, Eades, *APVIS 2006*:207–216.
   - **Note:** The full text is embargoed and I found no size or density thresholds in what is available.
   - **For the rule:** Method only. It establishes that identical accuracy can hide very different load.

9. **Marriott, Purchase, Wybrow, Goncu (2012).** Memorability of Visual Features in Network Diagrams. *IEEE TVCG* 18(12):2477–2485. doi:10.1109/TVCG.2012.245
   - **Finding:** Symmetry, collinearity and orthogonality help people recall a diagram. The survey above cites this paper's pilot finding that more than 6 nodes was too hard to memorize.
   - **For the rule:** For taking a diagram in and keeping it, the limit is single digits, close to the working-memory range.

## Concept maps and learning

10. **Nesbit & Adesope (2006).** Learning With Concept and Knowledge Maps: A Meta-Analysis. *Review of Educational Research* 76(3):413–448. doi:10.3102/00346543076003413
    - **Method:** 55 studies, 5,818 participants.
    - **Finding:** Maps help retention. The meta-analysis gives no analysis of map size.
    - **For the rule:** Node-link maps work, but this literature never measured a size limit.

11. **Amadieu, van Gog, Paas, Tricot, Mariné (2009).** Effects of prior knowledge and concept-map structure on disorientation, cognitive load, and learning. *Learning and Instruction* 19(5):376–386. doi:10.1016/j.learninstruc.2009.02.005
    - **Method:** 24 adults.
    - **Finding:** Novices learned more concepts, with less effort and less disorientation, from a hierarchical map than from a network map. Experts showed no difference.
    - **For the rule:** For newcomers, the shape of the connections matters (tree versus web), not only how many there are.

12. **Krieglstein, Schneider, Beege, Rey (2022).** How the design and complexity of concept maps influence cognitive learning processes. *Educational Technology Research and Development* 70:99–118. doi:10.1007/s11423-022-10083-2 · [PMC8788906](https://pmc.ncbi.nlm.nih.gov/articles/PMC8788906/)
    - **Method:** 122 students. Maps had 77 or 50 nodes, crossed with low or high salience of the map's structure.
    - **Finding:** A small multivariate effect of node count (ηp² = .06), but no significant effect on retention, comprehension or reported load taken separately. Salience affected disorientation.
    - **For the rule:** Between 50 and 77 nodes, size made little difference. Both maps were probably past any working-memory limit and were read piece by piece.

## Working memory and relational complexity

13. **Halford, Baker, McCredden, Bain (2005).** How Many Variables Can Humans Process? *Psychological Science* 16(1):70–76. doi:10.1111/j.0956-7976.2005.00782.x
    - **Method:** 30 academics interpreted graphed statistical interactions. These problems cannot be broken into smaller ones, so the number of variables sets the difficulty.
    - **Finding:** Accuracy and speed dropped significantly from 3-way to 4-way interactions, and 5-way was at chance. The abstract states: "a structure defined on four variables is at the limit of human processing capacity."
    - **For the rule:** This is the closest fit. The limit is on how many things are bound into one relation at once (about 4), not on nodes or edges.

14. **Halford, Wilson, Phillips (1998).** Processing capacity defined by relational complexity. *Behavioral and Brain Sciences* 21(6):803–865. doi:10.1017/S0140525X98001769
    - **Content:** The theory behind item 13. Capacity is measured by the number of arguments in a relation processed in parallel, about four ("quaternary") for adults. More complex tasks are handled by segmentation (doing the parts in sequence) and conceptual chunking (collapsing several variables into one).
    - **For the rule:** Segmentation is "separate narratives" and chunking is "a box standing for a group." Note that the BBS abstract page would not load, so I took the quaternary wording from the 2005 paper and the theory's standard statements.

15. **Cowan (2001).** The magical number 4 in short-term memory. *Behavioral and Brain Sciences* 24(1):87–114. doi:10.1017/S0140525X01003922
    - **Finding:** About 3–5 chunks when rehearsal and chunking are controlled. Miller's (1956) "7±2" is the older, looser estimate and is background only.
    - **For the rule:** A drawing someone takes in at a glance should carry about four things in one relation.

## Mathematical argument (not empirical)

16. **The crossing lemma.** Ajtai, Chvátal, Newborn, Szemerédi (1982), "Crossing-free subgraphs", *North-Holland Mathematics Studies* 60. doi:10.1016/S0304-0208(08)73484-4. Proved independently by Leighton (1983).
    - **Statement:** A graph with no crossings has e ≤ 3n−6. For e > 4n, any drawing has at least about e³/(64n²) crossings.
    - **For the rule:** Combined with items 1 and 6 (crossings drive difficulty), this suggests a budget linear in n, not n^1.2. The empirical link is an inference; no study tests the exponent.

## What this means for "a drawing says one relationship; a graph can only carry so much"

- **Supported:** There is a limit. At Saseo's scale it is set by working memory and relational complexity (about 4 things bound at once; items 13–15). Splitting into separate narratives is exactly how people get past it (item 14).
- **Supported:** Global clutter (crossings, density) makes even one path hard to read (items 1, 6). Avoiding crossings is the concrete drawing rule the evidence backs.
- **Not supported or refuted:** Any specific exponent. Graph-visualization studies start where Saseo stops (20+ nodes) and report thresholds, not fitted curves. The edge count where people fail in item 1 is about 200–300, which looks roughly constant rather than growing like n^1.2. If the axiom needs a quantity, "about four things per relation, no crossings, so e ≤ ~3n" can be defended from sources. n^1.2 cannot.

## Verification

- **DOIs confirmed through Crossref:** items 1, 3, 4, 5, 7, 10, 13, 14, 15 and 16.
- **DOIs from publisher pages or indexes:** items 2, 6, 8, 9, 11 and 12.
- **Read in full text:** items 1, 2 and 12.
- **Secondary sources only:** the per-condition results for Ghoniem (item 3).
