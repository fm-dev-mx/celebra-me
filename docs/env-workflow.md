# Environment Workflow

Use the five-operation command/evidence map in
[`docs/core/release-process.md`](core/release-process.md#canonical-operation-map); this document
only defines environment identity and variable sourcing.

**Owns:** variable categories, source policy, and precedence for Celebra-me environments.

**Does not own:** database ops procedures (`docs/database-workflow.md`) or schema overview. See the
Ownership Matrix in [`.agent/ownership.yaml`](../.agent/ownership.yaml).

This is the canonical human-facing environment guide for Celebra-me. Keep real values out of docs,
issues, logs, and chat.

## Contract Roles

- `.env.example` is the secret-free template for `.env.local`. It tracks supported variable names
  with non-sensitive placeholders, including selected operational script inputs. The Preview,
  Production and hosted test runner files have their own templates (see
  [Per-worktree `.env*` files](#per-worktree-env-files)).
- `src/env.d.ts` is the app/runtime type surface. It declares variables used by code under `src/`
  and intentionally omits variables used only by operational scripts.
- This guide owns variable categories, source policy, and precedence. It explains intentional
  differences between the template inventory and app/runtime typing.

## Source Hierarchy

- `.env.example`, `.env.preview.local.example`, `.env.production.local.example`,
  `.env.e2e.local.example`: tracked, secret-free templates.
- `.env`: ignored local values only.
- `.env.local`: ignored local overrides only; never point it at production.
- `.env.*.local`: ignored, machine-specific or one-off local files.
- `.env.preview.local` / `.env.production.local`: the **single canonical secret file** per hosted
  target for operational DB workflows (environment variables take precedence). Do not keep parallel
  copies under `.secrets/` or `.tmp/secrets/`.
- `.secrets/`: reserved for non-DB script-owned fallbacks only.
- Shell and host environment (Cloudflare Worker `vars` and secrets, GitHub Actions secrets):
  production and deployment values.

Production must never be inferred from `.env` or `.env.local`. Production-only values belong in the
shell, the Cloudflare Worker, or gitignored secret paths documented by the owning workflow.

## Validation Role of Preview vs Local Default

- **Local Default (Integration, task and review lanes)**: Local development
  (`SUPABASE_URL=http://127.0.0.1:54321`) is the default application runtime for Integration and
  per-task/review lanes (`<agent>/T<n>-<slug>`, `<agent>/revision-T<n>`). Use it for normal
  development, unit testing, component/SCSS iteration, and disposable destructive migration
  reconstruction.
- **Preview Runtime Default (`f11-preview`, `f12-release`, `prod-release`)**: the Preview-default
  external worktrees declared in `.agent/carriles.json` intentionally run local Astro against the
  dedicated Preview Supabase project. Application runtime values come from `.env.preview.local`
  (overlay) and set `CELEBRA_RUNTIME_TARGET=preview`. This is **runtime connectivity only** — it
  does not authorize Preview DB migrations, syncs, invitation updates, or E2E provision/publish.
- **Preview Validation / Ops Role**: Preview (`PREVIEW_DB_URL`, the Cloudflare Preview Worker,
  Preview E2E) remains the hosted validation environment for workflows requiring broader
  verification, including:
  - Hosted SSR and Cloudflare Workers runtime behavior,
  - Supabase Auth and MFA flows,
  - Invitation publication and provisioning preflights,
  - Storage asset host resolution,
  - Hosted database migration sanity audits (`pnpm db:preview:audit`),
  - Representative Preview E2E test suites (`pnpm test:e2e:preview`).
- **Worktree Authorization Invariant**: Worktree path location grants no environment privilege
  (`path ≠ privilege`). Being inside a development worktree does not grant automatic Preview or
  Production mutation permission. Runtime target (`CELEBRA_RUNTIME_TARGET`), UI environment banners,
  and credential presence also do not authorize mutations. Environment access is determined strictly
  by task scope, target environment, operation risk, and existing repository safety rules. Content
  promote/mirror vs RSVP isolation:
  [`docs/core/content-parity-rsvp-isolation.md`](core/content-parity-rsvp-isolation.md).

## Credential Preflight and Fail-Fast Taxonomy

Operations that depend on external credentials or secrets (Supabase Auth/DB, Cloudflare Preview
Worker deployments, R2 memories storage) must perform a credential preflight check before execution:

1. **Taxonomy of Operational Failures**:
   - **Missing Access / Credential** → `Environmental Blocker`: When a required environment variable
     or secret file is absent, operations stop immediately. Report status `Needs manual action`
     naming the missing input. No retry loops, no speculative `.env` edits, and no fallback to
     Production endpoints.
   - **Credential Present but Rejected** → `Authentication Diagnosis`: Perform one bounded
     diagnostic pass (verify project ref, hostname, or credential format). Stop if unresolved; do
     not guess credentials or bypass security guards.
   - **Valid Access + Operation Failure** → `Application Diagnosis`: Proceed with normal technical
     diagnosis of the application error.

2. **Preflight Principles**:
   - **Credential Availability ≠ Operation Authorization**: Having valid API keys or DB connection
     strings in your environment does not grant permission to run remote mutations unless the
     current task explicitly authorizes that operation.
   - **Zero Speculative Edits**: Never modify `.env` or `.env.local` files speculatively to bypass
     missing access or failed authentication checks.

## Variable Categories

### Meta aggregate insight reads

`META_GRAPH_ACCESS_TOKEN` is a server-only read credential, separate from `META_CAPI_ACCESS_TOKEN`.
Store it as a secret of the explicitly selected Worker environment; never expose it through
`PUBLIC_*`, URLs, logs or browser code. `META_AD_ACCOUNT_ID` (the `act_<id>` account identifier) is
server-only runtime configuration. These names are declared in `src/env.d.ts`;
`readMetaInsightsConfig()` reads only the process environment when called, without file access. This
foundation does not schedule reads or write snapshots at runtime.

The caller injects the authorized token into `src/lib/meta/graph-client.ts`. It pins `v26.0`, uses
GET and bearer headers, times out connection and body consumption after 10 seconds, and allows two
retries per page. Pagination streams at most 20 pages by default and rejects cross-origin,
cross-endpoint and cross-version links. Recovery waits longer than 10 seconds produce a sanitized
`MetaGraphError` with `retryAfterMs` for a later invocation. Usage headers (`X-App-Usage`,
`X-Ad-Account-Usage`, `X-Business-Use-Case-Usage`) and `Retry-After` inform backoff; 90% usage
triggers a short pause, 100% defers the next call. These thresholds are client policy, not a
guarantee of remaining Meta quota. Do not silently treat a partial iteration as a complete sync; the
future collector must handle pagination failures and Worker invocation/subrequest budgets.

Before enabling a collector, verify permissions for the selected login flow and assigned assets:
marketing insights use `ads_read`, and business asset management may additionally need
`business_management`. A system-user token still requires asset assignment, appropriate app access
and revocation/expiry handling. Do not assume a universal non-expiring token, a fixed retention
period or a default attribution window. The collector must explicitly choose supported metrics,
daily timezone boundaries, attribution settings and a rolling refresh period, preserving those
semantics in each snapshot.

`meta_ads_insights_daily` keys account, level, object, date and explicit attribution window.
`meta_organic_insights_daily` holds the Page and Instagram daily reach collected until its reads
were retired; nothing writes or reads it now, and its rows are kept. Both store aggregate rows as
raw JSON objects, not Graph envelopes, paging URLs, credentials or individual user data. RLS is
forced with no browser policies; only the service role can select, insert or update. No migration
execution or hosted secret configuration is part of this foundation.

The daily collector (`src/lib/meta/insights-collector.ts`) runs on the Production Worker only,
inside the `43 10 * * *` analytics cron, for the last completed day in `America/Chihuahua`. It reads
campaign-level `spend`, `impressions` and `clicks` with `use_unified_attribution_setting=true`
(stored as attribution window `unified`). It upserts by the table key, so a rerun of the same day
refreshes its rows. Without `META_GRAPH_ACCESS_TOKEN` or a valid `META_AD_ACCOUNT_ID` the run skips:
the job stays green, and a warning names the variables that are unset (names only).
`META_AD_ACCOUNT_ID` may carry the `act_` prefix once or none. A usage limit or other Graph failure
fails the run, writes nothing, and logs the failure kind, HTTP status and recovery delay, never the
token, URLs or bodies. A missed day is not backfilled automatically. The commercial dashboard reads
the last 30 days server-side only.

Primary references:
[Meta SDK version](https://github.com/facebook/facebook-python-business-sdk/blob/main/facebook_business/apiconfig.py),
[pagination](https://developers.facebook.com/docs/graph-api/results/),
[usage limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/), and
[Marketing insights](https://developers.facebook.com/docs/marketing-api/insights/).

### General categories

- **Public client-safe (`PUBLIC_*`):** Anything prefixed `PUBLIC_` can reach the browser. Never
  expose `SUPABASE_SERVICE_ROLE_KEY` or other server-only secrets with a `PUBLIC_` prefix.
- **Server-only app/runtime:** Read at runtime from `process.env`, normally through
  `src/lib/server/env.ts`. Includes credentials, API keys, deployment metadata, and internal URLs.
- **Preview-only app/runtime:** `PREVIEW_MFA_BYPASS` and `PREVIEW_ADMIN_EMAILS` support the guarded
  Preview MFA bypass on hosted Preview deployments (`CELEBRA_DEPLOY_ENV=preview`, built from
  `develop`). Never enable them in Production. They live only in `.env.preview.local` (the source of
  the Preview Worker secrets), not in `.env.local`, because no local process can activate them.
  Local Preview runtime (`CELEBRA_RUNTIME_TARGET=preview`) uses `DEV_MFA_BYPASS` instead: it
  activates only on the Astro dev server (`import.meta.env.DEV`) with `DEV_MFA_BYPASS=true`, no
  declared deploy identity, and either Local Supabase or `CELEBRA_RUNTIME_TARGET=preview` with the
  Preview project URL. A built bundle never qualifies, because edge runtimes do not report
  `NODE_ENV`.
- **Lane runtime target:** `CELEBRA_RUNTIME_TARGET` is `local` or `preview` for local Astro
  processes. Lane detection sets it automatically; shell override is allowed for intentional tests.
  It never forges hosted identity and is not mutation authorization. Its `preview` names the Preview
  database a local process talks to; `CELEBRA_DEPLOY_ENV=preview` names a hosted Preview deployment.
- **Preview-only operational:** `PREVIEW_DB_URL`, `PREVIEW_SUPABASE_URL`, and
  `PREVIEW_SUPABASE_SERVICE_ROLE_KEY` are used by Preview DB workflows and never by Production. They
  live in `.env.preview.local` (template: `.env.preview.local.example`), not ordinary Local
  `.env.local` files.
- **Operational script-only:** Command confirmations (e.g. `CONFIRM_REMOTE_SERVICE_ROLE`), DB
  workflow inputs, and one-off script filters. These can use script-owned local file loaders and are
  intentionally omitted from `ImportMetaEnv`. `pnpm invitation:release` treats Preview and
  Production URLs/credentials as script-only values; packages and invitation definitions must
  contain semantic asset references, never those values.
- **Deploy-provided app/runtime:** `CELEBRA_DEPLOY_ENV` (`production` | `preview`) is declared by
  each hosted environment and is the only deploy identity; `src/lib/server/deploy-identity.ts` is
  its single reader (enforced by `validate:structure`). Local processes leave it unset and are
  recognized positively (Astro dev server, or a built bundle on Local Supabase); any other
  combination fails closed. `CELEBRA_BUILD_SHA` and `CELEBRA_BUILD_REF` are baked in at build time
  by `vite.define` and reported by `/api/health`. `CELEBRA_PROMO_DATE_PREVIEW` is baked in the same
  way from the deploy identity (`'false'` in Production) and gates the landing `?fecha=` promo
  preview. All four are typed for app/runtime use but omitted from the local template. The optional
  Production-only weekly Meta job also receives `META_DATASET_QUALITY_ACCESS_TOKEN` and
  `META_WEEKLY_REVIEW_WEBHOOK_URL` through owner-approved Worker secrets. These server-only inputs
  are deploy-provided, omitted from local templates, and never needed by Local or Preview; an unset
  value is reported as unavailable quality or an unconfigured notice. They do not replace the
  existing Insights or CAPI credentials. Setup and activation are described in
  [commercial attribution](domains/tracking/commercial-attribution.md#automated-weekly-meta-review).
- **Production-only shell variables:** `PROD_DB_URL` is a Postgres connection string only;
  `PROD_SUPABASE_URL` and `PROD_SUPABASE_SERVICE_ROLE_KEY` are the independently verified API and
  Storage inputs for the complete critical backup. They come only from the operator shell or
  approved ignored secret files and are intentionally absent from `.env.example` and app typing. The
  local daily backup task resolves the same ignored sources under the interactive operator account;
  credentials are never copied into the scheduled-task definition.
- **Production owner apply & hosted migrate identity:** No environment variable authorizes
  Production apply or deployed-app readiness; `CELEBRA_AGENT_CONTEXT` marks an agent session and
  makes the interactive owner gate refuse, and `PREVIEW_DB_URL` must match the canonical Preview
  project ref. Gate sequence, contract deployment evidence, and preflight states live in
  [`database-workflow.md`](database-workflow.md).
- **Test-only:** `PLAYWRIGHT_*`, audit run IDs, test fixture variables. The canonical local E2E
  server is isolated by default; `PLAYWRIGHT_REUSE_EXISTING_SERVER=true` is an explicit opt-in.
- **Retired:** `DATABASE_URL` and `RSVP_TOKEN_SECRET` are read nowhere. Keep them out of templates
  unless a workflow reintroduces them intentionally.

### Two meanings of `preview`

The word `preview` appears in two variables that answer different questions. Never treat one as a
substitute for the other.

| Variable                 | Question it answers                         | Who sets it                            | `preview` means                                                      |
| ------------------------ | ------------------------------------------- | -------------------------------------- | -------------------------------------------------------------------- |
| `CELEBRA_DEPLOY_ENV`     | Which hosted deployment is this?            | Each hosted environment (Wrangler)     | A hosted Preview deployment built from `develop`                     |
| `CELEBRA_RUNTIME_TARGET` | Which database does a local process target? | Lane bootstrap or an intentional shell | A local Astro process (`f11-preview`) talking to the Preview project |

- A hosted deployment is identified only by `CELEBRA_DEPLOY_ENV`, read only by
  `src/lib/server/deploy-identity.ts`. `CELEBRA_RUNTIME_TARGET` never forges hosted identity, so a
  local process with `CELEBRA_RUNTIME_TARGET=preview` is still a local process (`isLocalProcess()`
  rules, `DEV_MFA_BYPASS`), not a Preview deployment (`PREVIEW_MFA_BYPASS`).
- `resolveRuntimeTarget()` in `scripts/shared/celebra-runtime-env.ts` folds both into one
  `RuntimeTarget` value for database selection: a declared `CELEBRA_DEPLOY_ENV` wins, then
  `CELEBRA_RUNTIME_TARGET`, then the lane default. Its `source` field records which input decided.
- Neither variable authorizes Preview or Production mutations (see the Worktree Authorization
  Invariant above).

### Contract Category Inventories

The deterministic env contract test uses these explicit lists to reconcile the secret-free template
with app/runtime typing:

| Contract category         | Variables                                                                                                                                                           | Relationship                                          |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `operational-script-only` | `LOCAL_SUPER_ADMIN_PASSWORD`, `RSVP_ADMIN_PASSWORD`                                                                                                                 | Present in `.env.example`; omitted from typing.       |
| `deploy-provided-runtime` | `CELEBRA_DEPLOY_ENV`, `CELEBRA_BUILD_SHA`, `CELEBRA_BUILD_REF`, `CELEBRA_PROMO_DATE_PREVIEW`, `META_DATASET_QUALITY_ACCESS_TOKEN`, `META_WEEKLY_REVIEW_WEBHOOK_URL` | Present in app/runtime typing; omitted from template. |
| `hosted-preview-only`     | `PREVIEW_MFA_BYPASS`, `PREVIEW_ADMIN_EMAILS`                                                                                                                        | Typed; in `.env.preview.local.example` only.          |

`SUPER_ADMIN_EMAILS` is a server-only runtime list. Its first entry is the project owner: the only
account that may confirm or clear owner review in the invitation workflow, and the local super admin
that `pnpm db:local:bootstrap-admin` creates. Set it as a Worker secret in Preview and Production;
when it is absent, nobody can record owner review.

Event memories have no browser-facing environment variable. The browser calls same-origin APIs; the
backend uses server-only Worker origins and repository-owned route paths. Missing or invalid values
fail closed.

### Event memories environment cheatsheet

This table is the sole human-facing authority for where each value belongs. Local private values go
in ignored files; tracked examples contain empty values only. Preview/Staging and Production use
independent key pairs and credentials. Per-event configuration (public slug, window, retention,
quotas) is not environment configuration: it lives in the `event_memory_settings` table and is
managed from the super-admin dashboard.

| Name                                             | Local                             | Preview / Staging                                                                   | Production                                           | Value source                                                                               |
| ------------------------------------------------ | --------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `MEMORIES_UPLOAD_REQUEST_SIGNING_PRIVATE_KEY`    | `.env.local` secret               | `celebra-me-preview` Worker secret                                                  | `celebra-me` Worker secret, independent              | Locally generated PKCS#8 P-256 upload pair                                                 |
| `MEMORIES_RETRIEVAL_REQUEST_SIGNING_PRIVATE_KEY` | `.env.local` secret               | `celebra-me-preview` Worker secret                                                  | `celebra-me` Worker secret, independent              | Locally generated PKCS#8 P-256 retrieval pair                                              |
| `MEMORIES_PRIVATE_UPLOAD_ORIGIN`                 | Local Wrangler origin             | `celebra-me-preview` Worker config                                                  | `celebra-me` Worker config                           | Deployed Sign Worker origin; path stays in code                                            |
| `MEMORIES_PRIVATE_RETRIEVAL_ORIGIN`              | Local Wrangler origin             | `celebra-me-preview` Worker config                                                  | `celebra-me` Worker config                           | Deployed Retrieval Worker origin; path stays in code                                       |
| `MEMORIES_SHARE_SECRET`                          | `.env.local` secret (optional)    | `celebra-me-preview` Worker secret                                                  | `celebra-me` Worker secret, independent              | Cryptographically secure random generator (≥ 32 bytes); signs shared-gallery links         |
| `MEMORIES_CLOUDFLARE_ACCOUNT_ID`                 | Optional; usually empty           | `celebra-me-preview` Worker secret (optional)                                       | `celebra-me` Worker secret                           | Cloudflare account id; read only by the admin usage console                                |
| `MEMORIES_CLOUDFLARE_ANALYTICS_TOKEN`            | Optional; usually empty           | `celebra-me-preview` Worker secret (optional)                                       | `celebra-me` Worker secret, independent              | Account API token (Manage account → Account API tokens) limited to Account Analytics: Read |
| `MEMORIES_R2_BUCKET_NAME`                        | `celebra-memories-local`          | `celebra-memories-staging`                                                          | `celebra-memories`                                   | Bucket whose R2 usage the console reports                                                  |
| `SUPABASE_MANAGEMENT_TOKEN`                      | Optional; usually empty           | `celebra-me-preview` Worker secret (optional)                                       | `celebra-me` Worker secret, independent              | Read-only Management PAT (`analytics_usage_read`, `infra_disk_config_read`)                |
| `SUPABASE_PROJECT_REF_PREVIEW`                   | Preview project ref               | `celebra-me-preview` Worker secret                                                  | `celebra-me` Worker secret                           | Non-secret Supabase project ref shown on the platform console                              |
| `SUPABASE_PROJECT_REF_PRODUCTION`                | Production project ref            | `celebra-me-preview` Worker secret                                                  | `celebra-me` Worker secret                           | Non-secret Supabase project ref shown on the platform console                              |
| `MEMORIES_UPLOAD_REQUEST_VERIFY_PUBLIC_KEY`      | Sign Worker `.dev.vars`           | Sign Worker Staging secret                                                          | Sign Worker Production secret                        | SPKI public key from the upload pair                                                       |
| `MEMORIES_RETRIEVAL_REQUEST_VERIFY_PUBLIC_KEY`   | Retrieval Worker `.dev.vars`      | Retrieval Worker Staging secret                                                     | Retrieval Worker Production secret                   | SPKI public key from the retrieval pair                                                    |
| `MEMORIES_UPLOAD_CAPABILITY_SECRET`              | Sign Worker `.dev.vars`           | Sign Worker Staging secret                                                          | Independent Sign Worker Production secret            | Secret that seals one-use upload capabilities (AES-GCM)                                    |
| `MEMORIES_STORAGE_TARGET`                        | Wrangler versioned var: `local`   | Wrangler versioned var: `staging`                                                   | Wrangler versioned var: `production`                 | Repository Worker configuration                                                            |
| `MEMORIES_ALLOWED_ORIGINS`                       | Wrangler versioned var            | Wrangler versioned var; branch previews via `--var` at deploy time, never committed | Wrangler versioned var: `https://www.celebra-me.com` | Repository Worker configuration (comma-separated origins)                                  |
| `MEMORIES_BUCKET`                                | Simulated local R2 binding        | Binding to the Staging bucket                                                       | Binding to the Production bucket                     | Wrangler R2 binding; never a variable or secret                                            |
| Supabase URL / anon / service role               | Values reported by local Supabase | Preview Worker values from the Preview project                                      | Production Worker values from the Production project | Matching Supabase project API settings                                                     |

Do not create `PUBLIC_MEMORIES_*`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, or event
memories values in Cloudflare Secrets Store. The platform usage console reads its own
`MEMORIES_CLOUDFLARE_*` names so Wrangler never mistakes the read-only analytics token for deploy
credentials; without them the console reports "sin configurar" and keeps working. The same console
reads `SUPABASE_MANAGEMENT_TOKEN`, read-only and least-privilege. The console is scoped per
environment: the Preview deployment shows only Preview, the Production deployment only Production,
and Local shows both (the panel labels shared account/project quotas explicitly). Every environment
reads the plain names; each deployment reports the bucket it declares in `MEMORIES_R2_BUCKET_NAME`,
and Local, whose bucket is the Local one, shows only the account-wide R2 totals. Interactive
deployment authentication is owned by `wrangler login`; Worker runtime secrets are applied to the
exact environment with `wrangler secret put --env <environment>`. Never place API tokens, capability
secrets, object keys, signed URLs, or reusable secret values in tracked templates, documentation,
logs, or evidence.

## Rules

- Use local Supabase defaults for local development: `SUPABASE_URL=http://127.0.0.1:54321` and
  `PUBLIC_SUPABASE_URL=http://127.0.0.1:54321`.
- `SUPABASE_SERVICE_ROLE_KEY` is server-only and must never be used by public health checks.
- Service-role scripts must fail closed for remote Supabase unless they have a command-specific
  confirmation.
- `pnpm invitation:release` runs without prompts under `--non-interactive` (or without a TTY). A
  non-interactive apply whose plan deletes or overwrites rows or Storage objects also requires
  `--confirm-destructive`, and a non-interactive Preview write requires
  `CELEBRA_TASK_SCOPE=preview:<slug>:<operation>`.
- `PUBLIC_*` variables must be browser-safe.
- `PROD_DB_URL` is only for Postgres workflows such as backups, refreshes, and reviewed migrations.
- `PROD_SUPABASE_URL` and `PROD_SUPABASE_SERVICE_ROLE_KEY` are accepted only by the read-only
  complete critical backup workflow. DB/API/Storage/credential project refs must agree with the
  allowlisted Production identity before any request.
- Production backup secrets remain local operational inputs. They must not be added to the Worker,
  CI, Supabase jobs, application runtime variables, or Task Scheduler arguments.
- Logs may show variable names, source filenames, presence/absence, and local/remote classification.
  They must not show full URLs, keys, passwords, raw tokens, or DB connection strings.
- Examples should use local placeholders unless explicitly marked shell-only.

## Current Precedence

- Astro/Vite bootstrap runs `scripts/shared/celebra-runtime-env.ts` from `astro.config.mjs` before
  app runtime modules access environment values.
- Lane detection (`scripts/shared/worktree-lane.ts`, backed by `.agent/carriles.json`) selects the
  runtime default:
  - Integration, task lanes (`<agent>/T<n>-<slug>`), and review lanes (`<agent>/revision-T<n>`) →
    Local
  - `f11-preview`, `f12-release`, `prod-release` → Preview
- File loading for local processes (`NODE_ENV=development`, no hosted deploy identity):
  1. Vite `loadEnv` merges `.env`, `.env.local`, `.env.[mode]`, `.env.[mode].local`
  2. Preview lane additionally overlays `.env.preview.local` (required) for Preview runtime keys
  3. Allowlisted keys from files override inherited shell values
  4. `CELEBRA_RUNTIME_TARGET` is set from the lane default unless already present
- `src/lib/server/env.ts#getEnv` reads `process.env` only. It never reads `.env` files directly and
  has no test-mode filesystem behavior.
- Host values remain authoritative on the Cloudflare Workers and in CI. Local lane bootstrap
  validates that `SUPABASE_URL` and `PUBLIC_SUPABASE_URL` match the intended Local or Preview
  project and rejects mixed or Production targets for ordinary development lanes.
- DB workflow scripts centralize local app env loading in `scripts/db/db-workflow-lib.ts`, with
  `.env.local`/`.env` merged and `process.env` overriding file values. Local DB workflows refuse
  remote Supabase URLs inside `.env.local`.
- Older operational scripts still load env files locally and are guarded case-by-case. Broad
  precedence normalization is intentionally deferred to avoid changing deployment behavior.

### Per-worktree `.env*` files

Four ignored files, one purpose each, each with a tracked secret-free template that lists every
allowed name (`pnpm env:check` compares a checkout with the templates; names only, never values):

| Ignored file            | Purpose                                                                                           | Template                        | Values come from                                       |
| ----------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------- | ------------------------------------------------------ |
| `.env.local`            | Local development against Local Supabase                                                          | `.env.example`                  | Local Supabase, Local Workers, owner-held test secrets |
| `.env.preview.local`    | Preview lane overlay, Preview DB workflows, source of the Cloudflare Preview Worker secrets       | `.env.preview.local.example`    | Preview Supabase project, owner-held Preview secrets   |
| `.env.production.local` | Production operator workflows only (critical backup, guarded refresh, `prod:apply` owner gate)    | `.env.production.local.example` | Production Supabase project                            |
| `.env.e2e.local`        | Hosted test runner (Preview Playwright configs, smoke scripts) and hosting-protection credentials | `.env.e2e.local.example`        | Test host account, Cloudflare Access service token     |

Rules:

- The Integration checkout holds canonical files per purpose. Every sync names its destination lanes
  and purposes: `pnpm env:sync -- --target claude/T12-slug --purpose local` previews one copy;
  `pnpm env:sync -- --target f11-preview --purpose local --purpose preview --apply` initializes both
  runtime files of a Preview lane. Supported purposes are `local` (any active external lane) and
  `preview` (Preview-default lanes only: `f11-preview`, `f12-release`, `prod-release`). Retired
  lanes in `.agent/carriles.json` (`carrilesRetirados`) are refused. It never reads or copies
  Production/E2E configuration, and there is no `--all` or force option.
- Before any copy, every selected pair is preflighted: unknown or foreign lanes, directory or file
  redirects, template mismatches, missing sources and different destination files refuse the whole
  request. Identical files are no-ops. The plan is rechecked before each write, and copies never
  replace a destination created meanwhile. Resolve each concrete conflict with separate scoped
  authority. No sync is performed as part of lane migration.
- `pnpm env:check` is template inventory only. `pnpm env:check -- --runtime local` (or `preview`)
  validates the files a lane runtime needs (Supabase identity and required keys) without reading
  operator or hosted-test files; `tsx scripts/agent/worktree-doctor.ts` runs the same check for the
  lane's default runtime. Neither certifies shell overrides or live connectivity.
- A template block (lines between blank lines) with a `# @optional` comment lists names a file may
  omit entirely; `env:check` and `env:sync` report them neither as missing nor as unknown. The Meta
  aggregate insight names are optional in `.env.example`.
- A name lives in exactly one template, except the Preview overlay, which repeats the runtime names
  it overrides. A unit test (`tests/unit/env-templates.test.ts`) fails when a template lists a name
  that no code reads, a name without a comment, an empty section, or a comment naming a retired
  provider, and when test runner and Production names leak into another template. `pnpm env:audit`
  prints the same template checks (names only) for a quick review.
- No other copies: no `.env` files under `.secrets/`, `.tmp/` or `.agent/tmp/`, and no ad hoc pulls
  of hosted environments. Hosted values stay in the host (Cloudflare Worker secrets, GitHub Actions
  secrets).
- Ephemeral agent worktrees (for example under `.claude/worktrees/`) never receive env files.

| Worktree                                          | Files used at runtime                                    | Notes                   |
| ------------------------------------------------- | -------------------------------------------------------- | ----------------------- |
| Integration                                       | `.env.local`                                             | Canonical copies        |
| Task / review lanes (`<agent>/T*`, `revision-T*`) | `.env.local`                                             | Local default           |
| `f11-preview`, `f12-release`, `prod-release`      | `.env.local` + **required** `.env.preview.local` overlay | Preview runtime default |
| Any active lane                                   | `.env.e2e.local` only for Preview Playwright and smoke   | Hosted test runner      |

## External Preview E2E

The Preview Playwright config (`playwright.preview.config.ts`) loads `.env.e2e.local` before
resolving configuration. The default `playwright.config.ts` used by `pnpm test:e2e:ci` /
`pnpm run ci` does not load that file, so a local Preview harness cannot redirect the canonical CI
suite. Existing shell or CI variables take precedence; the file fills only missing values in Preview
configs. The file is ignored by the existing `.env.*.local` rule and must never be copied into
Worker runtime secrets. Canonical `webServer` startup supplies Local Supabase URL stubs
(`http://127.0.0.1:54321`) when `SUPABASE_URL` / `PUBLIC_SUPABASE_URL` are unset so Astro's
fail-closed lane bootstrap can start without a checked-in `.env.local`.

Required for authenticated Preview runs:

```text
PLAYWRIGHT_BASE_URL
PLAYWRIGHT_PREVIEW_SUPABASE_URL
PLAYWRIGHT_HOST_LOGIN
PLAYWRIGHT_HOST_PASSWORD
PLAYWRIGHT_PREVIEW_INVITATION_ID
CLOUDFLARE_ACCESS_CLIENT_ID
CLOUDFLARE_ACCESS_CLIENT_SECRET
```

`PLAYWRIGHT_BASE_URL` must use HTTPS and match either the stable Preview Worker host
(`celebra-me-preview.celebra-me-com.workers.dev`) or an immutable Preview Worker version host
repeated exactly in `PLAYWRIGHT_APPROVED_PREVIEW_DEPLOYMENT_HOST`. The explicit immutable-host value
is required because an arbitrary `*.workers.dev` suffix does not prove Preview identity. Production
domains are always rejected. `PLAYWRIGHT_PREVIEW_SUPABASE_URL` must resolve to project ref
`iwipdvisoyerfdytuhwi`; the Production ref is always rejected before any remote request.

Public and authenticated read-only commands require the provisioning, publication, and debug guards
to be present and exactly `false`. Missing flags fail closed before the Cloudflare Access headers or
application authentication are used.

The Preview Deploy workflow runs both read-only suites on the stable host after every deploy. The
public probe (`PREVIEW_CONTENT_PROBE=event-types`: one invitation per event type, mobile viewport)
uses the repository secrets it already has. The authenticated dashboard check also needs the
repository secrets `PLAYWRIGHT_HOST_LOGIN`, `PLAYWRIGHT_HOST_PASSWORD` and
`PLAYWRIGHT_PREVIEW_INVITATION_ID`; while any of them is missing, the step is skipped and the run
summary says so.

### Preview admin sign-in for agents

Agents never read `.env.e2e.local` or see the Preview admin password. The owner keeps
`PLAYWRIGHT_HOST_LOGIN=preview@preview.com` and `PLAYWRIGHT_HOST_PASSWORD` in that file; scripts
load it internally.

1. `pnpm db:preview:bootstrap-admin` checks (read-only) that the Preview Auth password matches
   `PLAYWRIGHT_HOST_PASSWORD` and that the account is a confirmed `super_admin`. If not, the owner
   runs `pnpm db:preview:bootstrap-admin --apply` (see `docs/database-workflow.md`).
2. `pnpm preview:admin:session` signs in to the hosted Preview dashboard with the Cloudflare Access
   service token, checks `/api/auth/session` (email and `super_admin` role) and saves a Playwright
   storage state at `output/playwright/preview-admin-session/storage-state.json`. It prints only
   non-secret facts (base URL, email, role, file path).
3. Agents reuse it with `browser.newContext({ storageState })`, adding the Access headers on
   same-origin requests. The file holds live session cookies: never print, copy or commit it, and
   remove it with `pnpm preview:admin:session --clear` when the task ends. This explicit,
   short-lived file is the only exception to the no-`storageState` rule below; Preview test projects
   still never persist it.

### Commercial figures for agents

`pnpm ops:numbers [--env production|preview] [--json]` prints the figures of the commercial
dashboard without a session, through `GET /api/agent/commercial`. Production is the default. It
reads `AGENT_READ_TOKEN_PRODUCTION` or `AGENT_READ_TOKEN_PREVIEW` from `.env.e2e.local`, so run it
from the checkout that holds that file. Meta figures are collected only in Production: empty ad
figures in Local or Preview are not a failure.

Only the owner creates or replaces a key, in an interactive terminal:
`pnpm ops:numbers:key --env production` (or `preview`). It uploads the Worker secret
`AGENT_READ_TOKEN`, stores the same key in `.env.e2e.local`, never prints it, and invalidates the
previous one. Until a key exists the route answers 404.

The built-in browser pane cannot receive the password; the owner signs in there by hand when a
visual check is needed.

`PLAYWRIGHT_ALLOW_PREVIEW_FIXTURE_PROVISIONING=true` authorizes the Playwright fixture reconcile
command (`pnpm test:e2e:preview:provision`): verify slug `e2e-preview-publication`, copy
demo-derived content, and run publication preflight. It does **not** publish and does **not** create
the invitation row.

Greenfield / fixture-missing Preview bootstrap is owned by the Preview-only CLI:

```bash
# dry-run
pnpm invitation:preview-fixture --dry-run

# apply (automated scope)
CELEBRA_TASK_SCOPE=preview:e2e-preview-publication:e2e-fixture pnpm invitation:preview-fixture --apply
```

That command creates or verifies the canonical fixture owned by `preview@preview.com` using Preview
DB credentials and existing Preview write-auth guards. It never targets Production and does not
restore Dashboard/API managed creation. After apply, copy the printed UUID to
`PLAYWRIGHT_PREVIEW_INVITATION_ID`, then run `pnpm test:e2e:preview:provision`.

`PLAYWRIGHT_ALLOW_PREVIEW_PUBLICATION=true` separately authorizes fixture-only publication through
`pnpm test:e2e:preview:publish`. Provisioning requires publication to remain `false` and contains no
publication request. Publication requires provisioning to remain `false`, a configured fixture UUID,
the canonical fixture slug, the dedicated Preview account, and the verified Preview environment.
Neither flag authorizes Production operations.

Run public smoke checks with `pnpm test:e2e:preview:public` and authenticated checks with
`pnpm test:e2e:preview`. Run fixture bootstrap with `pnpm invitation:preview-fixture --apply` after
explicit Preview task scope, then reconcile content with `pnpm test:e2e:preview:provision`. Run
publication only as the separate `pnpm test:e2e:preview:publish` command after explicit
authorization.

The Cloudflare Access service token (`CLOUDFLARE_ACCESS_CLIENT_ID`,
`CLOUDFLARE_ACCESS_CLIENT_SECRET`) is attached only when the target is an approved Preview Worker
host; Local and other external targets never receive it.

Preview projects always disable screenshots, video, traces, and persistent `storageState`, and
discard temporary test output after execution. Debug artifacts currently fail closed when enabled.
The diagnostics serializer accepts only an explicit allowlist of finite counters and booleans; it
rejects strings and unknown fields so request bodies, URLs, headers, cookies, tokens, login values,
and CSRF values cannot be attached. All Preview output paths remain below the ignored
`output/playwright/` root.

## Canonical local Playwright server lifecycle

The default `playwright.config.ts` passes `ASTRO_DEV_BACKGROUND=1` to its web server. Astro 7 uses
that marker to stay in the foreground under an agent runtime, so Playwright owns and terminates the
process on Windows instead of observing an early wrapper exit and leaving a detached listener on
port 4321. `reuseExistingServer` is false unless the operator deliberately sets
`PLAYWRIGHT_REUSE_EXISTING_SERVER=true`. Canonical CI and release validation must use the default
isolated behavior and must not depend on a previously running server.

## Tooling and CI variables read by code

Names that code reads but that the sections above do not cover. This is a name inventory only:
values, defaults, and hosts stay in the owning file, `.env.example`, or the operator shell. All are
optional unless marked **required**. Paths are relative to the repository root.

### App/runtime names typed in `src/env.d.ts`

These are present in `.env.example` and the lane bootstrap allowlist
(`scripts/shared/celebra-runtime-env.ts`); they follow the server-only or `PUBLIC_*` rules above.

| Area           | Names                                                                                                            | Read by                                                      |
| -------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Supabase keys  | `SUPABASE_ANON_KEY`, `PUBLIC_SUPABASE_ANON_KEY`                                                                  | `src/lib/server/supabase-credentials.ts`, dashboard MFA page |
| Base URL       | `BASE_URL`                                                                                                       | `astro.config.mjs`, `src/lib/rsvp/security/auth-security.ts` |
| Contact        | `CONTACT_WHATSAPP`                                                                                               | `src/utils/whatsapp.ts`                                      |
| Admin security | `REQUIRE_FRESH_MFA_FOR_ADMIN`, `TRUST_DEVICE_SECRET`, `TRUST_DEVICE_MAX_AGE_DAYS`                                | `src/lib/rsvp/auth/`, `src/lib/rsvp/security/`               |
| Meta CAPI      | `META_PIXEL_ID`, `META_CAPI_ACCESS_TOKEN`, `META_CAPI_DELIVERY_MODE`, `META_TEST_EVENT_CODE`                     | `src/lib/commercial/meta-capi/service.ts`                    |
| WhatsApp API   | `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`              | `src/lib/whatsapp/`                                          |
| Agent reads    | `AGENT_READ_TOKEN`                                                                                               | `src/pages/api/agent/commercial.ts`                          |
| Browser tags   | `PUBLIC_GA_MEASUREMENT_ID`, `PUBLIC_META_PIXEL_ENABLED`, `PUBLIC_META_PIXEL_ID`, `PUBLIC_CF_WEB_ANALYTICS_TOKEN` | `src/lib/tracking/`                                          |

### Build and local server

| Name                          | Read by                                   | Notes                                                                  |
| ----------------------------- | ----------------------------------------- | ---------------------------------------------------------------------- |
| `ASTRO_PORT`                  | `astro.config.mjs`, `scripts/screenshot/` | Port override; lanes set their own port                                |
| `PROD_SUPABASE_HOST`          | `astro.config.mjs`                        | Image `remotePatterns` host override                                   |
| `CELEBRA_ENV_BOOTSTRAP_LOG`   | `astro.config.mjs`                        | `1` logs lane bootstrap decisions (names only)                         |
| `ENABLE_TEST_VARIANT_HARNESS` | `astro.config.mjs`                        | `1` enables the visual variant harness in `astro dev`                  |
| `CLOUDFLARE_ENV`              | `@astrojs/cloudflare`, `wrangler`         | Wrangler environment of a Cloudflare build (`preview` or `production`) |

### Local DB tooling and disposable test environment

| Name                                                                                            | Read by                               | Notes                                 |
| ----------------------------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------- |
| `LOCAL_DB_URL`                                                                                  | `scripts/db/db-target-config.ts`      | Overrides the persistent Local DB URL |
| `DISPOSABLE_API_PORT`, `DISPOSABLE_DB_PORT`, `DISPOSABLE_STUDIO_PORT`, `DISPOSABLE_SHADOW_PORT` | `scripts/db/db-target-config.ts`      | Ports of the `disposable-test` stack  |
| `EXPECTED_MIGRATIONS`                                                                           | `scripts/db/migrate-expected.ts`      | Rejected when set; use `--expected`   |
| `CELEBRA_MANAGED_STATUS_DEBUG`                                                                  | `scripts/provision/managed-status.ts` | Debug output for managed status       |
| `CELEBRA_SKIP_MANAGED_STATUS`                                                                   | `scripts/agent/lane-sync.ts`          | `1` skips the remote status probe     |

### Release, backup, and invitation operations

| Name                                                                                                    | Read by                                            | Notes                                             |
| ------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------- |
| `CELEBRA_TARGET_RELEASE_SHA`                                                                            | `scripts/db/migration-deployment-compatibility.ts` | Target release for contract checks                |
| `CELEBRA_CRITICAL_BACKUP_PURPOSE`, `CELEBRA_CRITICAL_BACKUP_PLAN_ID`, `CELEBRA_CRITICAL_BACKUP_PENDING` | `scripts/db/backup-critical-production.ts`         | Set by `scripts/db/critical-production-backup.ts` |
| `CELEBRA_OPERATOR_TASK`                                                                                 | `scripts/provision/preview-write-auth.ts`          | Set by the VS Code `invitation:release` task      |
| `CELEBRA_PURGE_RESUME_STORAGE_PATHS`                                                                    | `scripts/provision/invitation-id-purge.ts`         | Only with `--resume-storage-cleanup`              |
| `CELEBRA_GIT_SAFETY_ROOT`, `CELEBRA_GIT_SAFETY_SESSION`                                                 | `scripts/agent/git-safety.mjs`                     | Defaults for `--root` / `--session`               |
| `CELEBRA_CLI_ASCII`                                                                                     | `scripts/lib/cli-theme.ts`                         | `1` forces ASCII glyphs                           |

### Post-deploy smoke

`pnpm ops:post-deploy -- check` probes public pages only. `--base-url=<origin>` (or
`SMOKE_BASE_URL`) picks the host, defaulting to `https://www.celebra-me.com`; approved hosts are the
Production domain, its subdomains and `*.workers.dev`. Example for a Cloudflare Worker:
`pnpm ops:post-deploy -- check --base-url=https://celebra-me.example.workers.dev`.

`.github/workflows/production-uptime.yml` runs that check against Production every 15 minutes.
GitHub takes the schedule from the default branch (`develop`), but the job checks out `main`, so it
expects only released invitations and demos. After two consecutive failed runs it opens one issue
titled "Monitor de Producción: el smoke falló dos veces seguidas" (later failures comment on it) and
closes it on the next passing run. It needs no secrets.

### Cloudflare Preview deploy (`.github/workflows/deploy.yml`)

The workflow builds the Cloudflare target on every push to `develop`, uploads a Worker version
tagged with the commit SHA, smokes it behind Cloudflare Access and then routes traffic to it. It
records a GitHub Deployment (environment `Preview`, URL = the immutable version URL) and the commit
status `Cloudflare - celebra-me preview smoke`; `pnpm ops:release-status` reads both.

| Name                                                                                                                               | Read by                                                                   | Notes                                                           |
| ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`                                                                                    | `wrangler` (workflow secrets)                                             | Token scoped to Workers Scripts edit on the Celebra-me account  |
| `CLOUDFLARE_ACCESS_CLIENT_ID`, `CLOUDFLARE_ACCESS_CLIENT_SECRET`                                                                   | `scripts/ops/cloudflare-worker-smoke.ts`, `scripts/ops/release-status.ts` | Access service token; sent only to the Worker origin under test |
| `PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_ANON_KEY`, `PUBLIC_GA_MEASUREMENT_ID`, `PUBLIC_META_PIXEL_ID`, `PUBLIC_META_PIXEL_ENABLED` | `astro build` (workflow `vars.*` / secrets)                               | Browser-visible values inlined at build time                    |

Worker-side configuration lives in `wrangler.jsonc` (`env.preview`): `CELEBRA_DEPLOY_ENV`,
`SUPABASE_URL`, `PUBLIC_SUPABASE_URL` and `BASE_URL` are `vars`; every other runtime name is a
Worker secret uploaded from the lane's `.env.preview.local` (names in `.env.preview.local.example`)
with `pnpm ops:cloudflare:preview:secrets` (allow-list in
`scripts/ops/cloudflare-worker-secrets.ts`; `--dry-run` prints the names only). Rate limits are
`RATE_LIMIT_*` bindings, one per `(namespace, maxHits, windowSec)` pair that
`src/lib/rsvp/security/rate-limit-provider.ts` uses, and the unified daily crons (`17 15 * * *`
`memories_cleanup` and `43 10 * * *` `engagement_maintenance`) are `triggers.crons` handled by
`src/worker.ts` → `src/lib/server/scheduled-jobs.ts`.

Hosted rules that do not depend on a variable value (full list:
[`operations/cloudflare-platform.md`](operations/cloudflare-platform.md)): `CELEBRA_DEPLOY_ENV` must
be declared as a versioned `var` in every hosted environment, because without it nothing writes and
`/api/health` reports `environment: null`; `.dev.vars` is a gitignored local secrets file and never
committed; the deploy token is scoped to Workers Scripts and Access only; secrets are verified by
name with `wrangler secret list --env <name>`, never by value.

### Cloudflare Production upload (`.github/workflows/deploy-production.yml`)

Manual only (`workflow_dispatch` from `main`). It builds the Cloudflare target for Production,
uploads a Worker version tagged with the commit SHA and smokes that version URL behind Cloudflare
Access with `pnpm ops:cloudflare:production:smoke`, which also fails when the version URL answers
without the service token. The upload job never routes traffic (only the `activate` job does, after
its own approval, with the same repository secrets): `env.production` in `wrangler.jsonc` has no
routes and no `workers.dev` host; the zone routes were added by hand
(`docs/operations/cloudflare-platform.md`). It declares the three unified Production cron schedules
(`triggers.crons` in `wrangler.jsonc`: the two daily crons plus `*/15 * * * *` for `platform_usage`,
Meta CAPI outbox sweep, and Meta conversion retention), which version uploads, version deploys and
secret changes never apply; they are set in the dashboard. The first run creates the Worker with
`wrangler deploy`, because `wrangler versions upload` cannot create one. Evidence is a GitHub
Deployment in the `Cloudflare Production` environment and the commit status
`Cloudflare - celebra-me production candidate smoke`; no release gate reads either, so a candidate
never stands in for what the domain serves.

| Name                                                                                                                                                         | Where                                         | Notes                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------- | -------------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_ACCESS_CLIENT_ID`, `CLOUDFLARE_ACCESS_CLIENT_SECRET`                                            | Repository secrets (shared with Preview)      | The service token must be allowed by the Production version URL Access app |
| `PRODUCTION_PUBLIC_SUPABASE_ANON_KEY`                                                                                                                        | `Cloudflare Production` environment secret    | Required; a JWT naming another Supabase project fails the run              |
| `PRODUCTION_PUBLIC_GA_MEASUREMENT_ID`, `PRODUCTION_PUBLIC_META_PIXEL_ID`, `PRODUCTION_PUBLIC_META_PIXEL_ENABLED`, `PRODUCTION_PUBLIC_CF_WEB_ANALYTICS_TOKEN` | `Cloudflare Production` environment variables | Same values as the previous Production host; empty disables that tracker   |

The `PRODUCTION_` prefix keeps a missing value from falling back to the repository-level Preview
value of the same plain name. `PUBLIC_SUPABASE_URL` and `BASE_URL` are fixed in the workflow.

Worker secrets: Production has no lane file. Export the Production variables to a one-off file
outside the repository, upload with
`pnpm ops:cloudflare:production:secrets -- --env-file <path> --dry-run` (names only), then again
without `--dry-run`, and delete the file. The script refuses lane files and any file whose
`SUPABASE_URL` or `PUBLIC_SUPABASE_URL` names another project; `PREVIEW_MFA_BYPASS`,
`PREVIEW_ADMIN_EMAILS` and `SUPABASE_PROJECT_REF_PREVIEW` never reach Production.

### CI validation (`.github/workflows/commit-validation.yml`)

| Name                                               | Read by                                                               | Notes                             |
| -------------------------------------------------- | --------------------------------------------------------------------- | --------------------------------- |
| `VALIDATION_BASE_SHA`, `VALIDATION_HEAD_SHA`       | `scripts/shared-changed-files.mjs`, `scripts/ops/classify-release.ts` | Range set by the workflow         |
| `PR_HEAD_SHA`, `PR_HEAD_REF`, `PR_HEAD_REPOSITORY` | `scripts/ops/ci-evidence-reuse.ts`                                    | Pull request head identity        |
| `GH_TOKEN`                                         | `scripts/ops/ci-browser-scope.ts`, `scripts/ops/ci-evidence-reuse.ts` | Workflow token for the GitHub API |
| `BROWSER_STEP_OUTCOME`                             | `scripts/ops/browser-outcome.ts`                                      | Outcome of the browser step       |

### Playwright and visual parity

| Name                                                       | Read by                                       | Notes                                                                                                          |
| ---------------------------------------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `PLAYWRIGHT_USE_CANONICAL_FIXTURES`                        | `playwright.config.ts`, `astro.config.mjs`    | Serves synthetic canonical fixtures                                                                            |
| `PLAYWRIGHT_WEB_SERVER_COMMAND`                            | `playwright.config.ts`                        | Overrides the canonical web server                                                                             |
| `PLAYWRIGHT_WEB_SERVER_URL`                                | `scripts/playwright/preview-environment.ts`   | Local server URL for Preview configs                                                                           |
| `PLAYWRIGHT_PREVIEW_EXECUTION_MODE`                        | `playwright.preview.config.ts`                | Set by each Preview suite; not an input                                                                        |
| `PLAYWRIGHT_PREVIEW_SUITE`                                 | `playwright.preview.config.ts`                | `authenticated` (default), `public`, `provision` or `publication`; set by `scripts/playwright/run-preview.mjs` |
| `PLAYWRIGHT_REQUIRE_VISUAL_PREFLIGHT`                      | `scripts/screenshot/visual-parity-cli.ts`     | `true` in CI and visual certification                                                                          |
| `VISUAL_PARITY_MODE`                                       | `playwright.config.ts`, `scripts/screenshot/` | Compare or diagnostic mode                                                                                     |
| `VISUAL_PARITY_OUTPUT_ROOT`, `VISUAL_PARITY_SNAPSHOT_ROOT` | `scripts/screenshot/visual-parity-cli.ts`     | Output and baseline roots                                                                                      |

### Event memories Worker bindings

`NONCE_GUARD` (Durable Object) and `SIGN_RATE_LIMITER` (rate limit) are Wrangler bindings in
`workers/celebra-memories-sign/` and `workers/celebra-memories-retrieve/`, like `MEMORIES_BUCKET`:
declared in each `wrangler.json`, never variables or secrets.

### Platform-provided (no configuration)

Read as provided by the platform or terminal; never set them in env files: `CI`, `NODE_ENV`, `DEV`
(`import.meta.env`), `GITHUB_SHA`, `GITHUB_REF_NAME`, `GITHUB_REPOSITORY`, `GITHUB_RUN_ID`,
`GITHUB_EVENT_NAME`, `GITHUB_OUTPUT`, `GITHUB_ENV`, `GITHUB_STEP_SUMMARY`, `GITHUB_API_URL`,
`PGOPTIONS`, `PGCONNECT_TIMEOUT` (libpq, set by scripts), `USER`, `USERNAME`, `TERM`,
`TERM_PROGRAM`, `TERMINAL_EMULATOR`, `WT_SESSION`, `MSYSTEM`, `NO_COLOR`, `FORCE_COLOR` (terminal
detection in `scripts/lib/cli-theme.ts`).

## Cleanup Notes

- When adding or retiring variables, reconcile the template, app/runtime typing, and category lists
  according to their roles. Script-only variables do not belong in `src/env.d.ts`.
