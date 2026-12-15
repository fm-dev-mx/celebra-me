---
name: celebra-produccion-git/publish-preview
description:
  Publish an identified code release to Preview through develop and verify its deployment.
domain: workflow
version: 1.0.2
when_to_use:
  - User explicitly invokes publish-preview to execute a code release
preconditions:
  - AGENTS.md
  - .agent/rules/git-safety.md
  - .agent/rules/gatekeeper.md
  - docs/core/release-execution.md
related_skills:
  - celebra-produccion-git
related_docs:
  - docs/core/release-process.md
  - docs/core/git-governance.md
---

# Publish Preview

Execute [the shared release procedure](../../../../docs/core/release-execution.md) with target
`preview`, integration branch `develop`. This is one end-to-end invocation, including verification.

## Invocation authority

Explicit invocation authorizes, for the identified release scope in the assigned checkout: fetching
origin; staging named in-scope files; ordinary commits with normal hooks; creating a task branch
when needed; switching branches when permitted by the assigned lane; pushing the task branch;
opening a pull request into `develop`; merging that pull request once CI is green, with
`gh pr merge <n> --match-head-commit <sha>` (never `--admin`); and its automatic Cloudflare Preview
deployment. Never push directly to `develop`: the agent guards block it, so integration always goes
through a pull request. This never covers a merge into `main` or any cej-landing pull request: those
are the owner's, and the guards deny them in headless runs. It also includes read-only provider
inspection, required checks, and read-only Preview smoke. Reuse this authority through supporting
skills; never prompt again for these actions.

Inspect and state the commit/file boundary first. Ambiguous scope or unrelated staged work blocks
execution, not a reason to commit everything. A task-branch push is not a substitute for CI on the
pull request and on `develop` after the merge. Do not operate in another checkout or silently change
an assigned lane.

Hash baseline: before the version bump run `pnpm invitation:hash-baseline -- --strict`; after each
Preview apply of a moved slug run `pnpm invitation:hash-baseline -- --update` and integrate the
refreshed baseline through a task branch (see the shared procedure, «Checks and evidence reuse»).

Smoke-test features on the QA invitation `/xv/prueba-celebra`, never on a client invitation
([QA invitation](../../../../docs/domains/invitations/qa-invitation-prueba-celebra.md)).

## Exclusions and completion

No Production promotion, tags, destructive cleanup, history rewrites, hook bypasses, or remote
settings changes. Preview migrations, invitation release and the Preview mirror are allowed in
Preview, and so is visual-reference acceptance with its evidence; see
[Local and Preview autonomy](../../../rules/git-safety.md#local-and-preview-autonomy). When visual
impact is detected on changed paths, generate the candidate with
`pnpm visual:parity:candidate:certified -- --sha <full-sha>` (the 40-hex value of
`git rev-parse HEAD`; abbreviations are rejected) and present the concise summary and `changes.html`
link.

Finish only after the exact integrated SHA has required CI, a ready Preview deployment in the
correct Worker, and passing applicable read-only smoke. Report the SHA, deployment ID/URL,
environment, checks and residual risks. Follow shared stop/recovery rules when blocked.
