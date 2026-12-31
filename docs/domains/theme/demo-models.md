# Fictional demo models

These personas are invented presentation identities, not biographical claims about depicted people.
Runtime invitation facts belong to each demo's `content.json`; this record owns stable identity and
source provenance only. Do not reuse client identities, guest records, music or payment details.

## Luciana Isabel Montes Rivera

- Model identifier: `luciana-montes-v1`.
- Full name: Luciana Isabel Montes Rivera. Full display: Luciana Isabel. Replica cover/signature:
  Luciana.
- Persona monogram: L·M; the America replica uses the single initial L. Fictional birth date: 16
  October 2012 (internal consistency only).
- Hometown: Los Mochis, Sinaloa, México.
- Father: Andrés Montes Salazar. Mother: Elena Rivera Castañeda.
- Godparents: Mariana Rivera Castañeda and Javier Ortega León (text only).
- Visual anchors: lilac embroidered gown, crown, dark hair and warm garden lanterns.
- Voice: warm, grateful, close to her family; Spanish guest-facing copy uses “usted.”
- Source: `source:model-session-xv-gemini-v3`, owner-supplied synthetic demo imagery.
- Family source `family-2.png`: fictional mother on the left, celebrant in the center, father on the
  right. These are authored roles, not identities inferred from the image.
- Active candidate: `src/invitations/demos/demo-xv-lantern-garden/content.json`.

### Source bindings

| Source           | Semantic role                 | Delivery derivative          | Treatment                           |
| ---------------- | ----------------------------- | ---------------------------- | ----------------------------------- |
| hero-2.png       | hero and showroom             | assets/hero.webp             | Whole source, 1080 x 1920, q84      |
| hero-1.png       | gallery01, first interlude    | assets/interlude-01.webp     | Whole source, 1280 x 2276, q84      |
| hero-3.png       | interlude02, second interlude | assets/interlude-02.webp     | Whole source, 1280 x 2276, q84      |
| gallery-02-3.png | gallery02, dress detail       | assets/gallery-01.webp       | Whole source, 1080 x 1350, q84      |
| gallery-03-1.png | gallery03, bouquet portrait   | assets/gallery-02.webp       | Whole source, 1080 x 1350, q84      |
| family-2.png     | gallery04, family photograph  | assets/family.webp           | Whole source, 1600 x 1066, q84      |
| gallery-05-1.png | gallery05, twirl              | assets/gallery-05.webp       | Whole source, 1280 x 853, q84       |
| gallery-05-2.png | gallery06, garden scene       | assets/closing.webp          | Whole source, 1080 x 720, q84       |
| gallery-05-2.png | thankYouPortrait              | assets/closing-keepsake.webp | Centered 4:5 crop, 1080 x 1350, q84 |

Paths above are relative to the candidate demo folder. Originals remain untouched. The closing
intentionally returns to the final gallery moment with a separate portrait crop; eight distinct
sources fill America's nine photographic slots. No extra imagery was generated. The family chapter
is text-only, as in the reference; the family photograph now belongs to the album.

The replica uses the complete profile and section configuration from America's repository definition
at 72842fa00 as a frozen copy, with demo-owned artwork in assets/art/. Client names, event dates,
venues and music are not inherited. There is no runtime dependency on the client profile. The
reference's five-photo album, two framed interludes and all ten sections are retained.

### Event edition and reuse

The 2027 XV edition turns fifteen on 16 October 2027. Do not silently change the birth date or move
the same fifteenth birthday forward each year. A future reuse must state its event edition and
reconcile age, birth date, dates and captions explicitly. Do not infer childhood milestones.

Program: 18:00 ceremony, 19:30 reception, 20:30 waltz, 20:45 surprise dance, 21:00 dinner and 01:00
farewell on the following Sunday. Demonstration guest: María Fernanda Solís, four places, supplied
by the shared demo pipeline. This replaces the proposed Sofía Navarro to avoid a second guest
mechanism. The completed demo must simulate replies without persistent writes. Venue names are
fictional; no invented street addresses, payment details or misleading venue-map links.

