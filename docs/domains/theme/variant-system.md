# Canonical Invitation Variant System

**Status:** Active architecture contract

**Related:** [`variant-compatibility.md`](variant-compatibility.md),
[`section-intersections.md`](section-intersections.md), and
[`../content/section-contracts.md`](../content/section-contracts.md)

The canonical dependency direction is:

`Invitation source → canonical schema → adapter → render plan → section DOM + isolated CSS`

The executable single source of truth is `src/lib/invitation/section-variants.ts`. Each registry
entry records section, variant, default flag, prerequisites, and CSS owner; together they form the
closed vocabulary.

## Boundary and authority

Every repository-managed definition, demo, fixture, editor writer, and publication mapper must
declare `sectionOrder`, `composition`, and each section-owned `variant` that it writes. The
canonical schema validates the complete content object before adaptation. Unknown variants, legacy
aliases, missing required data, and incompatible discriminated inputs fail with explicit errors.

Canonical selection must never read `theme.preset`, invitation slug, client or person name,
`visualProfileId`, `_assetSlug`, event-specific identifiers, another invitation's configuration, or
hidden global state. A theme preset supplies visual tokens and bundle selection; it never invents a
section variant.

The runtime path is intentionally linear:

1. `eventContentSchema` parses the canonical object.
2. `adaptEvent` exposes typed section view-models without normalization or compatibility merging.
3. `buildInvitationRenderPlan` follows the explicit `sectionOrder` and `composition`.
4. `buildInvitationSectionRenderDescriptors` passes the section-owned variant to the renderer.
5. Section roots emit `data-variant={variant}` and isolated CSS is resolved from the canonical
   registry.

There is no runtime variant normalizer, legacy alias registry, identity-specific variant branch, or
silent compatibility fallback in this path. Older persisted content is inspected only by read-only
audit tooling (`pnpm invitation:published-audit`).

## Canonical inventory

- **Hero:** `standard`, `editorial-cover`, `split-cover`, `framed-portrait`, `bleed-portrait`,
  `cased-portrait`, `disco-stage`, `ceremonial-portrait`, `night-arch` (the photograph inside an
  arched window on a night sky, names below; wide screens put the arch on the right), `veiled-arch`
  (requires `hero.backgroundImage`), `passe-partout-portrait`, `still-life` (an object on paper in
  place of a portrait; requires `hero.backgroundImage`).
- **Family:** `standard`, `split-groups`, `asymmetric-groups`, `ceremonial-family`, `framed-groups`,
  `place-cards`; the three group layouts require at least two explicit `groups`, and `place-cards`
  exactly four.
- **Location:** `standard`, `split-map`, `stacked-venue-plates`, `night-route` (the venue plates as
  numbered stops on one rail under a night sky; editorial invitations draw the rail with scroll),
  `star-route` (editorial rows that alternate a large photo with the time and venue data around one
  line with a star per venue; the intro lede moves to a footnote), `program-sheet`, `pinned-program`
  (one visible venue or more), `arched-scenes`, `photo-moments` (three stops printed beside the
  objects of one photograph; exactly three visible venues); prerequisites are enforced by the owning
  schema. `stacked-venue-plates`, `arched-scenes` and `night-route` need at least two visible venues
  and accept `venueCard: 'compact'`; `star-route` also needs two visible venues.
- **Gallery:** `uniform-grid`, `editorial-mosaic`, `magazine-spread`, `feature-mosaic`,
  `feature-stack`, `paired-feature-band`, `index-choreography`, `single-keepsake`,
  `narrative-stack`, `mirrored-mosaic`, `paired-portraits`, `album-assemble`, `photo-booth`,
  `rising-stack` (three items or more), `pinned-track` (a scroll scene: the photos travel sideways
  under a counter while the stage is pinned; the scene is one screen plus `--gallery-track-pace`
  (0.2) screens per photo; at rest, a two-column grid). `single-keepsake` requires exactly one item;
  `album-assemble` three to eight; `photo-booth` exactly eight; feature layouts and `pinned-track`
  enforce their item requirements.
- **Itinerary:** `standard`, `timeline-paper`, `editorial-ledger`, `editorial-program`,
  `stacked-cards` (one sticky card per moment that recedes as the next arrives, using scroll-driven
  CSS where supported, otherwise a plain list; requires `itinerary.items`).
