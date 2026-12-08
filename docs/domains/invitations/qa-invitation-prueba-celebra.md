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
- `MEMORIES_SPACE_READY` in the definition is on: the memories card carries `memories.publicSlug`. A
  first publication cannot carry it ([spec](../../core/memories-first-publication-spec.md)), so in
  each target publish the event, run the reset to create the `prueba-celebra` space, then release
  the definition that has the flag on (Preview did it in that order; Production follows the same
  order). `/r/prueba-celebra` works as soon as the space exists.
- The event date is in 2030, so RSVP, memories and challenges never expire. Photos are Celebra-me
  demo photos; no client asset is used.

## Host account

| Environment | Host                                                                                |
| ----------- | ----------------------------------------------------------------------------------- |
| Preview     | `preview@preview.com` (sign in with `pnpm preview:admin:session`)                   |
| Production  | Its own test account, created by the owner; the password lives only with the owner. |

## Seed state

Four guests marked `is_test` (excluded from statistics and the printed door list): one with 1 seat,
one with 4 seats, one already checked in at the door, and one unconfirmed. The invitation is unpaid
and enabled, its memory space is empty and a door link is active.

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
  `pnpm prod:apply -- --patch <file> --apply`, each with its own owner code. The door link in
  Production is enabled by the owner from the dashboard.
- Challenge progress lives only on the guest's phone; clear it by clearing the site data there.
- A renamed host login from the payment handover is not reverted; untick «Nuevo usuario» when
  testing.

## Canary E2E (read-only)

`pnpm test:e2e:qa-canary -- --target preview|production`

It opens the invitation, a guest's pass QR, `/puerta` with the door link and `/r/prueba-celebra`,
and aborts every non-GET request, so it never writes. Preview reads the keys above; Production reads
`PLAYWRIGHT_QA_PROD_DOOR_TOKEN` and `PLAYWRIGHT_QA_PROD_GUEST_INVITE_ID` from `.env.e2e.local`,
stored there by the owner. Run it after each Production release.