## Regina Sofía Alcázar Medina

- Model identifier: `regina-alcazar-v1`.
- Full name: Regina Sofía Alcázar Medina. Cover, envelope and signature: Regina; closing line:
  Regina Sofía.
- Persona monogram: R. Fictional birth date: 20 November 2012 (internal consistency only).
- Hometown: Querétaro, Querétaro, México.
- Father: Tomás Alcázar Ruiz. Mother: Paulina Medina Ortiz.
- Godparents: Adriana Medina Ortiz and Ernesto Villaseñor Paz (text only).
- Visual anchors: ivory organza gown over champagne satin, with gold olive leaves embroidered in
  relief, sheer elbow sleeves and a sage satin sash tied in a front bow; dark hair in one loose side
  braid with small gold olive leaves; pearl drop earrings; olive grove, wooden pergola and a plain
  whitewashed chapel. The night adds garden lanterns, candles and a string of lights. The owner
  chose the braid on 2026-12-29, knowing that America wears one; it stays loose, on one side and
  without ribbon. Never towers, crowns, a sun motif or lilac, so the design never recalls America.
- Voice: warm and direct, the serenade is the night's promise; Spanish guest-facing copy uses
  “usted.”
- Source: synthetic session «Serenata, última luz» (seven shots; the owner approved the contact
  sheet on 2026-12-29), kept with its recipes and review log in the owner's media folder. Slots:
  `hero.webp` (phone cover), `gallery-01.webp` to `gallery-05.webp` (05 is also the desktop cover,
  the share card and the preview) and `closing.webp`. The light falls from 01 to 05 and the closing
  is the darkest. Every other photograph of the page is an empty place of the same evening, without
  people.
- Song: «Starlit Anticipation», an instrumental the owner made in Suno and approved on 2026-12-27,
  cut to 78 seconds so it can repeat. No other demo uses it.
- Active candidate: `src/invitations/demos/demo-xv-serenata/content.json` (route `/serenata`,
  featured in the showroom).

The 2027 XV edition is Saturday 20 November 2027 in Querétaro: 18:00 mass, 19:30 reception, 20:30
waltz, 21:00 dinner, 22:00 serenade and 01:00 farewell on Sunday. The same event-edition rules as
above apply to any reuse.

## Constanza Arriaga Olmedo

- Model identifier: `constanza-arriaga-v1`.
- Full name: Constanza Arriaga Olmedo. Cover and signature: Constanza.
- Persona monogram: C, with an engraved XV buckle as the emblem.
- Hometown: Durango, Durango, México.
- Father: Rodolfo Arriaga Pineda. Mother: Leticia Olmedo Cárdenas.
- Godparents: Beatriz Olmedo Cárdenas and Gerardo Leyva Santos (text only).
- Visual anchors: full wine satin ball gown with gold embroidery at the waist and hem, a side braid,
  a tall crystal crown, a stone hacienda with arches and wine roses. Western cues stay formal: belt
  buckle, stitched leather and _piteado_ thread. Never cacti, lassos or rodeo scenes.
- Voice: grateful and steady; Spanish guest-facing copy uses “usted.”
- Source: owner-approved synthetic session «XV western» (twelve shots, review log in the owner's
  media library).
- Active candidate: `src/invitations/demos/demo-xv-western/content.json` (route `/western`).

The 2027 XV edition is Saturday 23 October 2027 in Durango: 18:00 mass, 19:30 reception, 20:30
waltz, 21:00 dinner, 22:00 dance and 01:00 farewell on Sunday. The same event-edition rules as the
other demos apply.

## Ivanna Mondragón Solórzano

- Model identifier: `ivanna-mondragon-v1`.
- Full name: Ivanna Mondragón Solórzano. Cover, envelope and signature: Ivanna; closing line: Ivanna
  Mondragón Solórzano.
