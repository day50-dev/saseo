# Research: empirical grounding for a small fixed alphabet of semantic relation shapes

Compiled 2026-12-10. I confirmed every item below exists by finding its record online: a DOI, publisher page, repository, or author PDF. Most of the empirical details (method, N, effect) come from abstracts and secondary summaries, not full texts. Where I could not see a figure, the entry says so. **[EMP]** = empirical study; **[META]** = meta-analysis; **[THEORY]** = theory or design framework.

---

## 1. Physics of Notations and its evaluations

**1.1 Moody, D. L. (2009). The "Physics" of Notations: Toward a scientific basis for constructing visual notations in software engineering.** *IEEE Transactions on Software Engineering*, 35(6), 756–779. https://doi.org/10.1109/TSE.2009.67 **[THEORY]**
- Sets out nine principles: semiotic clarity (one symbol per construct), perceptual discriminability, semantic transparency, complexity management, cognitive integration, visual expressiveness, dual coding, graphic economy and cognitive fit.
- **Implication:** This is the most direct theoretical warrant for "each shape means one thing everywhere" (semiotic clarity) and for a small alphabet (graphic economy). **Dual coding** cuts against "no words on lines": Moody recommends text *complementing* symbols, though not text replacing them.
- It also says letters should differ on several visual variables at once, not just one, to be told apart easily. Check that the bus, Y and fork differ in more than a single trait.

**1.2 van der Linden, D. & Hadar, I. (2019). A systematic literature review of applications of the Physics of Notations.** *IEEE TSE*, 45(8), 736–759. https://doi.org/10.1109/TSE.2018.2802910 (record: https://research-information.bris.ac.uk/en/publications/a-systematic-literature-review-of-applications-of-the-physics-of-) **[review of 70 applications]**
- Studies that *designed new* notations with PoN applied it with little critical scrutiny and seldom gave verifiable rationale.
- **Implication:** Citing PoN is not evidence. Record a rationale for each letter, per principle, and test it.
- Note: the DOI above is the expected IEEE one, but I confirmed the paper through institutional records, not the DOI itself.

**1.3 Caire, P., Genon, N., Heymans, P. & Moody, D. L. (2013). Visual notation design 2.0: Towards user comprehensible requirements engineering notations.** *RE 2013*, 115–124. https://doi.org/10.1109/RE.2013.6636711 **[EMP: 5 studies]**
- Novices designed i* symbols that *other novices* understood far better than the expert-designed standard. The press coverage says semantic transparency rose by almost 300%.
- **Implication:** Experts are poor judges of what lost readers will guess a shape means. Run naive-user guessing tests ("what does this shape say?") on each letter, especially versus (⊣⊢), aside and description bends, and the return.

**1.4 Stapleton, G., Rodgers, P., Touloumis, A. & Blake, A. (2020). Well-matchedness in Euler and linear diagrams.** *Diagrams 2020*, LNCS 12169, 247–263. https://doi.org/10.1007/978-3-030-54249-8_20 **[EMP: controlled experiment]**
- Diagrams using only "well-matched" meaning carriers gave the best task performance, where the visual relation mirrors the semantic one (for example, containment for subset).
- Mixing well-matched and non-well-matched carriers in one diagram should be approached with caution.
- **Implication:** This is strong support for "position is meaning" and for iconic letters: the bus should look like one-into-parts and the Y like many-become-one. A set where most letters are iconic and a few are arbitrary may underperform.

**1.5 Blake, A., Stapleton, G., Rodgers, P., Cheek, L. & Howse, J. (2014). The impact of shape on the perception of Euler diagrams.** *Diagrams 2014*, LNCS 8578. https://doi.org/10.1007/978-3-662-44043-8_16 **[EMP]**
- Curve shape measurably affected understanding: circles were best, then squares; ellipses and rectangles were worst.
- **Implication:** Small form choices in a letter's drawing have measurable comprehension costs. This supports the axiom that how a letter is drawn is part of the alphabet.

---

## 2. Arrow, line, containment and connection semantics

