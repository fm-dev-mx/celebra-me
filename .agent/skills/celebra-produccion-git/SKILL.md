---
name: celebra-produccion-git
description: |
  Celebra-me release and Git procedures, one mode each: production-pr, publish-preview,
  publish-production, production-sql-patches, branch-lane, git-stash-branch-cleanup. Pick one mode
  and read only its file under modos/. The publish modes run only when the user invokes them by name.
domain: workflow
version: 1.0.0
when_to_use:
  - Open or audit the candidate -> main release PR ("abre el PR de producción")
  - Publish a code release to Preview or Production ("publish-preview", "publish-production")
  - Write or review a manual production SQL patch
  - Prepare a release, promote develop to main or sync main into develop ("promueve a main")
  - Audit and clean stale stashes and local branches ("limpia ramas", "prune stashes")
preconditions:
  - AGENTS.md
  - .agent/rules/gatekeeper.md
  - .agent/rules/git-safety.md
  - docs/core/git-governance.md
related_skills:
  - database-parity
  - supabase
related_docs:
  - docs/core/release-process.md
  - docs/core/release-execution.md
  - docs/database-workflow.md
---

# Celebra Producción y Git

One skill, six modes. Choose **one** mode, read only its file under `modos/`, and follow it in full,
including its own preconditions and limits. Do not read the other modes. Each mode file keeps its
own frontmatter (preconditions, related docs) as that mode's contract.

| Mode                       | Ask for it with                                                                            | File                                |
| -------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------- |
| `production-pr`            | "open the production PR", "prepare the candidate PR to main", "audit the release PR"       | `modos/production-pr.md`            |
| `publish-preview`          | "publish-preview", "release to Preview through develop"                                    | `modos/publish-preview.md`          |
| `publish-production`       | "publish-production", "release from develop to Production through main"                    | `modos/publish-production.md`       |
| `production-sql-patches`   | "write a production SQL patch", "continuation update on a soft-delete table"               | `modos/production-sql-patches.md`   |
| `branch-lane`              | "promueve a main", "prepara release", "pasa main a develop", "sincroniza develop con main" | `modos/branch-lane.md`              |
| `git-stash-branch-cleanup` | "clean old branches", "prune stashes", "git housekeeping"                                  | `modos/git-stash-branch-cleanup.md` |

The mode arrives as the first argument (`celebra-produccion-git branch-lane`). Without one, deduce
it from the request; if it cannot be deduced, ask. For `branch-lane`, read `modos/branch-lane.md`
first, then the one file from `references/` that its sub-mode names (`promote-develop-to-main`,
`release-prepare`, `sync-main-into-develop`, `evidence-and-cross-mode`). A reference alone is not
the procedure.

## Contract

- **Triggers:** the phrases in the table and `celebra-produccion-git <mode>`.
- **Outputs:** those of the chosen mode.
- **Uses:** the dotfiles `/produccion` skill is the end-to-end entry for a release to Production
  (the `publish-production` mode cites it and does not duplicate it).
- **Explicit invocation:** `publish-preview` and `publish-production` run only when the user names
  them. A request about releases in general selects `branch-lane` or `production-pr`, never a
  publish mode.
- **Never does:** write to the Production database or widen Git authority beyond the current task.
  Each mode names the Local, disposable or Preview writes that it allows. Only `publish-production`
  merges to `main`, which starts the Production deployment, within its own invocation authority;
  every other mode stops before that. Each mode adds its own limits.
