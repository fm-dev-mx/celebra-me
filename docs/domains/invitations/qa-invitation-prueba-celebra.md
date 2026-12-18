---
title: QA Invitation /xv/prueba-celebra
lifecycle: evergreen
domain: invitation-delivery
last_reviewed: 2026-12-07
---

# QA invitation `/xv/prueba-celebra`

A permanent XV invitation that exists in Preview and Production so the owner and agents can test any
feature or change without touching a client invitation.

**Rule: test here, never on a client invitation.** Client invitations are only opened read-only.

## What it is

- Definition: `src/invitations/clients/prueba-celebra/invitation.ts`. It ships with each release
  like any client invitation (`pnpm invitation:release`, then `pnpm prod:apply -- --slug`).
- Single test marker: `src/lib/invitation/qa-invitations.ts` (`QA_INVITATIONS`). robots.txt, the
  sitemap, the demo and landing listings and the tracking route policy read it; no other file
  repeats the slug. Client invitations already send `noindex` and fire no GA4 or Meta events.
- Every sellable feature is on: personalized RSVP with names per attendee, pass QR and door
  (`/puerta`), memories album with the extended quota, challenges `/r/prueba-celebra`, music, gifts,
  and the payment handover («Marcar como pagada» → new credentials).
- `MEMORIES_SPACE_READY` in the definition is **off** (no memories card). A first publication cannot
  carry `memories.publicSlug` ([spec](../../core/memories-first-publication-spec.md)), so Production
  goes in this order: release with the flag off → `pnpm prod:apply -- --slug prueba-celebra` → the
  Production reset (`prod:apply` patches) creates the `prueba-celebra` space → a later PR turns the
  flag on → `prod:apply` again. `/r/prueba-celebra` works as soon as the space exists, with or
  without the card.
- The event date is in 2030, so RSVP, memories and challenges never expire. Photos are Celebra-me
  demo photos; no client asset is used.

## Host account

| Environment | Host                                                                                |
| ----------- | ----------------------------------------------------------------------------------- |
| Preview     | Managed host `prueba_celebra` (see below); the admin still signs in as usual.       |
| Production  | Its own test account, created by the owner; the password lives only with the owner. |

Preview was first released under `preview@preview.com`. `invitation:release` preserves an existing
owner, so a re-release cannot move it; run once (and again to rotate the password):

`pnpm qa:prueba-celebra:preview-host -- --dry-run|--apply`

It ensures the managed host from the definition's `hostLoginAlias`, makes it the owner of the QA
invitation and event (other owner memberships of that event are removed), sets a new random password
and writes `PLAYWRIGHT_QA_HOST_LOGIN` and `PLAYWRIGHT_QA_HOST_PASSWORD` to the gitignored
`.env.e2e.local`; the password is never printed. Preview `--apply` needs
`CELEBRA_TASK_SCOPE=preview:prueba-celebra:qa-host` or an interactive confirmation. Later releases
keep the managed host, so «Marcar como pagada» → «Entregar credenciales nuevas» can be tested in
Preview.

## Seed state

Four guests marked `is_test` (excluded from statistics, the printed door list and the card QR
sheet): one with 1 seat, one with 4 seats, one already checked in at the door, and one unconfirmed.
The invitation is unpaid and enabled, its memory space is empty and a door link is active.

## Reset

`pnpm qa:prueba-celebra:reset -- --target <local|preview|production|disposable-test> --dry-run|--apply`

- It only accepts `prueba-celebra` and returns door check-ins, RSVP answers, memories uploads, guest
  audit and the payment state to the seed. Other events are never touched.
- `--dry-run` writes nothing. Preview `--apply` needs
  `CELEBRA_TASK_SCOPE=preview:prueba-celebra:qa-reset` or an interactive confirmation.
- Preview: the reset issues a new door token and writes it, with the 4-seat guest's invite id, to
  the gitignored `.env.e2e.local` (`PLAYWRIGHT_QA_DOOR_TOKEN`, `PLAYWRIGHT_QA_GUEST_INVITE_ID`).
  Nothing is printed. Local and disposable targets leave the file untouched.
