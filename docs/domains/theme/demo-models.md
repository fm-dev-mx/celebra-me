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
  tower. Never lanterns, towers, braids, crowns, a sun motif or lilac, so the design never recalls
  America.
- Voice: warm and direct, the serenade is the night's promise; Spanish guest-facing copy uses
  “usted.”
- Source: owner-approved synthetic session «Serenata» (twelve shots, review log in the owner's
  creative-ops session folder `demo-photo-sessions/xv-serenata/`). Slots: 03 cover, 09 interlude,
  01, 04, 05, 06 and 11 gallery, 12 closing, 05 cropped for the share card; 02, 07, 08 and 10 stay
  in reserve.
- Active candidate: `src/invitations/demos/demo-xv-serenata/content.json` (route `/serenata`, hidden
  in the showroom until the owner approves it).

The 2027 XV edition is Saturday 20 November 2027 in Querétaro: 18:00 mass, 19:30 reception, 20:30
waltz, 21:00 dinner, 22:00 serenade and 01:00 farewell on Sunday. The same event-edition rules as
above apply to any reuse.

## Ivanna Itzel Arizmendi Solórzano

- Model identifier: `ivanna-arizmendi-v1`.
- Full name: Ivanna Itzel Arizmendi Solórzano. Cover, envelope and signature: Ivanna; closing line:
  Ivanna Itzel.
- Persona monogram: I·A. Fictional birth date: 12 March 2012 (internal consistency only).
- Hometown: Morelia, Michoacán, México.
- Father: Gustavo Arizmendi Lara. Mother: Fabiola Solórzano Ibarra.
- Godparents: Claudia Solórzano Ibarra and Hernán Becerril Ochoa (text only).
- Visual anchors: an editorial studio session in three looks — a black sequin mini dress with draped
  crystal-bead sleeves and plain white leather high-top sneakers; a black ribbed-knit long-sleeve
  mini with black over-the-knee boots and a small gold pendant; a red long-sleeve dress with a
  bubble skirt and ivory boots. Sets: pale grey seamless studio with rippling water-caustic light
  and a silver reflective floor, a large white circular spotlight on a grey wall, a warm beige salon
  with a crystal chandelier and white hydrangeas. Never disco balls, neon or brand logos.
- Voice: confident, joyful and grateful; Spanish guest-facing copy uses “usted.”
- Purpose: showroom demo of the `jewelry-box` design (ivory, sand, champagne-gold foil, espresso)
  first built for a client invitation. The demo reuses the design only: the client's photos, face,
  names, guests, music, venues and payment details never enter it.
- Source: owner-generated synthetic session «Joyero» (pending). The owner chooses and pays the
  external generation service; agents open no accounts and pay nothing. The prompts below are the
  brief for that session.
- Active candidate: none yet. The demo is built only after the owner delivers the generated photos.

### Photographic slots

The `jewelry-box` design has nine photographic slots. Each prompt keeps the pose and framing of the
reference design while the person, face and identity are new. The reference task described a black
studio with rose gold; the reference photos are actually a pale grey and white studio with black
wardrobe and one red dress, and the prompts follow the photos.

| Slot               | Role                          | Aspect | Delivery size | Prompt |
| ------------------ | ----------------------------- | ------ | ------------- | ------ |
| hero               | cover portrait, passe-partout | 4:5    | 1080 x 1350   | P1     |
| og-share           | share card                    | 1.91:1 | 1200 x 630    | P1 cut |
| gallery01          | album, full-length stance     | 4:5    | 1080 x 1350   | P2     |
| gallery02          | first interlude, tall         | 3:4    | 1080 x 1440   | P3     |
| gallery03          | album, director's chair       | 4:5    | 1080 x 1350   | P4     |
| gallery04          | album feature, reclining      | 5:4    | 1350 x 1080   | P5     |
| gallery05          | album, from behind            | 4:5    | 1080 x 1350   | P6     |
| interludeSpotlight | second interlude, wide        | 5:4    | 2000 x 1600   | P7     |
| thankYouPortrait   | thank-you letter, arch        | 7:10   | 1080 x 1540   | P8     |

