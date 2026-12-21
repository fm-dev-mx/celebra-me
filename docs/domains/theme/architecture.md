# Theme And Token Architecture

**Last Updated:** 2026-10-13

Celebra-me uses a strict three-level styling architecture. The post-migration structural,
presentation, skin, fallback, and profile inventory is maintained in
[`variant-system.md`](variant-system.md).

Gallery layouts and capabilities (layout roles, mobile browse, compatibility partials) are
documented in [`variant-system.md`](variant-system.md#gallery-capabilities).

CSS visual parity before profile LAYOUT deletion is gated by
[`css-visual-parity.md`](css-visual-parity.md).

## Invitation CSS ownership (normative)

Three homes. Exclusive ownership. Do not collapse looks into one SCSS file per invitation/demo.

### Section variant

- **Path / marker:** `section.variant` → `data-variant`;
  `src/styles/themes/sections/<section>/_<semantic>.scss`
- **Owns:** Layout, geometry, structural/skin behavior reusable across invitations.
- **Must not:** Read `theme.preset`, slug, `visualProfileId`, or client identity.
- **`data-variant`:** Never a `ThemePreset` name and never derived from `theme.preset`.

### Theme preset

- **Path / marker:** `.theme-preset--*`; `invitation-presets/{preset}.scss` +
  `themes/presets/_*.scss`
- **Owns:** Reusable atmosphere only — semantic color/type/radius/motion and public component
  tokens.
- **Must not:** Own section layout/geometry or client-specific overrides.
- **Existence rule:** Only when ≥2 invitations or demos share the pack; otherwise use a variant or a
  profile. A derived preset (a base preset plus overrides) may start with one consumer; see
  [presets and derived presets](../../core/invitation-creation-contract.md#presets-and-derived-presets).

### Invitation profile

- **Path / marker:** `invitation-profiles/{visualProfileId}.scss` (`visualProfileId` is required for
  every managed invitation)
- **Owns:** Custom-property declarations only: client palette token remap and rhythm/intersection
  token overrides that differ from the preset.
- **Slug composition:** A client or demo profile in `src/invitations/{clients,demos}/<slug>/` may
  load an optional `composition.scss` that declares real properties under `.event--<slug>`, at most
  660 lines and never touching `src/styles/invitation/scenes/**`
  ([profile in two levels](../../core/invitation-creation-contract.md#profile-in-two-levels)). The
  rules below apply to the profile file itself.
- **Must not:** Declare any non-custom property; re-declare section layout; style one section
  relative to another; render client text through `content:`; select by position or by data such as
  an image key; duplicate active variant or preset rules.
- **Selectors:** A profile may select the wrapper's data attributes (`data-intersection`,
  `data-intersection-source`, `data-section-kind`) and section root classes (`.countdown-section`,
  `.gallery-section`, `.rsvp`, …) where a section declares its component-local token defaults. It
  never selects section-internal elements (`__element` classes such as `.itinerary__title`): a token
  read through `var()` without a local default is set on the wrapper instead. When one item or one
  section needs a different value, the owner exposes an indexed token (for example
  `--itinerary-paper-num-mask-<n>` / `-last` on `timeline-paper`, and `--interlude-focal-point-<n>`,
  `--interlude-pull-up-<n>`, `--interlude-top-ink[-display|-height|-mask]-<n>` on interludes); the
  profile sets the token, never `:nth-*`, `:first-/last-/only-*` or a `+`/`~` combinator.
- **Client artwork:** Artwork that belongs to one client (illustrations, seals, corner art under
  `src/assets/invitations/<slug>/`) is referenced only from that client's profile, through tokens
  the owner consumes. Shared styles never name an invitation: no `.event--<slug>` selector exists
  outside `src/styles/invitation-profiles/`, and a look shared by two invitations becomes a variant,
  an ornament set or preset tokens.
- **Demos:** A demo is styled only by a demo-owned profile (`demo-*`). A client profile never styles
  a demo, and `pnpm validate:no-pii` rejects it.
- **Enforcement:** `tests/unit/invitation-profile-boundary.test.ts` (token-only declarations,
  positional selectors, and `.event--*` selectors outside the profile directory).

### Token layering

A section token `--T` has one public writer: the invitation profile, on the wrapper. Every other
stylesheet (section base, section variant, preset, `:root`) writes its default to `--T-fallback` on
its own selector, and consumers read `var(--T, var(--T-fallback, <literal>))`. A profile value
therefore reaches the section even when a base or variant rule sets a default there, and pages
without a profile value render exactly as before. Declaring `--T` itself outside a profile shadows
the profile; `tests/unit/invitation-token-shadowing.test.ts` rejects new pairs, and its baseline
only shrinks.

### Frozen delivered profiles

Profiles delivered before the token-only rule are closed deliverables, listed with their digest in
`tests/unit/invitation-profile-boundary.test.ts`. They are not edited, reused or extended, and each
is deleted together with its invitation. The list only shrinks. A look that a new invitation needs
is built as a registered section variant, an intersection pattern or preset tokens, proven on a
demo, and then selected with data; it never starts in a profile.

Shared structural base `src/styles/invitation/` is out of scope for ownership moves in this
contract.

### Transitional ownership exceptions

Files under `src/styles/invitation-sections-by-preset/**` still contain preset-named section
selectors and layout rules. They are temporary exceptions, not valid architecture: no new preset-
specific structural selector may be added, and an existing rule may be removed or moved only with
the CSS visual-parity gate. The exception ends when every rule is owned by a section base, a
registered semantic variant, or preset tokens. Frozen delivered profiles follow their own rule
above.

Presets whose section modules are copies of each other with only the palette changed share one mixin
per section instead of one copy each. `angelic-presence` and `eucharistic-grace` do this through
`src/styles/tools/_sacramental-sections.scss` and `_sacramental-scenes.scss`. Each preset passes a
map of palette roles (`gold: sacred-gold` or `gold: grace-gold`) plus its few real differences. The
section partials keep only the `@include` line. `storybook-emerald`, `storybook-lilac` and
`storybook-blush` share their preset body and theme shell the same way through
`src/styles/tools/_storybook.scss`; each preset file keeps only its own palette values and grain
textures, passed as the mixin's content block. The itinerary sections of `editorial` and
`premiere-floral` differed only in the preset class, so they share one mixin in
`src/styles/tools/_itinerary-editorial.scss` that takes the preset name; each partial keeps its
`@include` line. Such a merge must compile to the same CSS, byte for byte, as the copies it
replaces. It shrinks this exception without moving any rule to a new owner.

### Commercial demo exception

`src/components/invitation/DemoConversion.astro` (with `src/lib/invitation/demo-conversion.ts`) is
the one component bound to a named demo: the showroom's conversion blocks appear only on
`demo-xv-celestial-blue` (`hasDemoConversion`) and its closing block reuses that demo's
`interlude04` asset. This is a commercial composition owned by the public page, not a section
variant: no canonical renderer selects it, and no client invitation can opt in. Moving the
conversion to another demo changes both modules together.

### Edition wording

Editorial variants print the edition of the event type, never a fixed `XV`:
`editionLabel`/`editionMark` live in `src/lib/invitation/event-type-contract.ts`
(`resolveEventEdition()`), the page context carries them (`page.edition`), and the invitation
wrapper carries `data-event-type` so `src/styles/invitation/_edition-labels.scss` sets
`--invitation-edition-label` for CSS folios (`tests/unit/edition-labels.test.ts` keeps the SCSS map
equal to the contract). Profiles relabel a folio with its `--editorial-folio-*` token.

### Ornament set `storybook-lanterns`

The set tells the tale with light: a gold-leaf thread at the thresholds and lantern-light fields
behind the countdown and the closing (`src/styles/invitation/_ornament-set-storybook-lanterns.scss`,
motifs and mixins shared with the other sets in `_ornament-sets.scss`). The earlier drawn rendering
(plait and paper lanterns) was removed with its last consumer; a drawn look returns as its own
registered ornament set, never as a branch on an invitation class.

### Ornament set `satin-ribbons`

The set dresses whole sections (cover, quote, family, gifts, location, reply card, thank-you and
footer) for the `storybook-lilac` palette
(`src/styles/invitation/_ornament-set-satin-ribbons.scss`). It links no file and names no
invitation: the page's profile hands it the art as `--ornament-art-<name>` and the words as
`--ornament-monogram`, `--ornament-family-joiner` and `--ornament-signature`, and tunes it through
the other `--ornament-*` tokens listed in the file header. Defaults sit in a zero-specificity
`:where()` block so a profile wins whatever the sheet order. The envelope and its send-off stay in
the invitation's own composition, because the send-off layer on `<body>` only carries the
`event--<slug>` class (`tests/unit/ornament-set-satin-ribbons.test.ts`).

### Optional stationery treatments

The `editorial-ledger` itinerary exposes optional stationery tokens for its existing container:
`--editorial-ledger-panel-width`, `--editorial-ledger-panel-padding`, `--editorial-ledger-panel-bg`,
`--editorial-ledger-panel-shadow`, and `--editorial-ledger-panel-outline`. Defaults retain the
transparent, unpadded 1000px container. `--editorial-ledger-icon-display`,
`--editorial-ledger-icon-space`, and `--editorial-ledger-row-space` opt into contained line icons
and row breathing room; defaults keep icons hidden and spacing unchanged.
`--editorial-ledger-time-width` controls the desktop time column (default 7rem). The variant owns
geometry; profiles supply values only.

Decorative cutouts are typed content, not profile layout: `countdown.ornament`, `location.ornament`
(after the intro) and `thankYou.ornament` (below the signature) take a transparent image that
renders in a fixed, contained box (`object-fit: contain`), so it never crops and reserves its height
before loading. Sizing tokens: `--location-ornament-{max-width,height,margin,position,filter}`
(defaults `18rem`, `9rem`, `1.5rem auto`, `center bottom`, `none`),
`--thank-you-ornament-{max-width,height,margin,position,filter}` (`16rem`, `8rem`, `1.75rem auto 0`,
`center bottom`, `none`) and, on `magazine-folio`,
`--countdown-ornament-{max-width,height,margin,filter}` (`20rem`, `10rem`,
`clamp(1.5rem, 5vw, 2.5rem) auto 0`, `none`). Location and thank-you rules use `:where()`; content
without an ornament renders nothing new.

The editorial footer skin (`editorial` and `editorial-magazine`) resolves its ground, rule, brand
credit, contact button and replay link through `--footer-editorial-*` tokens (`bg`, `bg-image`,
`border-top`, `shadow`, `padding`, `content-gap`, `content-gap-md`, `powered-color`, `cta-border`,
`cta-bg`, `cta-color`, `cta-icon-filter`, `cta-hover-border`, `cta-hover-bg`, `cta-hover-color`,
`cta-hover-shadow`, `replay-color`, `replay-hover-color`). Every default equals the previous
literal, so profiles only restate what they change.

Collector cutouts are typed content too: `envelope.coverOrnament` (one image on the printed cover
face) and `envelope.spreadOrnaments` (one or two on the first inner page) render as contained,
token-anchored boxes (`--ec-face-ornament-{inset,width,height,position,filter}`, defaults
`auto auto 10% 4%`, `30%`, `12%`, `left bottom`, drop shadow;
`--ec-page-ornament-{1,2}-{inset,width,height,position}` and `--ec-page-ornament-filter`, defaults
left/right bottom corners above the folio strip). The editorial-cover hero renders `hero.ornament`
as an emblem above the title (`--hero-ornament-{align,max-width,height,margin,position,filter}`,
defaults `center`, `7rem`, `4rem`, `0 0 1rem`, `center bottom`, `none`) and `hero.accentOrnament` as
a cutout below the details (`--hero-accent-ornament-*`, defaults `center`, `12rem`, `6rem`,
`1.25rem 0 0`, `center bottom`, `none`). Content without these renders nothing new. Lazy cutouts
declare `width`/`height` so the browser reserves their box. On phones,
`--hero-content-padding-block-start` (default `clamp(2.8rem, 7svh, 4.25rem)`) lets a profile whose
stacked hero fills the screen start the content below the absolute folio rail, and
`--hero-section-height` (default `100svh`, the base hero's fixed height) set to `auto` lets the
section grow so the portrait keeps its aspect ratio instead of flex-shrinking.

Multi-word cover marks: `--hero-watermark-size` (editorial-cover, default
`clamp(12rem, 36vw, 44rem)`) and `--ec-inside-mark-size` (collector inside cover, default
`calc(var(--ec-book-w) * 0.26)`) size the watermark figures; both are `white-space: nowrap`.
`envelope.coverEditionLabel` (typed content) replaces the collector rail's `NÚM.` label before
`coverEdition`; an empty string prints the edition alone (e.g. `3 AÑOS`), omitted keeps `NÚM.`.

Quote exposes `--quote-divider-bottom-display` for a closing ornament independently of the top
divider. It falls back to `--quote-divider-display`, preserving other invitations. Its optional
decorative SVG is controlled by `--quote-mark-display` (default `none`) and uses
`--quote-accent-color`. `--quote-content-weight` defaults to `500`; `--quote-ornament-display`
defaults to `block` for the attribution flourishes. These opt-ins do not select a renderer or change
the default presentation. Profile token overrides must target `.quote-section`, which owns the
existing component-local defaults, rather than relying on inherited values from the outer wrapper.
Attribution typography uses `--quote-author-font` (fallback `var(--font-display)`) and
`--quote-author-transform` (fallback `uppercase`), independently of the quotation typography.
Alignment and rhythm use `--quote-min-height` (`40svh`), `--quote-text-align` (`center`),
`--quote-container-max-width` (`800px`), `--quote-mark-margin` (`0 auto 1.5rem`), and
`--quote-author-justify` (`center`). `--quote-continuation-indent` defaults to `0` and applies only
to paragraphs following another quotation paragraph, not to wrapped lines. Defaults preserve the
centered composition; profiles can opt into left-aligned quotations without new renderers.
`--quote-line-margin-start` defaults to the paragraph's native `1em`; a profile can use `0` for
continuous verse lines without changing other quotations' spacing. An incoming quote wrapper may opt
into the shared `arch` intersection with `source: hero`. The arch uses the primary surface, a
restrained 1.5–2.75rem height, and an asymmetric mask; other quote boundaries remain neutral unless
selected in composition data.

`family.featuredImageAlt` supplies a descriptive image alternative through the existing
`ImageAsset`; omission retains the celebrant-name fallback. Source preservation uses the existing
image `delivery` contract, independently of the CSS crop. The shared Family media contract exposes
`--family-media-aspect-ratio` (fallback `3 / 4`), `--family-media-image-height` (fallback `100%`),
and `--family-media-image-fit` (fallback `cover`). Profiles can preserve an uncropped photograph
with `auto`, `auto`, and `contain` without replacing the canonical layout. `--family-item-align`
controls member alignment (fallback `center`); it complements the existing group text alignment,
padding, and parent-margin tokens without changing the standard split layout.

Gallery subtitles expose `--gallery-subtitle-max-width` (fallback `none`) and
`--gallery-subtitle-margin-inline` (fallback `0`) for bounded text measures and optional centering
without redefining the gallery header or grid in an invitation profile. Other variants retain their
existing sizing and alignment. The lightbox is a sibling of the gallery section: its property
consumers provide local fallbacks without shadowing inherited theme tokens. Atmospheric
intersections exclude direct dialog children from section stacking so viewport-fixed overlays retain
their positioning and stacking order.

The `clock-face` countdown exposes opt-in tokens whose defaults keep its current look:
`--countdown-clock-{padding,bg,color,ring-display}` for the section and its centered ring,
`--countdown-clock-title-{weight,size,font,margin}`, `--countdown-clock-timer-{gap,width}`,
`--countdown-clock-segment-padding`, `--countdown-clock-value-{font,size,color}`,
`--countdown-clock-label-{size,color}`, `--countdown-clock-date-margin` and
`--countdown-clock-footer-color`. A dial anchored to the timer is off by default
(`--countdown-clock-dial-content: none`); a profile turns it on with `''` and paints it with
`--countdown-clock-dial-{size,padding,ticks,ticks-mask,face,shadow}`. The `admission-ticket` formal
pass sizes its header, body and quota through `--pa-ticket-header-{padding,gap}`,
`--pa-ticket-signature-size`, `--pa-ticket-body-{padding,gap}`, `--pa-ticket-field-min-height`,
`--pa-ticket-guest-size`, `--pa-ticket-welcome-margin`, `--pa-ticket-quota-padding` and
`--pa-ticket-count-size`, each defaulting to the previous literal, so a profile can fit the pass in
one phone viewport. Family godparent names take `--family-godparent-name-size` (fallback: the shared
`--family-name-size`), so parents and godparents can carry different weights. The
`stacked-venue-plates` notes panel takes `--location-plates-notes-{radius,shadow}` (defaults `0`,
`none`).

### Gifts flatten

Gifts section styling is the flattened section-level variable contract in
`src/styles/invitation/_gifts.scss`. The theme-section Gifts partials under
`src/styles/themes/sections/gifts/` (`_elegant`, `_editorial-premium`, `_luxury-hacienda`,
`_enchanted-rose`) are still imported by the preset section bundles in
`src/styles/invitation-sections-by-preset/`; they follow the transitional ownership exception above
and may only shrink. Other sections that retain real structural, layout, content, or behavior
variants must not be flattened through the Gifts pattern without explicit parity evidence.
`--gifts-card-description-color` falls back to `var(--color-text-secondary)`; dark-section profiles
can provide a readable description color without changing invitation-wide text semantics.

### Explicit non-goals

- One monolithic SCSS file per invitation/demo as the primary look home.
- Renaming or merging presets into the section-variant vocabulary.
- Blind LAYOUT deletion from mega-profiles without the CSS visual parity harness.

### Migration rule (preset section bundles)

For each change to `invitation-sections-by-preset/{preset}.scss` or its imported section modules:

1. Classify each rule as atmosphere-token, layout/skin, or duplicate-of-variant/preset.
2. Move layout/skin into the owning **semantic** variant SCSS; ensure JSON carries an explicit valid
   `section.variant`.
3. Leave only atmosphere tokens on the preset (or preset-scoped component-token modules).
4. Delete matching duplicate rules from dependent profiles.

Stop if a change only reshuffles CSS between files without changing ownership.

## Token Levels

1. **Foundation tokens** live in `src/styles/tokens/system/**`. They are SCSS variables only and
   contain raw values such as palette colors, spacing, typography families, motion values, and
   shadows, and the radius scale (`xs` 4px to `pill` 999px). They do not express product intent. The
   landing and dashboard theme colors are named foundation tokens (`$sys-color-landing-*`,
   `$sys-color-dashboard-*`), so theme files carry no literal hex.

2. **Semantic tokens** live in `src/styles/tokens/semantic/**` and are published through
   `src/styles/global.scss`. They are `:root` CSS custom properties for reusable system intent, such
   as `--color-text-primary`, `--color-surface-elevated`, `--color-action-accent`,
   `--color-border-subtle`, `--color-state-danger`, `--font-display`, `--shadow-subtle`,
   `--radius-md`, `--duration-fast`, and `--ease-premium`.

3. **Component tokens** live with the component, layout, section, or surface that owns them. They
   are scoped CSS custom properties for public component contracts, such as
   `--header-nav-color-scrolled`, `--mobile-drawer-bg-open`, `--hero-card-bg`,
   `--dashboard-card-bg`, `--auth-panel-bg`, and `--rsvp-error-field`.

Themes and states are not separate token layers. Themes override semantic tokens and public
component tokens. States are represented inside component token contracts.

Landing (`src/styles/home/**`) and dashboard (`src/styles/dashboard/**`) styles take `border-radius`
from `--radius-*` and `font-size` from a `type-scale` text style or a font-size variable. The
landing keeps its own scale in `src/styles/home/_brand.scss` (`--landing-radius-*`,
`--landing-text-*`). Existing literals are frozen per file by
`tests/unit/style-scale-literals.test.ts`: a file may only lower its count, and a migration that
lowers it updates `tests/fixtures/style-scale-literals/baseline.json` in the same change.

## Theme Presets

Invitation presets are reusable atmosphere packs (catalog SKUs), not per-invitation look files:

- `src/styles/themes/presets/_jewelry-box.scss`
- `src/styles/themes/presets/_jewelry-box-wedding.scss`
- `src/styles/themes/presets/_luxury-hacienda.scss`
- `src/styles/themes/presets/_editorial.scss`
- `src/styles/themes/presets/_premiere-floral.scss`
- `src/styles/themes/presets/_celestial-blue.scss`
- `src/styles/themes/presets/_enchanted-rose.scss`
- `src/styles/themes/presets/_angelic-presence.scss`
- `src/styles/themes/presets/_editorial-magazine.scss`
- `src/styles/themes/presets/_storybook-lilac.scss` (lilac paper that turns into a violet night from
  the countdown on; the night band is a per-section-kind token remap in
  `themes/sections/theme-shell/_storybook-lilac.scss`, painted through `--section-band-paper`)

Non-invitation presets are separate:

- `auth-dark` for auth surfaces
- `dashboard-ivory` for dashboard surfaces (light ivory ground, charcoal chrome)

Preset files may override semantic color, type, surface, shadow, and motion intent. They may also
override public component tokens when a theme needs specific behavior. They must not introduce
hidden theme-local token systems or own section layout.

## Invitation Theme CSS Boundaries

### Core Principle

**Presets expose tokens. Section variant files own section structure and section-specific visuals.
Profiles remap client palette and rhythm only.**

If a rule targets section DOM internals (selectors, pseudo-elements, layout overrides), it does
**not** belong in a preset or a profile.

### Layer Responsibilities

Invitation section styling has a strict responsibility boundary:

1. **`src/styles/invitation/_<section>.scss`** — Shared structural and base styles for the section.
   No preset-specific or invitation-specific visuals.

2. **`src/styles/themes/presets/_<preset>.scss`** — Theme tokens and custom properties only (pure
   atmosphere). No section DOM selectors such as `.family__panel`, `.location__card`, `.rsvp`,
   `.hero`. No section pseudo-elements or structural overrides.

3. **`src/styles/themes/sections/<section>/_<variant>.scss`** — Concrete layout and visual rules for
   one **semantic** section variant (e.g. `_split-cover.scss`, `_formal-register.scss`,
   `_magazine-folio.scss`). Consumes theme tokens from the parent `.theme-preset--*` wrapper.
   Emitted on DOM as a single `data-variant` that is never a theme preset name.

4. **`src/styles/invitation-profiles/{id}.scss`** — Client palette token remap and
   intersection/rhythm overrides only.

### Decision Rules

| Situation                                                                                           | Where it belongs                                              |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Whole-theme change (colors, surfaces, shadows, motion)                                              | Preset (`_<preset>.scss`)                                     |
| Shared behavior across all variants of one section                                                  | Section base (`invitation/_<section>.scss`)                   |
| Shared visual behavior across some variants of one section                                          | Section theme base (`themes/sections/<section>/_base.scss`)   |
| One section variant with selectors, pseudo-elements, or decorative rules that tokens cannot express | Section variant (`themes/sections/<section>/_<variant>.scss`) |
| Client palette or rhythm that differs from the shared preset                                        | Invitation profile (`invitation-profiles/{id}.scss`)          |
| Tokens are sufficient for the variation                                                             | Do **not** create a new variant file                          |

Detailed decision rule:

- If a change can be expressed as a value, token, or custom property, keep it in the preset or
  consume it from the section base.
- If a change needs a selector, layout rule, pseudo-element, internal section class, structural
  override, or section DOM knowledge, place it under `src/styles/themes/sections/<section>/` with a
  **semantic** variant name.
- If a rule applies to every variant of a section, keep it in
  `src/styles/invitation/_<section>.scss`.
- If a rule is shared by multiple variants of the same section, keep it in
  `src/styles/themes/sections/<section>/_base.scss`.
- If a rule is unique to one variant of one section, keep it in
  `src/styles/themes/sections/<section>/_<variant>.scss`.
- If a rule is unique to one invitation's palette or cadence, keep it in the invitation profile as
  tokens / rhythm only.
- Create a new variant file only when tokens are insufficient to express the required behavior.

Presets must not target concrete section DOM selectors, internal section classes, IDs, `[data-*]`
selectors, or pseudo-elements. Section variant files are optional and should exist only when they
add real section-specific behavior. Files should not exist only for symmetry.

### Token Inheritance Constraint

Section theme base files (`themes/sections/<section>/_base.scss`) must not declare CSS custom
properties that preset files also declare. Because `:where()` targets the section element itself,
declaring a token there shadows the preset's value on the `.theme-preset--*` ancestor, making the
preset value unreachable to descendants.

**If a token should be configurable by presets**, declare it only in the preset and use a
`var(--token, <default>)` fallback at the point of consumption (in the component section or the base
invitation stylesheet).

✅ Correct — fallback at consumption point:

```scss
/* src/styles/invitation/_section.scss */
.section__label {
  color: var(--section-label-color, var(--color-text-emphasis));
}
```

❌ Wrong — section theme base shadows preset:

```scss
/* src/styles/themes/sections/section/_base.scss */
:where(.section) {
  --section-label-color: var(--color-text-emphasis);
}
```

### Examples

**Avoid in presets** — section DOM selectors do not belong here:

```scss
/* ❌ WRONG — preset targeting section DOM internals */
.theme-preset--celestial-blue {
  .family__panel {
    width: min(calc(100% - 2rem), 42rem);
  }
}
```

**Prefer semantic section variant** — structure lives under a behavior name, not a theme name:

```scss
/* ✅ CORRECT — src/styles/themes/sections/family/_split-groups.scss */
.family[data-variant='split-groups'] {
  .family__panel {
    width: min(calc(100% - clamp(2rem, 8vw, 7rem)), var(--family-panel-max-width));
  }
}
```

**Correct preset usage** — tokens and custom properties only:

```scss
.theme-preset--celestial-blue {
  --color-action-accent: var(--color-satin-blue);
  --family-panel-bg: rgb(var(--color-diamond-white-rgb) / 86%);
}
```

**Correct profile usage** — client palette remap only:

```scss
.event--client-slug.theme-preset--celestial-blue {
  --client-red: rgb(132 21 30);
  --color-action-accent: var(--client-red);
}
```

Controlled exceptions for real layout, pseudo-element, responsive, or decorative behavior belong
under `src/styles/themes/sections/<section>/` with a semantic `data-variant`, not in presets or
profiles. Countdown skin variants (`editorial-folio`, `magazine-folio`, …) are the reference for
behavior-named skins; preset-named section modules under `invitation-sections-by-preset/` are
retired delivery and must thin toward tokens + semantic variants.

Delete or avoid a section theme file when it is empty, only repeats base defaults, exists only for
symmetry, or contains rules that can be represented as preset tokens without section DOM knowledge.

## Section Partials

Section partials under `src/styles/themes/sections/**` are file organization, not a fourth token
layer. They may define layout, responsive behavior, section presentation, and scoped component
tokens. They should consume semantic tokens and component tokens by default.

Theme identity belongs in the preset. If a section requires theme-specific behavior, expose that
behavior through a public component token and let the preset provide the value.

Canonical TypeScript and section renderers must remain invitation-agnostic: they consume canonical
section contracts and semantic roles, not invitation slugs, event types, profile identities, or
invitation-specific CSS custom-property names. No identity-specific compatibility branch may execute
in the canonical schema, adapter, render-plan, or section-rendering path. Historical inputs may be
handled only at a named migration or audit boundary with a documented consumer and removal
condition. Do not treat high fan-in alone as a leak when the module is an explicit composition root
(for example, intersection profiles).

## Behavior-Named Section Variants

Reusable section mechanics use behavior names instead of borrowing another theme's identity. The
paper itinerary behavior is `timeline-paper`, the flat ledger is `editorial-ledger`, the numbered
magazine program is `editorial-program`, the credential pass is `formal-pass`, and the underline
confirmation register is `formal-register`. Itinerary variants are selected only via
`itinerary.variant`; Personalized Access and RSVP variants are selected only via
`rsvp.personalizedAccess.variant` and `rsvp.variant`. The historical
`itinerary.presentation.behavior` input is rejected by the canonical schema and may appear only in
explicit migration/audit code. Theme presets remain visual skins.

The formal chapter owners expose optional profile controls for bounded typography and density:
`--formal-chapter-label-font`, `--pa-seal-display`, `--pa-guest-size`, `--pa-count-size`,
`--formal-register-shell-width`, `--formal-register-shell-padding`, and
`--formal-register-title-size`. Unconfigured consumers retain their previous font, seal, size and
spacing defaults. Profiles may set these controls and existing material tokens; structural
selectors, responsive behavior and interaction remain variant-owned.

Bounded controls retain their canonical section owner:

- `framed-portrait` consumes `--hero-portrait-radius`, `--hero-portrait-max-width`, mobile/desktop
  `--hero-portrait-width-*` and `--hero-portrait-height-*`, `--hero-section-padding`,
  `--hero-section-padding-desktop`, `--hero-title-size`, `--hero-title-max-width`, and
  `--hero-label-size`. Defaults retain the original arch, dimensions, spacing, and typography;
  profiles may preserve a complete rectangular photograph without adding layout selectors.
- The celestial-blue `standard` hero consumes `--hero-content-justify`, `--hero-content-rows`,
  `--hero-label-margin-bottom`, `--hero-title-font-family`, `--hero-title-font-size` (and
  `-mobile`), `--hero-title-line-height`, `--hero-title-align`, `--hero-title-margin-bottom` and,
  for a split name (`nameLeadWords`, which moves the standard hero's line break), the
  `--hero-surname-*` line tokens. Fallbacks keep the original left-aligned display title.
- The celestial-blue thank-you light consumes `--thank-you-ambient-bg`, `--thank-you-ambient-inset`
  and `--thank-you-ambient-mask` (default none) so a profile can dissolve its edges.
- The entry QR of the pass (`presentationOptions.checkInQr`) consumes the `--pa-check-in-*` tokens
  for its border, ground, code inks, badge and copy.
- The thank-you signature consumes `--thank-you-closing-lead-display` and the
  `--thank-you-closing-rest-*` line tokens for a split closing name (`closingNameLeadWords`), with
  the same inline, inheriting fallbacks.
- `paired-feature-band` consumes the existing `--gallery-grid-columns-mobile`,
  `--gallery-item-aspect-ratio`, and `--gallery-item-aspect-ratio-feature` tokens. Unconfigured
  consumers retain one mobile column, 4:5 portraits, and an 8:5 feature band; the variant owns the
  paired desktop grid and full-width `feature` role.
- `ceremonial-family` consumes `--family-filigree-display` with a `block` fallback.
- The jewelry-box countdown skin consumes existing `--countdown-segment-inset`,
  `--countdown-label-size`, `--countdown-label-spacing`, and `--countdown-label-color` controls,
  plus `--countdown-label-opacity` (default `60%`). Existing visual defaults remain unchanged.

## Runtime CSS Delivery

- `src/styles/invitation.scss` keeps shared invitation structure and imports the existing
  `src/styles/themes/sections/_index.scss` barrel for shared section bases. The editorial cover, its
  collector edition and each ornament set are not part of it: they are
  `src/styles/invitation-features/*.scss` sheets that only the pages using them load (step 6).
- `src/styles/invitation-presets/*.scss` remain the preset and font entrypoints.
- `src/styles/invitation-sections-by-preset/*.scss` import canonical `src/styles/themes/sections/**`
  modules directly. Their import order is the emitted cascade order, and a bundle may explicitly
  compose multiple canonical modules when a variant depends on both. Over time these bundles must
  shrink to atmosphere/component-token modules; layout/skin must move to semantic variant
  entrypoints.
- `src/lib/invitation/invitation-head-links.ts` emits, in this document order (load owners in
  `section-css-resolver-map.ts`; head links built once by `buildInvitationHeadLinks()` in
  `src/lib/invitation/invitation-head-links.ts` for the public, preview and harness routes):
  1. the preset entrypoint (`invitation-presets/{preset}.scss`) — render-blocking;
  2. the active section bundle (`invitation-sections-by-preset/{preset}.scss`) — deferred;
  3. the envelope reveal sheet for the envelope's `data-variant`
     (`themes/sections/reveal/_{entrypoint}.scss`) — render-blocking;
  4. each requested canonical section variant partial — render-blocking for the hero, deferred for
     the other sections;
  5. the active visual profile (`invitation-profiles/{visualProfileId}.scss`) — render-blocking;
  6. feature sheets (`invitation-features/`), in the order they held inside the shared sheet: the
     editorial cover when the reveal is `editorial-cover` — render-blocking — then
     `editorial-cover-collector` for the collector edition — render-blocking — then
     `ornaments-{set}` for `composition.ornaments` — deferred. A missing feature sheet throws.

  A missing bundle is omitted, never replaced by a default preset. Canonical section partials are
  not exposed through a general per-section passthrough directory. Section bundles never `@use` a
  reveal partial: the reveal sheet is emitted once, by step 3.

- Render-blocking sheets carry the sealed-envelope first paint. Deferred sheets start as
  `media="not all"` and are promoted after first paint, when `envelope:opened` fires, after a
  bounded paint-observer fallback, or immediately when the envelope is skipped (`skipEnvelope`,
  returning `envelope-opened-{slug}`, or no envelope); screenshot mode loads every sheet blocking,
  and so does the dashboard preview unless it shows the closed envelope. Document order is unchanged
  by promotion, so profile CSS still wins the cascade.

Gallery CSS starts with the theme-preset bundle. When an explicit semantic `gallery.variant` differs
from the active theme, the section CSS resolver emits the matching layout partial independently.
Theme preset alone does not select gallery structure; the renderer always emits `data-variant` for
the resolved layout ID. See [`variant-system.md`](variant-system.md#gallery-capabilities) for the
current inventory and compatibility partials.

## Runtime Contract

`src/lib/theme/theme-contract.ts` owns active event types and active invitation preset names.
Schemas consume that contract through `src/lib/schemas/content/**`.

`src/lib/theme/color-tokens.ts` is a content color role contract. It maps approved content roles to
semantic CSS custom properties and must not grow into a parallel color system.

## Music playback

Only one invitation song plays at a time. `src/lib/invitation/music-session.ts` owns the shared
`BroadcastChannel`: a player that starts announces itself, and every other player in any tab or
frame pauses. A hidden tab pauses its song until it is visible again.

A framed preview (`isFramedPreview()`, true when a demo runs inside an iframe) never autoplays the
song nor plays the envelope chime; the full demo autoplays normally. The landing and `/demos` show
demo covers and open the demo itself, so no page of the site frames a demo today. Outside the hero,
the track control folds into a bars-only chip (`.is-away`) so the song stays easy to pause.

## Hardcoded Values

Hardcoded colors should normally exist only in:

- foundation token files,
- explicit email constants where CSS variables are unreliable,
- rare one-off decorative effects that are intentionally non-reusable.

Reusable UI colors must flow through semantic or component tokens.

## Validation

After token, preset, or section architecture changes, run the available relevant commands:

```bash
pnpm validate:changed
pnpm test tests/provision/local-render-corpus-regression.test.ts
pnpm lint:styles
```

Profile LAYOUT deletions additionally require the CSS visual parity harness in
[`css-visual-parity.md`](css-visual-parity.md).

The `portrait-letter` and `portrait-keepsake` thank-you variants are documented in
[`variant-system.md`](variant-system.md).

## Image delivery and surface defaults

The retained Celestial standard hero consumes `--hero-title-max-width` with its existing 12ch
default. The demo narrows that token only at tablet widths to keep its title clear of the portrait;
photograph identity and focal points do not change.

RSVP supports `--rsvp-shell-background` (transparent by default), `--rsvp-shell-padding-block` (the
existing header/player clearance calculation by default), and `--rsvp-subcopy-color` (the existing
secondary text by default). The retained Celestial skin consumes `--rsvp-card-shadow` and
`--rsvp-skin-title-color` with its existing fallbacks. These hooks allow a profile to set a dark
finale without duplicating RSVP structure or changing other profiles.

Canonical image references carry explicit delivery intent when a section requires a particular
original or transformation. Preserve it through publication and adaptation; source identity alone is
not proof that the browser receives the same image. Gallery references may override delivery without
changing another section that uses the same source.

Content-only reconciliation may change or remove `delivery` only when the uploaded reference has
identical type, asset ID, URL and other identity fields in all three merge states. Concurrent
presentation edits still require conflict resolution. Asset replacement and Storage mutation remain
outside content-only; assets-only does not authorize presentation edits.

Explicit source preservation is limited to 6000 pixels per side and 24 megapixels, with the existing
transfer-weight, format, orientation, single-frame and full-decode checks. Normalized output remains
limited to 2560 pixels. Role transfer budgets still apply; do not remove a role to evade them.

The personalized-access skin supplies its paper finish through `--pa-card-glow`. Generic variant
fallbacks consume that same token so deferred stylesheet order cannot erase an authored texture. The
single-keepsake gallery owns its 0.68rem label size; profiles supply label color and tracking.

RSVP skins that create absolute decorative pseudo-elements must establish their own positioning
context on every matching RSVP shell, including the nested shells of the interactive island.
Decorations must remain inside RSVP and must not paint over the hero or neighboring sections.

The RSVP presence boundary disables initial animations for the first render. Server markup and
client hydration therefore stay visible and consistent when reduced motion is enabled; subsequent
form/status transitions retain their existing motion behavior.

Managed Storage and remote-host media bypass implicit Astro image re-encoding, even when URLs are
versioned. Canonical references use prepared files and `delivery.mode=original`; the name means
original bytes of the delivery file, which may itself be a prepared derivative. Existing explicit
`optimized` references retain compatibility until publication replaces them. Bundled demos and
unmanaged images retain their separate delivery policy; do not disable the adapter globally to
change managed-media delivery.

The narrative-stack gallery classifies orientation from explicit delivery dimensions before bundled
metadata. Landscape chapters span its desktop grid; portrait chapters alternate, and captions remain
visible. This behavior belongs to the canonical variant and does not branch on invitation identity.

Envelope, venue preview, RSVP and portrait-letter surface hooks retain legacy defaults. Profiles can
simplify paper finish, decorative map visibility, section height, ambient color and signature scale
through public component tokens. Hiding a decorative venue preview must preserve independent map
navigation.

The framed-portrait and narrative-stack variants own photographic contours: a portrait arch by
default and softly rounded album corners. The bounded framed-portrait controls above also support
complete rectangular photographs. Native image proportions and full gallery viewer images are
preserved. Quote and countdown expose optional surface-radius tokens with zero-radius defaults;
profiles select the shape without duplicating section DOM styling.