**2.1 Heiser, J. & Tversky, B. (2006). Arrows in comprehending and producing mechanical diagrams.** *Cognitive Science*, 30(3), 581–592. https://doi.org/10.1207/s15516709cog0000_70 (PDF: https://www.tc.columbia.edu/faculty/bt2158/faculty-profile/files/sincomprehendingandproducingmechanicaldiagrams.PDF) **[EMP: 2 experiments, description and production tasks]**
- The same diagram was read as *structure* without arrows and as *function, process or causation* with them. People given functional text spontaneously drew arrows.
- **Implication:** This directly supports a fat "story arrow" meaning leads-to/causes. It also warns that a plain arrow is ambiguous and readers will overload it. Keep other relations (bus, Y, correspondence) visibly *not* arrows, so the arrow keeps its causal and temporal reading.

**2.2 Tversky, B., Zacks, J., Lee, P. & Heiser, J. (2000). Lines, blobs, crosses and arrows: Diagrammatic communication with schematic figures.** *Theory and Application of Diagrams (Diagrams 2000)*, LNCS 1889, 221–230. https://doi.org/10.1007/3-540-44590-0_21 **[EMP: production and interpretation studies]**
- People use a small set of schematic figures whose *form* carries part of their meaning: a line connects, a blob is a region, a cross is an intersection, an arrow is asymmetry or direction. Viewers read them correctly from context.
- **Implication:** This is the closest empirical precedent for "an alphabet of stroke-forms with inherent meaning." It supports choosing letter forms from these natural mappings (line = relation, enclosure = grouping, asymmetric mark = direction) rather than arbitrary glyphs.

**2.3 Tversky, B. (2011). Visualizing thought.** *Topics in Cognitive Science*, 3(3), 499–535. https://doi.org/10.1111/j.1756-8765.2010.01113.x **[review of the empirical program]**
- Synthesizes the evidence that place, proximity, lines, boxes and arrows have consistent "natural" meanings: near means related, up means more or better, and a line means connection.
- **Implication:** This is the review-level warrant for "position is meaning." It also gives the reading-direction conventions the timeline axis and procedure steps should follow (left to right, top to bottom).

**2.4 Palmer, S. & Rock, I. (1994). Rethinking perceptual organization: The role of uniform connectedness.** *Psychonomic Bulletin & Review*, 1(1), 29–55. https://doi.org/10.3758/BF03200760 **[EMP plus theory]**
- Connected regions are a primary perceptual unit, stronger than proximity or similarity.
- **Implication:** A connecting stroke will dominate grouping. Bus and Y strokes will visually *bind* their boxes into one unit, so they should be used only where unity is the claim. Dotted correspondence rungs (weaker connectedness) are an appropriate choice for a looser relation.

**2.5 Holten, D. & van Wijk, J. J. (2009). A user study on visualizing directed edges in graphs.** *CHI 2009*, 2299–2308. https://doi.org/10.1145/1518701.1519054 (record: https://bibtex.github.io/CHI-2009-HoltenW.html) **[EMP: controlled study of speed and accuracy]**
- The standard arrowhead performed *poorly*. Tapered edges (wide at the source, narrow at the target) performed best.
- **Implication:** This matters for the "fat story arrow." A thick body with taper is better supported than a thin line with a head. Consider whether direction can be carried by the stroke's taper rather than a small head.

---

## 3. Knowledge maps, concept maps and graphic organizers (educational psychology)

**3.1 Nesbit, J. C. & Adesope, O. O. (2006). Learning with concept and knowledge maps: A meta-analysis.** *Review of Educational Research*, 76(3), 413–448. https://doi.org/10.3102/00346543076003413 (author page: https://www.sfu.ca/~jcnesbit/research/nesbitadesope2006.htm) **[META: 55 studies, 67 effect sizes, N = 5,818]**
- Constructing, modifying or *viewing* node-link maps raised retention compared with reading text, lists or outlines. Effects ranged from small to large depending on use and comparison, with substantial heterogeneity.
- **Implication:** This is the base evidence that showing readers a node-link map of a text helps. It does not isolate typed vs untyped links or labels vs shapes.