- **Gifts:** `standard`, `editorial-catalog`, `gift-tag` (the whole registry fits one screen: a
  flush-left heading, beside the cards on wide screens; the store card as a tag with a bow and a
  number pill; the cash gift as a strip; tokens `--gifts-tag-*`), `framed-card`, `sealed-envelope`,
  `still-life` (the words on one photograph; only cash gifts with a text).
- **RSVP:** `standard`, `editorial-press-pass`, `formal-register`, `reply-card`, `framed-register`,
  `engraved-register`, `still-life` (the form on one photograph).
- **Personalized Access:** `standard`, `ornamented`, `editorial-pass`, `formal-pass`, `reply-card`,
  `framed-pass`, `still-life` (the words on a photographed ticket), `keepsake-pass` (one of eight
  printed keepsake styles, picked by `presentationOptions.passStyle`).
- **Thank You:** `standard`, `editorial-back-cover`, `portrait-letter`, `full-bleed-photo`,
  `portrait-keepsake`, `last-song`, `ceremonial-closing`, `veiled-photo`, `inked-letter`,
  `still-life` (the words on one photograph); `full-bleed-photo` and `veiled-photo` require
  `thankYou.image`.
- **Countdown:** `standard`, `editorial-folio`, `magazine-folio`, `clock-face`, `written-days`,
  `mirror-ball`, `framed-scene`, `foil-calendar`, `ringed-day`.
- **Quote:** `standard`, `neon-sign`, `veiled-photo`, `still-life`.
- **Memories:** `card`; requires `memories.publicSlug`. It has no default variant, because the
  section exists only for invitations with a memory space.

### Gallery capabilities

`gallery.variant` is the only Gallery layout authority. `gallery.variantOptions.mobileBrowse`
(`stack` or `rail`), item order, focal points, captions, and item `layoutRole` (`feature`, `wide`,
or `standard`, from `src/lib/invitation/gallery-presentation.ts`) are orthogonal typed capabilities.
`layoutRole` refines placement inside a compatible layout; the presentation validator rejects
incompatible combinations (for example, `paired-feature-band` requires a `feature` item). Mobile
`rail` is a browse mode and does not change the layout identifier. `Gallery.astro` and
`PhotoGallery.astro` always emit the variant through `data-variant`.

The preset-named partials under `src/styles/themes/sections/gallery/` (for example
`_jewelry-box-wedding.scss`, `_celestial-blue.scss`) are visual compatibility paths, not layouts. Do
not promote or delete one without a current consumer inventory and parity proof.

Header, Quote, MusicPlayer, and Footer emit `standard` where applicable. Interlude emits a fixed
`standard` DOM marker and accepts no variant input. Envelope/reveal is a theme design selector and
remains independent from section variants.

## Data and configuration

Structural choices live on the owning section object as `variant`. `sectionStyles`,
`structuralVariant`, `visualVariant`, theme-named section values, `gallery.variant=single`, and
`itinerary.presentation.behavior` are not canonical input and are rejected by the canonical schema.
Presentation capabilities such as location flourishes and gallery browsing remain explicit typed
fields on their owning section.

The optional `Gallery` named slot `last-item` replaces, rather than duplicates, the final source
photograph outside the variant mosaic. The caller must render that image and its caption/alt and
provide a separate native `button[data-gallery-item]` for enlargement. `Gallery` owns the single
collection root; `PhotoGallery` owns the existing lightbox opener. Commercial links remain sibling
controls and never open the lightbox. Without the slot, all items follow the normal variant layout.
Public-page composition owns demo opt-in; canonical variants never select commercial content.

Cross-section composition is selected only by typed `composition.intersections`. Missing
intersection entries use the neutral composition contract; omitted `composition` itself is not
accepted by the canonical schema.

## SCSS ownership and isolation

Semantic variant entrypoints live at `src/styles/themes/sections/<section>/_<semantic-variant>.scss`
when the registry assigns a section stylesheet. The registry assigns `section-base:<section>` to
defaults and an exact canonical stylesheet path to every non-default variant. Presets provide
atmosphere tokens only; they never own semantic section geometry. The section CSS resolver derives
its maps from the canonical registry and never from invitation identity.

Theme presets may supply palette, typography, crop, decoration, motion timing, and documented custom
properties under `.theme-preset--*`. Invitation profiles may add local visual treatment, but neither
profiles nor presets may make a canonical variant meaningful only for one invitation.

## Promotion and validation gates

Before adding or promoting a variant:

1. Add its closed schema/type contract and registry entry.
2. Encode incompatible-input and prerequisite failures.
3. Verify adapter, render-plan, descriptor, DOM marker, and CSS ownership together.
4. Provide a compatible non-origin fixture and a fail-closed incompatible case.
5. Scan reusable code and CSS for client, slug, profile, historical-theme, and invitation-asset
   dependencies.
