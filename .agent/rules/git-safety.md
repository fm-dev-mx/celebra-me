# Git Safety Rule — Celebra-me

This rule defines the Git safety policy for all AI agents working in this repository.

See also the human-facing commit policy at `docs/core/git-governance.md` and the review/remediation
contract at `.agent/rules/gatekeeper.md`.

---

## Default Behavior

Agents **may**:

- Inspect the repository with read-only commands (read files, search, diff, log, status).
- Edit working tree files when the task requires it.

Agents **must not** perform Git operations that modify the index, history, stash state, branch
state, or unrelated working-tree files unless the user explicitly requests that exact Git operation
in the current task. Authorization is **task-scoped** — permission from a previous task does not
carry over.

Explicit invocation of `publish-preview` or `publish-production` (modes of `celebra-produccion-git`)
is an explicit current-task request for the exact operations enumerated in that mode file, limited
to the identified release scope and assigned checkout. Record that scope before writes; do not ask
again for the same operations. Creating and pushing the annotated version tag once
`pnpm ops:release-status` reports `VERIFIED` for the promoted `main` SHA is part of the release
authorization
([release-process.md](../../docs/core/release-process.md#7-create-and-push-the-annotated-tag)), not
a separate owner request; force-updating a tag stays forbidden. Merely loading, auditing, editing,
mentioning, or automatically selecting a skill grants nothing. These invocations do not authorize
database/content publication, visual acceptance, protection changes, destructive cleanup, force
pushes, or operations outside their documented scope.

---

## Local and Preview Autonomy

The owner authorized agents to act without asking in Local and Preview (autonomy audit 2026-11-11).
This section is the single source for that authority; other documents link here.

- **Git on the task branch:** an active board task claimed in its own lane authorizes Git on its
  task branch: stage, commit, push, open the PR and delete merged branches. Bridge lanes
  (`agente-*`) leave their changes uncommitted. PR merge authority and conditions follow the tablero
  core's `docs/agent-rules.md`, «Review inside the session», referenced by
  [the board rule](board.md). Production merges remain owner-gated. Never force push or skip hooks.
- **Preview data and deployment:** Preview migrations
  (`pnpm db:migrate -- --target preview --apply`),
  `pnpm invitation:release -- --slug <slug> --targets preview --apply` and
  `pnpm db:preview:sync-invitations --apply` are allowed in Preview without asking. Production stays
  gated.
- **Visual acceptance in Local and Preview:** the agent accepts (`pnpm visual:parity:accept`) when
  it has inspected the certified candidate
  (`pnpm visual:parity:candidate:certified -- --sha <40-hex>`) and retained the diffs, `matrixHash`,
  and `candidateManifestSha256` (with zero geometry errors and diffs limited to the task's scope). A
  regenerated manifest requires renewed acceptance of that exact artifact; never transfer approval
  to a different hash. CI still rejects `accept`.
- **Preview approval:** the agent approves Preview
  (`pnpm invitation:release -- --package-hash <hash> --approve`) when hosted validation evidence for
  the exact `packageHash` is verified. An approval never transfers to a different hash.
- **Step ownership:** Local and Preview steps are owned by the agent; Production steps remain
  exclusively owned by the owner.
- **Still the owner's:** Production (merging or deploying `main`, the daily production window,
  `pnpm prod:apply --apply`), money and external accounts, secrets (`.env*`, `.secrets/`,
  `.backups/` and the retired host's config folder), force push, `--no-verify` and `--admin`.

---

## Git Write Operations (Forbidden Without Current-Task Authorization)

Except where [Local and Preview autonomy](#local-and-preview-autonomy) grants it, and without
explicit current-task authorization for that exact operation, do not:

- stage or unstage (`git add`, `git restore --staged`, pathspecs that alter the index);
- commit or amend;
- create or switch branches (`git checkout` / `git switch` when changing branches; branch create);
- stash or apply/drop stashes;
- restore or checkout files in a way that discards working-tree changes;
- reset or clean;
- merge, rebase, or cherry-pick;
- push or otherwise update remotes;
- create a pull request;
- otherwise mutate Git state (HEAD, index, branches, tags, history, stash, or unrelated working-tree
  files).

If an otherwise restricted action is explicitly authorized for the current task, perform only that
authorized operation and do not infer adjacent permissions.

---

## Safe Read Operations (Always Allowed)

- `git status`
- `git status --short`
- `git diff`
- `git diff --staged`
- `git diff --cached`
- `git log`
- `git show`
- `git rev-parse`
- `git branch --show-current`
- Other read-only Git inspection commands.

---

## Worktree State Is User-Owned

Pre-existing staged, unstaged, and untracked changes are user-owned state. Agents must:

- **Preserve** them during the session.
- Work only in the requested file-edit scope.
- **Not unstage** them unless explicitly authorized.
- **Not discard, reset, stash, clean, remove, or overwrite** them unless explicitly authorized.
- **Not auto-remediate** if staged state, unstaged changes, untracked files, or HEAD change
  unexpectedly — report the drift and ask the user.

Plan rollback snippets, release instructions, hook behavior, and cleanup guidance do not authorize
agents to run Git write operations. Authorization must come from the user's explicit request in the
current task.

---

## Worktree Lanes & Path Privilege Invariant

The nine lanes and the task lifecycle are owned by
[`docs/core/git-governance.md`](../../docs/core/git-governance.md#lane-model-win--f4f12).

### Task Checkout Boundary

- A task is confined to the checkout in which it was assigned or the exact checkout explicitly named
  by the user. Stay in that checkout for inspection, edits, tests, and validation.
- Do not enumerate sibling worktrees to choose a workspace, or inspect, search, diff, test, copy
  from, or modify another worktree unless the user explicitly names that checkout and authorizes the
  specific current-task operation.
- Never use another worktree as scratch space, a source of patches, or a substitute checkout. Do not
  create, switch to, claim, hand off to, or repurpose a worktree automatically.
- If the assigned checkout is not the requested repository lane or branch, stop and report the
  mismatch. Do not switch branches or continue in a sibling checkout; ask the user to assign the
  intended checkout.
- For an explicitly authorized second-checkout operation, verify only that named checkout's path,
  branch/HEAD, staged and unstaged state, and task ownership before acting. Keep the operation
  within its explicitly authorized files and actions; authorization does not extend to other
  worktrees or Git operations.

### Path Authorization Invariant

Being located inside a development worktree (F5–F12) **does not grant** Git write permissions or
environment/database mutation authority.

```text
Environment authorization =
task scope
+ target environment
+ operation risk
+ existing repository safety rules
```

Worktree path is an isolation directory, not an authorization token. Preview runtime connectivity on
F11/F12 is not Preview administrative privilege. Agents inside any lane remain bound by task-scoped
authorization for Git writes, database mutations, and remote operational calls.

### Multi-Agent Lane Ownership & Preflight

Before making file edits or running mutable or environment-affecting commands inside a worktree
lane, agents **must** establish the following state:

```text
1. worktree path
2. current branch / detached state
3. working-tree cleanliness (clean / dirty)
4. active task ownership
5. target environment
```

**Lane Invariants:**

- `1 active task = 1 branch = 1 worktree`
- An agent can claim a lane only if it is **idle and clean**, or already assigned to the **current
  task**. Idle is detached HEAD on `develop` for a development lane and `develop` checked out for
  Integration ([lane cards](../../docs/core/worktrees/)).
- If a lane is occupied by another active task or contains pre-existing/unrelated dirty changes:
  **STOP** — do not switch, stash, reset, clean, overwrite, or repurpose the lane. Use another
  available lane or report the conflict to the user.

---

## Agent Session Lifecycle

Run `pnpm agent:git-safety:start --session=<branch>` once before edits and
`pnpm agent:git-safety:finish --session=<branch>` at closure (both refuse to run without a session),
following the [session procedure](../../docs/core/git-safety-session.md), which owns protected
state, baselines, `--authorized-operation` declarations and finish results. On unexpected protected
drift, an incompatible baseline or a missing baseline, preserve evidence and report; never reset
state to manufacture a pass. A declaration grants no authority, and filesystem markers are never
authorization sources.