**3.2 Schroeder, N. L., Nesbit, J. C., Anguiano, C. J. & Adesope, O. O. (2018). Studying and constructing concept maps: A meta-analysis.** *Educational Psychology Review*, 30, 431–455. https://doi.org/10.1007/s10648-017-9403-9 **[META]**
- Overall g = 0.58. Constructing maps gave g = 0.72; *studying* given maps gave g = 0.43.
- **Implication:** A reader who only looks at Saseo's maps should expect a moderate benefit. Having the reader *work* the canvas (add, move, re-spell) is the stronger condition, which is consistent with the canvas-as-epistemology stance.

**3.3 O'Donnell, A. M., Dansereau, D. F. & Hall, R. H. (2002). Knowledge maps as scaffolds for cognitive processing.** *Educational Psychology Review*, 14(1), 71–86. https://doi.org/10.1023/A:1013132527007 **[review of the TCU knowledge-map program]**
- Reviews the Dansereau group's "knowledge maps": node-link maps with a small, *fixed set of typed links*, each labeled with a letter code (for example, part, type, characteristic, leads-to, analogy, example).
- Benefits were largest for low-prior-knowledge and low-verbal-ability learners. Maps laid out by gestalt principles worked better.
- **Implication:** This is the closest historical precedent for a fixed typed-relation vocabulary for explaining text to struggling readers. Their links were typed by *letter labels*, not by stroke form, so Saseo's "type by shape, no words on lines" is an untested variant of a tested idea.

**3.4 Lambiotte, J. G. & Dansereau, D. F. (1992). Effects of knowledge maps and prior knowledge on recall of science lecture content.** *Journal of Experimental Education*, 60(3), 189–201. https://doi.org/10.1080/00220973.1992.9943845 **[EMP]**
- Knowledge maps aided recall of lecture content mainly for *low prior knowledge* students. As cited later, they helped less (or lists helped more) for high prior knowledge.
- **Implication:** This supports Saseo's target audience: people lost after a lecture. The map's advantage may shrink for experts.

**3.5 Wiegmann, D. A., Dansereau, D. F., McCagg, E. C., Rewey, K. L. & Pitre, U. (1992). Effects of knowledge map characteristics on information processing.** *Contemporary Educational Psychology*, 17(2), 136–155. https://doi.org/10.1016/0361-476X(92)90055-4 **[EMP: 3 experiments]**
- They varied spatial configuration (gestalt-organized vs web-like), map format and link structure. Construction choices changed encoding and retrieval, moderated by spatial and verbal ability.
- **Implication:** This is direct evidence that *layout rules* for a typed-link map matter, not just link types. It supports fixed layout conventions (position is meaning) over free force-directed placement.

**3.6 Robinson, D. H. & Kiewra, K. A. (1995). Visual argument: Graphic organizers are superior to outlines in improving learning from text.** *Journal of Educational Psychology*, 87(3), 455–467. https://doi.org/10.1037/0022-0663.87.3.455 (PDF: https://bpb-us-e1.wpmucdn.com/websites.uta.edu/dist/f/5265/files/2025/05/1995RK.pdf) **[EMP: 2 experiments, N = 153]**
- Given enough study time, spatial graphic organizers beat outlines for learning *hierarchical and coordinate relations* from long texts. The authors call the effect "visual argument": relations can be read off position.
- **Implication:** This supports "position is meaning" and showing relations by layout rather than by linear text. The benefit needs time, so first exposure may not show it.

**3.7 Dexter, D. D. & Hughes, C. A. (2011). Graphic organizers and students with learning disabilities: A meta-analysis.** *Learning Disability Quarterly*, 34(1), 51–72. https://doi.org/10.1177/073194871103400104 **[META: 16 studies, N = 808]**
- Graphic organizers were associated with gains in vocabulary, comprehension and *inferential* knowledge for grade 4–12 students with learning disabilities.
- **Implication:** This is supportive evidence for struggling readers specifically.

