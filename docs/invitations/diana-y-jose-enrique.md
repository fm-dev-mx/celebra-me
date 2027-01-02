# Canonical Invitation Preparation State — `diana-y-jose-enrique`

> Schema owner: `docs/core/invitation-creation-contract.md` Executable evaluation:
> `src/lib/invitation-preparation/` (**prepReadiness SSOT**) Skill:
> `.agent/skills/invitaciones/modos/invitation-preparation.md`

---

## Identity

| Parameter              | Value                      |
| ---------------------- | -------------------------- |
| **Slug**               | `diana-y-jose-enrique`     |
| **Host Login Alias**   | `diana_hernandez`          |
| **Event Type**         | `boda`                     |
| **Preparation Status** | `READY_FOR_IMPLEMENTATION` |

**Preparation Readiness (prepReadiness):** `READY_FOR_IMPLEMENTATION`

Technical Local/Preview/Production readiness (**envReadiness**) is **out of scope** for this
document and remains owned by `pnpm invitation:release -- --status` / `invitation-readiness.ts`.

Canonical route (creation contract): `/boda/diana-y-jose-enrique` — slug must not include
`eventType`.

---

## Sources

| Source                  | Reference                           | Notes                                                 |
| ----------------------- | ----------------------------------- | ----------------------------------------------------- |
| WhatsApp / conversation | `source:wa-export` (opaque label)   | Event facts from the client, December 2026            |
| Rendered artwork        | `source:owner-art` (opaque)         | Silk ribbons, rings and veil made for this invitation |
| Owner decisions         | `source:owner-session` (2026-12-30) | Task T2171; concept, cover, opening and quote chosen  |

---

## Fact Register

| field                 | value                                                    | classification          | source        | notes                                              |
| --------------------- | -------------------------------------------------------- | ----------------------- | ------------- | -------------------------------------------------- |
| slug                  | diana-y-jose-enrique                                     | verified                | owner-session | Route `/boda/diana-y-jose-enrique`                 |
| hostLoginAlias        | diana_hernandez                                          | inferred                | wa-export     | Name the client uses in the chat; confirm          |
| celebrantName         | Diana                                                    | verified                | wa-export     | Bride and contracting client                       |
| secondaryName         | José Enrique                                             | verified                | wa-export     | Groom                                              |
| eventDate             | 2027-05-01                                               | verified                | wa-export     | Sent as 01/05/2027, a Saturday; confirm day first  |
| timeZone              | America/Mexico_City                                      | inferred                | wa-export     | Venue in Melchor Ocampo, Estado de México          |
| ceremonyTime          | 13:00                                                    | verified                | wa-export     | Mass                                               |
| receptionTime         | 14:30                                                    | verified                | wa-export     | Civil ceremony at 15:30 in the same hall           |
| primaryVenueName      | Parroquia de Santa María de la Visitación                | verified                | wa-export     | Ceremony                                           |
| primaryVenueAddress   | Miguel Hidalgo 1, Visitación, 54890 Melchor Ocampo, Méx. | verified                | wa-export     | Client address, normalized                         |
| primaryVenueMapsUrl   | https://maps.app.goo.gl/tRzsLMA89o8bUVEi8                | verified                | wa-export     | Client link                                        |
| distinctVenues        | true                                                     | verified                | wa-export     | Mass and reception at two addresses                |
| receptionVenueName    | Salón Santa María                                        | verified                | wa-export     | Reception and civil ceremony                       |
| receptionVenueAddress | Emiliano Zapata, manzana 001, Visitación, Melchor Ocampo | verified                | wa-export     | Client address, normalized                         |
| receptionVenueMapsUrl | https://maps.app.goo.gl/nydQifrr8FBhDepBA                | verified                | wa-export     | Client link                                        |
| brideParents          | Patricia Hernández y Fernando Maldonado                  | verified                | wa-export     |                                                    |
| groomParents          | Ana Álvarez y José Ornelas                               | verified                | wa-export     |                                                    |
| godparents            | Anillos and arras, two couples                           | ambiguous               | wa-export     | Whether the velación couple stays is not clear     |
| clientColors          | Navy and sky blue                                        | verified                | wa-export     |                                                    |
| dressCode             | Semiformal; no navy for men, no white for women          | verified                | wa-export     |                                                    |
| passRules             | Passes per guest with a table number                     | requires_owner_decision | wa-export     | The product has no table assignment yet            |
| sourceAssetPath       | source:owner-art                                         | verified                | owner-session | The client has no photographs; rendered pictures   |
| themePreset           | jewelry-box-wedding                                      | verified                | owner-session | Base only; the look is «Dos listones»              |
| sectionOrder          | quote, countdown, family, location, gifts, pass, rsvp    | verified                | owner-session | Then thankYou; each section is accepted on its own |
| rsvpConfirmationMode  | api                                                      | verified                | owner-session |                                                    |
| rsvpAccessMode        | personalized-only                                        | verified                | owner-session | Entry QR on                                        |
| rsvpDeadline          | 2027-04-01                                               | requires_owner_decision |               | Proposal; the client has not confirmed it          |
| musicUrl              | «Turning Page»                                           | requires_owner_decision | wa-export     | Song named by the client; audio file missing       |
| giftsMode             | lluvia de sobres                                         | verified                | wa-export     | At the hall; no gift registry                      |
| quoteText             | Colosenses 3:14, Dios Habla Hoy                          | requires_owner_decision | owner-session | Proposed; the client did not send a phrase         |

