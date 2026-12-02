// Math written as LaTeX, as plain readable text, for the places that can't draw it (a hover's tooltip).
const SYMBOLS: Record<string, string> = {
  le: "≤", leq: "≤", ge: "≥", geq: "≥", ne: "≠", neq: "≠", approx: "≈", equiv: "≡", sim: "∼", cong: "≅",
  in: "∈", notin: "∉", subset: "⊂", subseteq: "⊆", cup: "∪", cap: "∩", emptyset: "∅", setminus: "∖",
  times: "×", cdot: "·", pm: "±", mp: "∓", div: "÷", infty: "∞", partial: "∂", nabla: "∇", sum: "∑", prod: "∏", int: "∫",
  to: "→", rightarrow: "→", leftarrow: "←", mapsto: "↦", Rightarrow: "⇒", iff: "⇔", forall: "∀", exists: "∃",
  ldots: "…", cdots: "⋯", dots: "…", langle: "⟨", rangle: "⟩", lfloor: "⌊", rfloor: "⌋", lceil: "⌈", rceil: "⌉",
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", zeta: "ζ", eta: "η", theta: "θ",
  iota: "ι", kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", rho: "ρ", sigma: "σ", tau: "τ",
  phi: "φ", varphi: "φ", chi: "χ", psi: "ψ", omega: "ω", Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ",
  Pi: "Π", Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω", ell: "ℓ",
};
const BLACKBOARD: Record<string, string> = { N: "ℕ", Z: "ℤ", Q: "ℚ", R: "ℝ", C: "ℂ", P: "ℙ" };

/** "\\(0 \\le r_i \\le \\min(a_i, 2q-1)\\)" → "0 ≤ r_i ≤ min(a_i, 2q-1)". */
export function texText(s: string): string {
  return s
    .replace(/\\\(|\\\)|\\\[|\\\]|\$\$?/g, "")
    .replace(/\\mathbb\{(\w)\}/g, (m, c: string) => BLACKBOARD[c] ?? c)
    .replace(/\\(?:text|mathrm|mathbf|mathit|mathcal|operatorname|textbf|textit|underline|overline|bar)\{([^{}]*)\}/g, "$1")
    .replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, "($1)/($2)")
    .replace(/\\sqrt\{([^{}]*)\}/g, "√($1)")
    .replace(/\\([A-Za-z]+)/g, (m, w: string) => SYMBOLS[w] ?? w)
    .replace(/\\[,;:! ]/g, " ")
    .replace(/([_^])\{([^{}]*)\}/g, (m, op: string, x: string) => (x.length === 1 ? `${op}${x}` : `${op}(${x})`))
    .replace(/\\\{|\\\}/g, (b) => b[1])
    .replace(/\s+/g, " ")
    .trim();
}
