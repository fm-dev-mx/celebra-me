---
template: agent-report-contract
purpose: Human-facing evidence reports and material decision prompts
version: 1.4.0
applies_to:
  - .agent/skills/error-remediation/SKILL.md
  - .agent/skills/staged-code-review
  - .agent/skills/staged-code-review-apply
  - .agent/skills/commit-planner
---

# Agent Report Contract

Presentation guidance for the listed workflows. Task/Handoff semantics remain in
[plans/README.md](../plans/README.md); this template grants no edit, Git, or environment authority.
Follow the user's requested output format. Preserve the workflow's required evidence and statuses.

## Report content

Lead with the verdict and material finding. Include actionable findings or commit boundaries,
expected vs observed behavior, why it matters, the concrete correction, and supporting file/line or
validation evidence. Keep risk, cleanup, apply-tags, and mixed staged/unstaged state explicit when
those distinctions affect the next action.

Use short prose, lists, or cards according to complexity. Omit empty sections and repeated
summaries. Report validation passed/failed/not run, residual risks, and session/stash state when
relevant. The layouts below are minimum shapes, not extra gates.

## Minimum layouts

Header line first: `**Veredicto:**` (counts or outcome) plus `**Alcance:**` / `**Árbol:**` /
`**Estado:**` when it applies. Then only the sections the workflow needs, in this order.

- **staged-code-review:** `## HIGH` / `## MEDIUM` / `## LOW` groups. Each finding:
  `path:line · ~lines · lang · apply: auto-safe|needs-confirm`, then **Clase** (risk|cleanup), **Qué
  pasa**, **Por qué importa**, **Fix**. LOW may be one-line bullets. End with `## Decisión`: one
  apply question when everything is `auto-safe`; a lettered choice when scope is mixed.
- **staged-code-review-apply:** pre-apply shows a `## Deletion manifest` plus the choice
  (auto-safe + manifest, auto-safe only, no changes). Post-apply: `## Manual` (governance paths such
  as `docs/**` are never auto-applied), `## Aplicado` table (`Archivo | Cambio | ~líneas`),
  `## Omitido`, a `## Decisión` (plan commits with `commit-planner`, review the diff, or stop) and
  `## Verify` with each check as PASS/FAIL/skipped and stash state.
- **commit-planner:** `**Veredicto:** one commit | should split · N commits · CHANGELOG n/a|needed`.
  Per commit: `## Commit N — <header>`, **Intent**, **Incluye**, **Fuera**, **Usuario stagea**
  (exact `git add` paths or `git add -p`; the agent does not stage unless authorized), then the
  message body. End with a choice: authorize the agent to run the plan, user stages manually, or
  plan only.
- **error-remediation:** `**Estado:** CYCLE n/3 · VERIFY PASS|FAIL`, **Error**, **Dónde**
  (`path:line`, category, complexity), **Lock**, then **Hipótesis actual**, **Por qué cambió vs
  ciclo anterior**, **Fix propuesto** and the re-run command. After cycle 3 or an out-of-scope lock:
  `# Escalation — remediation exhausted` with **Bloqueante**, **Intentos**, what each cycle tried
  and a choice (pause and name the next approach, one bounded extra attempt, or revert this
  remediation's changes).

Choices list the recommended option first, tagged `[Recomendado]`, each with **Objetivo** and
**Pasos / Ej.**; layouts grant no authorization.

## Decisions and authorization

- Ask only for missing material intent, scope, acceptance, or permission required by the owning
  rule. Continue already-authorized work without a proceed/stop prompt or cosmetic feedback gate.
- Front-load owner decisions. Gather every material owner decision the task needs, then ask them all
  in ONE round at the start: at most four questions, each with its recommended option first (offer
  two or three meaningful choices; do not invent a third option merely to fill a template). Ask
  again only when new evidence appears that changes a decision. This changes when a question is
  asked, never whether: every approval an owning rule requires (Git writes, merge, deploy,
  Production) still needs its explicit yes.
- Describe the exact action and consequence briefly. Never recommend a policy-violating option.
- Bind approval to the actual pending action and scope. Do not interpret an ambiguous affirmative as
  permission for a broader option, destructive operation, or unrelated Git/environment write.
  Clarify only if the intended authorized action remains ambiguous.
- Reuse explicit current-task authorization; do not ask again between commits of an approved plan or
  for a remediation choice already made. New scope or protected-state drift requires the owning
  policy's decision process.
- Keep required failure escalation and human acceptance gates. A shorter report never waives them.

Match the user's language for report prose; technical identifiers and commit messages follow the
repository language rules.
