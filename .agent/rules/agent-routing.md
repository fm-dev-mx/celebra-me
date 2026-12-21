# Agent Routing Rules — Celebra-me

This file defines the agent operating procedure and how an orchestrator routes work to
provider-neutral roles. A runtime may perform a role directly or use any compatible
temporary-subagent capability.

## Prerequisites

Before routing, read:

- `AGENTS.md` — entry point and non-negotiables
- `.agent/rules/gatekeeper.md` — review/remediation contract
- `.agent/rules/git-safety.md` — Git write policy

## Operating Procedure

1. **Load Governance:** Read mandatory bootstrap rules (`gatekeeper.md`, `git-safety.md`). Consult
   `.agent/routing-matrix.yaml` (or `.agent/index.md`) for domain-specific context additions.
2. **Preflight Assigned Checkout:** Stay in the checkout assigned to the task; do not enumerate,
   inspect, select, or claim a sibling worktree. Confirm the current checkout path, branch, and
   working-tree state. If it does not match the requested lane, stop and ask the user rather than
   switching or continuing elsewhere. A second checkout may be touched only when the user names it
   and authorizes the exact operation, following `.agent/rules/git-safety.md`.
3. **Set Scope:** Establish the Task Contract for this work (objective, `operation_mode`, authorized
   actions, scope, non-goals, invariants, acceptance, verification, stop conditions) per
   `.agent/plans/README.md`. State file boundaries explicitly. Gather every material owner decision
   and ask them all in one round now (at most four questions, recommended option first); ask again
   only when new evidence appears. Approval gates keep their explicit yes. For mutable sessions, run
   `pnpm agent:git-safety:start --session=<branch>` (interactive plumbing; see
   `.agent/rules/git-safety.md`).
4. **Implement Narrowly:** Edit only authorized files within scope. Keep the implementation simple,
   avoid duplicate owners and speculative legacy compatibility, and do not clean unrelated working
   tree changes. Update only the canonical documents and discovery references whose contracts
   changed.
5. **Verify Proportionally:** Run the Gatekeeper validation tier matching the change scope (Tier A:
   `validate:changed`, Tier B: `type-check`, Tier C: `pnpm run ci`).
6. **Finish Session:** Close the mutable session with
   `pnpm agent:git-safety:finish --session=<branch>`. On failure, preserve evidence, report drift,
   and do not auto-remediate.
7. **Report:** Close with the Handoff Contract fields that apply (completed work, evidence,
   validation passed/failed/not run, risks, authorization/exceptions, git/worktree state, next
   decision) per `.agent/plans/README.md`.

### Proportional Execution & Tooling Rules

- **Reusable Evidence:** Reuse unchanged evidence. Repeat a read or search when a new question,
  relevant file change, or stale context requires it.
- **Fail-Fast Credential Access:** If required credentials or environment variables are missing,
  stop the dependent operation and report an `Environmental Blocker`. Continue independent work;
  never infer healthy/empty state, edit `.env` speculatively, or guess secrets.
- **Subagent Delegation:** Delegate to subagents only when work is self-contained, has explicit file
  boundaries, clear verification criteria, and justifies handoff overhead per the delegation
  sections below.
- **Stop Conditions:** Stop when acceptance criteria are supported by evidence. Do not reopen
  planning or expand scope without new evidence or an explicit task-contract change.

---

## Route by Responsibility

| Work                                                     | Role contract                  | Typical capabilities                                          |
| -------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------- |
| Astro, TypeScript, SCSS, refactors, bug fixes            | `celebra-builder`              | repository read/write, command execution                      |
| Invitation, UI, social, or marketing copy                | `celebra-copywriter`           | repository read/write, Spanish copy expertise                 |
| Visual direction, palettes, image prompts, design review | `celebra-visual-director`      | repository read, vision; image generation only when requested |
| Tests, screenshots, links, accessibility, proofreading   | `celebra-qa`                   | repository read, command execution, browser when needed       |
| Reference-driven visual redesign                         | visual-director → builder → QA | direction, bounded implementation, evidence-based review      |

The orchestrator normally handles planning, decomposition, governance decisions, and result
synthesis. Documentation implementation may use the builder role when it is a bounded file-edit
task. Research stays with the orchestrator unless it forms an independent, self-contained
investigation.

Use `.agent/skills/invitaciones/modos/design-reference-to-build.md` when supplied or cited visual
references require interpretation before implementation. Do not impose it on a correction whose
target and expected result are already objective (for example, an exact copy replacement or
spacing/token value).

## Reference-Driven Routing Decisions

`design-reference-to-build` and `client-invitation-audit` are modes of the `invitaciones` skill.

- **Request:** Build a new real invitation from visual references
  - **Route and roles:** `design-reference-to-build` + `client-invitation-audit`; visual-director →
    builder → QA
  - **Block or escalate when:** Block on missing baseline, critical asset, Lane A/Lane B decision,
    or observable criteria; ask the user when intent or client facts are materially unresolved