**3.8 Butcher, K. R. (2006). Learning from text with diagrams: Promoting mental model development and inference generation.** *Journal of Educational Psychology*, 98(1), 182–197. https://doi.org/10.1037/0022-0663.98.1.182 **[EMP: text only vs simplified vs detailed diagrams, with think-aloud protocols]**
- Both kinds of diagram helped mental models. *Simplified* diagrams best supported factual learning and integrating information.
- **Implication:** This supports abstraction and generalization, showing fewer features at overview scale, and the "a handful of ideas, never an enumeration" axiom.

---

## 4. Formal visual languages, grammars and graphical semiology

**4.1 Bertin, J. (1967/1983/2010). *Semiology of Graphics: Diagrams, Networks, Maps*** (trans. W. J. Berg). Esri Press, ISBN 978-1-58948-261-6. https://www.esri.com/content/dam/esrisites/en-us/esri-press/book-pages/toc/semiology-graphics-diagrams-networks-maps.pdf **[THEORY]**
- Defines the visual variables (position, size, value, texture, color, orientation, shape) and their perceptual properties: selective, associative, ordered, quantitative.
- **Implication:** *Shape* is associative but not ordered. It is fine for distinguishing relation types, but readers will not perceive any ranking among the letters. Position and size carry order, which fits the timeline axis and procedure numerals.

**4.2 Mackinlay, J. (1986). Automating the design of graphical presentations of relational information.** *ACM Transactions on Graphics*, 5(2), 110–141. https://doi.org/10.1145/22949.22950 **[THEORY plus system]**
- Expressiveness criterion: a graphic should express all the facts and *only* those facts. Effectiveness criterion: rank encodings by perceptual accuracy.
- **Implication:** This is a formal statement of "no invented letters." A layout workaround that adds a visual relation (for example, an accidental adjacency or a bend that reads as a fork) violates expressiveness, because it asserts a fact the content does not hold.

**4.3 Marriott, K. & Meyer, B. (Eds.) (1998). *Visual Language Theory*.** Springer. https://doi.org/10.1007/978-1-4612-1676-6 **[THEORY]**
- Constraint multiset grammars and relational grammars specify a diagram language's syntax as symbols plus spatial constraints. Includes a survey of visual-language specification and a hierarchy of visual languages.
- **Implication:** This gives the formal machinery for writing Saseo's composition rules ("shapes combine by fixed rules") as a checkable grammar. The rules could then be machine-verified rather than enforced by convention.

**4.4 Gurr, C. A. (1999). Effective diagrammatic communication: Syntactic, semantic and pragmatic issues.** *Journal of Visual Languages & Computing*, 10(4), 317–342. https://doi.org/10.1006/jvlc.1999.0130 **[THEORY plus review]**
- Diagram effectiveness depends on how directly the syntactic relations of the picture match the semantic relations of the domain ("well-matched" or isomorphic), plus pragmatic factors.
- **Implication:** This is the theoretical root of 1.4. Each letter's geometry should share structure with its relation: the Y converges, the bus diverges, a cycle closes.

**4.5 Larkin, J. H. & Simon, H. A. (1987). Why a diagram is (sometimes) worth ten thousand words.** *Cognitive Science*, 11(1), 65–99. https://doi.org/10.1111/j.1551-6708.1987.tb00863.x (PDF: https://mechanism.ucsd.edu/bill/teaching/F12/cs200/Readings/larkin.whyadiagramissometimesworth.1987.pdf) **[THEORY plus computational analysis]**
- Diagrams help by indexing information by location, so related items sit together and search and recognition get cheaper. Only if the diagram is built to exploit this.
- **Implication:** This supports "position is meaning": put an argument's parts adjacent so the reader recognizes relations perceptually instead of searching.

**4.6 Green, T. R. G. & Petre, M. (1996). Usability analysis of visual programming environments: A 'cognitive dimensions' framework.** *Journal of Visual Languages & Computing*, 7(2), 131–174. https://doi.org/10.1006/jvlc.1996.0009 **[THEORY plus field analysis]**
- Gives dimensions for evaluating notations: viscosity, hidden dependencies, role-expressiveness, secondary notation, closeness of mapping, and others.
- **Implication:** "Secondary notation" (layout, tint and grouping outside the formal syntax) is a recognized, valued channel. That matches Saseo's "optionally semantic" stance on marks and tint, and it is a useful checklist vocabulary.

