# Code release execution

Shared procedure for
[publish-preview](../../.agent/skills/celebra-produccion-git/modos/publish-preview.md) and
[publish-production](../../.agent/skills/celebra-produccion-git/modos/publish-production.md). Branch
and release policy remain in [Git governance](git-governance.md) and
[release process](release-process.md). These skills execute code delivery, not database migrations
or managed invitation publication. Auditing or implementing these skills is never a live-release
invocation.

## Delivery model

- `.github/workflows/deploy.yml` owns Preview: every push to `develop` builds the Cloudflare target
  (`pnpm build:app`), uploads an immutable Worker version tagged with the commit SHA, smokes that
  version behind Cloudflare Access and only then routes traffic to it. `astro check` and `tsc`
  belong to Repository CI (`ci:static`).
- `.github/workflows/deploy-production.yml` starts on every push to `main` (and can still be
  dispatched by hand from `main`): its upload job uploads and smokes a Production Worker version
  without routing traffic, and waits at the approval of the `Cloudflare Production` environment. Its
  `activate` job then waits at the `Cloudflare Production Activation` approval, activates that
  version and runs the domain smoke. Merging to `main` and the two approvals are the owner's steps;
  no `gh workflow run` is needed
  ([steps](../operations/cloudflare-platform.md#8-activate-an-uploaded-version-every-production-release)).
- Invitation content publication (`pnpm prod:apply -- --slug <slug> --apply`) is another separate
  operation. **Worker first, content second:** publish content only after the Production Worker that
  can resolve it is activated and verified
  (`pnpm ops:release-status -- --sha <main-sha> --target production --wait` reports `VERIFIED`).
  Content written earlier makes the serving Worker reject it and fails `/api/health/invitations`. So
  the Worker smoke runs before that content exists: while `/api/health/invitations` reports zero
  failing invitations, a catalog invitation answering 404 is reported as pending content (Job
  Summary and `POST_DEPLOY_PENDING_CONTENT`), not a failure; it is the list to publish next. A 404
  without that proof, or on a demo, still fails the smoke. `prod:apply` enforces this for invitation
  content and owner patches before any backup, prompt or write: it refuses unless the
  `build.commitSha` reported by `/api/health` on the Production alias equals or contains the commit
  it publishes from.
- **Owner-only.** Merging to `main` (which starts `deploy-production.yml`), approving its
  environment gate, activating the Production Worker version and `prod:apply --apply` are the
  owner's steps, in that order. Agents prepare the release and hand the owner the exact commands
  with their verification and rollback; they never run them. Read-only inspection
  (`ops:release-status`, dry runs with zero mutations) is fine.
- **Daily window = one session per gate.** Each Production gate runs in its own session, and the
  next one does not open until the previous one is verified read-only. The owner's gates, in order:
  merge to `main`, upload (the `deploy-production.yml` run that the push starts) together with its
  GitHub approval (environment `Cloudflare Production`, approved only when the waiting run's SHA
  equals `main`), Worker activation (the second approval of the same run, environment
  `Cloudflare Production Activation`, which also runs the domain smoke), backup
  (`pnpm db:prod:backup`, only with migrations) and
  `pnpm prod:apply -- --schema --slugs <chosen> --apply` (never `--all-ready`; with no slugs,
  `pnpm prod:apply -- --schema --apply`). The domain smoke after activation (`domain-smoke.yml`)
  reads only the public domain and runs inside that job; the agent dispatches it only after a manual
  activation. With no migrations and no slugs, the agent runs the `prod:apply` plan (no `--apply`);
  when it reports 0 changes, that gate is skipped. Hand the owner each gate's exact command with its
  verification and rollback, one at a time. Do not hand over `pnpm prod:window` as a single step: it
  chains several gates with no pause to verify. The script
  (`scripts/ops/production-daily-window.ps1`) is kept for now but is not the delivery path. Before
  activating, the Worker version comes only from a successful upload run of `deploy-production.yml`
  on `main` for the release SHA. This is the single place the window is defined; other docs and
  skills point here instead of listing the steps.
- **Gate 2 (upload) opens only with a green Repository CI on the `main` SHA.** The upload job waits
  up to 10 minutes for the `commit-validation.yml` push run of that exact SHA and fails if it ends
  red or cancelled, or does not finish in time; it never uploads on a pending or missing CI. Hand
  the owner the upload command only once that CI is green (`valores-compuerta.sh` prints
  `compuerta 2`).
- `Post-deploy Smoke` validates the correlated deployment, SHA, approved host and critical HTTP
  behavior. The scheduled/manual `Production Image Audit` separately reports published-media drift
  and never determines deployment health.

## Preflight and scope

1. Verify assigned checkout, symbolic branch, HEAD, origin identity, upstream, index, unstaged and
   untracked files, active task ownership, in-progress Git operations, and target environment.
   Inspect effective branch rules read-only; unavailable rules cannot prove permission to bypass.
2. Record the requested commit/file boundary, excluded work, target and invocation authority in the
   Task Contract. Infer only an unambiguous scope from the current task. Stop on unrelated staged
   files, mixed ownership, unexpected drift or an incompatible assigned lane. Do not stash/reset/
   clean, overwrite work, enumerate sibling checkouts or create another checkout automatically.
3. Read [Git Safety sessions](git-safety-session.md). Start before edits and close with one combined
   declaration that covers every authorized operation (for example `branch-switch,commit` or
   `history` for an integration that moves HEAD). Recheck the full diff after hooks/integration. A
   failed command that changed state requires inspection before any retry. Declarations describe
   existing authority and never grant it; preserve a failed baseline.
4. Fetch origin, resolve exact remote base/source SHAs and ancestry, and inspect the complete range.
   Integrate in-scope task branches into develop with merge commits as
   [Git governance](git-governance.md#task-lifecycle) defines, without rewriting shared history. If
   switching to develop would violate lane assignment or another checkout owns it, stop and request
   assignment of that exact integration checkout. Do not evade the boundary with alternate worktrees
   or refspecs. Conflicts with ambiguous intent require a decision; never choose `ours`/`theirs`
   automatically. Recheck remote tips immediately before every write.

## Checks and evidence reuse

- Inspect the actual diff; Repository Policy already runs `ops:classify-release` on the pushed SHA.
  Select local checks through [validation procedures](validation-procedures.md), and run
  `pnpm visual:matrix:check` (seconds, browserless) before pushing visual-impact paths. Do not run
  full local CI merely because this is a release. Preserve normal pre-commit and pre-push hooks.
- Run `pnpm db:branch:parity -- --base <base-sha> --head <head-sha> --json` for the relevant range.
  Use branch-lane/database-parity read-only diagnosis for the same SHAs when sensitive. Do not
  inherit persistent DB mutation authority from those skills; their only automatic write is the
  disposable-test reset that database-parity performs while diagnosing. Missing compatibility proof
  stops dependent deployment. Obtain separate scoped authority if a mutation is genuinely required,
  with its concrete plan already prepared.
- Hash baseline: run `pnpm invitation:hash-baseline -- --strict` before the version bump; it must
  report no collateral move. After each Preview apply of a moved slug
  (`pnpm invitation:release --targets preview --apply`), run
  `pnpm invitation:hash-baseline -- --update` and commit the refreshed
  `scripts/provision/release-hash-baseline.json` on a task branch. Skipping the refresh leaves a
  stale baseline that later reports unrelated invitations as moved
  ([production flow](../domains/intake/production-flow.md)).
- Reuse successful evidence only for matching SHA/range, files/artifacts, configuration, runtime,
  command and target. Uncommitted input checks need matching content, not just HEAD. A new merge
  SHA, changed lockfile, baseline, matrix or runtime invalidates affected evidence.
- Repository CI owns exact-SHA visual certification on the `develop` push; the optional local
  `pnpm validate:prepush` preview and its cache are evidence, never authorization or a substitute
  for remote CI. Coverage changes or visual modifications require a complete new candidate and
  hash-bound acceptance, as
  [visual certification](validation-procedures.md#visual-certification-and-candidates) defines.
  Candidate generation is diagnostic preparation; acceptance follows
  [Local and Preview autonomy](../../.agent/rules/git-safety.md#local-and-preview-autonomy). Never
  edit a manifest to manufacture coverage or relax comparison thresholds.

## Preview integration

1. Stage only named scope, commit only when needed, and inspect resulting commit/working tree.
   Already committed scope requires neither staging nor a new commit. A needed commit (for example
   accepted visual baselines) goes on a task branch created from `develop` and is then integrated
   per [Git governance](git-governance.md#task-lifecycle) (one `--no-ff` merge, even for a single
   commit); never author it directly on `develop`.
2. Push only the validated `develop` ref with normal hooks and Git LFS. If origin already points at
   the intended SHA, skip the push and discover the existing CI/deployment.
3. Run `pnpm ops:release-status -- --sha <exact-sha> --target preview --wait` once, in the
   background, and act on its single JSON result. It is read-only and polls silently (up to 20
   minutes) for:
   - trusted Repository Policy, Application Suite and Application / static results on the exact SHA
     (task-branch CI is insufficient);
   - the Preview deployment that the Preview Deploy workflow recorded on GitHub for that SHA:
     success state and an immutable version URL;
   - the `Cloudflare - celebra-me preview smoke` check, which the same workflow posts after smoking
     the uploaded version. It checks the `/api/health` SHA, published invitation images
     (browserless), then on the stable host the public content probe (`test:e2e:preview:public` with
     one invitation per event type) and, when its account secrets exist, the read-only authenticated
     dashboard check (`test:e2e:preview`);
   - `/api/health` build identity on that URL, which must not report another SHA.

   `VERIFIED` is the success for a built deployment. `PENDING` after the timeout is unverified, and
   `FAILED` names its blockers. Do not synthesize evidence or redeploy to make it pass.

   While a smoke rerun is queued or in progress, `--wait` keeps the smoke `PENDING` (state
   `rerun <status>`, field `smoke.rerun`) instead of reporting the previous failed attempt. When the
   image verification step fails, the run summary lists each failing route, asset and reason, and
   the full JSON is uploaded as a short-lived artifact. Package images the target has not received
   yet are listed as `PENDING_PUBLISH` and never fail the smoke: they are a content backlog that
   `pnpm dbs` resolves, not a delivery problem of the deployment.

4. Only when the CI smoke cannot run (for example a failed smoke step), use `--smoke skip` and run
   `pnpm test:e2e:preview:public` locally against the reported URL, as both `PLAYWRIGHT_BASE_URL`
   and `PLAYWRIGHT_APPROVED_PREVIEW_DEPLOYMENT_HOST`. `scripts/playwright/preview-environment.ts`
   owns the host, project and bypass prerequisites. Never run provisioning or publication suites to
   make smoke pass.

### Rehearsal URL for a PR (upload only)

To rehearse a PR before merging it, without moving Preview, dispatch the Preview Deploy workflow on
the PR branch with `solo_subir=true`:

```bash
gh workflow run deploy.yml --ref <pr-branch> -f solo_subir=true
```

- The run uploads a Worker version of the branch (`wrangler versions upload --env preview`), smokes
  that version and prints its version URL in the job summary. It never runs `versions deploy` or
  `triggers deploy`, so the stable Preview host keeps serving the last `develop` SHA.
- It skips the pending/success smoke statuses, the GitHub Deployment record and the stable-host
  checks. Release evidence is keyed by SHA, so `pnpm ops:release-status --target preview` for the
  `develop` SHA is unchanged. The job's `Preview` environment still records a deployment for the
  branch SHA only; it is never the live Preview.
- The requester dispatches it; the reviewing agent opens the version URL behind Cloudflare Access.
  Uploads use their own concurrency group per ref and never cancel or queue a `develop` deploy.
- Limit: a PR that carries a migration is not rehearsed until its migration is in `develop` (T1775
  rule). The Preview database is shared, so the uploaded version would run against a schema that
  does not match it.

## Production promotion

1. Complete or reuse Preview integration and required visual acceptance. Check live main rules;
   missing required PR/check protection is a blocker requiring separate administrative action.
2. Require main ancestry and schema compatibility using branch-lane. Reuse its valid checkpoint, not
   its prompts for authority already carried by this invocation. No unconditional local
   `pnpm run ci` replay. Main-only work or divergent scope requires a decision before recovery.
3. Cut or reuse the fixed `candidate/vX.Y.Z` branch at the release SHA and prove it with
   `pnpm ops:release-checks <release-sha> --candidate candidate/vX.Y.Z`
   ([cut the candidate](release-process.md#5-cut-the-fixed-candidate-and-promote-it-to-main)).
   `develop` keeps receiving merges meanwhile; never move, rebase or commit on the candidate. Find
   the existing open PR for `candidate/vX.Y.Z` → `main` before creating/updating it. Use
   production-pr for scope, template and evidence; this invocation continues beyond that helper's
   PR-only end. Attach the PR when the host supports it. Wait for required checks/reviews for the
   current PR head and merge candidate; recheck source/base before merge. Never use
   admin/bypass/force options. When the `Evidence reuse` job confirms the completed `develop` push
   run of the candidate SHA for an identical tree, the application tiers report skipped and
   `Application Suite` still passes; a declined reuse runs them in full.
4. Merge through the permitted PR method, pinned to the reviewed head (for example the supported CLI
   head-match option). Read the merge result and actual main SHA; do not assume SHA equality. Then
   open the pull request from `main` into `develop` and merge it with a merge commit once its checks
   pass ([back-merge](git-governance.md#production-promotion)); it never rewrites history.
5. Verify the Production Worker, actual main SHA/ref, Production environment, the uploaded and
   activated version, and production alias routing. Require the trusted
   `Cloudflare - celebra-me production smoke` result for this deployed SHA, published by the
   `domain-smoke.yml` workflow after activation
   ([steps](../operations/cloudflare-platform.md#8-activate-an-uploaded-version-every-production-release)).
   `pnpm ops:post-deploy` owns HTTP and image-delivery checks; inspect all required steps, not just
   the push or build. An old successful smoke on a different version of the same SHA is
   insufficient. `pnpm ops:release-status -- --sha <main-sha> --target production --wait` must
   report VERIFIED: Repository CI runs on every `main` push, so the merge commit carries its own
   required checks.

## Recovery, stops and completion

Diagnose the primary failure before retrying: code/test, visual diff, coverage/manifest, runtime
infrastructure, report generation, deployment or smoke. Preserve evidence before rerunning. Routine
reversible fixes within the release scope are included; validate changed inputs, commit with normal
hooks and resume only the invalidated steps. No speculative fix/commit chains.

Allow one retry for a proven transient transport/infrastructure failure after checking remote state.
For an uncertain push/PR/merge result, query the exact ref or PR before retrying; never duplicate an
already completed operation. For a proven infrastructure failure, rerun only the failed jobs of that
workflow run instead of triggering another full run. Pixel differences and approval gaps cannot be
retried away. For code remediation use at most three diagnosed fix/verify cycles; stop if still
failing.

Poll boundedly (up to 20 minutes per CI/deployment phase, intervals up to 60 seconds). A timeout is
pending/unverified, not success and not permission to redeploy. Missing credentials, required human
review, conflicting work, unsupported provider inspection or missing artifact approval must report
the exact owner action, environment, evidence/command and resume point. Reinvoke the same skill;
reuse still-matching evidence and discover existing remote operations before creating any new one.
Do not perform rollback or migration as implicit recovery.

Close Git Safety, preserve unrelated work, and report: source/integrated/deployed SHA, environment,
deployment ID and URL, CI and smoke results, reused/invalidated evidence, intentional skips,
residual risks and unresolved blocker. Code deployment success does not claim database or invitation
content/assets publication. A push alone never completes either skill.