- **Request:** Build a new demo, landing, or dashboard from visual references
  - **Route and roles:** `design-reference-to-build`; visual-director → builder → QA
  - **Block or escalate when:** Block on an unusable reference, baseline, critical asset, or
    acceptance gap; ask the user when resolving it would change intent or scope
- **Request:** Refine part of an existing surface
  - **Route and roles:** Direct builder + focused QA when the delta is explicit; otherwise
    `design-reference-to-build`
  - **Block or escalate when:** Block when the intended delta cannot be observed or safely bounded;
    escalate material design choices to the user
- **Request:** Audit an already implemented invitation
  - **Route and roles:** QA using `creative-qa-report`; add `client-invitation-audit` only for
    pipeline, asset, or Lane A/Lane B discovery
  - **Block or escalate when:** Report `Blocked` when the route, environment, baseline, or evidence
    is unavailable; do not remediate unless the task authorizes it
- **Request:** Create or extend a reusable theme, token, preset, or variant
  - **Route and roles:** `theme-architecture` (Governance Audit); add `design-reference-to-build`
    and visual-director → builder → QA when references determine visual intent
  - **Block or escalate when:** Block on an unresolved live contract, resolver fallback, or missing
    cross-preset evidence; ask the user before materially expanding reusable scope
- **Request:** Implement visual work that changes copy or data
  - **Route and roles:** Add copywriter for copy and the owning content/data workflow; builder
    implements the approved result and QA verifies it
  - **Block or escalate when:** Block on missing source data, invented client facts, or absent
    mutation authority; ask the user for the missing fact or authorization
- **Request:** Work from incomplete, inconsistent, or low-quality references
  - **Route and roles:** Visual-director records unsupported details in the brief; continue only
    when the remaining criteria are observable, then builder → QA
  - **Block or escalate when:** Block when a missing decision prevents an observable criterion or
    requires invented content/assets; ask the user to resolve the material choice

The orchestrator may perform these roles directly. The sequence names decision ownership, not a
requirement to create subagents.

## When to Delegate

Use a temporary subagent only when the work meets **all** of these criteria:

1. It has enough independent value to justify handoff overhead.
2. It is self-contained and can finish without user interaction.
3. It has explicit file or output boundaries.
4. It has clear success criteria and a verification path.

Estimated minutes, file count, or creation of a component/page do not independently justify a
handoff. If the orchestrator already performed the central investigation, it must not delegate the
same exploration again.

## When NOT to Delegate

- Tasks requiring tight visual coordination or Production owner approval.
- Tasks whose intermediate output must be reviewed before the next action.
- Small tasks the orchestrator can complete directly with less overhead.
- Tasks touching production data or requiring user approval.

## Delegation Contract

Every handoff must include these Delegation Contract fields and remain consistent with the parent
Task Contract / Handoff Contract in `.agent/plans/README.md`:

1. Objective and role contract.
2. Allowed files or systems and explicit non-goals.
3. Required context, including `AGENTS.md` and relevant rules/docs.
4. Safety constraints, authority, and prohibited operations.
5. Required capabilities, unavailable capabilities, and inputs/evidence.
6. Acceptance criteria, validation strategy, and expected output/handoff format.

Restrictions in role contracts and handoffs are mandatory instructions unless the active runtime can
enforce them mechanically. Never claim hard tool isolation without verifying that capability.
Model/provider selection is runtime-owned and must not be encoded in repository role contracts.

## Multi-Agent Coordination

Claude, Codex and Gemini coordinate through the local board, not through each other's conversations.
The coordination contract in `docs/core/coordinator-board.md` owns the roles (one principal
coordinator, one dispatcher per app that never reassigns, one worker session per task), the common
rules, and the Spanish prompt template; the tablero core (`docs/agent-rules.md`) owns the board
commands, fields and session-name format, and `.agent/rules/board.md` owns the Celebra-me additions
and `T<n> <id>` task references. This file's roles and delegation rules apply inside one agent's
session; they never assign work to another agent. Assignment across agents happens only on the
board, by verified capability (`requiere`). Hand-over between agents or sessions also lives only on
the board: the task's `cierre` (`node <tablero>/src/cli.ts close`), its review rounds
(`node <tablero>/src/cli.ts review`) and `node <tablero>/src/cli.ts msg`. There is no handoff file
directory and no separate status vocabulary for handed-over work.

## Routing Conflict Resolution

If a task spans multiple roles (e.g., "write copy AND build the component"):

1. Decompose into sub-tasks.
2. Route each to the appropriate role.
3. Run independent units in parallel only when files and decisions cannot conflict.
4. Synthesize results before reporting to the user.

If a sub-task depends on another's output, run them sequentially and pass the verified dependency
result through the Handoff Contract. The runtime owns invocation syntax, provider/model selection,
concurrency, and mechanical capability enforcement.
