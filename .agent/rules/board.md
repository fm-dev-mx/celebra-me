# Board Rule — «Seguimiento Celebra-me» (v6)

The generic rules for agents (task ids, states, structure, ready checks, claim/close/release,
session id and name format, step and heartbeat, reviews, messages and owner questions, prompt-v1,
phases and waits, evidence) live in the tablero core repository: `fm-dev-mx/tablero`,
`docs/agent-rules.md`. Read them there; this file keeps only what is specific to Celebra-me. Board
text is never an authorization.

## Where the board runs

- The core is the local clone of `fm-dev-mx/tablero`, written `<tablero>` here; agents run
  `node <tablero>/src/cli.ts <command>` (`help` prints every command). Celebra-me holds no copy or
  wrapper of it. The config and the data live outside this repository, in the file `TABLERO_CONFIG`
  names ([coordinator guide](../../docs/core/coordinator-board.md#board-core-checkout)).
- **Single board port (d165), no manual restarts (d210)**: the board runs only at
  http://127.0.0.1:4320/, started by the scheduled server; a PR preview runs only briefly. No
  session stops or restarts it, even after a merge that changes it.
- MCP: `tablero`, registered once per host at user level; agents registered in the config →
  `agentes`: `claude`, `codex`, `gemini`.

## Projects, lanes and categories

- The board config lives in the tablero repo (`hogar/tablero.hogar.json`) and registers the projects
  `celebra-me` (default), `tablero` and `marketing`. `.agent/carriles.json` is the only lane list:
  the board config points at it and `scripts/shared/worktree-lane.ts` reads it. Never copy lane ids
  or ports into another file.
- **Category (d191)** never binds a lane: each code task gets its own task lane
  `<agent>/T<n>-<slug>` (reviews `<agent>/revision-T<n>`); `preview` work takes f11-preview and
  `release` work f12-release or prod-release. The old f05–f10, f13 and `agente-*` lanes are retired.
- `claim` does not start git-safety: run `pnpm agent:git-safety:start --session=<branch>` right
  after, and `pnpm agent:git-safety:finish --session=<branch>` after `close` or `release`.
- `invitacion` and `release` tasks follow the same git-safety rule (T297): an `invitacion` claims
  its own task lane, a `release` claims f12-release. A release session declares every operation it
  was authorized for when it finishes (`docs/core/release-execution.md`, step 3).
- Cite a task with a PR as `pasarela-pago-estudio (PR #475)`.

## Messaging, closing and review (project additions)

- **Task branches and PR synchronization**: preserve merge commits and use each task branch for a
  single delivery; start a new branch for the next delivery. Before review, merge `origin/develop`
  into the task branch only to resolve a conflict or to include a real dependency already merged
  into `develop`. Never synchronize routinely, through `update-branch` or otherwise, merely because
  the branch is behind `develop`: needless update merges add history and move the head checked by CI
  and review. Use a normal merge, never rebase or force push. Escalate conflicts involving
  migrations or another task's files to the coordinator before resolving them.
- Masters and watcher (d351, T442): fixed chats; setup is coordinator-only
  ([guide](../../docs/core/coordinator-board.md)).
- Session id: Every configured agent (Claude, Codex, and Gemini) passes `--sesion` in claim; a
  non-agent actor (coordinator, owner) does not need it.
- Closing summary (d178, T129) is the Handoff Contract (`.agent/plans/README.md`).
  `--nivel=validate:changed|type-check|ci`.
- **Guest-screen evidence**: a task whose PR changes a guest-facing screen does not move to `hecho`
  without the rehearsal evidence its level requires (real-phone result or 390 px / 1280 px captures;
  see [rehearsal before merge](gatekeeper.md#55-rehearsal-before-merge-ensayo-antes-de-unir)). A
  task with no customer-facing change carries the `internal` label on its PR.
- **Cross review (d183, d288)**: an agent other than the author reviews every PR at its exact head
  SHA after the head's CI is green; `CONFLICTING` waits for resolution under the task-branch
  synchronization rule above. Claude reviews Codex and Gemini; they review only Claude's high-risk
  and release work. A low- or medium-risk Claude PR is reviewed by a Claude subagent with clean
  context. Risk classes (d282, d290): low = `scripts/agent/`, `tests/`, `docs/`, `.agent/` outside
  `.agent/rules/`, `.gitignore`, Markdown; medium = docs plus frontend; high = everything else
  (migrations, auth, APIs, `.agent/rules/`, unclassified). A `release` task keeps Gemini or Codex at
  any risk. All agents share one GitHub account, so approval lives on the board.
- **Board PRs (d270, d291)**: at most two open PRs may change `.agent/carriles.json`, this file or
  the coordinator guide; a second waits only if `git merge-tree` shows a real conflict. The
  coordinator runs the check.

## Prompts and names

- `DECISIONES` is always present in a prompt (d046); «Qué hará / Usted / Riesgo» carry no `dNNN`,
  `rev N` or `vuelta N` (T322).
- Session names use the core format with `—` while no PR exists (d158); mentions use `T<n> <id>`
  (d159); title formatting (d284).
- One chat per task (T541); one review chat per PR `T<n> · PR #<n> · Revisión`; at most 3 fixed + 1
  per task `en curso` + 1 per external review; only `f05 · Coordinador principal` coordinates.

## Owner preferences

- **Language**: Spanish in the «usted» register with the owner; code, commits and PRs in English.
- **Board text**: one example per explanation; every dashboard step carries its direct URL; sessions
  are named by exact sidebar title; deletion steps list names to delete and look-alikes to keep; no
  secrets.
- Times use America/Mazatlan
  (`node -e "console.log(new Date().toLocaleString('es-MX',{timeZone:'America/Mazatlan'}))"`).
- **Archive (d278)**: the owner archives tasks; agents never do.
