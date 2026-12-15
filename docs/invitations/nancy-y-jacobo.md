# Canonical Invitation Preparation State — `nancy-y-jacobo`

> Schema owner: `docs/core/invitation-creation-contract.md` Executable evaluation:
> `src/lib/invitation-preparation/` (**prepReadiness SSOT**) Skill:
> `.agent/skills/invitaciones/modos/invitation-preparation.md`

---

## Identity

| Parameter              | Value                     |
| ---------------------- | ------------------------- |
| **Slug**               | `nancy-y-jacobo`          |
| **Host Login Alias**   | `nancy_osuna`             |
| **Event Type**         | `boda`                    |
| **Preparation Status** | `READY_WITH_PLACEHOLDERS` |

**Preparation Readiness (prepReadiness):** `READY_WITH_PLACEHOLDERS`

Technical Local/Preview/Production readiness (**envReadiness**) is **out of scope** for this
document and remains owned by `pnpm invitation:release -- --status` / `invitation-readiness.ts`.

Canonical route (creation contract): `/boda/nancy-y-jacobo` — slug must not include `eventType`.

---

## Sources

| Source                  | Reference                           | Notes                                                      |
| ----------------------- | ----------------------------------- | ---------------------------------------------------------- |
| WhatsApp / conversation | `source:wa-export` (opaque label)   | Event facts from the client, December 2026                 |
| Interpretive artwork    | `source:owner-art` (opaque)         | Parish and garden artworks chosen by the owner; no photos  |
| Owner decisions         | `source:owner-session` (2026-12-10) | Task T1865; design pieces 1–24 accepted section by section |

---

## Fact Register

| field                 | value                                                        | classification | source        | notes                                                   |
| --------------------- | ------------------------------------------------------------ | -------------- | ------------- | ------------------------------------------------------- |
| slug                  | nancy-y-jacobo                                               | verified       | owner-session | Route `/boda/nancy-y-jacobo`                            |
| hostLoginAlias        | nancy_osuna                                                  | inferred       | wa-export     | Bride's first surname                                   |
| celebrantName         | Nancy                                                        | verified       | wa-export     | Bride; contracting client Nancy Jazmín Osuna Villalobos |
| secondaryName         | Jacobo                                                       | verified       | wa-export     | Groom                                                   |
| eventDate             | 2027-03-13                                                   | verified       | wa-export     | Saturday                                                |
| timeZone              | America/Mazatlan                                             | inferred       | wa-export     | Both venues are in Los Mochis, Sinaloa                  |
| ceremonyTime          | 17:00                                                        | verified       | wa-export     | Misa                                                    |
| receptionTime         | 20:00                                                        | verified       | wa-export     |                                                         |
| primaryVenueName      | Parroquia Santo Niño de la Salud                             | verified       | wa-export     | Mochicahui, Los Mochis                                  |
| primaryVenueAddress   | Lic. Benito Juárez S/N, Mochicahui, 81257 Los Mochis, Sin.   | verified       | wa-export     |                                                         |
| primaryVenueMapsUrl   | maps.app.goo.gl/Ahdb29SrPRNwXzpQ9                            | verified       | wa-export     | Pin sent by the client                                  |
| distinctVenues        | true                                                         | verified       | wa-export     | Parish and event garden                                 |
| receptionVenueName    | El Encanto – Jardín de Eventos                               | verified       | wa-export     |                                                         |
| receptionVenueAddress | Blvd. Rosales Sur, frente al CUM, Ejido 9 de Diciembre       | verified       | wa-export     |                                                         |
| receptionVenueMapsUrl | [[PENDIENTE:RECEPTION_PIN]]                                  | pending        | wa-export     | A Maps search link stands in until the client's pin     |
| brideParents          | Lucio Osuna Miranda; María Tonantzin Villalobos Soto         | verified       | wa-export     |                                                         |
| groomParents          | Omar Talik Cedano Ponce; Mayte Yadira Rojo Carranza          | verified       | wa-export     |                                                         |
| godparents            | Yesika Dunely Villalobos Soto; Jesús Enrique Soto Vega       | verified       | wa-export     |                                                         |
| clientColors          | Ivory, pearl, cocoa and champagne                            | inferred       | owner-session | Melissa's tones as the base, per the task               |
| dressCode             | —                                                            | not_applicable | wa-export     | Not stated; no dress-code block                         |
| passRules             | Celebración reservada para adultos                           | verified       | wa-export     | Shown under «Consideraciones»                           |
| sourceAssetPath       | source:owner-art                                             | verified       | owner-session | Opaque label; no photographs of the couple              |
| themePreset           | jewelry-box-wedding                                          | inferred       | owner-session | Same preset as `melissa-y-luis-osmar`                   |
| sectionOrder          | quote, countdown, family, location, itinerary, gifts, rsvp…  | inferred       | owner-session | Pass and RSVP read as one chapter                       |
| rsvpConfirmationMode  | api                                                          | inferred       | owner-session | Platform default                                        |
| rsvpAccessMode        | personalized-only                                            | inferred       | owner-session | Personal links per guest                                |
| rsvpDeadline          | 2027-02-13                                                   | inferred       | owner-session | One month before the wedding                            |
| musicUrl              | —                                                            | not_applicable | wa-export     | No song supplied                                        |
| giftsMode             | Lluvia de sobres                                             | verified       | wa-export     |                                                         |
| thankYouText          | Gracias por acompañarnos en el comienzo de esta nueva etapa… | inferred       | owner-session | Agent draft in «usted»                                  |
| itinerary             | Seven moments, 17:00 to 01:00                                | verified       | wa-export     | Misa, recepción, entrada, primer baile, cena, baile     |