6. Run focused schema, portability, CSS, governance, and corpus checks.

The `portrait-letter` variant reuses editorial markup with an arched 2:3 portrait and display-font
letter. It requires an image and owns its geometry independently of the preset. Existing published
enchanted-rose styling shares the same SCSS mixin until its consumers explicitly migrate.

The `thankYou` variant `portrait-keepsake` owns the narrow rectangular portrait, serif letter,
responsive grid and signature geometry. It reuses the editorial DOM without selecting by theme or
invitation identity. It requires an explicit image. Managed definitions need canonical publication
before public database-backed routes use this variant.

### Hero venue selection

`hero.presentation.venueIndex` optionally selects a zero-based entry from `location.venues` for the
hero time and venue name, without reordering location cards. Without it, the first visible entry
with the requested value remains the default. Hidden, missing, or protected selected entries must
not expose location details. The same presentation schema is used by published content, drafts, and
the editor so a save cannot discard the selection.

The `framed-portrait` hero displays the complete background image in a paper frame with a separate
name and details. It stacks photograph before copy on mobile and uses two columns on desktop. The
`narrative-stack` gallery preserves image proportions and displays each caption permanently,
alternating desktop columns while retaining image-before-caption reading order. It requires at least
one item, non-empty captions, and no forced item aspect ratios. Both layouts are independent of
invitation profiles.

## Ceremonial stationery variants

- hero.ceremonial-portrait: centered calligraphic lockup, complete rectangular portrait, optional
  typed ornament and accentOrnament assets. The standalone renderer also supports no photograph.
- family.ceremonial-family: centered family groups on continuous paper with restrained filigree.
- countdown.clock-face: decorative dial without clock hands; real countdown values remain text.
- gallery.paired-portraits: exactly two complete photographs, paired on desktop.
- thankYou.ceremonial-closing: compact closing copy and optional decorative image.
- envelope.revealVariant satin-filigree: triangular satin envelope, existing sealImage and optional
  backdropImage; preserves the shared reveal lifecycle.
- envelope.revealVariant silver-thread: no envelope and no letter. A monogram drawn in one stroke
  waits on a plain ground with the guest name and one instruction; on open the same stroke runs on
  to the cover and the ground clears under it. When `--silver-thread-traces-arch: true` the stroke
  traces the hero arch on its way. When `--silver-thread-reaches-names: true` it turns
  `--silver-thread-accent`, runs down the side and lands as the underline of the names, which the
  invitation paints with the `$underline` of `quiet.name-layout` (first consumer: the Añil demo).
  Reduced motion keeps a static monogram and a plain fade. Profiles tune it only through
  `--silver-thread-*` tokens; `adriana-e-israel` is its first consumer.
- envelope.revealVariant filmed-letter: a pre-rendered film of a photographic envelope
  (`envelope.openingVideo`, with a `wide` cut) under live words. The envelope carries the sender,
  the occasion and the guest; the film opens it and brings the letter to the camera, the words are
  written on the sheet by the film's own clock, and on a framed-portrait cover the sheet then
  becomes the title card while the portrait slides out from behind it. The envelope and the finished
  letter must be centred in the film, with their width as a fixed share of the frame
  (`--filmed-letter-*-share`). A film that is refused, late or stalled shows the `lastFrame` letter;
  reduced motion opens on it (`reducedMotionLetter`). Profiles tune it only through
  `--filmed-letter-*` tokens and `--env-letter-hold`; the Rosa encantada demo is its first consumer.
  Each demo with its own film sets the inks of its paper in its profile.
- envelope.revealVariant mirror-ball: a pre-rendered film of a mirror ball (`envelope.openingVideo`,
  with a `wide` cut) that turns, spills its light over the room and clears onto the cover, under
  live words. It shares the player of `filmed-letter` (`src/lib/invitation/gate-film.ts`), but it
  has no letter to rest on: a film that is refused, late or stalled clears onto the cover, and
  reduced motion goes straight to it. Profiles tune it only through `--mirror-ball-*` tokens; the
  demos are its first consumers.