The share card is a horizontal cut of P1 with the face and shoulders in the left two thirds; if the
cut loses the pose, generate P1 again at 1.91:1 with the same prompt.

### Rules for every prompt

Append this block to each prompt:

> Photorealistic editorial fashion photograph of a fictional 15-year-old Mexican girl, an original
> person who does not resemble any real individual or celebrity. Natural skin texture, tasteful and
> age-appropriate styling, modest hemline. Professional studio lighting, 85 mm lens look, sharp
> focus on the face, soft depth of field. No text, no watermark, no studio mark, no logos or brand
> marks on clothing or shoes, no disco ball, no neon, no extra people.

Use the same face reference (the first approved shot) for every later shot so that all nine show the
same person.

### Prompts

**P1 — hero (4:5, vertical).** She sits on a polished silver reflective floor, leaning back on both
hands, knees bent up together, face tilted up toward the light, laughing with eyes half closed. Long
dark wavy hair falls behind her shoulders. Black sequin mini dress with draped crystal-bead chain
sleeves, statement drop earrings, plain white leather high-top sneakers. Pale grey seamless studio
lit with rippling water-caustic light patterns on the wall and floor. She sits in the right half of
the frame, with calm negative space above her head for the title.

**P2 — gallery01 (4:5, vertical, full length).** She stands facing the camera in a wide confident
stance, one hand resting on top of her head, the other on her hip, smiling straight at the lens.
Same sequin dress, earrings and white high-tops. Same pale grey caustic-light studio and silver
floor, her reflection visible below. Head to toe in frame with a little floor space.

**P3 — gallery02, first interlude (3:4, tall vertical, three-quarter length).** She stands turned
slightly toward the camera, one hand at her hip, soft closed-mouth smile, half-up wavy hair. Black
sequin dress. Warm beige salon wall, a crystal chandelier in the upper right, a gold side table with
white hydrangeas and lit ivory candles at her side. Keep her face in the upper third (focal point
about 50 % across, 30 % down) because the frame is cropped tall.

**P4 — gallery03 (4:5, vertical, profile).** Side profile: she sits on a black director's chair,
head thrown back in a laugh, both legs raised and extended playfully. Black ribbed-knit long-sleeve
mini outfit and black over-the-knee boots. Plain grey wall with a large crisp white circular
spotlight behind her, framing her head and shoulders.

**P5 — gallery04, album feature (5:4, horizontal).** She reclines on the silver reflective floor,
propped on one forearm, legs extended toward the left of the frame, looking down with a gentle
smile. Black ribbed-knit outfit, over-the-knee boots, small gold pendant. White circular spotlight
on the grey wall behind her. Her whole body fits the frame with her reflection on the floor.

**P6 — gallery05 (4:5, vertical, from behind).** Seen from behind, she stands on a low white round
pedestal with both hands lifted to her head, showing long dark wavy hair with two small braids. Red
long-sleeve dress with a bubble skirt, ivory boots. Soft white draped fabric backdrop and a gold
crystal chandelier in the upper left. Her face is not visible.

**P7 — interludeSpotlight, second interlude (5:4, wide horizontal, 2000 x 1600).** Same reclining
pose and wardrobe as P5, but she looks at the camera with a warm smile. Place her in the right half
of the frame (focal point about 50 % across, 36 % down on desktop, and still readable when cropped
to her alone on mobile, about 92 % across). White circular spotlight on the grey wall, generous
empty grey space on the left.

**P8 — thankYouPortrait (7:10, vertical).** She perches on a white cube and looks back over her
shoulder at the camera, laughing. Black sequin dress and white high-tops. Warm golden caustic light
on a pale wall and a silver floor. Keep her head and shoulders in the upper middle so the arch frame
of the thank-you letter does not cut the face.

### Next steps

1. The owner generates P1–P8 with an external service of their choice and drops the approved shots
   into the creative-ops session folder `demo-photo-sessions/xv-joyero/`.
2. An agent then builds the demo (`demo-xv-joyero`) from the `jewelry-box` design with this persona,
   fictional venues and the shared demo guest, converts the shots to the delivery sizes above and
   records the source bindings here, in the same table format as the personas above.
