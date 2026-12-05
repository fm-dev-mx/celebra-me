# Frontend Design — Structural Bans and Adapt Rules

Detail moved from `SKILL.md` unchanged. Back to the [skill](../SKILL.md).

## Structural Bans (marketing + dashboard Adopt)

Match-and-refuse on **Persuade marketing** and **Operate dashboard** surfaces (not an excuse to
rewrite preset-owned invitation language):

| Ban                                 | Refuse                                                                                     | Prefer                                                                                       |
| ----------------------------------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| Side-tab / side-stripe              | `border-left` or `border-right` > 1px as colored accent on cards, alerts, previews         | Equal border, background tint, leading icon/number, or nothing                               |
| Decorative gradient text            | `background-clip: text` + gradient as ornament                                             | Solid color; emphasis via weight/size (invitation mobile hero already prefers solid on-dark) |
| Nested cards                        | Card inside card as default scaffolding                                                    | Flatten hierarchy; one surface                                                               |
| Ghost-card                          | 1px border **plus** soft wide drop shadow (blur ≥ ~16px) as decoration on the same element | Border **or** a defined short shadow — not both as garnish                                   |
| Over-rounding                       | `border-radius` ≥ 32px on cards/sections/inputs                                            | ~12–16px for product cards; pills OK for tags/buttons                                        |
| Eyebrow scaffolding                 | Tiny uppercase tracked label above **every** section                                       | One deliberate system kicker is voice; every-section eyebrows are AI grammar                 |
| Numbered section markers as default | `01 / 02 / 03` above every block                                                           | Numbers only when order carries real information (itinerary, true steps)                     |
| Layout property motion              | Animating `width` / `height` / `padding` / `margin` for polish                             | `transform` / `opacity` (sidebar width collapse may Adapt — document why)                    |
| Reveal-gated content                | Content invisible until a JS/CSS reveal class fires                                        | Default visible; motion enhances, never gates (SSR / reduced-motion / headless)              |

## Adapt Rules (brand-safe)

These Impeccable-style tells are **not** absolute bans in Celebra-me:

- **Cream / ivory / parchment / glass**: allowed when the **active preset or invitation profile**
  owns them (e.g. Jewelry Box). Banned as the default for new marketing/dashboard UI that is not on
  that preset.
- **Serif italic display / calligraphy**: allowed as invitation/marketing brand voice; do not paste
  onto Operate dashboard chrome.
- **Subtle spring motion**: allowed only through `animation-motion` tokens/curves; do not invent
  bounce/elastic easings ad hoc.
- **Sidebar `width` transition**: Adapt — Prefer transform-based patterns for new work; existing
  shell collapse may keep width until a dedicated shell refactor.

**Reject** (never absorb): root `PRODUCT.md` / `DESIGN.md` as design SSOT; Impeccable (or similar)
as required runtime; CI gates that fail invitation presets for cream/glass; dice/"worlds" creative
direction on client Lane A invitations.
