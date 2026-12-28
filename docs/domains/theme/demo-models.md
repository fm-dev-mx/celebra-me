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
- Visual anchors: champagne satin gown with a full floor-length skirt and a sage sash, a small gold
  olive-leaf comb, pearl studs, olive grove, wooden pergola and a plain stone chapel without a bell
  tower. The night covers add garden lanterns, candles and a string of lights. Never towers, braids,
  crowns, a sun motif or lilac, so the design never recalls America.
- Voice: warm and direct, the serenade is the night's promise; Spanish guest-facing copy uses
  “usted.”
- Source: owner-approved synthetic session «Serenata» (twelve shots, review log in the owner's
  creative-ops session folder `demo-photo-sessions/xv-serenata/`). Slots: 09 interlude, 01, 04, 06
  and 11 gallery, 12 closing; 02, 07, 08 and 10 stay in reserve. On 2026-12-26 the owner approved a
  more natural night scene in place of 03 and 05: `hero.webp` (phone cover) and `gallery-05.webp`
  (desktop cover, fifth gallery photograph and share card).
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

## Ivanna Arizmendi Solórzano

- Model identifier: `ivanna-arizmendi-v1`.
- Full name: Ivanna Arizmendi Solórzano. Cover, envelope and signature: Ivanna; closing line: Ivanna
  Arizmendi Solórzano.
- Persona monogram: I·A. Fictional birth date: 12 March 2012 (internal consistency only).
- Hometown: Morelia, Michoacán, México.
- Father: Gustavo Arizmendi Lara. Mother: Fabiola Solórzano Ibarra.
- Godparents: Claudia Solórzano Ibarra and Hernán Becerril Ochoa (text only).
- Visual anchors (approved session, 2026-11-30): one face in every shot and one low antique-gold
  filigree tiara with tiny pearls, about two fingers tall. Three looks: a pale blush peach-pink ball
  gown with a rose-gold sequin lace bodice, short beaded cap sleeves and one broad embroidered panel
  down the center front of a glitter-tulle skirt, with a bouquet of deep pink, blush and cream
  roses; a chocolate-brown matte crepe midi dress with a high round neckline and short sleeves; and
  a fitted white crepe dress with tiny black pin dots, a mock-neck collar, cap sleeves and a skirt
  to mid-calf. Sets: an arched gallery, a restaurant wine cellar with black wine racks, a cream
  leather banquette, a white hacienda stairwell with a black handrail, a restaurant bar with rattan
  stools, and a floor covered by the gown's skirt. Warm, film-like light. Never disco balls, neon or
  brand logos.
- Voice: confident, joyful and grateful; Spanish guest-facing copy uses “usted.”
- Purpose: showroom demo of the `jewelry-box` design (ivory, sand, champagne-gold foil, espresso)
  first built for a client invitation. The demo reuses the design only: the client's photos, face,
  names, guests, music, venues and payment details never enter it. The photos follow the classic
  gala style of the session that inspired the design, never its faces or exact outfits.
- Source: synthetic session «Joyero», generated locally by Claude (ComfyUI, no external service, no
  new account and no payment) on 2026-11-30. By the owner's decision of 2026-11-30, the eight shots
  follow the compositions of the client session that inspired the design (place type, pose,
  framing). The client photos were only viewed by link, never used as input and never downloaded;
  faces, names and identity are new. The owner approved the eight shots on 2026-11-30.
- Active candidate: none yet. The approved shots are in creative-ops (see «Approved session»); the
  demo and its source bindings come next (T1615).

### Approved session (2026-11-30)

Folder: `creative-ops/brands/celebrame/sessions/demo/xv-joyero/`, with `prompt.md` (exact prompts
and seeds) and `revision.md` (chosen version per shot). Images stay out of Git.

| File                            | Composition it follows        | Native size |
| ------------------------------- | ----------------------------- | ----------- |
| `ivanna-01-portada.png`         | hero                          | 1024 x 1536 |
| `ivanna-02-galeria-arcos.png`   | interlude, arches             | 1024 x 1536 |
| `ivanna-03-cava-perfil.png`     | gallery01, wine cellar        | 1024 x 1536 |
| `ivanna-04-banca.png`           | gallery02, banquette          | 1024 x 1536 |
| `ivanna-05-cava-horizontal.png` | gallery feature, wine cellar  | 1536 x 1024 |
| `ivanna-06-escalera.png`        | thank-you portrait, stairwell | 1024 x 1536 |
| `ivanna-07-cenital-vestido.png` | interlude, reclining overhead | 1024 x 1536 |
| `ivanna-08-barra.png`           | gallery04, bar                | 1024 x 1536 |

Known minor issue: in `ivanna-04-banca.png` a little shin shows through the skirt opening, below the
knee. The slot table and prompts below are the earlier plan; where they differ, the approved files
above win, and the demo task maps each file to a design slot.

### Photographic slots

The `jewelry-box` design has nine photographic slots. Each prompt keeps the framing the design needs
while the person, face and identity are new. Wardrobe details deliberately differ from any client
session so the demo cannot be linked to one.