**4.7 Novick, L. R. & Hurley, S. M. (2001). To matrix, network, or hierarchy: That is the question.** *Cognitive Psychology*, 42(2), 158–216. https://doi.org/10.1006/cogp.2000.0746 **[EMP]**
- People hold abstract schemas for matrix, network and hierarchy diagrams. They map structural properties of content (global structure, building block, number of sets, item-link type and others) onto the right diagram type.
- **Implication:** This is evidence that readers have *pre-existing* structural schemas a small alphabet can tap. The bus maps to hierarchy, correspondence to matrix, and story arrows to network or path. Letters that align with these schemas should be learned faster.

---

## 5. Layout aesthetics, edge crossings and bent connectors

**5.1 Purchase, H. C. (1997). Which aesthetic has the greatest effect on human understanding?** *Graph Drawing (GD '97)*, LNCS 1353, 248–261. https://doi.org/10.1007/3-540-63938-1_67 **[EMP: online experiments]**
- Of five aesthetics (bends, crossings, angles, orthogonality, symmetry), *crossings* had by far the largest effect on comprehension. Bend minimization and symmetry had smaller effects.
- **Implication:** Crossings are the first thing a layout must avoid. Bends are comparatively cheap, which is reassuring for bent connectors, provided the bend does not change a letter's identity.

**5.2 Ware, C., Purchase, H., Colpoys, L. & McGill, M. (2002). Cognitive measurements of graph aesthetics.** *Information Visualization*, 1(2), 103–110. https://doi.org/10.1057/palgrave.ivs.9500013 **[EMP: path-finding task]**
- After path length, *continuity* (how straight a multi-edge path runs through nodes) and crossings were the main costs. Continuity had been neglected by earlier work.
- **Implication:** A chain of story arrows should run as a straight line. Angular deviation at each box costs reading time. This supports keeping a story's spine straight and routing asides and descriptions off it.

**5.3 Huang, W. (2008). An eye tracking study into the effects of graph layout.** arXiv:0810.4431. https://arxiv.org/abs/0810.4431 **[EMP: eye tracking, 16 participants, 6 drawings, preliminary]**
- Small *crossing angles* slowed path search and caused extra eye movements, while crossings barely affected node finding.
- Paths are harder to follow when many branches head toward the target, which Huang calls the "geometric-path tendency." Follow-up: Huang, Eades & Hong, "A graph reading behavior: Geodesic-path tendency," *IEEE PacificVis 2009*, 137–144 (https://bibbase.org/network/publication/huang-eades-agraphreadingbehaviorgeodesicpathtendency-2009).
- **Implication:** If a crossing is unavoidable, make it near 90°. Readers follow lines that head *toward* their goal, so a connector that bends away and back (for example, routing round cards) will be misread or slow. This bears directly on the Y's lines going round cards.

**5.4 Purchase, H. C., Hamer, J., Nöllenburg, M. & Kobourov, S. G. (2012). On the usability of Lombardi graph drawings.** *Graph Drawing (GD 2012)*, LNCS 7704. https://doi.org/10.1007/978-3-642-36763-2_40 (PDF: https://i11www.iti.kit.edu/extra/publications/phnk-otulg-12.pdf) **[EMP]**
- Users *preferred* curved (Lombardi) drawings, but straight-line drawings performed better on two of three tasks.
- **Implication:** Curved or bent connectors that look nice do not necessarily read better. Preference is not a proxy for comprehension.

**5.5 Kieffer, S., Dwyer, T., Marriott, K. & Wybrow, M. (2016). HOLA: Human-like orthogonal network layout.** *IEEE TVCG*, 22(1), 349–358. https://doi.org/10.1109/TVCG.2015.2467451 (PDF: https://ialab.it.monash.edu/~dwyer/papers/hola2015.pdf) **[EMP: study of how humans lay out diagrams, plus a user study]**
- Rules derived from how people hand-arrange orthogonal diagrams produced layouts users rated better than the best orthogonal algorithm. The rules include aligning, using trees as compact subunits, and keeping aspect ratio.
- **Implication:** This is a method to copy: derive Saseo's layout rules from how people place these letters by hand, then encode them as constraints.

---

## 6. Learnability, iconicity and chunking

**6.1 McDougall, S. J. P., de Bruijn, O. & Curry, M. B. (2000). Exploring the effects of icon characteristics on user performance: The role of icon concreteness, complexity, and distinctiveness.** *Journal of Experimental Psychology: Applied*, 6(4), 291–306. https://doi.org/10.1037/1076-898X.6.4.291 **[EMP]**
- The concreteness (iconicity) advantage mattered mainly for first grasp of meaning and *faded with experience*. Complexity effects persisted and slowed search. Distinctiveness helped when it came from both semantic and visual contrast.
- **Implication:** This is the strongest evidence on iconic vs arbitrary forms. Iconicity buys the *first* reading. Simplicity and distinctiveness buy *fluent* (literate, chunked) reading. Keep letters simple and mutually distinct, since that pays off long after the iconic hint stops mattering.

**6.2 Garrod, S., Fay, N., Lee, J., Oberlander, J. & MacLeod, T. (2007). Foundations of representation: Where might graphical symbol systems come from?** *Cognitive Science*, 31(6), 961–987. https://doi.org/10.1080/03640210701703659 (record: https://eprints.gla.ac.uk/29854) **[EMP: 3 "pictionary" experiments]**
- Through repeated interactive use, iconic drawings became simpler, more symbolic signs. Outsiders who were not part of the interaction struggled to read the evolved signs.
- **Implication:** Letters that drift toward compact arbitrariness become illegible to newcomers. Since Saseo's readers are always partly newcomers, the forms should keep their iconic core and not be abbreviated over time.

**6.3 Petre, M. & Green, T. R. G. (1993). Learning to read graphics: Some evidence that "seeing" an information display is an acquired skill.** *Journal of Visual Languages & Computing*, 4(1), 55–70. https://doi.org/10.1006/jvlc.1993.1004 **[EMP: expert vs novice]**
- Also: **Petre, M. (1995). Why looking isn't always seeing: Readership skills and graphical programming.** *Communications of the ACM*, 38(6), 33–44. https://doi.org/10.1145/203241.203251
- Experts read graphical notations by exploiting layout cues and secondary notation that novices miss. Graphical readership is learned, not given.
- **Implication:** This supports the "literacy" framing and warns that it must be *taught*. Plan on-ramps (first-use explanations, a legend, narrated first maps) rather than assuming the shapes are self-evident.

**6.4 Koedinger, K. R. & Anderson, J. R. (1990). Abstract planning and perceptual chunks: Elements of expertise in geometry.** *Cognitive Science*, 14(4), 511–550. https://doi.org/10.1207/s15516709cog1404_2 (1989 proceedings: https://escholarship.org/uc/item/6155k76j) **[EMP plus model]**
- Experts parse diagrams into *perceptual chunks* ("diagram configurations") that directly trigger schematic knowledge and let them skip steps.
- **Implication:** This is the cognitive mechanism behind "chunk spellings at a glance." Recurring combinations of letters (for example, a Y feeding a story arrow) should be drawn identically every time so they can become perceptual chunks.

**6.5 Cheng, P. C.-H. (2002). Electrifying diagrams for learning: Principles for complex representational systems.** *Cognitive Science*, 26(6), 685–736. https://doi.org/10.1016/S0364-0213(02)00086-1 (PDF: https://users.sussex.ac.uk/~peterch/papers/Cheng-CogSci26%286%29.pdf) **[EMP: classroom comparison]**
- A purpose-designed novel notation, AVOW diagrams, outperformed the conventional equations approach for learning electricity. Learners acquired "graphical chunks" for common configurations.
- **Implication:** This is evidence that a *designed* compositional notation can be learned quickly and beat the incumbent. Cheng's design principles (each law visible as a spatial constraint, compositional rules) parallel Saseo's alphabet idea.

**6.6 Hangul and featural scripts as an analogy:** I found no controlled study showing that a featural script (Hangul) is learned faster *because* it is featural. The nearest work is on grapho-phonemic systematicity in Hangul: an Edinburgh thesis (https://era.ed.ac.uk/items/464306b2-5641-4319-8e84-20ff8c00f45f) found that similar-looking letters share sounds and tested whether that aids learning, with mixed results between consonants and vowels. **Treat the Hangul/radicals analogy as design inspiration, not evidence.**

---

## 7. Closest analogues: argument maps, typed relation diagrams for text, causal diagrams

**7.1 Twardy, C. R. (2004). Argument maps improve critical thinking.** *Teaching Philosophy*, 27(2), 95–116. Preprint: https://philarchive.org/rec/TWAAMI (I did not find the DOI) **[EMP: pre/post course data, no randomized control]**
- Computer-based argument mapping courses (Reason!Able) were associated with gains in critical thinking more than triple those of other methods (California Critical Thinking Skills Test pre/post). The author began skeptical of a "Melbourne founder effect."

**7.2 Harrell, M. (2011). Argument diagramming and critical thinking in introductory philosophy.** *Higher Education Research & Development*, 30(3), 371–385. https://doi.org/10.1080/07294360.2010.502559 **[EMP: naturalistic quasi-experiment, N = 269]**
- Learning argument diagramming significantly improved argument-analysis scores, especially for low- and intermediate-achieving students.

**7.3 Dwyer, C. P., Hogan, M. J. & Stewart, I. (2012). An evaluation of argument mapping as a method of enhancing critical thinking performance in e-learning environments.** *Metacognition and Learning*, 7(3), 219–244. https://doi.org/10.1007/s11409-012-9092-1 **[EMP: N = 74, argument-mapping course vs no-instruction control]**
- The argument-mapping group improved on overall critical thinking and argument analysis more than controls.
- Companion: Dwyer, Hogan & Stewart (2013), *Thinking Skills and Creativity*, 8, 11–24 (https://doi.org/10.1016/j.tsc.2012.12.002). Across three experiments, *reading* argument maps increased immediate recall of arguments over outlines, summaries and plain text.
- Caveat: a 2011 controlled trial by the same group (N = 81) found mapping no better than *hierarchical outlining* on most measures.

Taken together, 7.1–7.3 imply:
- There is real but modest evidence that a *typed structural diagram of an argument* helps readers understand and recall text, more so for weaker students.
- Argument maps carry relation type by *color and position* (support vs objection) with sparse text. This is close to Saseo's versus and its leads-to/supports shapes.
- The effect is partly an instruction effect, and gains over good outlining are not always significant.
- The often-quoted "0.8 SD" figure from van Gelder's group traces to an unpublished Melbourne master's thesis (Alvarez Ortiz 2007), which I could not find. Do not cite it as established.

**7.4 Causal loop diagrams and the return or cycle letter:** I found no controlled comprehension experiment on causal loop diagram reading or link-polarity notation. Schaffernicht (2007, System Dynamics conference, https://proceedings.systemdynamics.org/2007/proceed/papers/SCHAF239.pdf) argues that polarity notation confuses learners, but that is argument, not experiment. Related evidence shows people misread accumulation even when given graphs: Cronin, Gonzalez & Sterman (2009), *Organizational Behavior and Human Decision Processes*, 108(1), 116–130 (https://doi.org/10.1016/j.obhdp.2008.03.003). **The return letter has no direct empirical support either way. It is a candidate for Saseo's own testing.**

**7.5 Rhetorical structure theory visualizations:** I found only tool papers with informal formative evaluations (for example, DAViewer: https://www.academia.edu/2887613/Facilitating_Discourse_Analysis_with_Interactive_Visualization) and no comprehension experiments with lay readers. **This is a gap.**

---

## 8. Supporting: signaling and multiscale views

**8.1 Richter, J., Scheiter, K. & Eitel, A. (2016). Signaling text-picture relations in multimedia learning: A comprehensive meta-analysis.** *Educational Research Review*, 17, 19–36. https://doi.org/10.1016/j.edurev.2015.12.003 **[META: 27 studies, 45 comparisons, N = 2,464]**
- Signaling how text and picture correspond helps, particularly for *low prior knowledge* learners.
- **Implication:** This supports the voice narrating the canvas (the voice says what the shape asserts as it appears), a sound substitute for words on lines.
- Note: I found this one through secondary records; the DOI is the expected one but I did not open it.

**8.2 Fabrikant, S. I. (2001). Evaluating the usability of the scale metaphor for querying semantic spaces.** *COSIT 2001*, LNCS 2205. PDF: https://user.geo.uzh.ch/sfabri/pubs/cosit01/fabrikant_cosit01.pdf **[EMP]**
- People readily mapped map *zoom* onto *level of detail* in a document hierarchy.
- **Implication:** This is the nearest evidence for "different scales show different features" (cartographic generalization applied to idea maps). It is thin.

---

## What the evidence says about Saseo's specific principles

| Principle | Evidence | Strength |
|---|---|---|
| Each shape means one thing everywhere | Moody (semiotic clarity); Stapleton et al. 2020 (mixing well- and ill-matched carriers hurts); Heiser & Tversky (arrows get overloaded) | Moderate. Theory plus indirect experiments |
| Typed relations, small fixed set | Dansereau knowledge maps (fixed link types, gains for low-prior-knowledge learners); Nesbit & Adesope; argument maps | Moderate. But no study isolates "typed by shape" from "typed by label" |
| No words on lines | Nothing tests it directly. Moody's *dual coding* argues for some text. Knowledge maps used letter labels. Signaling meta-analysis supports pairing visuals with *spoken* words | **Untested.** The voice-narration channel is the best-supported substitute |
| Position is meaning | Robinson & Kiewra; Larkin & Simon; Tversky 2011; Wiegmann et al. 1992 (layout changes encoding); Novick & Hurley (structural schemas) | Strong |
| Iconic, well-matched forms | Stapleton 2020; Gurr 1999; Caire 2013; Tversky et al. 2000 | Strong for the first reading |
| Readers become literate and chunk | Petre & Green 1993; Koedinger & Anderson 1990; Cheng 2002; McDougall 2000 (iconicity fades, simplicity and distinctiveness persist) | Moderate. Needs teaching and exactly repeated forms |
| Bent connectors and layout | Purchase 1997 (crossings matter most, bends less); Ware 2002 (path continuity); Huang 2008 (crossing angles, paths heading toward the target); Lombardi study (curves preferred but not better) | Strong. Avoid crossings, keep story spines straight, cross near 90°, don't route lines away from their target |
| Scale-dependent features | Butcher 2006 (simplified diagrams integrate better); Fabrikant 2001 | Weak to moderate |

## Gaps: looked for and not found

1. **No direct test of "type by stroke shape, no labels" vs "labeled links"** in concept or knowledge maps. Searches for labeled vs unlabeled link comprehension found only studies of *what learners fill in*. This is the central claim of the language and it is untested in the literature.
2. **No empirical study of featural or compositional diagram alphabets** (Hangul- or radical-style composition) for relation diagrams. Hangul learnability evidence is about sound–shape systematicity, not composition.
3. **No comprehension experiments for causal loop or polarity notation, or for rhetorical structure theory diagrams** with lay readers.
4. **No study applying formal cartographic generalization** (selection, simplification, displacement) to concept or idea maps and measuring comprehension.
5. **No test of specific Saseo-like letters:** versus as ⊣⊢, dotted correspondence rungs, or Y vs bus discrimination. Holten & van Wijk is the only experiment on edge-*form* semantics I found, and it covers direction only.
6. **The van Gelder argument-mapping meta-analysis** (the "0.8 SD" figure) exists only as secondary quotation of an unpublished thesis. I could not find the primary source.
7. **Novick (2006), QJEP, "Understanding spatial diagram structure"** is confirmed by citation only. I could not find its DOI or page, so it is left out.

**Suggested next step from the gaps:** a small within-subjects study, modeled on Caire et al. 2013 and McDougall et al. 2000. First, naive readers guess each letter's meaning unprompted. Then they read the same maps drawn with shapes only vs shapes plus link labels, measuring accuracy and time over repeated sessions.