- envelope.revealVariant chapel-door: a pre-rendered film of a closed door in a sunlit wall
  (`envelope.openingVideo`, with a `wide` cut) that opens and is walked through onto the cover. It
  shares the player of `mirror-ball`. The last 0.7 s of each cut must be the cover photograph as the
  page frames it, held still, so the gate clears without a jump; the tall cut is 9:16 and the wide
  one 16:10. The name goes on the bare wall and the action on the wood, so new films keep the door
  where `_chapel-door.scss` expects it. Reduced motion goes straight to the cover. Profiles tune it
  only through `--chapel-door-*` tokens; the Angelical demo is its first consumer.
- envelope.revealVariant jewel-case: no envelope and no letter. A closed case seen from above
  carries the names, the date and the guest on its lid; on open the lid turns back, the view travels
  into the stone of the crown and its light clears onto the cover (3.2 s). Reduced motion clears the
  lid without turning and rests on the open case (1.8 s). The three pictures come from
  `envelope.jewelCase`; new artwork must keep the case geometry noted in `_jewel-case.scss`.
  Profiles tune it only through `--jewel-case-*` tokens; the Joyero demo is its first consumer, and
  every demo that offers the case ships the three pictures in its own colour.
- envelope.revealVariant seaside-lineart: a shoreline letter. Flat sky field with a fine grain, a
  clean envelope front (name, recipient, pearl wax `shell` seal), one instruction, a wave liner
  shown while the flap opens, and a deckle-edged card with a single shell over a hand-drawn
  shoreline. Keeps the shared card-rise lifecycle. Profiles tune it only through optional
  `--seaside-*` tokens. Proven on a non-origin demo that has since been retired; `mia-pintor` is its
  current consumer.
- composition.ornaments seaside-lineart: one hand-drawn shoreline (a ribbon of variable weight) at
  four thresholds — quote opening, family close, location close and the closing signature, where a
  shell rests on it. Generic dividers and flourishes are hidden rather than replaced by icons. CSS
  pseudo-elements only; static and never announced. Tuned through `--ornament-*`.
- envelope.revealVariant storybook-lanterns: a letter from the tower. Lilac paper with a fine grain,
  a gold hairline along the flap, a sparkle liner shown while the flap opens, a gold wax `sunburst`
  seal with `sealInitials` pressed in, and a deckle-edged cream card with three rising paper
  lanterns over a plait. Original line art, no characters. Profiles tune it only through optional
  `--storybook-*` tokens. Proven on the America invitation (`/xv/america`); the e2e harness renders
  it through `/test/variant?full=1&eventType=xv&slug=america`, without a synthetic portability
  fixture.
- envelope.revealVariant storybook-butterflies: the `storybook-lanterns` letter with butterflies in
  place of the lanterns: they fold their wings on the depth sky and rise over the cover in the
  send-off (`--storybook-send-off: butterflies`). It loads the same reveal stylesheet and draws no
  card art; the seal press comes from the profile (`--storybook-seal-art`). Proven on the Andrea
  invitation (`/xv/andrea`).
- envelope.revealVariant night-envelope: a letter under a December night. Navy paper with a fine
  grain and champagne fold hairlines, a star liner shown while the flap turns, a glowing seal with
  the couple's monogram that is pressed but never broken, and an ivory card whose arched window
  holds the cover photograph; when the hero is `night-arch`, that window flies onto the cover arch
  before the page opens. Profiles tune it only through optional `--night-envelope-*` tokens. Proven
  on the Olivia y Antonio invitation (`/boda/olivia-y-antonio`).
- envelope.revealVariant veil: no envelope. A sea veil in the wind covers the real cover; a tap
  sends it off in 3 s while the hero words are written, and the page opens on that same cover. The
  cloth motion is baked by `scripts/veil/bake-veil-cloth.mjs` (phone, landscape and wide), so the
  phone only draws it. `envelope.veil` places it on each cover photo. Under reduced motion or
  without WebGL it fades in 0.6 s. Profiles tune it only through optional `--veil-*` tokens. Proven
  on the Brisa XV demo (`/brisa`).
- envelope.revealVariant disco-night: the night-envelope letter under a disco ceiling. It loads the
  night-envelope sheet and adds a faceted mirror-ball seal, sequin sparks and a lit frame on the
  card window; the colors still come from `--night-envelope-*`, and `--disco-night-*` (deep,
  deep-rgb) tints the sparks and the frame glow. Proven on the Valeria Hernández invitation
  (`/xv/valeria-hernandez`).
- envelope.revealVariant celestial-letter: a letter drawn out of a night envelope. The flap turns on
  its hinge and shows a star-chart liner, the pocket sinks while a pearl letter with a crescent
  emblem and a double silver rule slides out of it, then the letter comes forward and settles where
  the envelope was. Curved flap and pocket edges, no circles. Profiles tune it only through optional
  `--celestial-letter-*` tokens. Drawn for the Celestial XV demo, which opens today with its own
  `filmed-letter`; no demo uses this one.