| Slot               | Role                          | Aspect | Delivery size | Prompt |
| ------------------ | ----------------------------- | ------ | ------------- | ------ |
| hero               | cover portrait, passe-partout | 4:5    | 1080 x 1350   | P1     |
| og-share           | share card                    | 1.91:1 | 1200 x 630    | P1 cut |
| gallery01          | album, full length in gown    | 4:5    | 1080 x 1350   | P2     |
| gallery02          | first interlude, tall         | 3:4    | 1080 x 1440   | P3     |
| gallery03          | album, seated at the bar      | 4:5    | 1080 x 1350   | P4     |
| gallery04          | album feature, reclining      | 5:4    | 1350 x 1080   | P5     |
| gallery05          | album, from behind            | 4:5    | 1080 x 1350   | P6     |
| interludeSpotlight | second interlude, wide        | 5:4    | 2000 x 1600   | P7     |
| thankYouPortrait   | thank-you letter, arch        | 7:10   | 1080 x 1540   | P8     |

The share card is a horizontal cut of P1 with the face and shoulders in the left two thirds; if the
cut loses the pose, generate P1 again at 1.91:1 with the same prompt.

### Rules for every prompt

Append this block to each prompt:

> Photorealistic editorial photograph of a fictional 18-year-old Mexican young woman, an original
> person who does not resemble any real individual or celebrity. Long dark wavy hair, warm brown
> eyes, natural skin texture, soft natural makeup. Elegant, modest styling: every dress covers the
> shoulders or has straps, and every skirt reaches the knee or below. Warm natural window light, 85
> mm lens look, sharp focus on the face, soft depth of field. No text, no watermark, no logos or
> brand marks, no disco ball, no neon, no extra people.

Use the same face reference (the first approved shot) for every later shot so that all nine show the
same person. Never use a client photo as a reference for the face or as an input image; the
compositions follow the client session only by the owner's decision of 2026-11-30.

### Prompts

**P1 — hero (4:5, vertical).** She stands in the open doorway of tall dark wooden French doors with
wrought-iron details, turned three-quarters away and looking back over her shoulder at the camera
with a soft smile. Ivory-and-blush ball gown whose full tulle skirt fills the lower part of the
frame, gold filigree tiara, long wavy hair down her back. Warm daylight pours in from the doorway.
Center her horizontally (the cover crop is 50 % / 50 %), with calm negative space above her head for
the title.

**P2 — gallery01 (4:5, vertical, full length).** She stands in a white hacienda corridor with round
arches and a terracotta floor, facing the camera with a gentle smile, both hands holding the bouquet
of blush and ivory roses at her waist. Ball gown and tiara. Head to toe in frame, the skirt spread
on the floor, arches receding behind her.

**P3 — gallery02, first interlude (3:4, tall vertical, three-quarter length).** She stands beside a
dark wood glass-front cabinet, one hand resting on a shelf edge, eyes lowered with a quiet smile.
Espresso velvet midi dress with short puffed sleeves and the gold tiara. Warm lamp light. Keep her
face in the upper third (focal point about 50 % across, 30 % down) because the frame is cropped
tall.

**P4 — gallery03 (4:5, vertical).** She sits on a wooden high stool at a cozy wooden home bar with
soft pendant lights and shelves of glassware out of focus behind her, ankles crossed, one hand
lightly at her chin, smiling at the camera. Sand-colored lace midi dress with elbow sleeves, the
skirt covering her knees.

**P5 — gallery04, album feature (5:4, horizontal).** She reclines on a cream velvet chaise longue in
a warm salon, propped on one elbow, the ball gown's tulle skirt spilling over the edge, the bouquet
resting beside her, looking at the camera with a calm smile. Tiara on. Her whole figure fits the
frame from left to right.

**P6 — gallery05 (4:5, vertical, from behind).** Seen from behind, she stands at the tall dark
wooden French doors, both hands pushing the doors open toward a bright interior. Long dark wavy hair
cascades down her back, the gold tiara catches the light, and the ball gown's layered skirt fills
the bottom of the frame. Her face is not visible.

**P7 — interludeSpotlight, second interlude (5:4, wide horizontal, 2000 x 1600).** She stands in the
white arched hacienda corridor, holding the bouquet in one hand, looking toward the camera with a
warm smile, ball gown and tiara. Place her in the right half of the frame (focal point about 50 %
across, 36 % down on desktop, and still readable when cropped to her alone on mobile, about 92 %
across). Leave the arches and soft light on the left as calm empty space.

**P8 — thankYouPortrait (7:10, vertical).** She stands in front of a wall covered with green
climbing plants, laughing, the bouquet held close to her chest. Ball gown and tiara. Keep her head
and shoulders in the upper middle so the arch frame of the thank-you letter does not cut the face.

### Next steps

1. Done on 2026-11-30: the eight approved shots are in the creative-ops session folder
   `brands/celebrame/sessions/demo/xv-joyero/`.
2. An agent then builds the demo (`demo-xv-joyero`) from the `jewelry-box` design with this persona,
   fictional venues and the shared demo guest, converts the shots to the delivery sizes above and
   records the source bindings here, in the same table format as the personas above.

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