---

## Event Completeness

Contract maturity for boda: **`partial`**.

| requirement | fields                                                               | status              |
| ----------- | -------------------------------------------------------------------- | ------------------- |
| required    | names, date, venues, sectionOrder, sourceAssetPath                   | complete            |
| conditional | reception venue                                                      | complete            |
| recommended | family, godparents, dress code, gifts                                | velación to confirm |
| optional    | itinerary (the client declined it), music, client photographs (none) | music file pending  |

### Missing blockers

- None.

### Non-blocking gaps

- The velación couple, the RSVP deadline, children, the guest list and the phrase wait for the
  client.
- The song file and the table assignment wait for the owner.

Deterministic question: **Is the available information sufficient to prepare this invitation?**
Answer: `yes`

---

## Placeholders

None required.

---

## Owner Decisions

| id  | category              | issue            | evidence      | options                                    | recommendation             |
| --- | --------------------- | ---------------- | ------------- | ------------------------------------------ | -------------------------- |
| D1  | demo-design-decisions | Concept          | owner-session | Three concepts without photographs         | accepted: «Dos listones»   |
| D2  | demo-design-decisions | Cover, opening   | owner-session | Accept / iterate                           | accepted 2026-12-30        |
| D3  | demo-design-decisions | Quote section    | owner-session | Veil / page / light; the cord was rejected | accepted: veil, 2026-12-30 |
| D4  | ambiguous-data        | Velación couple  | wa-export     | Show / omit                                | omit until the client says |
| D5  | other-blocking        | Table assignment | wa-export     | Build before the release / tell the client | build as its own task      |

---

## Agent Recommendations

| topic    | recommendation                               | basis                      | status               |
| -------- | -------------------------------------------- | -------------------------- | -------------------- |
| phrase   | Colosenses 3:14, for the veil and the jacket | Text checked on 2026-12-30 | pending client's yes |
| deadline | 1 April 2027                                 | One month before the event | pending client's yes |

---

## Sections

| bucket                 | section keys                                                                         |
| ---------------------- | ------------------------------------------------------------------------------------ |
| requested              | countdown, family, location, gifts, personalizedAccess, rsvp                         |
| inferred / recommended | envelope, hero, quote, thankYou                                                      |
| omitted                | gallery and interlude (no photographs), itinerary (declined), music (until the file) |
| unresolved             | none                                                                                 |

---

## Design Direction

| decision                          | value                                                       | classification |
| --------------------------------- | ----------------------------------------------------------- | -------------- |
| Selected theme preset             | `jewelry-box-wedding`                                       | verified       |
| Recommended preset alternatives   | N/A (selected)                                              | N/A            |
| Selected variant / visual profile | `diana-y-jose-enrique`                                      | verified       |
| Client color requirements         | Navy and sky blue                                           | verified       |
| Recommended palette               | Cotton paper, navy, sky, gold only for the rings and accent | verified       |
| Unresolved visual decisions       | None that block implementation                              | verified       |

One ribbon per family: navy for hers, sky for his. They cross, hold the rings and stay in the cover;
the quote lays her veil over his navy jacket, and the names of both families are printed on cotton
place cards over navy linen. The farewell goes over petals at rest on pale blue. One light, from the
upper left, on every picture.

---

## Creative Direction & Acceptance

**Human creative outcome:** `PENDING`

