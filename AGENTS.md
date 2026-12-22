# Agent Guide — Celebra-me

Celebra-me is an Astro, TypeScript, SCSS, Supabase, and Cloudflare Workers project for digital
invitations, host dashboard, RSVP operations, and publishing. This is the canonical entry point for
coding agents.

## Authority Hierarchy

Apply this order when instructions conflict:

1. Non-overridable platform and organization safeguards.
2. Repository policies and invariants explicitly marked as non-overridable (this file’s
   Non-Negotiable Boundaries and their owning rules).
3. Explicit current-task authorization, within repository-defined boundaries.
4. Other repository safety, domain, workflow, and operational policy (`.agent/rules/`, skills,
   `docs/core/`, `docs/domains/`, briefs, templates).
5. Provider-specific defaults.
6. General external principles (operator/provider defaults configured outside this repository —
   never a substitute for repository policy).

Completed plans and point-in-time reports are not kept in the tree; Git history is the archive and
is evidence only — never policy authority. Every agent tool writes point-in-time reports (audits,
investigations, decision packs) to one ignored directory, `.agent/tmp/reports/` in the Integration
checkout, as described in [`.agent/tmp/README.md`](.agent/tmp/README.md).

## Exception Model

A repository rule may be temporarily overridden only when **all** of the following hold:

- the owning rule marks the constraint as overridable;
- the user explicitly authorizes the specific exception in the current task;
- scope and duration are limited to the current task;
- the exception does not weaken non-overridable safeguards;
- unrelated permissions are not inferred from it;
- the exception and its operational effect are reported in the final handoff.

Current-task authorization may unlock gated operations where repository policy permits it. It must
not implicitly waive unrelated constraints. Do not create or rely on a generic bypass mechanism or
any persistent filesystem marker for Git-write authority.

## Non-Negotiable Boundaries

These are **non-overridable** unless a cited owning rule explicitly marks a narrower exception path:

- **Git Safety:** Task-scoped Git authorization (`.agent/rules/git-safety.md`). Do not
  stage/commit/reset/push/create PRs or otherwise mutate Git state without explicit current-task
  authorization.
- **Path ≠ Privilege:** Worktree lane location (Integration and F5–F12) grants no database or
  environment mutation privileges.
- **Database Safety:** Operations on persistent local (`celebra-me-rsvp`), Preview, and Production
  DBs require guarded workflows (`.agent/rules/database.md`). Resets allowed only on
  `disposable-test`.
- **UI / Code Language:** Visible UI copy in Spanish. The marketing site (landing, demos page, lead
  form, legal pages) speaks to the visitor in "tú"; invitations, guest-facing pages, RSVP and the
  host dashboard keep "usted". Code, identifiers, technical comments, commit messages, pull request
  titles and pull request descriptions in English. GitHub copies the pull request title into the
  merge commit, so a Spanish title is a Spanish commit.
- **Technical Commit Messages:** Never mention internal process/goal identifiers (e.g., `Goal 1`,
  `Goal 2`, `Phase X`) in commit headers or bodies. Focus strictly on code behavioral changes.
- **Relative Paths Only:** Never hardcode absolute machine paths (e.g., drive letters `D:\`, user
  paths `C:\Users\`, or local `file:///` URIs) in committed code, tests, or active documentation.
  Always resolve paths relative to the repository root.
- **Styling System:** SCSS only (`src/**/*.scss`). Tailwind is forbidden.
- **Server/Client Boundary:** Astro server-only code (DB, secrets, Node APIs) must never leak into
  client islands (`client:*`).
- **Command Authority:** `package.json` is the SSOT for available scripts.
- **Invitation Slug:** Never prefix `slug` with `eventType`. Routes are `/{eventType}/{slug}` (e.g.
  `/boda/daniela-y-martin`). See `docs/core/invitation-creation-contract.md`.
- **Brand Logo:** The Celebra-me logo is the creative-ops `logo_2026_v2` artwork, copied unchanged
  into `public/`. Render it only through `src/components/ui/Logo.astro` (paths live in
  `src/lib/brand/brand-logo.ts`); pick the `claro` or `oscuro` tone by the ground; never generate,
  retype, recolor, filter, shadow or rotate it. `pnpm validate:brand-logo` enforces this in CI.
- **Editorial Boundary:** This repository owns product code, `public/brand/`, logo checks, the
  product brand brief under `.agent/briefs/` and product measurement (Pixel, Conversions API and
  read-only Insights). Social publishing calendars, social copy contracts and publication history
  live exclusively in `creative-ops`; Page and Instagram publishing and ad management live in
  `meta`.

## Context Discovery & Routing

- Production domain: the public Production site is `https://www.celebra-me.com` (source:
  `wrangler.jsonc` `BASE_URL`, `astro.config.mjs`). Public invitations answer at `/{slug}` and
  `/{eventType}/{slug}`. `celebra.me` is not our domain; never derive a host from the repo name.
- Consult `.agent/routing-matrix.yaml` (or `.agent/index.md`) to resolve the minimum required
  context for a task.
- Read `.agent/rules/gatekeeper.md` for review/remediation tiers and `.agent/rules/git-safety.md`
  for Git rules.
- Load only the smallest relevant rule, skill, or domain doc.
- Task board: every agent reads and writes it only with `node <tablero>/src/cli.ts` and follows
  `.agent/rules/board.md`.
- Search scope: never run a recursive search (`rg`, `grep -r`, `Select-String`,
  `Get-ChildItem -Recurse`, an editor or agent search tool) rooted at the user profile (`~`,
  `$HOME`) or anywhere under `OneDrive`. Most OneDrive files are cloud-only; reading them forces
  Windows to download them and shows the owner an «Automatic file downloads» prompt. Search the
  exact folder instead — the repository, `~/.claude/projects`, `~/.codex/sessions` or
  `~/.gemini/antigravity/brain` — for example `rg -i "<text>" ~/.gemini/antigravity/brain`, never
  `rg -i "<text>" ~`.

## Definition of Done & Planning

- Task Contract, Goal protocol, and Handoff Contract live in `.agent/plans/README.md`. Conversation,
  tracked plans, and role delegation are projections of the same Task Contract.
- Use conversation-scoped planning by default. Tracked plans belong under `.agent/plans/active/` per
  `.agent/plans/README.md`.
- Validation tiers are defined in `.agent/rules/gatekeeper.md` using `package.json` script aliases
  (`validate:changed`, `type-check`, `pnpm run ci`).
- Completion requires the requested outcome, passing applicable checks, and explicit reporting of
  failures, skips, and remaining risks. Preserve required human acceptance gates.
- Before edits, read `docs/core/git-safety-session.md` and run
  `pnpm agent:git-safety:start --session=<branch>`; close the mutable session with
  `pnpm agent:git-safety:finish --session=<branch>`.