- Persona monogram: I·M. Fictional birth date: 12 March 2012 (internal consistency only).
- Hometown: Morelia, Michoacán, México.
- Father: Gustavo Mondragón Lara. Mother: Fabiola Solórzano Ibarra.
- Godparents: Claudia Solórzano Ibarra and Hernán Becerril Ochoa (text only).
- Visual anchors (approved session, 2026-12-27): one face in every shot; a rosy champagne ball gown
  with a gold-embroidered corset, sheer off-the-shoulder tulle sleeves, gold sprays down the skirt
  and a satin bow at the back; an antique-gold crown of tall leaves with crystals and pearls; gold
  leaf earrings with a pearl drop; a round bouquet of blush and ivory roses. Sets: a colonial
  courtyard with stone arches, a room with a golden mirror and wooden shutters, a pale stone wall, a
  stone stairway and tall iron doors. Late-afternoon light with natural skin and fabric. Never neon,
  disco balls or brand logos.
- Voice: confident, joyful and grateful; Spanish guest-facing copy uses “usted.”
- Purpose: showroom demo of the `jewelry-box` design (ivory, sand, champagne-gold foil, espresso)
  first built for a client invitation. The demo reuses the design only: the client's photos, face,
  names, guests, music, venues and payment details never enter it. The photos follow the classic
  gala style of the session that inspired the design, never its faces or exact outfits.
- Source: synthetic session «Joyero», generated locally by Claude (ComfyUI, no external service, no
  new account and no payment). No client photo was used as input; face, names and identity are
  invented. The owner approved the model on 2026-12-24, the gown and accessories on 2026-12-26 and
  the ten shots on 2026-12-27. They replace the session of 2026-11-30.
- Active candidate: `src/invitations/demos/demo-xv-joyero/content.json` (route `/joyero`).

### Approved session (2026-12-27)

Exact prompts, seeds and the chosen version per shot live in creative-ops,
`brands/celebrame/sessions/demo/xv-joyero/`. The original images stay out of Git.

| Chosen shot           | Asset in the demo     | Where it shows                       |
| --------------------- | --------------------- | ------------------------------------ |
| `01-portada`          | `gallery-02`          | cover, share card and landing card   |
| `02-corona-espejo`    | `gallery-01`          | gallery                              |
| `03-corpino`          | `gallery-03`          | gallery                              |
| `04-falda-movimiento` | `gallery-04`          | gallery feature, 5:4                 |
| `05-mirada`           | `gallery-05`          | gallery                              |
| `06-manos-joyero`     | none                  | not on the page since 2026-12-29     |
| `07-cenital`          | `interlude-spotlight` | photo band after the reply           |
| `08-puertas-espalda`  | `hero`                | gallery close and showroom thumbnail |
| `09-agradecimiento`   | none                  | not on the page since 2026-12-29     |
| `10-aretes`           | `inspiracion-detalle` | dress code, details                  |

The two commercial panels use empty sets from the same session (`commercial-gallery`,
`commercial-closing`), so no portrait appears twice on the page.

The `jewel-case` opening uses three pictures without people from the same session: the open case
with the crown (`joyero-caja`), its lid (`joyero-tapa`) and the inside of the lid
(`joyero-tapa-interior`). The owner chose the opening on 2026-12-27.

### Art review (2026-12-28)

The owner chose one option per section, so the page reads as the same jewel case: velvet, bronze and
pearls. The styles are the `velvet-case-*` mixins in `src/styles/tools/`; their art lives in
`assets/decor/` and reaches them as `--velvet-case-*` tokens of the profile.

- The thank-you letter closes with the case shut (`joyero-cerrado`) instead of a portrait.
- `ceremonia` and `recepcion` show invented places, made locally for this demo. The hotel has no
  photo: it is one line with its map.

### Shorter page (2026-12-29)

The owner chose the length: about 12 phone screens instead of 15, with the reply near screen 8.

- One photo band, after the reply. The date shows on the cover and the pass only, and the itinerary
  starts at the waltz because the venues already give the first two times.
- The shared album is a quiet button under the signature (`thankYou.memoriesLink`), not a section of
  its own. The printed code still belongs on the tables.

## Synthetic session «Hacienda» (dress-code inspiration)