- composition.ornaments storybook-lanterns: the tale told with light — a single gold-leaf thread at
  the quote opening, family close and location close and under the closing signature; lantern-light
  fields in three depths behind the countdown and the closing that kindle as they scroll in and
  drift only without `prefers-reduced-motion`; generic dividers and venue drawings hidden. Ink
  follows `--color-ornament-gold`; tuned through `--ornament-*` (`--ornament-lights-*`,
  `--ornament-thread-*`).
- composition.ornaments satin-ribbons: a keepsake dressing for the `storybook-lilac` palette that
  restyles whole sections instead of adding motifs — a cover painted in with brush strokes between
  floral corners, the quote inside a drawn ribbon, family names joined in a script hand, the gifts
  chapter wrapped like a present, the reply card as a ticket, and a thank-you medallion with a pen
  flourish over a signed footer. The page supplies the art (`--ornament-art-<name>`, as `url()`) and
  the words (`--ornament-monogram`, `--ornament-family-joiner`, `--ornament-signature`) from its
  profile; an ornament without its art or word is absent. Proven on `yireh-ana`.
- countdown.presentationOptions.dayUnit nights: the day segment reads "noches" (same value) for
  evening celebrations, e.g. "Faltan 43 noches".
- interludes dusk (profile token): `--interlude-dusk-<n>: interlude-dusk` darkens the nth interlude
  toward `--interlude-dusk-ink-rgb` while the reader scrolls through it; off by default and under
  reduced motion.
- rsvp formal-register opening (profile token): `--formal-register-open: formal-register-open`
  unfolds the register's header and card from the top edge as the chapter scrolls in; off by default
  and under reduced motion.
- rsvp formal-register panel (profile tokens):
  `--formal-register-surface-{bg,border,radius,padding,shadow}` frame the register as a panel;
  defaults keep the open chapter. `--pa-ticket-width` sizes the admission ticket, and
  `--pa-welcome-{align,wrap}` set the welcome line's alignment and wrapping; `--pa-welcome-size`
  sets the formal-pass welcome line (default 1.375rem).
- location card actions (profile tokens): `--location-calendar-order` moves the calendar disclosure
  after the directions button; `--location-copy-label-display: inline` shows «Copiar» next to the
  copy icon (with `--location-copy-button-gap`); night-route `--location-route-stack-gap` holds the
  first stacked stop whole before the second slides over it. All off by default.
- footer (profile tokens): `--footer-closing-{font,size,style}` restyle the closing line;
  `--footer-logo-claro: none; --footer-logo-oscuro: block` swaps the brand credit to the ivory
  `firma-invitacion` artwork on dark footers, and `--footer-contact-icon-filter` recolors the
  contact icon.
- interludes[].presentation framed: the whole photograph on paper inside a hairline double frame, so
  edge marks (watermarks, handwritten dates) are never cropped. Tuned through
  `--interlude-framed-*`.
- location.presentationOptions.indicationsLayout band: indications as a titled band without per-item
  cards; the first is featured and the rest follow a separator. `--location-band-*`.
- location.presentationOptions.indicationsLayout enclosure: the details card of a suite — one small
  card with an inner hairline, short notes without icons or numbering, and a single color swatch for
  a `reserved` note. `--location-enclosure-*`.
- location.presentationOptions.indicationsLayout still-life: one photograph fills the dress code and
  the notes are printed on the ground it leaves free (the lower part of the tall picture, the right
  side of the wide one); `indicationsHeading` and icons are not shown. `--dress-code-still-*`
  (image, image-wide, ground, ink).
- location.pinned-program: the program-sheet entries on an editorial page with a gold rail and, from
  tablets up, two columns whose cards pin while the page scrolls. It loads one sheet that carries
  the program-sheet rules, so `presentationOptions.scene` keeps working. Requires one visible venue.
  `--pinned-program-*` (stage-top, serif, rail, olive, olive-deep, gold, beige, ivory, paper and
  their `-rgb` triplets).
- hero.veiled-arch: a full-bleed cover with a veiled foot and a hairline frame, built on the
  night-arch markup (the reveal arch hand-off and the cover preload treat it as night-arch).
  Requires `hero.backgroundImage`. `--hero-arch-*` plus
  `--veiled-arch-{date-line,city-line,ampersand}`.