| concern                                                  | decision / evidence                                      | status   |
| -------------------------------------------------------- | -------------------------------------------------------- | -------- |
| Typography roles (display, heading, body, metadata)      | Playfair Display for names and headings; Montserrat text | verified |
| Vertical rhythm and density                              | One idea per screen, eleven screens at most              | verified |
| Surface hierarchy (open flow vs cards/containers)        | Cotton paper, with one dark screen of wool for the verse | verified |
| Photographic treatment (role, crop, focal point, filter) | Rendered objects, a tall and a wide cut of each          | verified |
| Section-intersection intent and narrative cadence        | Straight cut from the paper cover to the dark wool       | pending  |
| Local exceptions to the selected preset                  | Palette, type, cover, opening and quote                  | verified |

### Creative acceptance record

| field                                       | value                                                 |
| ------------------------------------------- | ----------------------------------------------------- |
| Mechanical render/capture result            | pending                                               |
| Whole-invitation responsive inspection      | cover and opening at 390×844 and 1440×900, 2026-12-30 |
| Section boundaries and narrative continuity | pending                                               |
| Human creative outcome                      | `PENDING`                                             |
| Reviewer and date                           | cover and opening accepted by the owner on 2026-12-30 |
| Blocking reason or owner follow-up          | sections are shown and accepted one at a time         |

---

## Photograph Inventory

Source label: `source:owner-art` (opaque). No client photographs: every picture is rendered or
generated for this invitation.

| source filename | dims      | format | orientation | weight | quality          | role         | duplicate | processing | derivative                   |
| --------------- | --------- | ------ | ----------- | ------ | ---------------- | ------------ | --------- | ---------- | ---------------------------- |
| ribbons tall    | 1440×2880 | WebP   | portrait    |        | production-ready | hero mobile  | no        | rendered   | `opening-open.webp`          |
| ribbons wide    | 2560×1440 | WebP   | landscape   |        | production-ready | hero desktop | no        | rendered   | `opening-wide-open.webp`     |
| veil tall       | 1344×2688 | WebP   | portrait    |        | production-ready | quote mobile | no        | generated  | `quote-veil.webp`            |
| veil wide       | 2560×1440 | WebP   | landscape   |        | production-ready | quote wide   | no        | generated  | `quote-veil-wide.webp`       |
| pen tall        | 1008×1758 | WebP   | portrait    |        | production-ready | reply tall   | no        | generated  | `rsvp-pen.webp`              |
| pen wide        | 1792×1008 | WebP   | landscape   |        | production-ready | reply wide   | no        | generated  | `rsvp-pen-wide.webp`         |
| ticket tall     | 1008×1888 | WebP   | portrait    |        | production-ready | pass tall    | no        | generated  | `pass-ticket.webp`           |
| ticket wide     | 1792×1008 | WebP   | landscape   |        | production-ready | pass wide    | no        | generated  | `pass-ticket-wide.webp`      |
| petals tall     | 1008×1888 | WebP   | portrait    |        | production-ready | thanks tall  | no        | generated  | `thank-you-petals.webp`      |
| petals wide     | 1792×1008 | WebP   | landscape   |        | production-ready | thanks wide  | no        | generated  | `thank-you-petals-wide.webp` |

### Uniqueness table (required before READY\_\*)

| role         | source       | derivative                   | intentional multi-role?        |
| ------------ | ------------ | ---------------------------- | ------------------------------ |
| hero mobile  | ribbons tall | `opening-open.webp`          | yes: last frame of the opening |
| hero desktop | ribbons wide | `opening-wide-open.webp`     | yes: last frame of the opening |
| quote mobile | veil tall    | `quote-veil.webp`            | no                             |
| quote wide   | veil wide    | `quote-veil-wide.webp`       | no                             |
| reply tall   | pen tall     | `rsvp-pen.webp`              | no                             |
| reply wide   | pen wide     | `rsvp-pen-wide.webp`         | no                             |
| pass tall    | ticket tall  | `pass-ticket.webp`           | no                             |
| pass wide    | ticket wide  | `pass-ticket-wide.webp`      | no                             |
| thanks tall  | petals tall  | `thank-you-petals.webp`      | no                             |
| thanks wide  | petals wide  | `thank-you-petals-wide.webp` | no                             |

---

## Implementation Constraints

- The published wedding the client gave as a reference keeps its look; nothing here changes it.
- Music omit / include: omit until the owner provides the file.
- Other: the pictures never carry words, and no text in the CSS.

---

## Preparation Readiness History

| date       | readiness                  | helper basis                   | notes                                        |
| ---------- | -------------------------- | ------------------------------ | -------------------------------------------- |
| 2026-12-30 | `READY_FOR_IMPLEMENTATION` | `evaluatePreparationReadiness` | Cover, opening and quote chosen by the owner |