Six wardrobe references for the «Ver inspiración» gallery of the dress-code section in
`demo-cumple-luxury-hacienda`. They are not a persona: each shot shows a different invented guest.

- Source: synthetic session «Hacienda», generated locally by Claude (ComfyUI, FLUX.2 Klein base 4B,
  no external service, no new account and no payment) on 2026-12-04 for T1721. No client photo or
  real face was used as input; faces and identity are new. Public guest-attire guides for Mexican
  ranch and hacienda weddings were read for wardrobe wording only; no image was downloaded or used
  as input.
- Look: a Bajío hacienda at night (ivory lime walls, pink cantera, mesquite door, warm lamps);
  formal ranch style in earth tones: guayabera, chocolate three-piece suit, long chocolate and
  antique-gold dresses, palazzo, leather cowboy boots, suede ankle boots and felt or palm hats. No
  gala gowns, sequins or costume elements.
- Approval: the owner approved the six shots on 2026-12-04, in the white-balance-corrected version.
- Session folder: `creative-ops/brands/celebrame/sessions/demo/cumple-hacienda/`, with `prompt.md`
  (exact prompts, seeds and settings) and `revision.md` (rounds and chosen version per shot). Images
  stay out of Git.

| Demo file (1080 x 1350 webp)      | Session file                     | Seed |
| --------------------------------- | -------------------------------- | ---- |
| `inspiracion-pareja.webp`         | `hacienda-01-pareja.png`         | 9001 |
| `inspiracion-caballero.webp`      | `hacienda-02-caballero.png`      | 9001 |
| `inspiracion-dama-chocolate.webp` | `hacienda-03-dama-chocolate.png` | 7310 |
| `inspiracion-dama-oro.webp`       | `hacienda-04-dama-oro.png`       | 7310 |
| `inspiracion-senora.webp`         | `hacienda-05-senora.png`         | 7310 |
| `inspiracion-detalle.webp`        | `hacienda-06-detalle.png`        | 9001 |

## Natalia Ibarra Luján and Emilio Cordero Villaseñor

- Model identifier: `natalia-emilio-v1`.
- Full names: Natalia Ibarra Luján and Emilio Cordero Villaseñor. Cover, envelope and signature:
  Natalia y Emilio.
- Persona monogram: N·E (the `silver-thread` opening draws it as one stroke, «N & E»).
- Hometown and wedding city: Puebla, Puebla, México. Fictional wedding date: Saturday 13 November
  2027 (internal consistency only).
- Bride's parents: Ernesto Ibarra Quintana and Patricia Luján de Ibarra. Groom's parents: Arturo
  Cordero Medina and Gabriela Villaseñor Ruiz. Godparents: Julián Rentería Ochoa and Mónica Esparza
  de Rentería (text only).
- Visual anchors: one couple in every shot, she with long straight dark-brown hair parted in the
  middle and small silver drop earrings, he with short black hair swept back and a short dark beard,
  no jewelry. Three looks: a long matte indigo crepe dress with a charcoal suit and white open-neck
  shirt, no tie; an ivory linen blouse with a long indigo skirt and a light-blue linen shirt with
  sand chinos; and the indigo dress under a camel coat with the suit under a navy coat. Sets from
  Puebla's historic centre: grey cantera door frames, a blue Talavera tile wall, ivory and
  terracotta lime-washed walls, stone arcades with lanterns, a jacaranda garden and a light arch on
  a plaza at night. Never logos or extra people in focus.
- Voice: warm and formal; Spanish guest-facing copy uses “usted.”
- Source: synthetic session «Añil», generated locally by Claude (ComfyUI, FLUX.2 Klein, no external
  service, no new account and no payment) on 2026-12-11. A reference portrait fixes both faces; the
  linen shots use a second reference of the same couple in linen. The owner approved the eleven
  shots on 2026-12-11. Slots: hero, hero-02, quote-photo, quote-photo-02, gallery01–05, thank-you
  and the share card; hero-02, both quote photos and the branch ornaments live in `assets/decor/`
  because only the stylesheets use them.
- Active demo: `src/invitations/demos/demo-boda-anil/content.json` (route `/anil`).