- Production never writes directly: `--apply` asks for a TTY and the phrase
  `RESET PRODUCTION prueba-celebra`, then runs the three reviewed patches in
  `scripts/manual/production-patches/20261207_prueba_celebra_qa_reset_*.sql` through
  `pnpm prod:apply -- --patch <file> --apply`, each with its own owner code. One command runs all
  three: the phrase is read in a short-lived child process, so each `prod:apply` menu gets the
  keyboard (Windows froze when the wrapper read the phrase itself). Each patch previews only rows
  that still differ from the seed: a patch with work ends `APPLIED_AND_VERIFIED`, and one with
  nothing to change reports `already_applied` and exits 0, so the command goes on to the next patch.
  The door link in Production is enabled by the owner from the dashboard.
- Challenge progress lives only on the guest's phone; clear it by clearing the site data there.
- A renamed host login from the payment handover is not reverted; untick «Nuevo usuario» when
  testing.

## Canary E2E (read-only)

`pnpm test:e2e:qa-canary -- --target preview|production`

It opens the invitation, a guest's pass QR, `/puerta` with the door link and `/r/prueba-celebra`,
and aborts every non-GET request, so it never writes. Preview reads the keys above; Production reads
`PLAYWRIGHT_QA_PROD_DOOR_TOKEN` and `PLAYWRIGHT_QA_PROD_GUEST_INVITE_ID` from `.env.e2e.local`,
stored there by the owner. Run it after each Production release.

### Storing the Production keys (owner)

1. In the dashboard (`/dashboard/invitados`, event `prueba-celebra`), create the door link in
   «Acceso para la entrada». It is shown once (`https://www.celebra-me.com/puerta/<token>`,
   43-character token); creating it again voids the previous one. Then copy the link of the guest
   «QA 4 lugares»: the short link the dashboard copies (`/prueba-celebra/<code>` or `/i/<id>`) is
   fine.
2. Run `pnpm qa:prueba-celebra:prod-env` from a checkout that has the script, with one
   `--env-file <worktree>/.env.e2e.local` per worktree that runs the Production canary (the canary
   loads `.env.e2e.local` from its working directory; today that is the `prod-release` worktree). It
   asks for both values with hidden input and upserts only `PLAYWRIGHT_QA_PROD_DOOR_TOKEN` and
   `PLAYWRIGHT_QA_PROD_GUEST_INVITE_ID`. Links on `www` or the apex are accepted; a short guest link
   is resolved with one GET to `https://www.celebra-me.com` (redirect not followed, so the apex
   redirect never hides the invite id); no other origin is contacted. It refuses any file not named
   `.env.e2e.local` and prints no value.
3. A variable already set in the shell wins over the file; the command warns about it.
4. The Production reset keeps both values: it leaves the door link alone and updates the seed guests
   in place. Run the command again only after creating a new door link, or if the guest «QA 4
   lugares» had to be inserted again (its invite id is new then).

## Agent writes (QA write mode)

Owner decision 2026-12-08, recorded in [the database rule](../../../.agent/rules/database.md) (Agent
boundary, QA guest-flow exception). Agents may write in Production only here, only through guest
flows that need no password, and only with the `is_test` guests. Sign-ins, dashboard and admin
actions and «Marcar como pagada» in Production stay the owner's.

`pnpm test:e2e:qa-write -- --target preview|production`

- Production also needs `CELEBRA_TASK_SCOPE=production:prueba-celebra:qa-guest-writes`; it reads the
  same `.env.e2e.local` keys as the canary.
- Every same-origin request carries the header `x-celebra-qa-agent`. The server
  (`src/lib/server/qa-agent-guard.ts`, checks in `qa-agent-targets.ts`) refuses a tagged request
  that reaches `/login`, `/dashboard`, `/admin` or their APIs, writes outside guest-link RSVP, door
  check-in and undo, and memories, or resolves to an event outside `QA_INVITATIONS` or a guest that
  is not `is_test`. Removing the slug from the marker refuses every agent write here as well.
- The browser also aborts any write except to this event's guest endpoints and the signed upload
  URLs they return. The suite's first test checks that the server refuses a tagged dashboard write;
  the suite runs in serial mode, so without the server fence nothing else runs.
- It answers the RSVP of the four-seat guest, checks one person in at the door and undoes it, and
  uploads a 1×1 photo to memories and deletes it. Run the reset afterwards to return to the seed.