---

## Event Completeness

Boda contract maturity: `partial`. Required fields are verified or validly inferred. Content the
client has not confirmed stays hidden or silent; nothing is invented.

### Missing blockers

- None in the fact register.

### Non-blocking gaps

- The reception's Maps link is a search URL until the client sends a pin.
- The memories space stays off until Production publishes the event (`MEMORIES_SPACE_READY`).

Deterministic question: **Is the available information sufficient to prepare this invitation?**
Answer: `yes`.

---

## Placeholders

| token                       | field                 | guest-facing effect                          |
| --------------------------- | --------------------- | -------------------------------------------- |
| [[PENDIENTE:RECEPTION_PIN]] | receptionVenueMapsUrl | «Ver mapa» opens a Maps search for the venue |

Tokens live in this document only; no token is rendered to guests.

---

## Owner Decisions

| id  | category              | issue            | evidence      | options                               | outcome (2026-12-11)         |
| --- | --------------------- | ---------------- | ------------- | ------------------------------------- | ---------------------------- |
| D1  | photograph-acceptance | No couple photos | owner-session | Interpretive art / typographic only   | two architectural artworks   |
| D2  | demo-design-decisions | Base look        | owner-session | Melissa's preset and tones / new look | Melissa's preset and tones   |
| D3  | demo-design-decisions | Families at 1440 | owner-session | Two columns / one centred column      | two columns (21/24)          |
| D4  | demo-design-decisions | Parish crop      | owner-session | Tower with the cross / lower crop     | tower with the cross (23/24) |
| D5  | demo-design-decisions | Final review     | owner-session | Accept / iterate                      | accepted (24/24)             |

Release scope: local and Preview; Production follows in the owner's daily window.

---

## Agent Recommendations

| topic   | recommendation                                                 | basis      | status  |
| ------- | -------------------------------------------------------------- | ---------- | ------- |
| preset  | `jewelry-box-wedding` with the pearl palette in the profile    | D2         | applied |
| reveal  | `ivory-medallion` reveal; never the base storybook envelope    | house rule | applied |
| styling | Section rules in the shared `pearl-stationery-*` tools modules | contract   | applied |
| focus   | `a11y.focus-ring` on every link and button                     | house rule | applied |

---

## Sections

