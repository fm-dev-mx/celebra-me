# Branch Lane — Helpers, Evidence Freshness and Cross-Mode Flow

Detail moved from `SKILL.md` unchanged. Back to the [mode](../modos/branch-lane.md).

## Status situation mapping

- **Situation:** Missing credentials
  - **Status:** `Needs manual action`
- **Situation:** Correctable command/network/ref/CI/migration-file issue
  - **Status:** `Fail`
- **Situation:** Intentional non-critical drift needing disposition
  - **Status:** `Needs decision`
- **Situation:** Remote write or backup ready
  - **Status:** `Needs authorization`
- **Situation:** Validation deferred with no unsafe continuation
  - **Status:** `Skipped`
- **Situation:** Unsafe Git state, force/rebase, duplicate/malformed migration, applied-migration
  content mutation, incompatible structural drift
  - **Status:** `Hard blocked`

## Proactive rule helpers

Helpers: `mayRequestUserInput`, `buildConsolidatedAuthorizationPlan` in
`scripts/db/branch-lane-diagnosis.ts`. When the current Task Contract already authorizes the exact
`laneDirection`, pass that direction as the ephemeral `alreadyAuthorizedGitDirection` input. This
suppresses only the duplicate Git prompt; database permissions, decisions and blockers remain. Do
not persist it. The diagnosis CLI accepts it only through
`--authorized-git-direction <exact-direction>`; match the reported `laneDirection` after checking
full source/target SHAs against the Task Contract.

## Evidence freshness

Read-only evidence is not persisted between invocations. Each invocation re-runs
`pnpm db:branch:parity --json` and `pnpm db:branch:diagnose` against the current base/head SHAs and
working tree; both are fast and side-effect free. Evidence gathered for other SHAs or a different
working tree is never reused for a write. Never store secrets, PII, credential-bearing URLs, or
database contents in any report.

## Cross-mode flow

- Habitual: task branches integrated into `develop` → (optional `release-prepare`, landed through
  `chore/release-vX.Y.Z`) → cut `candidate/vX.Y.Z` at that `develop` SHA → parity → (auto
  `database-parity` + diagnosis) → authorize → **promote** → back-merge pull request. `develop`
  keeps receiving merges throughout.
- Back-merge / recovery: parity → (auto `database-parity` if needed) → authorize → **sync** (pull
  request from `main` into `develop` after a release; a recovery task branch only when it conflicts)
  → later promote.
- Release-prepare: advisory parity only; require a passing parity run before a later DB-sensitive
  promote.
