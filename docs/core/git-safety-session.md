# Git Safety Session Procedure

Git Safety owns authorization and protected state. Read this procedure before starting or closing a
mutable session or diagnosing a baseline. No baseline or CLI declaration grants permission.

## Agent Session Lifecycle (interactive plumbing)

Git Safety is **interactive Agent OS plumbing** for a mutable session. Operators should not need to
manually maintain baselines as routine ceremony. Agents establish and close the session.

Protected hard-fail state is limited to the current mutable task/session:

- current HEAD (including unborn/null HEAD);
- current symbolic branch / detached state;
- staged changes relative to HEAD, via `git diff --cached --raw` metadata (blob OIDs / modes / paths
  — never buffered binary patch contents). A branch switch or commit that leaves nothing staged is
  not index drift.

Other local heads, tags, and stash refs may be recorded as diagnostics only. Unrelated
multi-worktree or concurrent-task mutation of those global refs must **not** cause an unconditional
session failure.

Working-tree content remains intentionally editable during implementation. The detector does not
prove absence of remote pushes or of transient mutate-then-restore activity.

### Lane boundary

Mutable work uses an explicitly assigned canonical lane. Integration starts sessions on `develop`
for integration operations only; ordinary task and release checkpoint commits belong in external
lanes. The pre-commit guard allows Integration merge completion on `develop`, and refuses direct
task commits, unknown checkouts and Integration task branches. A session baseline grants no Git
authority. See the [lane guide](worktrees/README.md).

### Start mutable session

```sh
pnpm agent:git-safety:start --session=<branch>
```

`start` and `finish` require a session id: pass `--session=<id>` (for example the task branch) or
set `CELEBRA_GIT_SAFETY_SESSION`; without one they exit with an error that says so. Each session
keeps its own `.agent/tmp/git-safety-baseline.<id>.json`, so closing one session never consumes
another session's evidence, even on one branch. A branch name is a valid id: each `/` becomes `-` in
the file name, so `--session=feat/x` keeps `.agent/tmp/git-safety-baseline.feat-x.json`. `check`
still falls back to the legacy shared baseline when no id is given.

Replaces an existing baseline only when it shows no protected drift; a drifted or invalid baseline
fails closed and is preserved. Writes the session baseline with schema version, creation time, HEAD,
branch/detached state, and index fingerprint. Underlying command:

```
node scripts/agent/git-safety.mjs start --session=<branch>
```

### From the board (code tasks)

The board core does not run git-safety. After
`node <tablero>/src/cli.ts claim <id> --rama=<branch> …` from the lane folder, run
`start --session=<branch>` by hand; after `node <tablero>/src/cli.ts close <id> …` (or `release`),
run `finish --session=<branch>`. See the [coordinator guide](coordinator-board.md#lanes).

### Finish session (verify, then clean on PASS)

```sh
pnpm agent:git-safety:finish --session=<branch>
```

Fails if no baseline exists. Compares protected state. On unexpected drift: FAIL, preserve the
baseline and evidence, report, and perform **no** remediation. On PASS: remove the baseline and
leave no task-authorization state. Underlying command:

```
node scripts/agent/git-safety.mjs finish --session=<branch>
```

The read-only `check` command reports whether the active baseline still matches protected state; it
never removes the baseline. CI does **not** invoke this interactive session guard; hermetic tests
verify the implementation.

```sh
pnpm agent:git-safety:check
```

---

## Authorization

Authorization itself is owned by [`.agent/rules/git-safety.md`](../../.agent/rules/git-safety.md):
only an explicit current-task request for the exact operation grants it, and no filesystem marker
provides standing Git-write authority.

When `finish` must interpret an already-authorized mutation for detection only, pass an ephemeral
declaration for that invocation:

```sh
pnpm agent:git-safety:finish --session=feat/x --authorized-operation=stage --paths=path/a,path/b
pnpm agent:git-safety:finish --session=feat/x --authorized-operation=commit
pnpm agent:git-safety:finish --session=feat/x --authorized-operation=history
pnpm agent:git-safety:finish --session=feat/x --authorized-operation=branch-switch,commit --branch=feat/x
pnpm agent:git-safety:finish --session=feat/x --authorized-operation=branch-switch --branch=detached@e05def3
```

Rules:

- Supported operations: `stage` / `unstage` (index paths in `--paths`), `commit` (HEAD must move),
  `history` (HEAD may move: rebase, merge, pull) and `branch-switch` (current branch must equal
  `--branch`). Combine them with commas when one session performs several.
- Closing a lane with `git switch --detach origin/develop` is a `branch-switch` to
  `--branch=detached@<sha>`: HEAD must be detached at a commit starting with that sha (7+ hex
  characters). The finish report prints the current value in the same `detached@<sha>` form.
- Unknown operations fail closed.
- Every protected drift must be covered by a declared operation; anything else fails.
- The CLI declaration is **not** proof of human authorization — only a detector hint for authority
  already granted by the Task Contract.
- Nothing from this declaration is persisted.

---

## Finish Results

| Situation                                          | Result                                         |
| -------------------------------------------------- | ---------------------------------------------- |
| Protected state matches baseline                   | PASS — baseline removed                        |
| Protected drift without matching authorization     | FAIL — baseline preserved; ask the user        |
| Authorized operation with only permitted drift     | PASS — baseline removed                        |
| Authorized operation plus adjacent protected drift | FAIL — baseline preserved                      |
| No active session (no baseline)                    | FAIL                                           |
| Drifted baseline already present at `start`        | FAIL — refuse overwrite                        |
| Invalid baseline                                   | FAIL — preserve file; explicit operator remove |

### Invalid baseline

Files that do not satisfy the current baseline contract are not valid sessions. `start` and `finish`
refuse them without deleting or rewriting the file.

Operator cleanup when no valid session should continue:

1. Inspect `.agent/tmp/git-safety-baseline.json`.
2. Delete that file only with explicit intent (not via a new lifecycle command).
3. Run `pnpm agent:git-safety:start` to open a current session.