- family.framed-groups: one screen of stationery with an asymmetric column inside one fine frame,
  the second group answering on the right and a sprig beside the heading; carries the
  asymmetric-groups rules. Requires two groups. `--framed-groups-*` (light, wash-rgb, accent, ink,
  rule-rgb, sprig, stage-top).
- family.place-cards: a photograph of blank cards fills the screen and each pair of names is printed
  on its own card, with the title on a fifth card (tall picture) or on the plain cloth beside them
  (wide one). The text is placed from the picture, so a crop never takes a name off its card. Only
  `sectionTitle` is used from `labels`. `--place-cards-*` (image, image-wide, x, title-y, y-1 to
  y-4, x-1-wide, x-2-wide, y-1-wide, y-2-wide, cloth-wide, ground, ink, on-cloth).
- location.photo-moments: one photograph runs through the section and each venue (hour, event,
  place, address and «Cómo llegar») is printed beside its object; the text is placed from the
  picture, so a crop never separates them. `introHeading` and `introLede` open it. A venue at the
  same place as the one before prints its `label` instead of the address. `--photo-moments-*`
  (image, image-wide, x, y-1 to y-3, x-1-wide to x-3-wide, y-wide, ground, ink).
- gallery.rising-stack: the feature-stack grid framed as one screen, the prints rising in a pinned
  scroll scene. Requires three items. `--rising-stack-*` (paper, gold, gold-ink, gold-rgb, title,
  stage-top).
- gifts.framed-card: one page without cards; options as rows between hairlines with a fine emblem
  and an outlined store button, closed by a thin frame. `--framed-card-*`.
- rsvp.framed-register: the formal-register underline form as a one-screen centered composition.
  `--framed-register-*`.
- hero.passe-partout-portrait: framed-portrait markup with a gold hairline mount set in from the
  edge, tracked small-caps occasion and cue, a script name, and a title-card entrance after the
  reveal. Materials from `--vellum-*` tokens.
- location.arched-scenes: the stacked-venue-plates markup played as three scenes: an arched window
  per venue with its line drawing, the hour set large and one map button, the guest notes as the
  third scene. Needs two visible venues. `--vellum-*` and `--vellum-scene-*` tokens.
- rsvp.engraved-register: the formal-register form on an espresso band with an engraved ghost
  numeral. `--vellum-foil-*` and the `--formal-register-*` tokens.
- gifts.sealed-envelope: the single suggestion as a sealed envelope (flap hairlines and a ringed
  medallion) on the espresso band. `--vellum-*` tokens.
- thankYou.inked-letter: the portrait-letter layout with an inked signature, a champagne field and
  an offset foil outline behind the arch. `--vellum-*` tokens.
- countdown.foil-calendar: one lifted stationery card; the days in large numerals over hours,
  minutes and seconds divided by foil hairlines. `--vellum-*` tokens.
- envelope.revealVariant ivory-medallion: laid cotton envelope with a gold wax medallion, a
  foil-lined throat and flap, and a framed letter drawn from the pocket; built on the shared light
  reveal sheet. Tokens on the envelope wrapper (`--vellum-*`, `--reveal-card-*`).
- footer `composition.footerVariant: 'foil-colophon'`: the closing's ivory runs into the footer; a
  fading foil hairline, a script farewell and the platform lines in one centred column. Loaded from
  `footer/_foil-colophon.scss`.
- personalizedAccess.framed-pass: the formal-pass ticket inside a framed page with a corner sprig.
  `--framed-pass-*` (art-corner, gold-ink, gold-rgb, olive, olive-deep, paper, stage-top).
- thankYou.veiled-photo: full-bleed-photo markup under a deep veil on one screen. Requires
  `thankYou.image`. `--veiled-photo-*` and the opt-in `--thank-you-bleed-*` tokens.
- countdown.framed-scene: one dark screen in a double hairline frame; script title under a foil
  sprig, the days large over hours, minutes and seconds, and the date between rules, as a pinned
  scene. `--framed-scene-*` (accent, ink, light, light-rgb, rule, rule-rgb, sprig, sprig-display,
  stage-top).
- quote.veiled-photo: the photograph to the edges under a veil that deepens toward the text, the
  closing line in script over a hairline; scroll-linked.
  `--veiled-photo-{image,veil-rgb,veil-deep-rgb,rule,stage-top}`.
- quote.still-life: one screen filled by a picture of objects, with the text on the plain area it
  leaves free; a still, with a 1:2 and a 16:9 picture. The text is placed from the picture, so a
  crop never puts it over an object. `--quote-still-*` (image, left, top, measure, focus-x,
  focus-y), each with a `-wide` twin.