| bucket                 | section keys                                                         |
| ---------------------- | -------------------------------------------------------------------- |
| requested              | location (two venues), family (parents + padrinos), itinerary, gifts |
| inferred / recommended | envelope, hero, quote, countdown, personal pass, RSVP, thankYou      |
| client-provided        | —                                                                    |
| client-provided photos | —                                                                    |
| omitted                | gallery (no photos), dress code (not stated), memories (later)       |
| unresolved             | —                                                                    |

Guest-facing copy is an agent draft in the "usted" register, pending client approval.

---

## Design Direction

| decision                          | value                                                         | classification      |
| --------------------------------- | ------------------------------------------------------------- | ------------------- |
| Selected theme preset             | `jewelry-box-wedding`                                         | inferred            |
| Recommended preset alternatives   | None verified for `boda`                                      | recommendation only |
| Selected variant / visual profile | profile `nancy-y-jacobo`: paper, pearl, ink, cocoa, champagne | inferred            |
| Client color requirements         | —                                                             | not_applicable      |
| Recommended palette               | Pearl paper ground; cocoa chapters; champagne foil hairlines  | recommendation only |
| Hero photo and focal crop         | Typographic cover; no portrait                                | applied             |
| Unresolved visual decisions       | —                                                             | resolved            |

References:

1. `melissa-y-luis-osmar` — take the preset and the tones.
2. Latest weddings — take the shared section variants.

---

## Creative Direction & Acceptance

**Human creative outcome:** `ACCEPTED` (Paco, the owner, 2026-12-11, piece 24/24)

**Publication:** the owner authorized Production on 2026-12-11 with the provisional reception map (a
Maps search for the venue until the client's pin arrives). The definition is `published`.

- **concern:** Surface hierarchy — pearl paper sections, cocoa countdown, pass and closing.
  **status:** accepted
- **concern:** Imagery — two interpretive architectural artworks, cropped per role. **status:**
  accepted

---

## Photograph Inventory

Source: `source:owner-art` (opaque). No photographs of the couple. Each derivative is cropped for
its role and encoded as WebP.

| source     | quality            | orientation | role        | processing                      | derivative              |
| ---------- | ------------------ | ----------- | ----------- | ------------------------------- | ----------------------- |
| parish art | `production-ready` | portrait    | interlude 1 | full-bleed, focal 50% 34%       | `interlude-parish.webp` |
| garden art | `production-ready` | portrait    | interlude 2 | full-bleed, focal 50% 55%       | `interlude-garden.webp` |
| garden art | `production-ready` | portrait    | thank-you   | closer crop on the lights       | `thank-you-garden.webp` |
| stationery | `production-ready` | landscape   | OG card     | typeset 1200×630; hero fallback | `og-share.webp`         |

### Uniqueness table (required before READY_*)

| role        | source     | derivative              | intentional multi-role?                  |
| ----------- | ---------- | ----------------------- | ---------------------------------------- |
| interlude 1 | parish art | `interlude-parish.webp` | no                                       |
| interlude 2 | garden art | `interlude-garden.webp` | no                                       |
| thank-you   | garden art | `thank-you-garden.webp` | no                                       |
| OG share    | stationery | `og-share.webp`         | yes — hero fallback, never shown (cover) |

---

## Implementation Constraints

- Lane A: client folder `src/invitations/clients/nancy-y-jacobo/` (definition `invitation.ts`,
  token-only `profile.scss`, slug-scoped `composition.scss`, `assets/`).
- Section rules live in `src/styles/tools/_pearl-stationery-{cover,sections,register}.scss` and read
  only `--pearl-*` tokens; the composition includes them inside the slug scope.
- No new preset: the palette is declared in the slug profile over `jewelry-box-wedding`.
- Modern `revealVariant` only; the base storybook envelope is not used.

---

## Preparation Readiness History

| date       | readiness                 | helper basis                   | notes                                  |
| ---------- | ------------------------- | ------------------------------ | -------------------------------------- |
| 2026-12-11 | `READY_WITH_PLACEHOLDERS` | `evaluatePreparationReadiness` | Reception pin pending; design accepted |
