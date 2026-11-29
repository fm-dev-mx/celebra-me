# Worktree lanes

The single source of truth is `.agent/carriles.json`: `carriles` lists each lane's id, folder, key
(`tecla`), port, name and runtime (`entorno`), and `carrilesRetirados` lists folders that stay on
disk but take no tasks. The board and [`worktree-lane.ts`](../../../scripts/shared/worktree-lane.ts)
(guards, ports, doctor, VS Code task runner) both read it; only Integration is defined in code.
Adding or retiring a lane is one pull request that edits that file. External paths use the sibling
`<repo-dir>-worktrees/` directory.

| Key | Lane                          | Use          | Runtime | Port          |
| --- | ----------------------------- | ------------ | ------- | ------------- |
| F5  | Integration (repository root) | Coordination | Local   | 4321          |
| F11 | `f11-preview`                 | Preview      | Preview | 4331          |
| F12 | `f12-release`                 | Release      | Preview | 4332          |
| —   | `prod-release`                | Prod release | Preview | 4336          |
| —   | `<agent>/T<n>-<slug>`         | Task lane    | Local   | 4400 + n%1000 |
| —   | `<agent>/revision-T<n>`       | Review lane  | Local   | 5400 + n%1000 |

`<agent>` is `claude`, `codex` or `gemini`. Task and review lanes are not listed in
`.agent/carriles.json`: the guards recognize them by path under `<repo>-worktrees/`
(`claude/T1554-vista-mapa`, `codex/revision-T1554`), and the lane id is that path. The agent folders
are not lanes themselves. Ports derive from the task number: n%1000 added to 4400 (task) or 5400
(review); two tasks whose numbers differ by a multiple of 1000 collide, so set `PORT` for one. A
task lane has no key (`tecla`). The production worktree `prod-release` has none either.

The board assigns each task its own lane. A task's category never binds a lane: preview work uses
`f11-preview` and release work `f12-release` or `prod-release`.

Retired lanes (`f05-plataforma` to `f10-libre`, `f13-prod-release`, `agente-claude`, `agente-codex`,
`agente-gemini`) are in `carrilesRetirados`: their folders stay on disk, take no tasks and the
guards refuse commits there. The guards treat every lane alike: task branches commit there,
`develop` never does.

Win + F4 opens the separate board project (`tablero`), not a lane.

## Naming: branches, lanes and sessions

This is the one place that names them; other docs link here.

- **Lane:** the folder id in `carriles` (`f11-preview`, `claude/T1554-vista-mapa`); the key, when it
  has one, is `fNN`.
- **Branch:** one per task, `<agent-or-topic>/<task-slug>` (for example
  `claude/permisos-merge-deny-sin-stash`), created from `origin/develop`. Never prefix it with a PR
  number.
- **Session:** `[<lane> · ]Txxx · Título` (for example `f08 · T504 · Demo editorial`), with no PR
  number. A session without a lane or task keeps a plain role name (for example `Despachador`).
- **Merge and stash:** PR merge authority and conditions follow the tablero core's
  `docs/agent-rules.md`, «Review inside the session» (see
  [the board rule](../../../.agent/rules/board.md)). Native approval restrictions are described in
  [the permissions runbook](../agent-permissions.md). Agents do not use `git stash`: it is shared
  across worktrees, so set work aside with a WIP commit on the task branch.

Roles are defaults, not permissions or domain restrictions. Explicit assignment and scoped
authorization are required before inspecting or changing a second checkout. Clean or detached does
not establish idle task ownership. Never allocate a lane or create a new directory automatically.

Local lanes use their own `.env.local` and share the protected persistent Local database. F11 and
F12 require a Preview overlay. No lane grants Production authority. Do not copy real configuration
as part of lane code validation or distribute Production/E2E credentials through bulk sync.

Specialized cards: [Integration](integration.md), [F11](f11-preview.md), [F12](f12-release.md). Task
lifecycle and release preparation follow [Git governance](../git-governance.md).

Temporary and unknown checkouts are read-only; mutable-session and commit guards refuse them.
Existing work remains user-owned. Cleanup, movement and migration require separate authorization.