- countdown.ringed-day: a ring on blank paper fills the screen, with the event day and month printed
  inside it and the live count on the free paper. The day is placed from the picture, so a crop
  never takes it out of the ring. `presentationOptions.calendar` adds only its save-the-date button.
  `--ringed-day-*` (image, x, y, size, focus-x, focus-y, each with a `-wide` twin; ground, ink,
  on-ink).
- gifts.still-life: a photograph of an envelope fills the section and the title, `subtitle`, the
  text of each cash gift and `note` are printed on the ground it leaves free (the upper part of the
  tall picture, the right side of the wide one); item titles and icons are not shown.
  `--gifts-still-*` (image, image-wide, ground, ink).
- personalizedAccess.still-life: a photograph of a blank ticket fills the section; `title`, the
  guest, `subtitle` and the date are printed on its body, and the seats, the children line and the
  door code button on its tear-off stub; `noteText`, `footerText` and `ticket` are not shown.
  `--pa-still-*` (image, image-wide, ground, ink, on-ink, focus).
- rsvp.still-life: one photograph fills the section and the form, the sent answer and the locked
  notice are written on the ground it leaves free (the lower two thirds of the tall picture, the
  right side of the wide one). The section grows with its content. System eyebrows and the drawings
  of the sent answer are not shown; an empty `confirmationMessage` leaves only the answer subtitle.
  `--rsvp-still-*` (image, image-wide, ground, ink, on-ink, fill, error, focus).
- thankYou.still-life: one photograph fills the last screen and the message, the names and the date
  are printed on the ground it leaves free (the upper part of the tall picture, the right side of
  the wide one); `image` and `ornament` are not shown. `--thank-you-still-*` (image, image-wide,
  ground, ink).
- hero.still-life: a picture of an object on paper fills the screen and the names go on the paper it
  leaves free. `--still-life-*` (paper, ink, accent, name-font, text-font, rest, rest-wide).
- envelope.revealVariant tied-ribbons: a film in which two silk ribbons cross and hold a pair of
  rings; the names are written over its last seconds and its last frame is the `still-life` cover,
  whose geometry it shares (`src/styles/tools/_still-life.scss`). A film that is refused, late or
  stalled goes to that frame as a still; reduced motion loads no film. `--tied-ribbons-*`.
- envelope.revealVariant pocket-fold: a paper envelope whose flap folds back, then an iris opens on
  the cover; built on the night-envelope sheet (the arch window flies onto a `night-arch` or
  `veiled-arch` cover). `--pocket-fold-*` (field, field-deep, ink, star, spark, paper, liner,
  card-bg, card-ink, card-label-ink, guest-size, card-rest-y, window-width).
- footer `composition.footerVariant: 'framed-closing'`: the closing in olive under the thank-you,
  leading with the reply. Not a section variant: the footer is not in the registry, so the CSS
  resolver loads `footer/_framed-closing.scss` from `composition.footerVariant` (default
  `standard`). `--framed-closing-reply-{eyebrow,question,note,answered}` strings and palette tokens.
- location.program-sheet: venues as printed-program entries (line drawing for ceremony/reception,
  label, time in words, venue, address, text links of 44 px for map, calendar and copy). No cards
  and no section nav button; two columns with a vertical hairline on wide screens.
  `--location-program-*`. Optional `presentationOptions.scene: 'lantern-route'` (night, lantern) or
  `'butterfly-route'` (day, butterfly) or `'mirror-ball-route'` (dance-floor night, mirror ball and
  spotlight, two-screen pin), two or more visible venues, sets the program in a pinned route scene;
  see [Motion](motion.md#scroll-scenes). `--location-route-*`.
- hero.bleed-portrait: framed-portrait markup with the photograph to the edges (full width at its
  own proportion on phones, full-height left half on wide screens), written when/where facts and a
  silver scroll line. `--hero-bleed-*`.
- hero.cased-portrait: framed-portrait markup presented as a jewelry case (lined tray, gold rim,
  paper card). Geometry lives in `hero/_cased-portrait.scss`; a preset supplies only materials
  through `--case-*` tokens (lining, pool, gold, glow, sheen, ink, card background and mask), and
  every token has a neutral fallback so any preset renders it.
- hero.disco-stage: framed-portrait markup on a disco stage — the arched portrait under a faceted
  mirror ball on its thread, light beams and sequin stars on a night ground. Geometry and motion
  live in `hero/_disco-stage.scss`; a profile supplies only `--disco-stage-*` tokens (glow-rgb,
  silver-rgb, ground, ball-centre, ball-width), each with a neutral night fallback. Requires
  `hero.backgroundImage`.
- countdown.mirror-ball: a faceted mirror ball drops on its cable as the section enters, turns and
  throws beams over the night; the numbers glow large, without boxes, over a lit dance floor in
  perspective. `--mirror-ball-*` (glow-rgb, silver-rgb, ink, seam: the ground the section above ends
  on, so the top edge fades instead of cutting).
- thankYou.last-song: portrait-keepsake markup as the last song — the closing portrait is the label
  of a vinyl record with a tonearm, on a night ground. Where scroll timelines are supported the
  section is a pinned scene (260svh runway, 100svh sticky stage): the record rolls in, the needle
  drops, mirror-ball spots and two beams come on, the copy rises and the closing name lights up as
  neon; elsewhere a timed entrance plays, and reduced motion shows the still layout. Requires
  `thankYou.image`. `--last-song-*` (dusk-rgb, glow-rgb, ground, ink, ink-rgb, credit, credit-size,
  record-size, message-size, name-size).
- quote.neon-sign: the quote as a neon sign on a dark wall — the lines in small caps, the last line
  as a large script neon tube, a glowing frame with a crown star hung on two clipped cables, two
  stage beams entering from past the section edges, twinkling sparkles, and the closing line as a
  silver label between stars. Each line flickers on, then the tube breathes, the beams sweep and the
  sparkles twinkle; static under reduced motion. `--neon-sign-*` (glow-rgb, silver-rgb, wall, seam,
  ink, tube); `seam` is the ground the wall fades from at its top edge.
- countdown.written-days: one composed fact — small-caps lead, a light display day count with an
  italic "días", and the date in lowercase with old-style numerals; no tiles, the timer updates once
  a minute. `--countdown-written-*`.
- gallery.mirrored-mosaic: contact sheet in blocks of three (principal photograph over two thirds
  plus two stacked), every second block mirrored; square corners, hairline gaps, per-item focal
  points, captions only in the lightbox. Requires three items. `--gallery-mosaic-*`.
- gallery.album-assemble: an album page in a pinned scroll scene (editorial motion only): each print
  drops onto the page in its own slice of the scroll, turned slightly by hand, with a 01 / NN
  counter and a progress line; otherwise the prints rest in a two- or three-column grid. Three to
  eight items. `--gallery-album-*`.
- gallery.photo-booth: eight square prints as two black film strips of four, with sprocket holes and
  a booth stamp at each foot. With scroll timelines the section pins one screen tall in a dark room:
  a booth window framed by a marquee of chasing bulbs opens, the strips run through it in opposite
  directions under two spotlights, mirror-ball spots and camera flashes, and the lights go down as
  it leaves. Under reduced motion the strips rest side by side. Exactly eight items.
  `--photo-booth-*` (glow, film, pale light, ink, cabinet, sign font and the two stamp strings).
- rsvp.reply-card + personalizedAccess.reply-card: a printed reply card split across both sections
  and joined into one surface — seats written out above, then the heading, two 56 px answers in the
  stationery formula ("Con gusto asistiré" / "Lamento no poder asistir"), message and one button; no
  eyebrow or seal. `--reply-card-*`.
- rsvp `flow: 'steps'` (any variant): the same form one question per step — answer, then who comes
  (name, phone and party size when they apply), then the message and send. Same hook, payload and
  API as the form. `--rsvp-steps-*`.
- rsvp `holdPosition: true` (any variant or flow): choosing, focusing and submitting leave the page
  where it is, except when the thank-you is not fully visible. For replies that fill one screen in
  every state and clear the fixed menu with their own top padding.
- itinerary.stacked-cards hooks: besides tone and size, `--stacked-cards-align`, `-padding`,
  `-numeral` (for example `counter(moment, upper-roman) ' · ' / ''`), `-rule`, `-motif`,
  `-ornament`, `-header-gap` and `-shade(-strength)` compose a card without new markup; every
  default keeps the plain card.
- location.presentationOptions.showCalendarLinks: native `<details>` "Agendar en el calendario" per
  venue (Google, .ics data URL, Outlook), resolved from the venue local date/time in
  `eventTiming.timeZone`; works without JavaScript.

These variants carry no client identity or profile dependency. The profile supplies color and
rhythm; human visual acceptance remains separate from structural verification.
