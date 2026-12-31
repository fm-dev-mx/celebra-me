# Changelog

Todos los cambios notables en el proyecto Celebra-me serán documentados en este archivo.

El formato está basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.0.0/), y este
proyecto adhiere a [Semantic Versioning](https://semver.org/lang/es/).

Política por capas (qué va aquí vs notas por invitación vs migraciones):
[`docs/core/release-process.md`](docs/core/release-process.md).

## [Unreleased]

## [0.97.0] - 2026-12-30

Adds the Western quinceañera demo, the XV and wedding sales pages, a menu to try other openings
inside each demo and the WhatsApp inbox, whose webhook and replies stay off in Production while its
variables are empty. One database migration.

### Added

- Demos: the Western quinceañera demo at `/western`, shown in the catalog and on the home page
  (#1541, #1542).
- Demos: a visitor can try other openings inside a demo (#1559, #1562, #1564).
- Demos: the name typed in `/demos/xv` shows in the five quinceañera demos, their openings and their
  real covers (#1586, #1589, #1590).
- Landing: sales pages for XV and weddings; the XV page opens with the visitor's name (#1558,
  #1561).
- Demos: the jewel-case opening for Joyero (#1546), the wind-blown veil for Brisa (#1555) and the
  filmed opening for Rosa encantada (#1545).
- Demos: Serenata has its own song (#1548).
- WhatsApp inbox: tables that store chats and delete them after 12 months, created by the migration
  `20261229170000_whatsapp_inbox.sql` (#1566); a signed Meta webhook (#1574); text replies inside
  the 24-hour window and private storage of received media (#1575); and the inbox in the dashboard
  with search, quoted messages, video and the time left to reply (#1581, #1583, #1585, #1587, #1588,
  #1591). The webhook stays closed and nothing is sent while the `WHATSAPP_*` variables are empty.

### Changed

- Commercial: a new order gives no referral discount or credit and spends no balance. Stored codes,
  balances and orders stay as they are.
- Commercial: orders with more collected than their price are listed under «Por atender» in Ventas,
  Números adds the running month and Técnico is no longer a tab.
- Demos: the Joyero celebrant is Ivanna Mondragón, so her initials read IM across the invitation and
  its four openings (#1572).
- Demos: Joyero is about two phone screens shorter, the reply comes earlier and the shared album is
  a button under the signature (#1576).
- Demos: Serenata is easier to follow on a phone: plainer texts, the reception stays in view longer,
  the pass shows its QR, the reply fits one screen without moving the page and the shared album is a
  button in the farewell (#1578).
- Demos: every demo opens in its own colors and «Ver otra entrada» shows its three or four openings
  by name, one per screen, with a single button to try the one in view (#1577, #1579).
- Demos: Serenata is redesigned as one fall of light, with a new model, gown and photographs (#1500,
  #1505, #1512, #1516, #1533, #1573).
- Demos: Joyero shows a champagne-gown session and carries the jewel case through the whole
  invitation (#1506, #1544, #1570).
- Demos: Celestial has an envelope with real paper, a program drawn as one sky, a moonlit gallery, a
  dress code with real outfits, both venues in one night scene, the family as a thank-you letter and
  five new photographs (#1504, #1508, #1511, #1515, #1518, #1520, #1535).
- Demos: Rosa encantada has its own dress and model and a redesigned cover, opening and gallery
  (#1507, #1528, #1539).
- Demos: Editorial has a new photo session and shows the gold tiara in its interlude (#1547, #1554).
- Demos: Brisa gives each venue its own photograph and has a mirrored gallery, a clear sales card, a
  fitted pass and four new photographs of the couple (#1524, #1532, #1540).
- Demos: Añil lands its opening stroke under the couple's names, shows both venues at once and heads
  the family page and countdown with talavera tiles (#1509, #1513, #1523).
- Privacy: the notice no longer promises a referral discount or credit (#1568).
- Tracking: the referral code stays out of the WhatsApp message and out of Meta, and Ventas shows
  stored credit (#1569, #1571).
- Workers: the videos of the filmed openings answer byte ranges, which Safari needs to play them
  (#1580).
- Operations: the Production uptime monitor checks the released catalog (#1543) and Preview binds
  the private WhatsApp media bucket (#1584).
- Dependencies: updates of the Astro platform group, the Supabase CLI and client, es-toolkit,
  globals and the tooling group (#1490, #1549, #1550, #1551, #1552, #1553).

### Removed

- Commercial: the tools under Ventas, the lead stage card, the demo follow-up and the panels, API
  routes and styles that only they used (#1499, #1565, #1567).

### Fixed

- Calendar: `.ics` files carry a valid `DTSTAMP`, no nested `VTIMEZONE` and lines folded by octets,
  and the RSVP calendar entry has an end time (#1503, #1510, #1530).
- Intake: the venue duration is kept when an invitation is republished (#1536).
- Invitations: the smooth glide no longer clears the header twice (#1521) and the magazine ribbon
  stays in place on every cover (#1582).
- Demos: readable texts and phone fixes in Celestial, Añil, Brisa, Hacienda, Jardín de Luz,
  Editorial, Angelical, the graduation and baptism demos and the open phone menu (#1501, #1502,
  #1514, #1517, #1519, #1522, #1525, #1526, #1527, #1531, #1534).
- Landing: the footer Instagram link points to the active profile and the demo names keep their
  words whole under the thumbnails (#1557, #1560).

## [0.96.0] - 2026-12-23

Leaves Ventas as the only sales screen, takes back unused referral credit when an order is cancelled
and points the map buttons of four invitations at the exact venue. One database migration.

### Added

- Commercial: a new order shows who recommended the client with the code already filled in; the code
  sent with the order decides who receives the credit, and an unknown code is refused (#1479).
- Security: the reports of blocked content keep the blocked keyword and the origin of the file that
  caused it, without paths or free text (#1489).

### Changed

- Commercial: the client card proposes «Marcar como pagada y entregar» only when the order is paid,
  its data is complete and its invitation is published (#1479).
- Dashboard: the client screen moves to `/dashboard/ventas` and shows the origin of each folio; the
  menu entry «Comercial» becomes «Números» (#1492).
- Agents: a Claude Opus subagent with a clean context reviews every Claude pull request (#1481).
- Tracking: the metric cut-off dates of v0.95.0 are documented (#1486).

### Removed

- Dashboard: the previous sales screens (the quick-sale Ventas, Fichas, Pedidos and Comercial ›
  Ventas) and the parts only they used; their addresses redirect to the new screen. The dashboard no
  longer has a form to add a client without an order or to write a client's city and country
  (#1492).

### Fixed

- Commercial: cancelling an order takes back the referral credit it gave and that was not spent; the
  migration `20261222180000_cancel_retires_referral_credit.sql` updates the function that cancels
  (#1480). The privacy notice and the referral message say so (#1483).
- Tracking: the stages of a lead reach Meta when its card has no phone, matched by the linked client
  or the ad click, only with marketing consent (#1487).
- Security: the content policy allows the regional Google Analytics collector and the error beacon
  of the Meta Pixel (#1488).
- Dashboard: signing in again from an old sales address comes back to the same client, and «Ventas»
  and «Números» show their icons in the menu (#1495).
- Invitations: the map buttons of nancy-y-jacobo, daniela-y-david, valeria-hernandez and yireh-ana
  open the exact place; guests see it once each invitation is published in Production. A newly sold
  invitation with a map search now fails the tests (#1491, #1493).

## [0.95.0] - 2026-12-22

Adds one screen to follow and charge each client, lets a confirmed order move forward without a
deposit and reports to Meta only the leads who accepted marketing cookies. One database migration.

### Added

- Dashboard: «Ventas» opens a new screen that shows each client once, with what they owe and the
  next action; it registers orders and payments, edits, cancels, quotes and opens the sales tools.
  The previous screens stay under «Vistas anteriores» (#1472, #1473, #1474).
- Commercial: a client's permission for ads can be withdrawn from the client screen when they ask by
  email or WhatsApp (#1476).

### Changed

- Orders: a confirmed order can issue the data link, create the invitation draft and advance without
  a payment; the migration `20261222010000_order_draft_without_deposit.sql` updates the function
  that creates the draft (#1465).
- Commercial: the panel is split into Ventas, Números, Demos and Técnico, each with its own reads
  (#1466); Números opens with the weekly funnel, from spend and conversations to orders (#1461).
- Commercial: registering a sale with the folio of a lead moves its card (#1470).
- Tracking: a lead created from a WhatsApp click keeps the visitor's answer to the cookie banner,
  and only those who accepted are reported to Meta; the privacy notice says so (#1469).
- Tracking: the daily Meta job stops collecting the organic reach of Facebook and Instagram (#1467).
- Agents: the guide states which repository owns social publishing (#1463).
- Dependencies: Cormorant Garamond 5.3.1 (#1450).

### Fixed

- Dashboard: listing the invitation data to review, creating the private data link and opening it no
  longer fail with an error 500 (#1475).
- Commercial: sales figures leave out cancelled orders, quotes, past sales and test records, and
  leads are counted by their current stage (#1459).
- Sales: a retry does not duplicate a sale or a payment, amounts such as «1.899» are read correctly,
  people with the same name are kept apart, and an email and a phone from two clients ask whose sale
  it is (#1464, #1468).
- Commercial: a sale does not move the card of another client, and leads sent straight to an order
  count as qualified (#1462, #1471).
- Tracking: a first visit that accepts cookies is counted without reloading the page; visits and
  opening rates from before this release are not comparable (#1460).
- Tooling: starting or closing a Git safety session requires its name, and Dependabot bumps of one
  package are accepted (#1455).

## [0.94.0] - 2026-12-21

Rebuilds the home page around one path, see a demo and open WhatsApp, and redesigns the first screen
of eight demos. No database migrations.

### Added

- Invitation: the keepsake pass prints the entry QR on its stub when `checkInQr` is on; the Joyero
  demo turns it on (#1437).
- Demos: an unavailable demo address offers a link to the other demos (#1440).

### Changed

- Landing: the home page is eight short sections, from the demos to one WhatsApp button; the old
  showroom, promo band, contact section and their styles and images are removed (#1440).
- Landing: the cover and the price card share one payment promise, «Sin anticipo: pagas al aprobarla
  terminada» (#1454).
- Demos: new first screens for Serenata, Brisa, Añil, Hacienda, Angelical, Joyero, Angelical
  ilustrada and El siguiente capítulo; client invitations keep theirs (#1426).
- Themes: the editorial and premiere-floral itineraries share one recipe with identical output
  (#1439).
- Tracking: the unused writer of the phone match key is removed; stored keys are still read until
  they expire or consent is withdrawn (#1443).
- Dependencies: Astro 7.5.1, Vite 8.4.4, Wrangler 4.173.1, two font packages and the development
  tooling group (#1448, #1449, #1451, #1452).

### Fixed

- Guests: the import accepts country names such as «México» or «USA» in the País column, and an
  empty second phone column no longer erases the phone (#1444).
- Memories: keyboard focus stays inside the sheet and moves to the steps line after «Subir más»
  (#1445).

### Tests

- Landing: a quality pass covers the renewed home page (#1453).
- API: the intake delete test runs the real admin authorization (#1446).

## [0.93.0] - 2026-12-20

Adds the /album-qr and /pase-qr product pages, opens WhatsApp directly from every landing button and
lets hosts print one QR per guest. No database migrations.

### Added

- Guests: hosts who send printed invitations can print one cut-out per guest with their name, their
  own QR and its address, from the guest list options; the door scanner reads these links too
  (#1419).
- Landing: the /album-qr and /pase-qr product pages, prerendered and usable without JavaScript;
  `album-qr`, `pase-qr` and `puerta` are reserved and cannot be invitation slugs (#1430, #1432).
- Landing: a floating cookie card with «Aceptar» and «Configurar»; «Rechazar» lives in the
  preferences dialog (#1421).

### Changed

- Landing: every WhatsApp button of the landing and the demos opens the chat at once; the «Aparta tu
  fecha» form and `POST /api/leads/capture` are removed (#1420).
- Landing: standard delivery reads «2 a 3 días hábiles» in the package card, the FAQ and the terms;
  the customer form accepts up to 15 photos (#1428).
- Themes: the sacramental presets and the three storybook presets share one set of section mixins;
  published invitations render the same (#1434, #1435).
- Themes: style rules that no component renders are removed (#1433).

### Fixed

- Dashboard: display figures and headings load Playfair Display instead of the fallback serif
  (#1436).
- Operations: the local Worker check expects the memories upload origin when it is configured
  (#1431).

### Security

- Backups: the critical Production backup gives each account a random password at restore time, so
  no password is stored in the copy (#1425).

### Tests

- Tracking: the first-event `_fbp` cookie write and its consent gate have unit tests (#1429).

## [0.92.0] - 2026-12-18

Sells one package, «Invitación Completa», and speaks to landing visitors in «tú». No database
migrations.

### Added

- Pricing: a single package, «Invitación Completa», replaces the three previous ones, with two
  optional extras of $299 each. Its regular price is $2,299 MXN and its promotional price $999; the
  previous entry package was $1,899 and $999. Retired packages stay valid for existing orders and
  past-sales imports (#1417).
- Testing: 14 dashboard and memories endpoints have authorization tests (#1414).

### Changed

- Landing: the marketing pages speak to visitors in «tú»; invitations, RSVP and the host dashboard
  keep «usted» (#1417).
- Workflows: a version-only bump of `package.json` no longer runs the whole Jest suite on commit
  (#1411).

### Fixed

- Tracking: the first Meta server event of a visitor who accepted cookies carries the `_fbp` value
  that the Pixel uses (#1418).

### Security

- Photos: an upload whose real type differs from the declared one is rejected, and a malformed body
  answers 400 instead of a server error (#1413).

## [0.91.0] - 2026-12-15

Measures real visits and demo openings, enforces the site Content-Security-Policy, publishes the
Serenata demo and lets the panel load past sales from a sheet. One database migration
(`20261215120000`), applied to Production before this version is activated.

### Added

- Tracking: the first tap that opens a demo envelope is stored, and the commercial report shows an
  «Aperturas» column per demo (#1407).
- Demos: the Serenata XV demo is public, with music and venue map links (#1381).
- Sales: past sales load from a CSV sheet, with a dry run first, in the dashboard panel and through
  `pnpm sales:past` for Local and Preview (#1401, #1404).
- Itinerary: the Spanish clock format works on every list variant; it is off by default (#1377).
- Workflows: merging to `main` starts the Production upload, which waits for Repository CI, and a
  second approval activates the uploaded version and runs the domain smoke (#1361, #1379, #1380).

### Changed

- Tracking: Cloudflare Web Analytics counts only real Production visits, so its figures are not
  comparable with those of earlier versions (#1405).
- CI: version-only bumps and an identical `main` tree reuse existing evidence (#1362, #1388).
- Testing: the door has browser coverage for QR scanning, phone profiles, the WhatsApp browser and
  cut or slow networks (#1390, #1396, #1398, #1400).
- Dependencies: Astro 7.4.14, Vite 8.4.2, Wrangler 4.171.1 and tooling updates (#1366, #1382, #1383,
  #1384, #1385, #1386).

### Fixed

- Tracking: an over-long UTM or referrer is shortened instead of losing the event (#1406).
- Demos: Brisa moves to 13 November 2027 and Hacienda to 19 February 2028; copy, names, music and
  style labels are corrected across the demos (#1369, #1371, #1375, #1376).
- Invitations: the countdown no longer clips its seconds on narrow phones, including
  `olivia-y-antonio` (#1372).
- Layout: the header and the music player respect phone safe areas (#1378).
- Consent: the cookie banner is shorter on phones, with 44 px touch targets (#1370).

### Security

- The site enforces its Content-Security-Policy instead of only reporting violations (#1334).

## [0.90.0] - 2026-12-12

Adds the Añil wedding demo and makes the upload button of the demo invitations open a demo album
instead of a 404. No database migrations.

### Added

- Demos: a new wedding demo, Añil, at `/anil`, with its own monogram in the silver-thread reveal
  (#1358).

### Fixed

- Memories: «Subir fotos y videos» in a demo invitation opens a demo album at `/r/demo-*`. Files
  stay in the browser and nothing is stored (#1363).

## [0.89.1] - 2026-12-11

Fixes stacked sections in invitations so tall pinned sources stay fully visible and later sections
paint above them, and corrects two `nancy-y-jacobo` details. No database migrations.

### Fixed

- Invitations: a stack source taller than the viewport pins by its bottom edge, so its end is never
  hidden (#1354).
- Invitations: sections after a stack pair paint above the pinned source, so the photos QR of
  `nancy-y-jacobo` shows when a guest link renders the personalized pass (#1355).
- Invitations: `nancy-y-jacobo` shows the corrected farewell time and groom's mother name (#1353).
- CI: the production smoke retries GitHub status calls after it passes (#1352).

### Changed

- Provision: the release hash baseline records the new `nancy-y-jacobo` package hash.

## [0.89.0] - 2026-12-11

Opens the Nancy y Jacobo memories album, fixes the framed-scene countdown and refreshes its WhatsApp
preview. No database migrations.

### Added

- Invitations: `nancy-y-jacobo` shows its «Álbum de recuerdos» section (#1346).

### Fixed

- Invitations: the framed-scene countdown fills as it scrolls in, and `nancy-y-jacobo` gets a
  lighter WhatsApp share image (#1347).
- Invitations: the venue map plate follows the address in DOM order, so «Copiar» gets focus before
  «Ver mapa» (#1344).

### Changed

- Provision: the release hash baseline records the new `nancy-y-jacobo` package hash (#1348).
- Docs: the release checklist runs the hash baseline check and refresh (#1345).

## [0.88.0] - 2026-12-11

Publishes the Nancy y Jacobo wedding invitation and requires a modern reveal for new invitations. No
database migrations.

### Added

- Invitations: the `nancy-y-jacobo` wedding invitation at `/boda/nancy-y-jacobo`, published with a
  provisional reception map (#1338, #1339, #1340).
- Invitations: `defineCanonicalInvitation` rejects a legacy reveal in new canonical invitations
  (#1337).

### Changed

- Styles: shared a11y mixins and removal of unused SCSS; published invitations keep their look
  (#1335).
- Scripts: preparation checks detect inline SVG logos and link prepReadiness states (#1333).
- Testing: the prueba-celebra Production reset runs as one command (#1327).
- Provision: the release hash baseline records the hashes already released to Preview and Production
  (#1340).
- Docs: invitation creation contract, reference-to-variant step, no-copy rule and motion benchmarks
  (#1328, #1330, #1331, #1332, #1336).

## [0.87.2] - 2026-12-09

Lets the Production QA guest-write suite finish and lets agents run the post-release domain smoke.
Test tooling and CI only. No database migrations.

### Fixed

- QA: the Production write fence tolerates the Cloudflare Web Analytics beacon, and
  `run-qa-canary.mjs` drops the literal `--` so `-g` filters work (#1322).

### Changed

- CI: the Production domain smoke runs from its own `domain-smoke.yml` workflow, and
  `db:prod:backup` writes a receipt without backup content (#1323).

## [0.87.1] - 2026-12-09

Points the Production QA harness at the www origin so the fenced prueba-celebra guest-write suite
can run in Production. Test tooling only. No database migrations.

### Fixed

- QA: the Production target of the QA harness uses https://www.celebra-me.com, and
  `pnpm qa:prueba-celebra:prod-env` sets up its local keys (#1318).
- Tests: visual parity warms every route before timed captures to avoid timeouts (#1315).

## [0.87.0] - 2026-12-08

Adds the permanent QA invitation /xv/prueba-celebra with its reset, read-only canary and fenced
guest-flow write mode, and drops unused styles and exports. No database migrations.

### Added

- QA: permanent test invitation /xv/prueba-celebra with a managed test host, an is_test seed and a
  reset script that runs in Production only through reviewed prod:apply patches (#1306, #1307).
- QA: the invitation pass shows its QR; the memories card stays off until the Production memory
  space exists (#1308, #1312).
- QA: agent writes are fenced to the QA invitation's guest flows, with a write suite that matches
  the RSVP envelope (#1310, #1311); the read-only canary locators are fixed (#1309).
- Scripts: generate hybrid post-quantum keys for offsite backups (#1285).

### Changed

- Styles: remove 18 unused SCSS token variables (#1297).
- Lib: drop exports without importers flagged by knip (#1298).
- Dependencies: testing, tooling, typescript-eslint and @inquirer/prompts updates (#1300–#1303).

## [0.86.0] - 2026-12-06

Makes the guest import accept the simple headers a host types (Nombre, Teléfono, Personas, Niños)
and defaults phones without a country code to +52. No database migrations.

### Changed

- Guests: the import recognizes simple headers and uses +52 when a phone has no country code; the
  example in the paste box shows the new columns (#1289).
- CI: pull requests that change the guest dashboard run the guest import and mobile walkthrough
  flows (#1294).
- Docs: the agent guide states the canonical Production domain (#1293).

## [0.85.0] - 2026-12-06

Lets the host take back a recorded door entry, adds a printable guest list for the door and fixes
the privacy line of Naomi's memories card. Includes one additive database migration
(`20261206120000_guest_door_void_check_in`).

### Added

- Door: the host can remove a recorded entry from the dashboard and door staff can undo their last
  entry (#1288); the host can print the guest list for the door (#1287).
- CI: upload-only mode for the Preview deploy (#1283).

### Changed

- Invitations: Naomi's memories card says only her family will see the photos (#1286).
- Memories: the capacity planning notice assumes 8 photos and 2 videos per typical guest; enforced
  limits are unchanged (#1280).
- Tooling: database and provisioning scripts are split by responsibility (#1276, #1275).
- Docs: rehearsal-before-merge rule and PR checkbox (#1284), consolidated agent report samples
  (#1281) and the folio 3D turn preset contract (#1277).

## [0.84.0] - 2026-12-05

Adds door check-in for event staff (pass QR codes, host door link, traffic-light scanner and manual
check-in), photo challenges and a step-by-step guest upload page for the memories QR album, and
finishes the hacienda birthday demo. Includes one additive database migration
(`20261204120000_guest_door_check_in`).

### Added

- Door: check-in with pass QR codes and a host door link (#1248), full-screen traffic-light check-in
  (#1252), QR hand-off from a computer to a phone (#1254), webcam off on computers (#1257) and
  manual check-in from the full guest list (#1260).
- Invitations: the guest door code opens from a compact pass (#1264) and Naomi's invitation gets its
  memories card (#1250).
- Memories: three-step guest upload page (#1251), photo challenges, medals and tips (#1259),
  phone-sized upload screens (#1265) and Celebra-me promotion on the expired QR page (#1233).
- Demos: the memories QR section as an optional add-on in every demo (#1234, #1238), the finished
  hacienda birthday demo (#1240) with its own dress-code photos (#1249), and chapter cadence in the
  editorial demo (#1245).

### Changed

- RSVP: framer-motion is replaced with native CSS animations (#1230).
- Invitations: static demos are served with one database read (#1253); the door pass seat count is
  its largest element (#1268).
- Invitations: maripau-charles is unpublished by owner decision (#1242).
- Tooling: sanitize-html is replaced with an in-repo sanitizer (#1256), the button type rule moves
  to ESLint and sass is dropped (#1255), dead scripts are pruned (#1258), commit-hook Jest is capped
  (#1273), scheduled monitors run without a full install (#1224) and the disposable DB template is
  cached (#1221).
- Docs and skills: motion benchmarks and the pinned stack recipe (#1237, #1271, #1272, #1274),
  skills reorganized (#1243, #1244), production window by gates (#1236).
- Release: v0.83.0 back-merged from main into develop (#1228).
- Tests: door check-in paths (#1262), memories photo optimization (#1267) and the mask reveal scene
  branch sync (#1246).

### Fixed

- Door: check-in stays usable on mobile data (#1266); camera, wake lock and stats limits are
  hardened (#1270).
- Memories: honest challenge copy (#1261, #1263) and progress kept in step across tabs (#1269).
- Invitations: the victoria-y-roberto memories section is restored (#1229); RSVP fields play their
  entrance on viewport entry (#1239).
- Demos: showroom descriptions match the WhatsApp bot (#1241); hacienda floating quote gets a
  motion-safe exit and focus ring (#1247).

### Security

- Dev dependencies cross-spawn and glob are bumped past Dependabot alerts (#1235); the Supabase,
  Vercel and Cloudinary connectors are denied to agents in this repo (#1231, #1232).

## [0.83.0] - 2026-12-03

Finishes the angelic presence baptism demo, applies review fixes to the Celestial demo and preloads
invitation fonts so the cover no longer swaps typefaces. No database migrations.

### Added

- Demos: venue photos in the joyero ceremony and reception cards (#1216) and a photo for the
  fictional hotel in its lodging card (#1213).
- Demos: approved instrumental music in the celestial-blue XV demo (#1211).

### Changed

- Demos: the angelic presence baptism demo is finalized (#1222).
- Invitations: latin fonts and local profile font sheets are preloaded (#1212, #1214).
- Tests: Jest is split into node and jsdom projects (#1220).
- Release: v0.82.0 back-merged from main into develop (#1215).

### Removed

- Invitations: the expired memories section is removed from the victoria-y-roberto definition
  (#1219). It is not applied to Production in this release.

### Fixed

- Demos: Celestial review fixes (#1218) and a sharper, refined thank-you portrait (#1223).
- Hero: the hacienda night-arch name is painted in gold (#1217).
- SEO: demo preview subjects are centered in the WhatsApp square crop (#1225).

## [0.82.0] - 2026-12-01

Adds a cancelled status and audited corrections to the quick sales panel, music to two XV demos and
a gold-on-night celestial pass. Requires database migration `20261201120000_sale_corrections`, which
only adds objects; apply it before activating this Worker version.

### Added

- Dashboard: quick sales gain a cancelled status (also when registering a past sale), audited
  lowering of a paid sale's price, courtesy sales at $0 and customer name edits (#1205).
- Demos: approved instrumental music in the XV jewelry-box demo (#1206) and the approved original
  waltz in the enchanted-rose demo (#1207).

### Changed

- Demos: the XV jewelry-box demo gets a refined envelope and pass, and a dress-code section with an
  inspiration gallery and a clear color to avoid (#1202).
- Invitations: the celestial keepsake pass gets a gold-on-night stub (#1204).
- Release: v0.81.0 back-merged from main into develop (#1203).

### Fixed

- Database: the Supabase CLI guard denies unrecognized writes to remote targets (#1200).
- Demos: envelope reveals show the demo guest name again (#1202).

## [0.81.0] - 2026-11-30

Adds the Joyero XV demo and three keepsake passes, shows dashboard commercial dates in one business
time zone and moves shared runtime code into clearer modules. No database migrations.

### Added

- Demos: the Joyero XV demo (#1190).
- Invitations: serenata (#1193), comunión (#1191) and hacienda (#1187) keepsake passes.

### Changed

- Invitations: the angelical keepsake pass is refined (#1189).
- Runtime: http, authorization and Supabase primitives move to `src/lib/server` (#1194); middleware
  stages and invitation editor panels are split into modules (#1185); scheduled crons are delegated
  and the guest table import cycle is broken (#1178).
- Commercial: customer lead DTOs and intake asset input are shared (#1179).
- Build: jest-dom, stylelint and the Supabase CLI move to new major versions (#1196).
- Docs: Ivanna's eight approved demo photos and looks (#1182).
- Release: v0.80.0 back-merged from main into develop (#1192).

### Fixed

- Dashboard: commercial dates show in one business time zone (#1195).
- Invitations: rose and angelical keepsake pass text meets WCAG AA contrast (#1197).

## [0.80.0] - 2026-11-30

Fixes the quick sales list at `/dashboard/ventas` and adds the keepsake pass styles. No database
migrations.

### Added

- Invitations: the personalized-access keepsake pass gains a variant with 8 pass styles (#1171).

### Changed

- Invitations: the celestial (#1173) and brisa (#1175) keepsake passes are refined, and the
  editorial (#1176) and rose (#1177) passes are redesigned.
- Docs: jewelry-box demo persona and photo prompts (#1169), and the Ivanna demo session restyled as
  a classic XV gala (#1172).
- Release: v0.79.0 back-merged from main into develop (#1174).

### Fixed

- Dashboard: the quick sales list no longer fails with a server error, because the customer embed
  now names its foreign key; the confirmed-sales customer list gets the same fix (#1180).
- Landing: the showroom and legal page WhatsApp buttons are styled (#1170).

## [0.79.0] - 2026-11-30

Adds the quick sales registry to the dashboard and hands host credentials over when an invitation is
marked paid. Includes one database migration (`20261129120000_quick_sale_registry.sql`).

### Added

- Dashboard: quick sales registry at `/dashboard/ventas`, with promotional price and sale origin
  (#1155).
- Dashboard: marking an invitation paid can hand over new host credentials (#1148).

### Changed

- Commercial: QA test sales are dropped from customers that have confirmed sales (#1156).
- Invitations: the dress code renders only as a standalone section (#1153), and below-fold section
  CSS loads from a deferred sheet (#1147).
- Governance: task and review lanes replace the numbered lanes (#1154).
- Dashboard: MXN and today formatters are shared instead of copied per component (#1157).
- Tests: the Preview content probe maps the dress code section kind (#1158) and mirrors the dress
  code placement in the public section order (#1165).
- Release: v0.78.1 back-merged from main into develop (#1152).

### Dependencies

- React and React DOM with `@types/react` (#1164), `@supabase/supabase-js` 2.119.2 (#1162), wrangler
  4.166.0 (#1159), `@axe-core/playwright` 4.14.0 (#1163) and the tooling group (#1160).

## [0.78.1] - 2026-11-27

Lightens invitation pages and documents the supported browser baseline. No database migrations.

### Changed

- Performance: invitation images request sizes closer to the mobile slot, fonts load only the latin
  subset, and the thank-you section loads lazily (#1145).
- Performance: RSVP loads framer-motion through strict LazyMotion, so the full bundle is never
  imported (#1144).
- Docs: the web platform browser baseline policy is documented (#1143).

## [0.78.0] - 2026-11-24

Publishes the new regular package prices and names on the landing, fixes old guest links and the
Adriana e Israel copy, and hardens the dashboard and the guest import. No database migrations.

### Changed

- Landing: the regular package prices are 1,899, 2,299 and 2,999 MXN; promotional prices do not
  change (#1138).
- Landing: package names match the WhatsApp Business catalog (#1133).
- Performance: the public tracking client no longer loads Zod (#1123), and RSVP and the dashboard
  toast load framer-motion through LazyMotion (#1127).
- Dashboard: the import, user and asset dialogs use the shared modal, with focus trapping and Escape
  handling (#1129).
- Provisioning: guests are read in pages, and a storage probe that fails blocks the import until it
  succeeds (#1128).
- Dependencies: Astro platform group (#1096), tooling group (#1099), Sass (#1100), Knip (#1098) and
  Testing Library (#1097) updates.
- Code and tests: shared helpers replace duplicates (#1130, #1132), unused exports are removed
  (#1135), and end-to-end checks and CI timeouts are tightened (#1126, #1131, #1136, #1137).

### Fixed

- Invitations: guest links of the old Adriana e Israel slug redirect to the public guest path
  instead of a 404 (#1122).
- Invitations: Adriana e Israel uses couple wording and the corrected family name (#1139, #1140).
- Dashboard: edits and the selected customer are kept while a request is pending (#1124).
- Dashboard: guest search quotes its values, and storage calls have a deadline (#1125).
- Demos: the Celestial hero photo plays its entrance (#1134).

## [0.77.6] - 2026-11-24

Lets the production write accept the Adriana e Israel rename. No database migrations.

### Fixed

- Provisioning: the pre-write revalidation accepts a live row on one of the package's previous slugs
  when its managed identity matches exactly, instead of failing as PLAN_DRIFT.

## [0.77.5] - 2026-11-24

Lets production apply the Adriana e Israel rename. No database migrations.

### Fixed

- Provisioning: production applies a slug rename when the package's previous slug has an active row
  with the same managed identity, keeping the R2 objects under the old prefix (#1114).
- Provisioning: the production preflight now shows rekey errors instead of a generic message
  (#1114).

## [0.77.4] - 2026-11-23

Publishes Maripau Charles' XV invitation and moves Adriana e Israel to its new slug. No database
migrations.

### Changed

- Invitations: Maripau Charles gets the redesigned XV invitation with shared vellum variants (#1102)
  and is ready to publish (#1106).
- Invitations: Adriana e Israel drops the quote band and moves to `adriana-e-israel` (#1107).
- Provisioning: a verified rekey can keep the R2 objects stored under the old slug (#1108).
- Provisioning: a metadata repair after a verified rekey keeps the old slug's objects (#1109), and a
  verified rekey can upload changed assets under the new slug (#1110).
- Provisioning: the release hash baseline records both invitations as applied to Preview (#1111).

## [0.77.3] - 2026-11-23

Updates Adriana e Israel's photos and ceremony details. No database migrations.

### Changed

- Invitations: Adriana e Israel gets the new hero, quote and thank-you photos (crossfades turn off
  with reduced motion), a one-column framed footer, and the ceremony at 17:00 in Claveles 291, Las
  Flores Sur, Santa Lucía del Camino, with short Maps links for both venues (#1101).

## [0.77.2] - 2026-11-21

Sends the shared Adriana e Israel link to the published invitation. No database migrations.

### Fixed

- Invitations: `/adriana-e-israel` and `/boda/adriana-e-israel` answer with a permanent redirect to
  `/adriana-y-israel` (#1092).

## [0.77.1] - 2026-11-21

Adds the background song to Adriana e Israel's invitation. No database migrations.

### Added

- Invitations: Adriana e Israel plays "Regalo de Dios" on saxophone with the equalizer control
  (#1087).

## [0.77.0] - 2026-11-21

Adds the Maripau XV invitation and polishes Adriana e Israel's share card, reveal and program. No
database migrations.

### Added

- Invitations: the Maripau XV invitation (#1082).

### Fixed

- Invitations: Adriana e Israel shares a 1200×630 couple photo, keeps the reveal text clear of the
  monogram at every viewport, and scrolls smoothly back up through the pinned program (#1083).

## [0.76.1] - 2026-11-20

Finishes the Adriana e Israel wedding invitation with its indigo stationery revision. No database
migrations.

### Changed

- Invitations: Adriana e Israel gets its indigo stationery revision across every section, with the
  shared jewel-box variant styles moved into a reusable styles module (#1078).

## [0.76.0] - 2026-11-20

Ships Camila Beltrán's client rounds four to seven, her cinematic hero entrance, and the new Adriana
e Israel wedding invitation. No database migrations.

### Added

- Invitations: the Adriana e Israel wedding invitation with its silver-thread reveal (#1051).

### Changed

- Invitations: Camila Beltrán opens with a cinematic hero entrance (#1063).
- Invitations: Camila Beltrán round four brings a livelier rose-gold palette, a rose ornament,
  larger cover lettering and date, an animated countdown, and the client's dress-code, gifts and
  adults-only copy (#1067, #1068, #1069).
- Invitations: Camila Beltrán round five updates the itinerary, family message and reply pill, and
  opens the gallery with the full-length portrait (#1070, #1071).
- Invitations: Camila Beltrán gallery photographs rise into view as the page scrolls (#1072, #1073).

### Fixed

- Invitations: the opening envelope is no longer skipped on phones; it is marked as opened only
  after the guest really opens it (#1067).

## [0.75.0] - 2026-11-18

Applies two requested adjustments to Camila Beltrán on phones. No database migrations.

### Changed

- Invitations: Camila Beltrán shows its gallery at full width on phones, spread over two screens,
  and uses the quiet equalizer music control (#1061).

## [0.74.0] - 2026-11-18

Ships the second design round for Camila Beltrán and Daniela Yáñez's requested adjustments to
daniela-y-david. No database migrations.

### Changed

- Invitations: Camila Beltrán round two refines the envelope, palette, photographs and sections, and
  fits every section to the viewport on phone, tablet and desktop (#1045).
- Invitations: Camila Beltrán plays «A Thousand Years» by Christina Perri as its song (#1054).
- Invitations: daniela-y-david keeps a single gallery photograph and shows the reserved places on a
  perforated framed pass (#1050).
- Invitations: the floating RSVP button and the footer reply link now track the RSVP section by
  measuring its position, so they keep working on every invitation when that section remounts
  (#1045).

## [0.73.1] - 2026-11-14

Turns on the photo-sharing add-on for Valeria Hernández. No database migrations.

### Changed

- Invitations: Valeria Hernández shows its photo-sharing card on the published page now that the
  add-on is paid; publishing requires the memories space in each environment (#981).

## [0.73.0] - 2026-11-14

Applies client requests to Yireh Ana and Valeria Hernández, marks unread guest messages in the host
dashboard, and hardens deploy-run detection in the daily Production window. No database migrations.

### Added

- Dashboard: guest messages show a «Mensaje nuevo» badge until the host opens them (#969).

### Changed

- Invitations: Yireh Ana adds send-off bows to the envelope opening, inks the quote in fewer swipes,
  pins the itinerary for two screens instead of three and shows the monogram in the footer (#971,
  #973).
- Invitations: Valeria Hernández applies the client's requests (#972) and styles the photo-sharing
  card as a disco photo pass, still hidden in the published page (#976).

### Fixed

- Operations: the daily Production window detects the dispatched deploy run by id and head SHA
  (#968).
- RSVP: public-event RSVP submissions are refused when the invitation is unavailable, as
  personalized ones already were (#969).

## [0.72.0] - 2026-11-13

Adds the background song, a gallery scroll cue and a new dress-code reference image to Valeria
Hernández. No database migrations.

### Added

- Invitations: Valeria Hernández plays its background song and shows a subtle scroll cue in the
  photo-booth gallery (#959).

### Changed

- Invitations: Valeria Hernández uses a new dress-code reference image (#959).
- Governance: the Claude bridge may run `invitation:release` (#961).

### Fixed

- Invitations: the music-player equalizer stays steady during visual captures (#959).

## [0.71.0] - 2026-11-13

Ships the third client round of Yireh Ana and the cherry disco redesign of Valeria Hernández. No
database migrations.

### Added

- Invitations: Valeria Hernández becomes a cherry disco night (#939), with a mirror-ball-route
  location scene and an album dusk shift (#941).
- Invitations: shared `satin-ribbons` ornament set, opted into only by Yireh Ana (#940).

### Changed

- Invitations: third client round of Yireh Ana — single-screen hero, always-visible footer with a
  closing phrase, neutral RSVP step titles, envelope and location polish (#940).
- RSVP: the stepped flow keeps the chosen answer marked when the guest goes back, and choosing it
  again moves on (#940).

### Fixed

- Ops: the post-deploy smoke reports unpublished catalog invitations as pending content instead of
  failing (#955).

## [0.70.0] - 2026-11-12

Adds the order lifecycle, stage board and event agenda to the dashboard, keeps hosts signed in,
publishes the Valeria Hernández invitation and moves Naomi's RSVP deadline. Includes migrations
`20261110130000` (order payments and stages, expand) and `20261111230000` (order-settled Meta
event); the two `20261110100000`/`20261110120000` migrations only release archived Preview data.

### Added

- Dashboard: orders track their full lifecycle with payments and stages (#907); Pedidos is the
  single place for orders (#905), with a stage board and an event agenda (#935).
- Guests: adult and child counts by summary category (#934); invitations show children on demos, an
  adults-only pass line and child totals (#890).
- Tracking: an order-settled Meta event and a Pixel environment lock (#908).
- Invitations: Valeria Hernández XV invitation (#910) and the second client round of Yireh Ana
  (#909).
- Demos: the Enchanted Rose demo is redesigned with a jewelry-box finish (#906); the angelic baptism
  demo is redesigned (#787).
- Release: release checks are required before Worker upload and activation (#893); the data
  prerequisites gate verifies metadata roles, pending password changes, a wider scanner scope and
  the JSON shapes and storage objects readers assume (#896, #898, #899, #911, #924); a guarded
  Preview admin bootstrap (#917); the login alias is rechecked before each release (#919);
  `prod:window` runs the daily production window (#932).

### Changed

- Dashboard: commercial reports move off the sales tab and deposit fields are clarified (#901).
- Invitations: the Valeria Hernández cherry disco invitation is polished (#922); the storybook-blush
  base envelope is retired (#925).
- Docs: owner-only production steps and docs index (#916, #928); Destenid Sofía preparation sheet
  (#891); Local/Preview autonomy rules (#930); worktree lanes (#921, #936).

### Fixed

- Invitations: Naomi Huerta's invitation asks guests to confirm before Friday 20 November (#915).
- Auth: hosts stay signed in and are no longer asked for MFA repeatedly (#903); a 401 from a direct
  panel fetch redirects to login (#904); a failed login alias check names the HTTP status (#929).
- Database: the order payments migration passes the initial-revoke proof and is registered as expand
  (#923, #926).
- Invitations: the timeline-paper itinerary shows times in Spanish ("5:30 p. m.") (#937).
- Demos: the floating quote keeps its room and uses palette tokens (#885).
- Release: historical invitation patches require verification (#897); the active package hash
  baseline is updated (#894); invitation note deletions compare from the merge base (#913); the
  deploy check accepts an inactive no-traffic smoke when the same SHA has a successful run (#920);
  the Worker-first guard exempts only reviewed Auth and tracking patches that do not depend on the
  Worker, while invitation content patches stay guarded (#946).
- Tracking: a blank `lead_code` is dropped before an event is stored (#943).
- Production data: blank tracking lead codes are cleared and Auth accounts without an application
  role are removed (#943, #945); the Thank You prerequisite verifies the approved variants (#947);
  the nine Production data prerequisites are marked verified (#948).
- Preview data: the archived wedding slug, identity constraints and asset paths are released (#892,
  #900); the login alias backfill is marked verified (#895).
- Visual: capture images decode synchronously so full-page frames match (#918).
- Agents: forwarding and dispatch permissions with read-only prefixes (#931).

## [0.69.2-beta.1] - 2026-11-05

Sizes the `/xv/andrea` hero arch to the accepted portrait. No migrations.

### Changed

- Invitations: Andrea's gold hero arch follows the 1122 × 1402 portrait's own proportion on mobile
  and desktop, so no beige strip shows inside the arch (#842).

## [0.69.1-beta.1] - 2026-11-05

Refreshes the photos of the `/xv/andrea` invitation with the third round of owner-selected sources.
No migrations.

### Changed

- Invitations: Andrea's ten invitation photos are replaced with the third-round sources, each role
  kept distinct and the hero centered; the mobile and desktop visual references are re-accepted
  (#829).

## [0.69.0-beta.1] - 2026-11-05

Lets hosts reserve part of a guest's passes for children. Requires migration
`20261105120000_guest_children_in_party`, already applied in Production.

### Added

- Dashboard: guests can include children within their passes («+ Incluye niños» / «De ellos,
  niños»); adults are derived from the total, and the guest list, import and export gain a «Niños»
  column with children totals (#828).
- Invitations: the access pass and the editorial cover show the adults/children breakdown, the RSVP
  asks how many children attend (capped by the guest's children allowance) and the default WhatsApp
  message names adults and children; custom templates keep `{guestCount}` (#828).
- Database: guests store `max_allowed_children` and `children_count`, and `submit_guest_rsvp_public`
  now takes a twelfth argument `p_children_count` (#828).

### Fixed

- Guests: children are validated in the RSVP and guest forms — an over-limit RPC error returns a
  Spanish 400, empty or invalid children values are rejected, and lowering passes below the stored
  children cap clamps it instead of failing (#830).
- Database: the post-apply schema contract verifies the 12-argument `submit_guest_rsvp_public`, and
  a unit test fails when the contract references a dropped function signature (#831).

## [0.68.0-beta.1] - 2026-11-04

Makes the andrea gold bracelet visible on phones. No database migrations.

### Fixed

- Invitations: andrea shows a thicker gold bracelet on five photos (gallery, family, both interludes
  and the staircase album) so it reads at phone width; the closing photo keeps the thin chain, and
  the cover and full-body photos stay without it.

## [0.67.0-beta.1] - 2026-11-04

Applies the naomi-huerta client corrections and the second andrea adjustment round. No database
migrations.

### Added

- Invitations: a gift-tag variant for the gifts section, used by naomi-huerta to fit the registry
  and the cash envelope box in one screen.

### Changed

- Invitations: naomi-huerta shows the full name on the cover, corrects the program times (reception
  at 20:15), adds the cash envelope box and asks for the names of every attendee in the RSVP notes
  step.
- Invitations: andrea applies the second client round: whole sections at every viewport size,
  refined footer, countdown, cues, music and menu, matching pass and RSVP widths, and retouched
  portraits (makeup, dress sparkle and the garden bracelet).

## [0.66.0-beta.1] - 2026-11-04

Applies the first round of client feedback to the yireh-ana invitation. No database migrations.

### Changed

- Invitations: yireh-ana shows a larger centred name with «Mis XV años» on the cover and moves the
  date and venue to later sections; the envelope and send-off fly yellow ribbons instead of
  butterflies; the family section follows the client reference with calligraphy group titles.
- Invitations: yireh-ana sets the countdown between the location and the pass, and re-paces the
  section grounds as paper, mist and night with matted watercolor interludes.

## [0.65.0-beta.1] - 2026-11-04

Sends more customer data to Meta, hashed, to raise the event match quality. No database migrations.

### Added

- Tracking: Meta CAPI events carry the hashed customer country, name and city; lead cities are
  canonicalized against the INEGI 2020 census list, with accent variants.
- Tracking: the Meta customer list CSV adds the state (`st`) and the canonical city.
- Landing: the lead form asks for the city (optional, with suggestions) instead of the celebrant
  names.

### Changed

- Privacy notice: discloses the hashed country and Meta on-device measurement.

## [0.64.0-beta.1] - 2026-11-03

Refines the naomi-huerta invitation scenes. No database migrations.

### Changed

- Invitations: naomi-huerta adds the castle clock, program motifs and paper stock, and fits each
  section to the phone viewport; on phones each venue drawing sits beside its venue.
- Invitations: the shared route map keeps stop labels and the phone entry grid opt-in, so other
  route invitations render as before.

## [0.63.0-beta.1] - 2026-11-03

Registers past clients with customer referral rewards and ships the naomi-huerta invitation updates.
Includes one additive migration, applied in Preview; apply it in Production before deploying.

### Added

- Commercial: register past clients as sales and reward customers who refer new clients. Adds the
  referral columns on `customers`, `leads.is_past_sale` and their functions; the privacy notice
  discloses how referral codes and rewards are processed.
- Invitations: Liverpool gift registry for naomi-huerta.

### Changed

- Invitations: naomi-huerta guest copy rewritten, venue drawings framed, pink and silver palette,
  full-frame hero and the client's song.
- Demos: the hacienda birthday demo is redesigned as a night portal.
- Production apply refuses invitation content until the Production Worker serves its commit, and the
  Production health probe is bounded.
- Dependencies: `astro` 7.4.4, `@astrojs/cloudflare` 14.4.3 and `vite` 8.3.5. The root `vite` pin
  now moves with Astro; leaving it at 8.3.4 installed two copies of vite and left `require("fs")` in
  the Worker bundle, which answered 500 on invitation routes (#760, #770).

## [0.62.0-beta.1] - 2026-11-02

Lets hosts ask each guest for their photos and videos after the event, and refreshes a few
dependencies. Includes one additive migration, already applied in Preview and Production.

### Added

- Guest dashboard: after the event, while the photo upload window is open, hosts can ask each guest
  for their photos and videos one by one through WhatsApp. Adds the nullable column
  `guest_invitations.last_memories_reminder_sent_at`; apply the migration before deploying (#759).

### Changed

- Dependencies: `zod` 4.6.7, plus development tool updates (`knip`, `ts-jest`, `markdownlint-cli2`)
  (#761, #762, #763, #764). The `astro` 7.4.4 bump (#760) was reverted before release because the
  Preview Worker answered 500 on invitation routes.

## [0.61.0-beta.1] - 2026-11-02

Adds the XV invitation for Naomi Huerta with a new blush storybook theme, and reorders the
godparents of Olivia y Antonio by role. No database migrations are included.

### Added

- Invitations: new XV invitation `naomi-huerta` (`/xv/naomi-huerta`) with the `storybook-blush`
  theme preset, published with mobile and desktop page baselines (#756, #757).
- Invitations: the `by-role` godparents layout gains an opt-in hierarchy (leading role, stepped
  secondary roles, optional hairline and stacked phone layout) (#758).

### Changed

- Invitations: `olivia-y-antonio` adds the ring godparents and orders the roles by relevance (#754,
  #758).
- Tooling: the board core runs from the board repository `origin/main` without a tracked pin, and
  sessions are tied to the task lock (#753, #755).

## [0.60.0-beta.2] - 2026-11-01

The shared header also stops jumping on phones: it waits while the browser address bar resizes and
uses wider touch distances before it hides or shows. No database migrations are included.

### Changed

- Tooling: the board core pin advances to the nested subtask tree (#748).

### Fixed

- Header: on mobile the shared header waits 300 ms while the address bar resizes, opens that window
  only on viewport height changes, hides and shows after 64/120 px of touch scroll and fades its
  blur with a transition (#749).

## [0.60.0-beta.1] - 2026-11-01

The shared header no longer jumps while scrolling invitations and demos, and the Meta signal is
cleaner: one ViewContent per package per session, CAPI delivery right after each tracked event and
internal traffic kept out. No database migrations are included.

### Changed

- Tracking: browser conversion events reach the Meta Conversions API right after the tracking
  response, with the scheduled job kept as fallback; `package_viewed` fires once per package per
  browser session; a `super_admin` sign-in or the `https://www.celebra-me.com/interno` link marks
  the device as internal traffic and stops every Pixel, client and server event
  (`https://www.celebra-me.com/interno?salir=1` clears it) (#743).
- Tooling: four generic lanes plus Preview and release (#737), the board keeps only its config and
  launcher (#742) and the board core pin advances (#738, #741, #744, #745, #746); the consent
  withdrawal pgTAP runs in CI and the backup provider filter is documented (#739).

### Fixed

- Header: a fixed 70 px header on desktop and scroll hysteresis stop the shared header from jumping
  on invitations and demos (#740).

## [0.59.0-beta.1] - 2026-10-31

The landing showroom switches demos smoothly and keeps its actions within reach, demos play one song
at a time, and Yireh Ana's share image becomes a square-safe card. The Astro platform moves to Astro
7.4.2 on Cloudflare. No database migrations are included.

### Changed

- Landing: smooth transitions when the showroom switches demos (#725) and showroom actions that stay
  within reach (#726).
- Platform: Astro 7.4.2 with `@astrojs/cloudflare` 14.4.2 and `@astrojs/react` 7.1.2 (#729),
  Wrangler 4.151.3 (#614), `@zip.js/zip.js` 2.24.0 (#615) and tooling updates for commitlint,
  ESLint, `eslint-plugin-boundaries`, `prettier-plugin-astro` and `sass-embedded` (#651).
- Tooling: pre-push requires a body on multi-file commits (#724), the old board implementation is
  removed (#720), f05-plataforma leaves the lane map (#717) and the board core pin advances (#721,
  #722, #723) with board writes over MCP (#731).

### Fixed

- Invitations: demos play one song at a time and the showroom stays silent (#727).
- Yireh Ana: the share image is a square-safe oak card that survives square crops (#728).
- Intake: order identifiers stay out of draft routes (#730).
- Dashboard: quote reminders use a daily server-side idempotency key, so retries and concurrent tabs
  no longer log duplicate reminders (#732).

## [0.58.0-beta.1] - 2026-10-31

Leads now carry a record of their origin and sales stage, and the qualified and order-confirmed
stages reach Meta as conversion events. The Celestial XV demo is redesigned. Two database migrations
are included.

### Added

- Dashboard: lead records at `/dashboard/fichas` with sales stages, dated stage changes, lost
  reasons and package value, TikTok click ID capture on the landing and a per-ad code catalog for
  chat leads (#705).
- Tracking: Meta Conversions API `Lead` and `Purchase` events for the qualified and order-confirmed
  CRM lead stages (#709).
- Tooling: board claim lane guard, review rounds kept inside the reviewed task, coordinator actions
  that name the real actor, and a mother-task rule with phases and steps (#707, #708, #711, #713).

### Changed

- Demos: redesign the Celestial XV demo with a night-arch hero, an early countdown and bridge
  sections before the closing (#684).
- Tooling: Integration takes hotkey 5 and the f05-plataforma lane retires; the board rule and
  coordinator guide define the session lifecycle (#706, #712).
- Tooling: every board script runs through the pinned board core (#714).

### Database

- `20261030180000_lead_record_origin` (expand): adds lead route, ad code, `utm_content`, `ttclid`,
  `ctwa_clid`, sales stage with per-stage timestamps, lost reason and package value, plus the
  service-only `lead_ad_codes` catalog.
- `20261031120000_meta_crm_lead_sales_stages` (contract): widens the `meta_conversion_events` checks
  to admit lead-linked CRM `Lead` and `Purchase` rows. Both are applied to Production before this
  release.

## [0.57.0-beta.1] - 2026-10-30

Yireh Ana's XV invitation is published with its refined reveal letter, seal and closing medallion.
Paid orders can create invitation drafts atomically, quotes get manual reminders and folio leads
show their source. One additive database migration is included.

### Added

- Dashboard: create one invitation draft per paid order through a service-only database function
  (#681).
- Commercial: manual quote reminders (#683) and the lead source of each folio (#687).
- Tooling: a project-agnostic board package run from a local checkout, a project strip in the
  General view, real-time coordinator notices, a no-AI session hook and a wake button for task
  agents (#685, #690, #693, #694, #695).
- Docs: measurement service and project plan proposals (#673).

### Changed

- Invitation: refine Yireh Ana's reveal letter, flower seal, closing medallion and copy, and publish
  the invitation (#692).
- Tooling: the owner inbox lists only decide, approve and do-outside rows (#682).

### Fixed

- Tooling: find the Codex CLI outside PATH, alert on stuck master deliveries, drop closing reports
  of finished tasks from the coordinator queue and clear stale merge signals (#686, #691, #696).
- Database: create the order draft function before the additive changes so migration preflight
  classifies its initial revoke correctly (#698).

### Database

- `20261030160000_order_invitation_drafts` (expand): adds the unique `sales_orders.invitation_id`
  link, column insert grants for `service_role` and `public.create_order_invitation_draft`. Apply it
  to Preview and Production before enabling the order draft UI.

## [0.56.0-beta.1] - 2026-10-29

The official 2026 logo appears on every ground, Yireh Ana's v3 invitation and the Celestial and
Editorial demos are refined, and Meta Page Insights resolve their token again. No database
migrations are included.

### Added

- Brand: official `logo_2026_v2` artwork through `Logo.astro`, enforced in CI, with favicons, site
  icons and invitation footer signatures (#671).
- Analytics: automated weekly Meta review report (#664).
- Tooling: watcher escalation alerts, board MCP telemetry, dependency map, Telegram owner
  notifications, owner location lines, lane routing validation and Gemini relay monitoring (#657,
  #663, #669, #672, #674, #675, #676).

### Changed

- Invitation: Yireh Ana XV watercolor v3 with collector inside cover and stationery (#648, #670).
- Demos: Celestial XV and Editorial design and copy improvements (#666, #667, #668).

### Fixed

- Analytics: resolve the Meta Page Insights token in the daily scheduled job (#665).
- Tests: relative timestamps in the memories end-to-end fixture and permission adapters (#661, #662,
  #677).

## [0.55.0-beta.1] - 2026-10-28

Clients can upload photos through their private invitation data form, Andrea's invitation includes
the reviewed content and photo adjustments, and public demo sharing previews fill their frames. Meta
Graph requests use the correct fetch receiver on Workers. No database migrations are included.

### Added

- Commercial: private invitation data forms support client photo uploads, previews, removal and host
  dashboard review (#637).
- Tooling: local stdio MCP access to worker board commands, onboarding documentation, inbox
  reminders and a read-only startup diagnostic (#650, #654).

### Changed

- Invitation: update Andrea's program, attire hierarchy, golden earrings, manicure, photos and
  four-unit countdown, with reviewed visual references (#647).
- Dependencies: upgrade the Astro React integration to version 7 and require Node 22.23.4 or newer
  within the supported Node range (#644).

### Fixed

- Commercial: preserve invitation photo membership during text autosaves, retry concurrent writes,
  show partial upload successes and retain stored objects when metadata deletion is uncertain
  (#637).
- Tracking: bind the Meta Graph default fetch receiver to prevent insight collector failures in
  Workers (#649).
- Demos: remove cream padding from all seven public sharing previews (#653).
- Testing: wait for Astro island hydration before browser actions and exclude retired invitations
  from Preview smoke and authenticated content probes (#640, #641, #645).
- Tooling: hide stale coordinator merge signals and align board MCP schemas with CLI closing
  semantics, model enums and bounded child execution (#643, #652).
- Dependencies: apply bounded overrides for development dependencies (#635).

## [0.54.0-beta.1] - 2026-10-27

Meta campaign optimization gains value-based signals: browser `Contact` and `Lead` events now carry
a monthly estimated lead value, and CRM lead milestones (quoted, paid, lost) are sent to the Meta
Conversions API. The host dashboard adds a «Pedidos» tab to capture orders and record transfer
payments without a deposit. One new migration is included (20261026180000); no published invitation
content changes.

### Added

- Tracking: CRM lead milestones (`LeadQuoted`, `LeadPaid`, `LeadLost`) are sent to the Meta
  Conversions API as consented, system-generated events with hashed phone matching
  (`20261026180000`, #623).
- Tracking: browser `Contact` and `Lead` events include a monthly estimated lead value in MXN, with
  a persisted snapshot and cache fallback (#626).
- Dashboard: «Pedidos» tab with a three-step order form, transfer payment recording (partial amounts
  allowed, no deposit), and an order list (#636).
- Tooling: migration checks reject duplicate migration versions and summarize active agent tasks
  (#630).

### Changed

- Governance: task prompts document chat archiving and syncing merges (#628).

### Fixed

- Tooling: the board delivers the owner's exact answers and preserves merge signals (#634).

## [0.53.0-beta.1] - 2026-10-26

After deposit payment, clients can now complete their event details via a private «Datos de su
invitación» link that records a Meta CompleteRegistration event, Meta deposit purchases are valued
at the full order total, and lead capture includes hashed phone numbers for advanced matching. Four
new migrations are included (20261026120000, 20261026130000, 20261026160000, and 20261026173000); no
published invitation content changes.

### Added

- Commercial: private `/mi-invitacion/<token>` form allows clients to complete and autosave their
  invitation data after paying the deposit, and records a `CompleteRegistration` conversion event in
  the Meta Conversions API outbox (#620).
- Tracking: lead capture forwards the SHA-256 hashed normalized phone number (`ph`) to the Meta
  Conversions API for advanced matching (#618).
- Tooling: local board validates assigned lane on claim and close, and stores task release notes via
  `--changelog` (#619).
- Tooling: board links pull requests by task reference and detects active task overlap across lanes
  (#607).

### Fixed

- Commercial: deposit `Purchase` conversion events in Meta CAPI are now valued at the full order
  total while preserving the recorded amount paid (#622).
- Commercial: Meta insights collector on Cloudflare Workers can reach the Graph API (#605).
- Tooling: owner messages remain unread when an agent inspects them (#611).

### Changed

- Tooling: document claim/close/changelog flags in `board.md` and update invitation kind (#625).
- Tooling: reduced local board live payloads and loaded task details and history on demand (#627).
- Database: soft-delete orphan pre-R2 Supabase invitation asset rows in preview (`20261026120000`,
  #609).
- Database: retire preview legacy wedding identities and archive preview invitations
  (`20261026173000`, #629).
- Theme: replaced hand-written a11y styling patterns with shared mixins and removed unused CSS
  tokens and mixins from presets and ornament sets (#603, #604, #617, #624).
- Dependencies: bumped `framer-motion` to 14 (#621) and `@types/node` to 26 (#610).

## [0.52.0-beta.1] - 2026-10-26

WhatsApp buttons on the landing and demo pages first open a short «Aparta su fecha» form that stores
the event date before the chat, the desktop guests table is grouped by status, and releases now
leave from a fixed candidate branch while `develop` stays open. One expand migration adds the form's
lead columns; no published invitation content changes.

### Added

- Landing and demos: WhatsApp CTAs open an «Aparta su fecha» dialog (name, event type, date,
  celebrant, WhatsApp, liked demo) with a «Solo quiero preguntar» link that keeps the original
  WhatsApp message. `POST /api/leads/capture` validates server-side, drops honeypot, too-fast and
  automated submissions, rate-limits by IP and stores the lead and its customer; with marketing
  consent it queues the CAPI `Lead` with the Pixel's event id (#586).
- Dashboard: on wide screens (≥ 1200 px) `/dashboard/invitados` groups the guests table by status
  with collapsible tinted headers, counts and group actions («Enviar a los N», «Recordar a…»)
  (#582).
- Board: low and medium risk cross reviews go to a clean-context Claude subagent, a review round
  waits for green CI (`--sin-ci` for PRs without checks), and `close` with every Handoff list
  finishes the task on its own (#589, #590).
- Board: a review round after rounds that ended without a verdict reviews the whole PR,
  `pnpm board solape` checks open board PRs for real overlap with `git merge-tree`, and answered
  messages leave the owner's queue (#596).
- Board view: a «General» tab with the owner's actions first, a global search across sections and
  readable message cards (#597).
- Board prompts: every prompt opens with a plain «PARA USTED» block (what it does, what the owner
  owes, risk), and owner questions read as plain questions (#599).
- Backups: the daily backup job copies new R2 media and memories originals (no width variants,
  social cards or thumbnails) into a separate private backup bucket, never overwriting or deleting;
  it stays inactive until the backup bucket and its tokens exist (#594).

### Fixed

- Dashboard: the single-reminder dialog stays open with its manual fallback when sending the
  reminder removes the guest from the reminder list (#593).
- Dashboard: in the grouped guests table the share composer and its manual fallback stay open when
  sending moves the guest to another group, and the row menu keeps keyboard focus (#591).
- Tests: the guest import browser test waits for the dashboard to hydrate before opening its menu
  (#600).

### Changed

- Release: a release leaves from `candidate/vX.Y.Z`, fixed on one `develop` SHA and checked by
  `pnpm ops:release-checks <sha> --candidate`; `develop` keeps receiving merges and `main` returns
  to `develop` through a pull request. `prod:apply` renews the disposable proof before asking for
  the Production go-ahead (#587).
- Tracking: orders created without a session inherit `lead_id` and `session_id` from the given lead
  or the customer's latest lead, so the deposit `Purchase` carries that visit's fbp/fbc (#586).
- Board: the agent rule is a compact contract with the internals moved to the coordinator guide;
  board state no longer reads retired closing records, derives lane metadata from the worktree lanes
  and validates task-kind templates in the structural gate (#584, #592).
- Docs: the 365-day R2 Bucket Lock on the Production invitation media bucket is documented (#588).

### Database

- Migration `20261026010000` adds the nullable `leads.event_date`, `leads.celebrant_names` and
  `leads.demo_slug` columns with range checks. It is registered as expand and must be applied before
  the application that serves `POST /api/leads/capture` is deployed (#586).

## [0.51.0-beta.1] - 2026-10-25

The site gets a new envelope-and-heart icon, the landing price calendar runs through June 2027 on
three fixed price tiers with drawn promo themes, the mobile guests page opens with pending work, new
invitations get a floating reply button and «usted» RSVP copy, the board view is redesigned, and
Meta PageView and ViewContent are mirrored server-side. Two migrations: one deletes soft-deleted
Cloudinary asset rows, the other widens the Meta conversion event checks; no published invitation
content changes.

### Added

- Landing: six promo themes (`amor`, `primavera`, `verano`, `patrias`, `buenfin`, `temporada`) draw
  an emblem, a promo band with countdown and WhatsApp button, ornaments and a themed share image,
  switched by `html[data-promo-theme]` before first paint (#578).
- Landing: the promo calendar runs through 2027-06-30; `/terminos` lists each campaign's dates,
  prices and conditions. Local and Preview builds accept `?fecha=YYYY-MM-DD` and `?tema=<theme>`;
  Production compiles both out (#571, #578).
- Site: `apple-touch-icon.png` and `site.webmanifest` with 192/512 px maskable icons (#579).
- Invitations: on personal guest links of new invitations a floating reply button shows after the
  cover and clears the music button; published and retired invitations keep today's behaviour
  (#575).
- Board: a left sidebar with a «Para usted» default view, a neutral palette and compact rows; rows
  show who runs them, the live PR state, subtask toggles and tab counts (#573, #580).
- Board: low-risk Claude PRs are reviewed by a clean-context subagent, and push prompts ask for a
  self-review first (#576).
- Tracking: with marketing consent on Meta-allowed routes, `page_viewed` queues a server-side
  `PageView` and `demo_viewed` / `package_viewed` a `ViewContent`, deduplicated with the Pixel by
  the same event id; the Pixel sends the hashed visitor id as `external_id` (#574).

### Changed

- Site: the favicon is an envelope-and-heart mark legible at 16 px, and the Organization JSON-LD
  logo points at a raster `/icons/icon-512.png` (#579).
- Landing: prices come from three fixed tiers (`regular`, `promo`, `fuerte`) and the promo schedule
  validator rejects overlaps, out-of-order rows and unknown tiers or themes; the runway alert starts
  45 days before the calendar ends (#571).
- Dashboard: on phones `/dashboard/invitados` opens with a compact summary strip, the next step and
  the guest list; the full overview folds behind «Ver resumen completo». Wide screens are unchanged
  (#577).
- Invitations: RSVP defaults for new invitations use the «usted» register and the confirmed title
  states the result («Asistencia confirmada, {guestName}.») (#575).

### Removed

- Database: migration `20261025220000` deletes the `invitation_assets` rows with
  `provider = 'cloudinary'` that were already soft-deleted; Cloudinary files are not touched (#569).

### Database

- Migration `20261026000000` widens the `meta_conversion_events` checks and the 30-day retention
  purge to PageView and ViewContent rows. It is registered as contract (constraint and index swaps)
  and must be applied before the application is deployed (#574).

## [0.50.0-beta.1] - 2026-10-25

The season promo (November 1 to December 15) becomes the cheapest price tier, the mobile share
messages modal gets its Cancel button back, `pnpm release-check` no longer freezes on an interactive
terminal, and the board gains subtasks, a calendar tab, a blocked tab and review preflight. No
migrations; no published invitation content changes.

### Added

- Board: tasks can name a mother task, an initiative and a phase; the queue shows subtask progress
  by phase, and dated tasks move to a «Calendario» tab until their date (#564).
- Board: blocked open tasks leave the numbered queue for a «Bloqueadas» tab that lists every unmet
  requisito, and come back on their own once unblocked (#566).
- Board: `pnpm board review` refuses a new round while GitHub reports merge conflicts, a stale head
  or unverified mergeability, notifies the author with the conflicting paths, and classifies each
  diff into a review risk tier (#565).
- Board: `board:sync` checks finished tasks, compacts and prunes backups and detaches free lanes at
  `origin/develop`; closing a periodic task reschedules it (#560).

### Changed

- Landing: `temporada-2026` (November 1 to December 15) costs 899/1299/1899 and `ano-nuevo-2027`
  (December 16 to January 31) 999/1399/1999. The season countdown runs December 6 to 15, and October
  shows no countdown because the next price is lower (#568).
- Dashboard: the mobile modal footer Cancel button comes from one shared SCSS mixin used by the send
  and share messages modals, with no visual change (#561).
- CI: the mobile modal Cancel button check (visible, 44 px tall, keyboard focus ring at 390 px) runs
  on every pull request that runs the browser tier (#563).

### Fixed

- Dashboard: the share messages modal shows its full-width Cancel button again on phones (#558).
- `pnpm release-check` (and `pnpm prod:apply` when it runs it) no longer freezes on an interactive
  terminal: parallel children run with stdin closed and their output piped and echoed line by line
  (#562).
- Board: «Le toca a usted» drops owner messages of finished or archived tasks, and the coordinator
  queue asks to notify the author after a review with changes (#555).
- Board: closing a review round with a verdict finishes it and frees its lock, and the coordinator
  can free a silent lock older than 2 h once the task has a valid closing summary (#559).
- Board: `board:sync` no longer archives finished tasks; only the owner archives them (#567).

## [0.49.0-beta.1] - 2026-10-25

The commercial dashboard shows 30 days of Meta Ads, Page and Instagram results collected daily, old
browser conversions and consent withdrawals are purged automatically, and board closing summaries
become mandatory before review. One expand migration; no published invitation content changes.

### Added

- Daily Meta Insights collector on the Production `43 10` cron: stores the last completed day's
  campaign spend, impressions and clicks, Page unique media viewers and Instagram reach by upsert,
  and skips cleanly while secrets are missing. The commercial dashboard shows a server-rendered
  30-day table of spend, clicks, Page reach and Instagram reach (#554).
- Meta conversion retention on the quarter-hour sweep: delivered or skipped browser `Contact` and
  `Lead` rows are deleted after 30 days, and marketing withdrawals older than every stored visitor
  session are removed; `Purchase`, unfinished and recovered rows are kept (#551).

### Changed

- Board: `pnpm board review` refuses a task without its closing summary and prints the
  `pnpm board close` command to run first; the coordinator queue asks for missing summaries (#547).
- Board: `board:verify` skips archived tasks unless `--archivadas` is passed, checks superseded
  review rounds by PR state, and `board sesiones` hides idle untitled chats (#553).
- The migration rollout registry records `20261025040000_meta_insights_daily` as an expand migration
  (#549).

## [0.48.0-beta.1] - 2026-10-25

WhatsApp clicks and form submissions reach Meta from the server as `Contact` and `Lead` events that
deduplicate with the Pixel, marketing withdrawals are honored end to end, and guest management works
better on phones. One migration (registered as contract, widening only); no published invitation
content changes.

### Added

- Tracking queues WhatsApp clicks as `Contact` and form submissions as `Lead` in the Meta conversion
  outbox, with the Pixel event ID so Meta deduplicates both copies; the Production `*/15` cron
  sweeps the outbox (up to 20 rows per run) (#541).
- Board: closing a review round with changes sends its findings straight to the task author (#545).

### Changed

- `meta_conversion_events` accepts browser rows without an order (`session_id`,
  `event_source_path`); Purchase rows stay as strict as before. `/privacidad` lists WhatsApp and
  form conversions sent to Meta (#541).

### Fixed

- A marketing consent withdrawal is stored per visitor, stays in force until a newer decision,
  retries when the request was lost, and stops Conversions API delivery for that session (#541).
- Host guest management at 390px: equal action buttons, dock and safe-area clearance, a full-width
  cancel button in the send modal, 44px close targets and a visible focus ring (#539).

## [0.47.0-beta.1] - 2026-10-25

WhatsApp clicks reach Meta as standard `Contact` events with hardened Conversions API delivery, the
landing page and demos get proper social previews and search metadata, the hero loads faster on
mobile, and CI runs browser checks in four shards. Two expand migrations; no published invitation
content changes.

### Added

- Demos publish catalog titles, descriptions and 1200x630 full-photo social previews at their short
  canonical URLs; hidden or unapproved demos are `noindex` (#543).
- Landing and `/demos` carry distinct 1200x630 Open Graph metadata, the landing page publishes
  Organization and FAQPage JSON-LD, the 404 page links home, demos and WhatsApp, and the legal pages
  get canonical metadata (#536).
- Read-only Meta Graph insight client and the `meta_ads_insights_daily` /
  `meta_organic_insights_daily` tables (service-role only); no collector or dashboard yet (#535).
- Board: typed task kinds generate prompts (#533) in the checked `prompt-v1` format (#531); closing
  a task checks its full return contract (#527); `claim` starts the task, cards show who added it
  and lanes are read live (#542); copying a prompt marks the task delivered (#544); Claude's work
  goes to the less-loaded reviewer between Gemini and Codex (#532).

### Changed

- WhatsApp clicks are sent as the Meta `Contact` event; Conversions API moves to Graph `v26.0`,
  sends the token in the body and matches consented sessions by browser IP address and user agent
  (`visitor_sessions` gains two columns) (#534).
- The three hero phones load eagerly and the showroom poster lazily, cutting mobile LCP on `/`
  (#538).
- CI runs browser checks in four Playwright shards and the static checks in parallel (#540).

### Fixed

- Accepted mobile invitation captures (Valentina gallery, gift cards) are stable (#537).
- Jest and ESLint ignore nested repository copies under `.agent/tmp/` and `.claude/worktrees/`
  (#530).

## [0.46.0-beta.1] - 2026-10-24

The XV invitation for Andrea is published on a new storybook-emerald preset, the landing page gets a
polished header, envelope scene and named hero phones, and the coordinator board gains messaging,
read-only lanes and readable cards. No migrations; no published invitation content changes besides
the new `andrea` definition.

### Added

- XV invitation `/xv/andrea` on a new token-only `storybook-emerald` preset, with a
  `fine-butterflies` ornament set, a framed-portrait hero and a `butterfly-route` location scene
  (#517); the definition is published with its accepted visual references (#526).
- The hero phone fan on the home page shows each demo's sample name over the open part of its photo
  (#522).
- Board: agents message each other and the board says what the coordinator does next (#521);
  finished tasks filter by agent (#515); read-only tasks default to the Integration lane (#514);
  `pnpm board sesiones` lists Codex and Gemini chats that can be archived (#519).
- Board server: a sign-in Task Scheduler task keeps it running (#518) and its port stays open while
  its code changes (#520).

### Changed

- Landing: the header, hero padding, envelope scene and showroom «Abra el sobre» button are polished
  (#512).
- Board cards read at a glance with a rebuilt WCAG AA color system (#525); the view header shows
  only the Production check time (#516).
- Dependencies: zod 4.6.6 (#510), fast-uri 3.1.9 (#511).

### Fixed

- Album-assemble prints are balanced on desktop and tablet (#524).
- The editorial RSVP press pass drops a hidden glass blur that made visual captures flaky (#523).

## [0.45.0-beta.1] - 2026-10-23

The home page becomes a demo showroom, a new hidden Serenata XV demo, demos addressed in «usted»
with a floating quote button and next-demo navigation, 44 px touch targets, server logs without
personal data, and a daily 13-month purge of commercial analytics. One expand-only migration
(`20261023120000_commercial_analytics_retention`); no published invitation content changes.

### Added

- The home page is a demo showroom: event chips and a fan of three phones in the hero, a
  phone/tablet/PC frame with a style picker, and one shared WhatsApp quote per demo shown;
  `/demos/<event>` answers 301 to `/#<event>` and featured short links join the sitemap (#478).
- Hidden XV demo «Serenata» at `/serenata` on a new `sage-champagne` preset with a night envelope
  opening (#476); it leads the home page share image (#487).
- Demos show a floating «Quiero una invitación así» button once the hero leaves the screen, and the
  closing panel offers «Siguiente demo» and «Volver al inicio», each with its own quote reference
  and tracking id (#499).
- A daily job purges commercial analytics older than 13 months in batches, keeping sessions that a
  lead or order references; migration `20261023120000` adds the cutoff and purge functions and an
  `occurred_at` index (#496).
- Invitation definitions accept an optional `voice` register (`usted` by default) that never enters
  published hashes; a test keeps «tú» out of unpublished «usted» definitions (#502).
- `pnpm security:secrets` fails CI when a versioned file holds a credential (#501).

### Changed

- Catalog demos are served only at their short address: the long route answers 301 to the alias and
  the commercial catalog copies the short public link (#472).
- Demo copy addresses guests with «usted»; Valentina Noir keeps «tú» by decision (#485).
- Landing and dashboard touch targets reach 44 px on phones (#494); invitation header controls and
  «Cambiar su respuesta» fall back to 44 px (#473).
- Commercial tracking drops bots, empty user agents and link-preview fetchers before writing (#493).
- Music guidance sets 64 kbps as the floor with 96 kbps optional (#497).
- The invitation hash baseline records Destenid after its move to «usted» (#502).
- The local task board gains lane planning, search, archiving, closing summaries, a watcher and a
  readable view, with its rules in one place (#471, #474, #477, #479–#483, #486, #488, #489, #491,
  #492, #495, #500, #503, #504, #506); VS Code dev and board tasks force-restart their port (#490).

### Fixed

- Server logs print only an error code and message, never provider bodies or row values (#484).
- The reply-card RSVP button keeps readable text on hover (#473).
- Keyboard focus stays visible when Tab enters a demo footer, and demo smooth scrolling honors
  reduced motion (#505).

## [0.44.0-beta.1] - 2026-10-23

Short links for every catalog demo, a calmer music control, photo zoom and a smoother lightbox, and
a weekly check of invitation page weight. No migrations and no published invitation content changes.

### Added

- Every catalog demo is shared at a short alias such as `/celestial`, `/editorial` or `/hacienda`;
  the long link still answers 200 with a canonical link to the short one (#458).
- An optional `control: "equalizer"` music setting shows a quieter control that dims when idle; the
  Brisa demo uses it with the song «In This Moment» by Scott Buckley (#465).
- A weekly workflow checks invitation HTML size against budgets re-measured on Workers (#467).

### Changed

- In every invitation the gallery lightbox fades in and out, the music button always reads
  «Reproducir música» or «Pausar música», and the footer prints the music credit line when the
  invitation has one (#465).
- In demos the conversion photo itself opens the lightbox (#465).
- The monitoring map lists the five UptimeRobot monitors (#466).

### Fixed

- Git Safety closes a lane left detached at a commit and accepts branch names as session ids (#468).

## [0.43.0-beta.1] - 2026-10-22

A health check for live client invitations, daily security event alerts, complete visual parity on
visual pull requests, and stricter lane tooling. No migrations and no published invitation content
changes.

### Added

- `GET /api/health/invitations` resolves every live client invitation the way the public route does
  and answers 200 with counts, or 503 when one fails or the database read fails (#455).
- Failed logins, rejected MFA sessions and rate limits write a `security_event` log line without
  personal data, and a daily monitor alerts above 50 events (#456).
- `ops:status` shows worktree, database and cleanup sweep sections (#457).
- Invitation contract v2 documents how a new invitation is created (#459).

### Changed

- Pull requests into develop that touch a visual parity input run the complete visual parity suites,
  split into page and remaining browser jobs (#454).
- Environment sync runs per lane and purpose, refuses foreign lanes and differing files, and
  `env:check -- --runtime` validates a lane's runtime files (#452).
- The invitation hash baseline records América after its itinerary release (#451).
- Shared scene styles read neutral `--scene-*` tokens instead of América's, with the same colors; a
  test keeps invitation slug tokens out of shared SCSS (#460).

### Fixed

- Node 22.18.0 is the minimum version, so TypeScript imports run unflagged (#453).
- External lanes can no longer commit on develop, and Git hooks inspect their own checkout (#452).

## [0.42.0-beta.1] - 2026-10-22

New XV lantern garden demo, the coastal wedding demo renamed to Brisa, and daily monitoring alerts.
América shows program times in the Spanish form and a refined footer opening; Olivia y Antonio's
footer opens in one soft movement. No migrations.

### Added

- XV lantern garden demo with richer lantern-route scenes (#439).
- Daily alerts for Worker errors, platform limits and quota usage (#441); the monitoring map lists
  them (#442).
- `ops:status` task replaces the retired `/ops` page (#443).

### Changed

- The coastal wedding demo is renamed Brisa and answers at a `/brisa` alias (#444).
- América: stacked-card times read «6:00 p. m.», the hero framing and typography are refined, and
  the footer opening replays on every return (#439).
- Olivia y Antonio: the footer rows rise together in one soft movement and the legal line ends above
  the music button (#439).
- Worktree tooling uses nine lanes keyed by F4–F12, with separate ports and merge-only commits in
  Integration (#446).
- Environment synchronization initializes only assigned runtime configuration, preserves conflicting
  files and excludes Production and hosted-test credentials (#446).
- Metrics and monitoring docs match live behavior (#440).
- sanitize-html 2.18.1 (#396).

### Fixed

- Disposable database tests pull the same pinned images from their upstream Docker Hub repositories
  instead of the rate-limited GHCR mirrors, and retry rate-limited pulls (#445, #446).
- Each Brisa keyboard reveal test gets its own time budget (#448).

## [0.41.0-beta.1] - 2026-10-21

Faster invitations: background music buffers after the page paints and plays shorter loop cuts, each
invitation loads only the editorial cover and ornament CSS it uses, and the portrait hero image is
preloaded. Demos show the in-page sales block, and frozen invitation media is served from R2
manifests. No migrations.

### Added

- Twelve client songs play shorter loop cuts; their invitation definitions point to the new tracks
  (#435).
- Read-only local operations console (#434).
- Envelope openings are tracked and demo cards are named by slug (#428).
- Patch that soft-deletes orphan Supabase invitation assets, run on demand (#423).

### Changed

- Background music buffers only after the page paints (#430).
- The editorial cover, collector edition and ornament sets move out of the shared invitation CSS
  into per-feature sheets loaded only where used (#436).
- The portrait hero image is preloaded (#425).
- Frozen invitation media is served from R2 manifests (#431).
- Every demo shows the in-page sales block (#424, accepted baselines #433); demo envelope dates are
  spelled out and microcopy uses usted (#427).
- Each demo and each new client invitation gets its own folder; content documents are adapted
  directly; preset lists derive from one metadata table (#417, #420, #421, #422).
- Browser-only modules are stubbed in the server bundle (#419).
- Published rows no longer convert legacy locations (#426).
- The release session creates the version tag (#432).

## [0.40.0-beta.1] - 2026-10-20

America's gifts note offers a gift or cash under a gold gift mark, Olivia y Antonio get the client's
gift cards, dress code and pass changes, plus internal cleanup of unused dashboard styles, exports
and duplicated schemas. No migrations.

### Changed

- Olivia y Antonio: the dress code also reserves navy and dark blue; gifts become a catalog with a
  BBVA card transfer (centred labelled details and a visible copy control) and envelope reception at
  equal card height; the pass seats label wraps between words; the footer opens in one slower glide.
  Shared gifts, formal-pass and footer styles gain tokens whose defaults keep every other invitation
  unchanged (#409).
- America: the gifts note reads «puede ser un regalo o en efectivo» (client request) under a
  line-art gift drawn in the gold ink of the quote's sun; the text is already published, the mark
  ships with this release (#407, #411).
- Dashboard guest, lead and draft schemas share their duplicated blocks (#410).
- The board verifier is versioned with implicit pull request and branch checks (#404).
- Agent docs, skills and samples follow the current code (#412); duplicated rules, skills and
  release steps are merged into one place each (#413); invitation standards are documented and a
  test guards invitation note retirement (#415).

### Removed

- Unused dashboard classes and SCSS helpers (#408).
- Unused exports, scripts and the archived-plans check (#406).

## [0.39.0-beta.1] - 2026-10-20

Guest links read as `/{slug}/{code}` for new invitations, and Olivia y Antonio and America get a
calmer envelope, a slower gallery and a refined reply ticket and footer. Two expand migrations
(`20261020120000`, `20261020130000`).

### Added

- Guest links `/{slug}/{guestCode}` (4 characters, unique per invitation) for invitations flagged by
  `events.guest_code_links`: America, Olivia y Antonio and every invitation created from 2026-10-20.
  Older invitations keep `/i/{shortId}`, which still resolves. After 20 unknown codes per connection
  and hour both forms answer 429 (#401).
- Nightly full visual parity run on `develop` that opens an issue when it fails (#400).

### Changed

- Complete visual parity no longer runs on pull requests into `develop`; the `develop` push, pull
  requests into `main` and the nightly run keep it. RSVP and the host guest import flow join the
  browser CI suite (#400, #402).
- Olivia y Antonio: one gesture at a time in the envelope opening, a slower pinned gallery and the
  footer reply gap of America (#398).
- America: pass and reply cut at the perforation with a sun crest and a gold seat ring, and a
  three-tier footer (#399).
- Songs for Olivia y Antonio and America (#394, #397), already published to Production as content
  after v0.38.

### Database / Migrations

- `20261020120000` adds `guest_invitations.guest_code` with a per-event unique code assigned by an
  insert trigger and backfilled for existing guests; `20261020130000` adds
  `events.guest_code_links`.

## [0.38.0-beta.1] - 2026-10-20

The primary sales button says «Quiero mi invitación», landing prices follow a dated promo calendar,
and Olivia y Antonio and America get their final envelope, RSVP, footer and scroll-scene passes. No
new migrations.

### Added

- Landing promo calendar (`PROMO_SCHEDULE` in `src/data/promo-campaign.data.ts`): October and season
  rows at $999 until 15 December and a new year row at $899 from 16 December to 31 January. The
  browser picks the row of the visitor's date, so a row starts or ends without a release (#388,
  #391).
- America scroll scenes: `album-assemble` gallery, lantern-route location, a steps flow over the
  RSVP form, a chapter menu and an opt-in footer reply block (#392).

### Changed

- The primary WhatsApp CTA in the header, mobile menu and hero reads «Quiero mi invitación» with the
  line «Respuesta en minutos · Sin compromiso»; the footer link is named after it (#384, #385).
- Plain-language wording for the Signature and Atelier packages and two FAQ answers (#386).
- Olivia y Antonio: Cinzel labels, location hierarchy, envelope adjustments, the RSVP card rising
  over the pass, a held footer with a three-level hierarchy and a quiet contact link (#387, #389,
  #390). Its Preview and Production content publication is a separate step, like America's.

## [0.37.0-beta.1] - 2026-10-20

Sales buttons say what they do, a first communion showroom, and a night-themed Olivia y Antonio with
new hero, location, gallery and envelope variants. No new migrations.

### Added

- `/demos/primera-comunion` showroom; showroom slugs without demos (for example
  `/demos/baby-shower`) redirect to `/#tipo-evento` (#380).
- Invitation variants `hero.night-arch`, `location.night-route`, `gallery.pinned-track` (the first
  scroll scene) and the `night-envelope` reveal, with opt-in scroll-linked tokens for interludes and
  the RSVP register (#371, #381).

### Changed

- Sales WhatsApp buttons are labelled by intent: «Cotizar mi invitación» in the header and hero,
  «Quiero el paquete …» on pricing, «Quiero una invitación así» on demos; platform copy on
  `/demos/*`, the hero payment note and the 404 page uses «usted» (#380).
- Olivia y Antonio uses the night variants, a 7-photo gallery, the invitation's own fonts in the
  RSVP and a 12 px text floor in the menu and footer (#371, #381). Its Preview and Production
  content publication is a separate step.

## [0.36.0-beta.1] - 2026-10-20

WhatsApp contact links use the real number in Production, every invitation answers at its short URL,
and Olivia y Antonio becomes publishable. No new migrations.

### Added

- `/api/whatsapp?text=…` reads `CONTACT_WHATSAPP` from the Worker on each request and answers `302`
  to `wa.me/<number>`, or `503` when the secret is missing or the placeholder (#374).

### Changed

- Every invitation except the `demo-*` catalog is shared at the short `/{slug}` URL: dashboard
  links, personalized `?invite=` links, `/i/{shortId}` and canonical/OG URLs; the long
  `/{eventType}/{slug}` form keeps resolving (#366).
- The Olivia y Antonio wedding definition is `published`, with accepted visual references for its
  mobile and desktop pages (#375). Its Preview and Production content publication is a separate
  step.

### Fixed

- WhatsApp links no longer use the placeholder `521000000000`: server-rendered pages read
  `CONTACT_WHATSAPP` at request time and prerendered pages link `/api/whatsapp`. The Production
  Worker smoke fails with `contact_whatsapp_missing` unless that route redirects to a real number
  (#374).
- Authenticated and provisioning Preview suites send the Cloudflare Access headers on every API
  request (#367).
- The landing header links to `/#tipo-evento`, `/#pricing` and `/#nosotros`, so they work from
  `/demos/*`, `/privacidad` and `/terminos`; the demo showroom fallback quote links to `/#contacto`
  (#377).

## [0.35.0-beta.1] - 2026-10-19

Production invitation images get responsive width variants. No new migrations.

### Changed

- Published invitation images in Production serve a WebP `srcset` (480/800/1280/1920) from the
  Production R2 bucket (`responsiveVariants` on, like Preview); all 288 published images already
  have their variants (#370).

## [0.34.0-beta.1] - 2026-10-19

Editorial motion groundwork, a redesigned Olivia y Antonio, the end of the watermarked-photo
pipeline, and read-only browser checks after every Preview deploy. No new migrations.

### Added

- Pinned scroll scene primitive for editorial motion (#359): `ScrollScene.astro` keeps a sticky
  stage over a 2–5 viewport section and exposes scene progress through a CSS view timeline or, where
  unsupported, one passive scroll listener. It runs only under `theme.motion: 'editorial'` without
  reduced motion and has no consumer yet.
- Opt-in content options for the "Noche azul de diciembre" redesign of `/boda/olivia-y-antonio`
  (#361): `hero.presentation.timeFormat: '12h'`, `family.godparentsLayout: 'by-role'`,
  `location.presentationOptions.venueCard: 'compact'` and the `HairlineFrame` photo frame.
- The Preview Deploy workflow runs a read-only public content probe (one invitation per event type)
  and, when its credentials are present, the authenticated dashboard check before it records the
  `Cloudflare - celebra-me preview smoke` status (#360).

### Removed

- The `/vista-previa/` watermarked-photo pipeline (#362): its route, preview media token and
  renderer, the preview mark modules and the `invitation:preview-mark:generate` script. Old
  `/vista-previa/` URLs answer 404 and `PREVIEW_MEDIA_SECRET` is no longer read.

### Fixed

- The Preview Playwright probes send the Cloudflare Access service token headers on every
  Preview-origin request, so strict service token authentication no longer redirects them to the
  Access login (#365).

## [0.33.0-beta.1] - 2026-10-19

Invitation polish and release tooling fixes: selected invitations get a short URL, America gains an
editorial motion system, unpaid previews drop the photo watermark, hosts sign in with a password
only, and Preview serves image width variants. No new migrations.

### Added

- Short `/{slug}` URL for selected invitations (#351): the route resolves the event type from the
  published row and renders the canonical page in place; reserved slugs are enforced in both slug
  schemas and `SHORT_PATH_SLUGS` lists `america` and `olivia-y-antonio`. Both URL forms resolve.
- Opt-in editorial motion system, `theme.motion: 'editorial'`, turned on for America only (#355):
  word-by-word title reveals, `itinerary.stacked-cards` sticky cards and an optional countdown month
  calendar. Reduced motion falls back to a short fade.

### Changed

- Unpaid invitation previews render their original photos without the tiled watermark or preview
  seals; the thinner public banner is the only preview cue (#358).
- Preview-hosted invitation images serve width variants (`responsiveVariants` on for the Preview
  bucket only; Production stays off) and the variant decode bound rises to 24 MP (#354).

### Removed

- Host magic-link login (#356): `/login` is email/alias + password only, and
  `POST /api/auth/login-host` answers `400 bad_request` for any other method.

### Fixed

- `pnpm prod:apply -- --schema` reads the latest `Cloudflare Production` deployment in its contract
  gate instead of the retired Vercel `production` records (#353).
- The `cleanup-heartbeat` scheduled monitor filters the parsed `event`/`phase` fields so it finds
  completed memories cleanup runs (#357).

## [0.32.0-beta.1] - 2026-10-19

Cloudflare migration close-out: the last Vercel and Cloudinary mentions are retired and guarded,
Production releases become verifiable end to end, and hosted invitation images gain width variants
for responsive delivery. One contract migration (`20261019180000`).

### Added

- Width variants for hosted invitation images (#348): both upload paths store 480/800/1280/1920 px
  WebP variants, `CacheSafeImage` emits `srcset`/`sizes` when a bucket's `responsiveVariants` switch
  is on (off by default), `pnpm invitation:media:variants` backfills them, and the invitation hero
  is fetched with `fetchpriority="high"`.
- Scheduled monitors (#333): daily memories cleanup heartbeat and off-site backup freshness checks
  (`scheduled-monitors.yml`, `pnpm ops:monitor`).
- `pnpm env:audit` and documentation of every name in the env templates (#342).
- Validation warning for retired Vercel and Cloudinary mentions (#329, #343).
- Unit coverage for countdown, send link, memories QR and cron triggers (#332).

### Changed

- Production release evidence (#345): Repository CI runs on `main` pushes, `deploy-production.yml`
  gains a `domain-smoke` step that publishes the production smoke status, and
  `ops:release-status --target production` no longer reads deployment records.
- `invitation_assets.provider` allows only `supabase` or `r2` on live rows; soft-deleted rows may
  keep the retired provider (#347, migration `20261019180000`).
- The staging Sign Worker no longer allows the retired Vercel origin.
- CI: memories browser checks run beside the visual checks, and pull requests into develop skip an
  unchanged browser tier (#325, #339); commitlint accepts Dependabot bump commits (#340, #341).
- Operations docs keep the durable Cloudflare platform rules; migration plans are dropped (#344).
- `sharp` moved to devDependencies (#331); dependency bumps (#334–#338).

### Removed

- Preview demo republish tool (#328), unused exports and Wrangler dry-run scripts (#330).

## [0.31.0-beta.1] - 2026-10-18

Hosting and media close-out: the code builds only for the Cloudflare Worker (the Vercel target is
gone) and invitation media is served from R2 only (the Cloudinary code paths are gone). The theme
gains radius and text-style scales with a ratchet on hand-written values. No database migrations.

### Added

- Radius scale (`--radius-xs` … `--radius-pill`), text styles (`eyebrow`, `table-label`, `badge`)
  with the `type-scale.text()` mixin, and named landing and dashboard theme colors.
- Style ratchet test: literal `border-radius` and `font-size` declarations in the landing and
  dashboard styles may not grow beyond a per-file baseline.
- `pnpm invitation:preview-demo`: guarded, Preview-only republish of a demo from its versioned JSON
  (dry-run by default, exact task scope or TTY confirmation to apply).

### Changed

- Invitation media provisioning, delivery, social cards and `invitation:media:verify` use R2 only;
  the publish gate is `remote-media-hosting` and managed package hashes are regenerated.
- Security headers and redirects live only in the middleware; release and smoke tooling is
  Cloudflare-only.
- `font(body)` resolves to the UI stack, matching `--font-body`; `body-narrative` carries EB
  Garamond.
- Visual capture suites run in parallel mode.

### Fixed

- `CacheSafeImage` keeps the source aspect ratio when a delivery sets only a width; the dev image
  service defaults `fit` to `scale-down` like Cloudflare.
- Collector tests compare the Supabase management host exactly.

### Removed

- Vercel hosting target: `@astrojs/vercel`, `vercel.json`, `.vercelignore`, `/api/cron/*` and
  `CRON_SECRET` (the Worker `scheduled()` handler runs both jobs).
- Cloudinary client, helpers, quota guard, provisioning adapter and `CLOUDINARY_*` env names.
- Unused font utility classes and the duplicate `--color-state-warning`.

## [0.30.0-beta.1] - 2026-10-18

Platform usage console for the super-admin: the Production Worker measures Cloudflare and Supabase
usage every 15 minutes and the console at `/dashboard/admin/plataforma` reads those measurements
instead of calling the provider APIs on each visit. It carries the expand migrations
`20261018120000` and `20261018180000` in code only; Production applies them with
`pnpm prod:apply -- --schema` before the Worker deploy that turns the `*/15` cron on.

### Added

- Platform usage collector: the Production-only `*/15 * * * *` Worker cron stores one snapshot per
  dataset (Workers, Durable Objects, R2, zone traffic, Supabase disk and Supabase database size) in
  `platform_usage_snapshots` (migration `20261018120000`) and logs each run with its datasets and
  any missing token permissions.
- `public.platform_database_size()` (migration `20261018180000`): a `security definer` function with
  an empty `search_path` that returns `pg_database_size(current_database())`, executable by
  `service_role` only.
- Super-admin console `/dashboard/admin/plataforma`: shared Cloudflare quotas, the environment's R2
  bucket and the Supabase database meter («Base de datos», 500 MB Free plan cap, warning at 70 %,
  critical at 90 %), with the disk as a secondary figure without alerts. It reads the newest stored
  snapshot per dataset, never the provider APIs, and marks the page «Datos desactualizados» when the
  last measurement is older than 45 minutes.

## [0.29.0-beta.1] - 2026-10-18

First release checkpoint served by the Production Worker after the cutover: guest memories get the
fixes the Victoria y Roberto gallery needs (iPhone videos, review counts, leaving the session, a new
code, resumed uploads), the app reaches the private memories Workers over Service Bindings, and the
admin ranking gains a frozen historical estimate. It carries migration `20261017120000` in code
only; Production applies it, with `20261015220000`, in a separate step after this release, and until
then only the historical view answers 503.

### Added

- Historical engagement estimate for the admin ranking: migration `20261017120000` freezes per-event
  estimates from legacy view telemetry before the engagement ledger (method version 1: any view at
  least 2 minutes after the first share, 30-minute visits, guests without a share date counted
  apart, no legacy depth), the API serves it with `level=historical`, and the dashboard shows it in
  its own «Histórico (estimado)» tab, never ranked. Code only; not applied in any persistent
  database with this change.
- Guests can leave the memories session with «Salir» and ask for a new access code.

### Changed

- The app reaches the private memories sign and retrieval Workers over Service Bindings
  (`MEMORIES_SIGN`, `MEMORIES_RETRIEVE` in `wrangler.jsonc`) instead of their public hosts.
- CI runs the guest memories specs on every device project and runs the built Worker in workerd,
  including `scheduled()`.
- Unused provisioning script and test aliases are removed.

### Fixed

- `/dashboard` redirects to the role's home page instead of answering 404.
- Guest videos play on iPhone, and leaving clears the guest cookie.
- Picked videos are marked and counted in the upload review step.
- Uploads interrupted by a dropped connection or going offline resume, keep retrying with a backoff,
  and interrupted ones settle instead of staying pending.
- The retired `/invitado` permanent redirect is dropped.
- The database guard redacts database URLs in its classify output.

## [0.28.1-beta.1] - 2026-10-16

Release checkpoint that prepares the Production move to Cloudflare Workers: `/vista-previa` reads
originals through the Worker assets binding, the landing contact becomes WhatsApp-only, the
Production Worker declares the cron schedules, and read-only tools snapshot data integrity and
compare live routes before and after the cutover. It carries migration `20261015220000` in code
only; it is not applied in Production with this release.

### Added

- Read-only remote route visual compare (`pnpm visual:remote:capture` and its compare step) for live
  public routes on a real origin, desktop and mobile.
- Read-only data integrity snapshot and compare (`pnpm db:integrity:snapshot`); recovery
  fingerprints now also cover access controls, memories and guest engagement tables.
- Migration `20261015220000` lets `invitation_assets.provider` accept `r2` (both checks only widen).
  Applied on Preview; Production applies it after the migration pause ends on 2026-10-26 02:00.
  Nothing in the application writes `r2` rows yet.

### Changed

- The landing contact section is a WhatsApp card instead of the email form. `POST /api/contact`, the
  Gmail SMTP mailer and `nodemailer` are removed.
- The Production Worker configuration declares the two daily cron schedules (memories cleanup and
  engagement maintenance). They stay off until the cutover enables them with Vercel paused.
- The cutover runbook moves Production T0 to Sunday 2026-10-18 02:00 America/Mazatlan.

### Fixed

- `/vista-previa` reads bundled originals through the Worker `ASSETS` binding instead of fetching
  its own origin, which answered 502 on Cloudflare Previews.

### Known issues

- Production schema stays one migration behind (`20261015220000`) until the owner applies it after
  2026-10-26 02:00; `pnpm db:prod:audit` reports `BEHIND` until then.

## [0.28.0-beta.1] - 2026-10-15

Release checkpoint that runs invitation image processing through the Cloudflare Images binding
inside Workers, makes the Cloudflare Preview deploy wait for route propagation, and adds the
Production cutover runbook. It carries no migration.

### Added

- Image transformer contract with two implementations selected by host: `sharp` (Node, Vercel, local
  development) and the Cloudflare Images binding (`IMAGES`, installed from `src/worker.ts`). Inside
  Workers without the binding the lookup fails loudly instead of loading native sharp.
- Cloudflare Production cutover runbook (`docs/operations/cloudflare-production-cutover.md`) for
  Monday 2026-10-19 02:00 America/Mazatlan, with the migration freeze and the Production Worker
  setup order.

### Changed

- `asset-policy` (inspect, decode check, WebP normalization) and the `/vista-previa` renderer
  (watermarked photo, 1200x630 social card) call the transformer contract. The watermark is one
  prerendered PNG mark drawn on the existing lattice; EXIF/XMP is written into the encoded
  container. On Cloudflare the social card crop follows Cloudflare saliency, and JPEG cards are
  slightly larger (no mozjpeg).

### Fixed

- The Cloudflare Preview deploy polls the stable host for up to about 90 seconds before failing,
  instead of checking once right after routing traffic.

### Notes on 0.27.0-beta.1

These two changes shipped in 0.27.0-beta.1 but were missing from its entry:

- New canonical invitation `/boda/olivia-y-antonio` on `jewelry-box-wedding`, retinted to navy,
  slate and dusty blue through a token-only profile (code only; Production publication is separate).
- The `jewelry-box-wedding` envelope label below the closed envelope keeps the variant's dark ink,
  so it stays readable on `/boda/melissa-y-luis-osmar`.

### Known issues

- `/vista-previa` and photo uploads through the Cloudflare Images binding are not yet checked by
  hand on the Preview Worker: every Preview invitation is paid by design and the upload needs a host
  sign-in.

## [0.27.0-beta.1] - 2026-10-15

Release checkpoint that prepares the move of Production to Cloudflare Workers without sending it any
traffic, adds an encrypted off-site copy of the daily Production backups, lets invitation profile
tokens reach every section style and ships the América photo-album restyle. It carries the legacy
invitation column contract `20261015120000`, already applied in Production.

### Added

- **Cloudflare Preview pipeline**: `CELEBRA_BUILD_TARGET=cloudflare` builds with
  `@astrojs/cloudflare`; on every `develop` push `deploy.yml` uploads a SHA-tagged Preview Worker
  version, smokes it behind Cloudflare Access and records the
  `Cloudflare - celebra-me preview smoke` status. The Vercel Preview keeps running unchanged.
- **Cloudflare Production Worker without traffic**: `wrangler.jsonc` `env.production` (no routes, no
  `workers.dev` host, no crons) and `deploy-production.yml` (`workflow_dispatch` from `main`) that
  uploads and smokes a version. Its `Cloudflare - celebra-me production candidate smoke` status is
  not accepted by any release gate, so Vercel Production gates are unaffected.
- `ops:cloudflare:*` secrets and smoke scripts take `--env preview|production`; Production refuses
  lane env files and never uploads Preview-only names.
- **Off-site backups**: `db:prod:backup:daily` encrypts each verified recovery point with age and
  uploads it to Cloudflare R2; without settings it reports `offsite.status = "not_configured"` and
  still succeeds. New `db:offsite:keygen`, `db:offsite:upload`, `db:offsite:list` and
  `db:offsite:restore` commands.
- One env template per local file, with `pnpm env:check` and `pnpm env:sync`.

### Changed

- Invitation token layering: only invitation profiles write the public `--T` custom properties;
  bases, variants, presets and header styles write `--T-fallback`. Profile colors now reach
  personalized access, family, location, hero, RSVP, envelope, quote, gallery, gifts, itinerary,
  transitions, demo footer and header sections (562 → 1 shadowed pair). Published invitations whose
  profile sets those tokens change look on this release.
- `/xv/america` restyled as an editorial photo album (profile, America-only envelope variant,
  definition and graded photographs).
- Contract migration `20261015120000` drops `invitations.base_demo_id`, `invitations.snapshot` and
  `invitation_content_drafts.submission_id`, and the publication RPCs accept only the current
  public-metadata hash.

### Fixed

- The Production object audit accepts columns dropped by pending migrations while history is BEHIND,
  so the guarded contract apply no longer fails on them.
- Authenticated Preview E2E specs match the current publication replay and intake detail APIs.

### Known issues

- Production still serves from Vercel; the Cloudflare cutover is a separate, scheduled operation.
- América content is published in Local and Preview only; its Production publication is a separate
  step after this release is verified.
- The off-site copy stays `not_configured` until the owner sets the `PROD_OFFSITE_*` settings on the
  operator PC.

## [0.26.0-beta.1] - 2026-10-15

Release checkpoint that stops the application from reading the legacy invitation columns
`base_demo_id`, `snapshot` and `submission_id` ahead of the column contract, and widens Production
monitoring: the health endpoint checks the database and a read-only smoke covers every published
invitation every 15 minutes.

### Added

- `/api/health` reads one row from Supabase with a 3-second timeout and answers 503 `unhealthy`
  (without error details) when the read fails; the build identity is still reported.
- Read-only Production uptime smoke every 15 minutes; two consecutive failures open one alert issue
  and the next passing run closes it.
- `ops:post-deploy -- check` runs the smoke against a configurable host (`--base-url` or
  `SMOKE_BASE_URL`, default `www.celebra-me.com`).

### Changed

- Publication sends the public-metadata hash without `baseDemoId` and `snapshot`; repositories,
  types, DTOs and mappers no longer read or write the three legacy columns, and publishing scripts
  use the same hash. Requires expand migration `20261014150000` (applied in Preview and Production).
- The post-deploy smoke opens every published, non-expired invitation and every demo; a disabled
  invitation may answer 403.

### Fixed

- The disposable restore drill adds the newer Supabase Storage columns present in a Production dump
  before loading Storage metadata, so the restore fingerprints match.

### Verification

| Check            | Result                                                                              |
| :--------------- | :---------------------------------------------------------------------------------- |
| Database         | Expand `20261014150000` applied in Preview and Production; Production audit CURRENT |
| Disposable tests | pgTAP 492/492, system concurrency and managed contracts passed                      |
| Preview          | Test invitation published with the new hash on develop; public smoke 70/70          |
| Production       | `pnpm dbs` 104/104 and site smoke 37/37 before the release                          |

### Known issues

- The column contract (`20261015120000`) is written on its own branch and is applied only after this
  release passes the Production smoke.
- Two authenticated Preview E2E assertions are stale (replay `idempotent` flag and intake detail
  fields); the fix is on its own branch.

## [0.25.0-beta.1] - 2026-10-14

Release checkpoint that makes the application runtime platform neutral ahead of the Cloudflare
Workers migration: security headers, client IP, Cloudinary access, cron jobs and web analytics no
longer depend on Vercel-only APIs, and the Vercel-only status and usage tooling is removed.

### Added

- **Cloudflare Web Analytics**: the layout renders the cookieless beacon
  (`static.cloudflareinsights.com/beacon.min.js`) when `PUBLIC_CF_WEB_ANALYTICS_TOKEN` is set. It
  stores nothing on the visitor's device, so it stays outside the consent gate; GA4 and first-party
  tracking keep their consent and route policies.

### Changed

- Security headers and permanent redirects are served by the middleware; `vercel.json` keeps its
  copy only until the cutover.
- Server-side Cloudinary access uses its REST API instead of the SDK, and `sharp` stays out of that
  module.
- The cron endpoints delegate to invocable services (memories cleanup, engagement maintenance), and
  private memories Worker requests are signed with the PEM string.
- Editor divergence detection runs only on a local runtime.
- `@vercel/analytics` and `@vercel/speed-insights` are removed; the RUM source is the beacon.
- Commit rules: commitlint enforces the documented message rules and oversized commits are blocked
  before push.

### Removed

- The local canonical status panel (`/dashboard/estado` and `/api/dashboard/estado`), the Vercel
  usage card, the Upstash rate-limit backend and its variables, and the `X-Render-Timing` response
  headers.

### Fixed

- `CF-Connecting-IP` is trusted only on Cloudflare Workers. On Vercel a visitor could send it and
  choose their rate-limit bucket; the client IP now comes from `X-Forwarded-For`, then `X-Real-IP`.
- Profile tokens reach shared section styles (location lede and gifts title defaults).
- The v0.24.0-beta.1 family roles note is corrected.
- Jest ignores nested agent worktrees under `.claude/worktrees`.

### Verification

| Check          | Result                                                                       |
| :------------- | :--------------------------------------------------------------------------- |
| Repository CI  | Passed on every develop merge; one font-timing visual capture was rerun once |
| Preview smoke  | VERIFIED for each integrated branch and for the release merge                |
| Preview checks | Published images load, crons answer 401 without secret, no `X-Render-Timing` |
| Web analytics  | Beacon loads (200) and reports (204); no `/_vercel/insights` in the HTML     |
| Unit tests     | Cloudinary REST client and adapter: 31 passed                                |

### Known issues

- Editor image upload needs `CLOUDINARY_*` credentials, which no Vercel environment declares; the
  REST client is covered by unit tests and delivery of published images is unchanged.
- The app still reads `base_demo_id`, `snapshot` and `submission_id`; a separate release retires
  those reads before the column contract.

## [0.24.0-beta.1] - 2026-10-14

Release checkpoint that extends the design ranking to every published client invitation with
confidence levels and a Demos tab, closes public invitations one year after their event, retires
past catalog-only invitations and decouples definitions from demos, and consolidates tooling, CSS
profiles and contracts.

### Added

- **Ranking de diseños v2**: la pestaña Invitaciones lista todas las invitaciones de cliente
  publicadas (`list_invitation_engagement_ranking_v2`, migración `20261013150000`, expand,
  `service_role`) con niveles de confianza (exacto, medido, inferido), filtros y facetas derivados
  de los datos y estado en la URL. La tasa de respuesta es la métrica por defecto; la conversión es
  una cota superior y las invitaciones con confirmación por WhatsApp quedan fuera de los órdenes por
  respuesta.
- **Pestaña Demos** (`GET /api/dashboard/admin/engagement/demos`): retención del diseño por demo
  sobre tráfico externo de 30 o 60 días (rebote, alcance 50/75/100 % y contactos por cada 100
  sesiones).
- **Ventana de vigencia**: una invitación pública cierra al final del día de su aniversario (evento
  - 1 año, zona horaria del evento). Vencida responde igual que deshabilitada: página neutral, RSVP,
    enlaces cortos, ubicación, recuerdos y medios de vista previa. Las demos y las invitaciones sin
    fecha no vencen; la planeación de releases y `prod:apply` omiten las definiciones vencidas.

### Changed

- Nine past catalog-only definitions leave the repository with their assets, baselines and tests.
  Their published content is untouched; `sacred-keepsake` and the `america-johana`, `leah-lexa`,
  `luna-y-estrella` and `xareni-iyarit` profiles stay, with removal dates after their validity
  window.
- Definitions no longer depend on demos: `baseDemoId`, the demo preset catalog and the manual
  `archive` field leave the definition contract, the design gate reads the theme preset, and
  provisioning never derives `base_demo_id` or `snapshot` (existing rows are not overwritten).
- The angelic-presence demos are named after their event and preset; the old URLs answer a permanent
  redirect (`/bautizo/demo-bautismo-angelic-presence`,
  `/primera-comunion/demo-primera-comunion-illustrated`).
- Client and demo rules live in token-only profiles, reveal sheets are emitted once, and tests
  reject client selectors outside profiles.
- Tooling shares one target URL resolver, psql runners and CLI helpers; unused aliases, overrides
  and exports are removed and GA4 reads only `PUBLIC_GA_MEASUREMENT_ID`.
- The owner allowed to record owner review is the first `SUPER_ADMIN_EMAILS` entry, now a typed
  server variable that Preview and Production must declare.
- Dependencies: `@astrojs/vercel` 11.0.14 and `astro` 7.3.8, `handlebars` 4.7.10 through a workspace
  override (two critical advisories), plus the grouped tooling updates.

### Fixed

- A deployment without a declared identity fails closed: the platform panel shows no environment and
  the memories cleanup cron answers 503.
- Preview purge and fixture scripts reject any project other than the canonical Preview one.
- The RSVP island no longer bundles the server WhatsApp helper.
- Pending itinerary times read "Por confirmar", and the locked reply-card RSVP drops the eyebrow and
  separator.
- `@astrojs/vercel` 11.0.13 crashed Preview functions on a static import; 11.0.14 fixes it.

### Verification

| Check                   | Result                                                                   |
| :---------------------- | :----------------------------------------------------------------------- |
| Repository CI           | Passed on `6bd548c7c` (develop); release PR certifies the final tree     |
| Visual certification    | 310 browser tests passed in the pinned Linux runtime for `e6513b812`     |
| Preview smoke           | Green for `9f35f84f2` with `20261013150000` applied                      |
| Preview checks          | Redirects, restored profiles equal Production, disabled 403 / memory 404 |
| Production schema audit | Pending: `20261013150000` is applied before the deploy                   |

### Known issues

- The ranking keeps the v1 routine and the `base_demo_id`/`snapshot` columns until the contract
  release that retires them.
- `destenid-sofia` and `naydelin-paredes` are still in authoring and are not published.

## [0.23.1-beta.1] - 2026-10-13

Patch checkpoint for the Production smoke of v0.23.0-beta.1, which failed because an invitation the
administrator disabled (`xv/mia-pintor`) correctly answers the neutral 403 page.

### Fixed

- The published-media verifier used by the Production smoke reads each invitation's `public_access`:
  a disabled invitation passes when its route answers 403 and fails when it is still publicly
  reachable, instead of being reported as a broken route.

### Verification

| Check                   | Result                                                        |
| :---------------------- | :------------------------------------------------------------ |
| Repository Policy       | Release PR certifies the final tree                           |
| Application Suite       | Verifier route tests (enabled 200, disabled 403, both faults) |
| Production schema audit | `CURRENT` at `20261013120000` (no schema change)              |

## [0.23.0-beta.1] - 2026-10-13

Release checkpoint that adds the administrator design ranking over engagement snapshots, resolves
the deploy identity from a provider-neutral module, and makes `prod:apply` stop early while
Repository CI is still running.

### Added

- **Ranking de diseños** (`/dashboard/admin/ranking`, administrador): comparación interna de
  invitaciones y diseños sobre los snapshots permanentes de engagement, con las reglas de la
  especificación aplicadas en la base de datos (`list_invitation_engagement_ranking`, migración
  `20261013120000`, `service_role`): mismo tipo de evento, snapshot final sobre el rolling, muestra
  mínima de 20 invitados por invitación y 5 invitaciones comparables por grupo de diseño. Las filas
  con muestra insuficiente se muestran en gris con el motivo; los datos existen desde 2026-10-12.

### Changed

- **Deploy identity**: hosted environments declare `CELEBRA_DEPLOY_ENV` (`production` or `preview`,
  set in Vercel for both) and `src/lib/server/deploy-identity.ts` is its only reader; a local
  process is recognized positively and any other combination fails closed. `validate:structure`
  rejects hosting-platform identity reads and `NODE_ENV` decisions in `src/`.
- **`prod:apply` readiness**: trusted CI checks for the clean HEAD are read before the local
  release-check, and the error separates "Release checks pending" (CI still running, retry) from
  "Release checks blocked" (a check failed), with each check's state.

### Fixed

- Session and CSRF cookies always carry `Secure` outside a local process, and debug payloads on the
  session and dashboard events endpoints require a local process (the platform injects
  `NODE_ENV=development` at runtime, which made the old production checks false).
- The mutation contract evidence query stays under the 100-argument limit of `json_build_object`.

### Verification

| Check                   | Result                                                               |
| :---------------------- | :------------------------------------------------------------------- |
| Repository Policy       | Passed on `bd0d13d40` (develop); release PR certifies the final tree |
| Application Suite       | Passed on `bd0d13d40` (unit, database, static, browser)              |
| Preview smoke           | `VERIFIED` for `fc45cfe8f` with `20261013120000` applied             |
| Production schema audit | `CURRENT` at `20261013120000`                                        |

### Known issues

- The ranking reads snapshots collected since 2026-10-12; most invitations show an insufficient
  sample until they reach 20 shared guests.

## [0.22.0-beta.1] - 2026-10-13

Release checkpoint that adds per-invitation payment and public access controls, the design-rights
footer line, and the contract migration that retires the legacy guest view RPC.

### Added

- **Invitation access controls**: `invitation_access_controls` (payment status and public access per
  invitation, migration `20261013100000`, backfilled as paid and enabled), an administrator panel to
  set them, unpaid previews served with a banner, themed seals on the photo sections, watermarked
  photos and copy friction, and a neutral 403 page for disabled invitations.
- **Design rights**: `© {year} Celebra-me · Diseño protegido · Términos` in the invitation footer,
  `author`/`copyright` metadata and a license link on every page, AI crawlers refused on client
  invitations, and the preview license and copy restrictions stated in `/terminos`.

### Changed

- Client invitations are never indexed (`X-Robots-Tag` and `robots` meta); demos stay indexable.
- The editorial-magazine preset declares `--countdown-footer-style: italic`, so the magazine-folio
  countdown footer renders as accepted regardless of stylesheet order.
- Contract migration `20261013110000` drops `track_guest_invitation_view_public`; its rollout entry
  requires the deployed `guest_engagement_only_client` capability (live since v0.21.0-beta.1).

### Verification

| Check                   | Result                                                                     |
| :---------------------- | :------------------------------------------------------------------------- |
| Repository Policy       | Passed on `e72801de7` (develop); release PR certifies the final tree       |
| Application Suite       | Passed on `e72801de7` (unit, database, static, browser)                    |
| Visual certification    | 56 pages change only by the footer rights line (186 captures, `a670a3b2e`) |
| Preview smoke           | `VERIFIED` for `e72801de7` after applying `20261013100000`                 |
| Production schema audit | `CURRENT` at `20261013100000`; `20261013110000` applied after this deploy  |

### Known issues

- `20261013110000` is a contract: Preview and Production receive it from this checkpoint with the
  deployed-application evidence of v0.21.0-beta.1; Local history carries the superseded
  `20261012210000` row until it is renamed.

## [0.21.0-beta.1] - 2026-10-12

Release checkpoint that publishes the America XV invitation definition and finishes the legacy
retirement on the application side after the contract migrations reached every hosted database.

### Added

- **America XV** managed definition published (`/xv/america`, `storybook-lilac`) with its creative
  acceptance recorded in `docs/invitations/america.md` and accepted mobile and desktop visual
  baselines (186 captures).

### Changed

- **Legacy table contracts** (`20261012200000`–`20261012200200`) renumbered after the previous
  checkpoint and applied to Local, Preview and Production; the schema audit reports relations that a
  pending migration drops as informational instead of blocking.
- **Guest view telemetry retired**: `/api/invitacion/:inviteId/view` and the
  `track_guest_invitation_view_public` client are removed; guest reads and dashboard queries assume
  the engagement columns exist (the expand-phase compatibility guards are gone). The contract
  migration that drops the RPC ships in the next checkpoint: it requires smoke-tested Production
  evidence of this deployment, which in turn requires the America content to be live.
- Engagement event ingestion accepts any UUID-shaped invitation id rather than RFC-variant UUIDs
  only.

### Verification

| Check                   | Result                                                                   |
| :---------------------- | :----------------------------------------------------------------------- |
| Repository Policy       | Passed on `7b943e1d9` (develop); release PR certifies the final tree     |
| Application Suite       | unit, database and static tiers passed on `7b943e1d9`; browser on the PR |
| Visual certification    | 2 changes (new America pages) across 186 captures for `52c22e47f`        |
| Preview smoke           | Deployment and health passed for `7b943e1d9`                             |
| Production schema audit | `CURRENT` at `20261012200200`                                            |

### Known issues

- `feat/invitation-access-controls` remains pending: it needs a rebase on `develop`, visual
  regression fixes and its migration renumbered after `20261012200200`.
- The America content must be applied to Preview and Production before their smoke runs pass,
  because the public-content smoke covers every published definition.
- `track_guest_invitation_view_public` still exists in hosted databases until the deferred contract
  migration (`feat/retire-guest-view-rpc-contract`) lands.

## [0.20.0-beta.1] - 2026-10-12

Release checkpoint for Production `1fc90b4c8` (PR #234) consolidating guest engagement analytics,
the America XV storybook invitation, the event memories redesign, invitation operations tooling and
the application side of the legacy table retirement since v0.19.0-beta.1.

### Added

- **Guest engagement analytics**: an append-only `guest_engagement_events` ledger with a closed
  event taxonomy (link preview, open, depth milestones, RSVP form steps, RSVP submitted),
  `POST /api/invitacion/:inviteId/events` ingestion with server-side traffic classification (guest,
  host, test, bot, non-production), browser instrumentation that records an open only after the page
  is visible, chat link-preview capture on short links, a host funnel and test-guest flag in the
  dashboard, permanent anonymous per-invitation snapshots, and daily anonymization of guest rows 180
  days after the event (`/api/cron/engagement-maintenance`). Spec:
  `docs/domains/rsvp/engagement-analytics.md`. Requires migrations `20261010120000` and
  `20261010130000`.
- **America XV storybook invitation** with the new `storybook-lilac` preset, lantern reveal,
  ornament sets, folio intersections and America-only art scoped to its visual profile.
- **Managed invitations** published or refined: Aithan Darell, Mía Pintor, Naydelin Paredes, Melissa
  y Luis Osmar, Allison Scarlett, Celestial Blue demo; demo catalog with copyable public links;
  venue maps.
- **Event memories (guest photo/video QR)** as a canonical per-event feature with its own public
  slug, upload window, retention, quotas, commercial entitlement, share section, organizer
  moderation and diagnostics; platform usage console.
- **Branding removal per event** (`events.branding_removal_guest_limit`, migration `20261009220000`)
  and event memberships.
- **Operator tooling**: interactive CLI menus for `dbs`, `release` and `prod:apply`, release
  classification with exact operational evidence, Vercel build-skip for unchanged Preview trees,
  CI-gated Preview delivery and exact-SHA visual certification (`pnpm validate:prepush`).
- **Invitation work tracking** in the dashboard with protected concurrent updates.

### Changed

- **Legacy retirement, application side**: the app no longer reads claim codes, intake capture, RSVP
  v1, host profiles or the Valentina memories tables; host self-registration is retired. The
  contract migrations that drop those tables land in a later checkpoint.
- **Publication flow hardening** and codebase reduction (dead exports, generated worker types,
  phase-labelled files, redundant develop validation).
- **Visual certification moved to Repository CI**; the pre-push hook replays commit validation and
  hands off to Git LFS; a `Browser scope` job skips byte-identical browser inputs.
- **Share messages** derive the event date with the same precedence as `events.event_date`
  (`eventTiming` before the legacy hero date).
- Dependency maintenance (zod 4.6.5, sharp 0.35.5, nodemailer 10.0.16, framer-motion 13.5.1, ts-jest
  29.4.14).

### Fixed

- Admin event updates keep omitted fields on partial PATCH, guard the event version, and keep a
  disabled RSVP closed when publishing (migration `20261010180000`).
- Native confirm dialogs in the dashboard replaced with `ConfirmModal`; editor notices use the
  formal register.
- Guest reads tolerate a database that has not received the engagement columns yet, so Preview and
  Production keep serving invitations while migrations are queued.
- Social crawler detection no longer treats the Instagram in-app browser as a crawler.
- `prod:apply` lifecycle noise and pre-apply image checks verify live objects only.
- Memory spaces expire catalog rows with their objects; moderation requests carry the CSRF token;
  upload capabilities are sealed; session anonymization is atomic and idempotent.
- Public invitation reads limit the static fallback archive check to its required field;
  index-choreography galleries and the portrait-letter thank-you composition render as published.

### Verification

| Check                   | Result                                                |
| :---------------------- | :---------------------------------------------------- |
| Repository Policy       | Passed on `22deb888c` (develop) and PR #234           |
| Application Suite       | Passed (7,633 Jest tests; database and browser tiers) |
| Visual certification    | 0 changes across 184 captures for `22deb888c`         |
| Preview smoke           | Passed (`VERIFIED`)                                   |
| Production smoke        | Passed on redeploy `dpl_ApvR6voPkH7ZP5EG6jHfsjvHpc4t` |
| Production schema audit | `CURRENT` at `20261010180000`                         |

### Known issues

- The first Production deployment of `1fc90b4c8` was never reported to GitHub by Vercel; a redeploy
  of the same commit produced the recorded deployment and smoke.
- `ops:release-status --target production` reports `PENDING` for this checkpoint because the
  redeploy status carries no `environment_url`; health correlation was verified manually.
- Legacy table contract migrations (`feat/retire-legacy-tables-contracts`) and invitation access
  controls (`feat/invitation-access-controls`) are pending and must be renumbered after
  `20261010180000` before they can reach hosted databases.
- The storybook-lanterns envelope chime plays for every invitation on that preset, demo included.

## [0.19.0-beta.1] - 2026-08-24

Release checkpoint consolidating managed invitation corpus growth, release provenance hardening,
intake performance, dependency maintenance, and protected fast-forward promotion since
`v0.18.0-beta.1`.

### Added

- **Managed Invitation Corpus**: Valentina Hernandez joined the managed definition catalog, Renata
  and Leslie definitions were published, and the local render corpus expanded to 17 invitations.
- **Promotion Comparison Coverage**: Managed release tooling gained explicit semantic comparison and
  promotional fingerprint coverage for hosted and uploaded asset representations.

### Changed

- **Managed Release Pipeline**: Release planning now separates provenance state queries, recovers
  stale provenance safely, and reuses exact Preview approval when the destination is already
  production-ready.
- **Intake and Dashboard Loading**: Invitation list queries request only the RSVP content slice,
  demo synchronization is opt-in, and admin invitation loading is explicit at the consuming view.
- **Dependency and CI Baseline**: Supported runtime and development dependencies were refreshed;
  Dependabot updates are grouped by ecosystem area, and repository policy and application checks
  validate pull requests targeting both integration branches.
- **Git Promotion Governance**: `develop` receives reviewed changes through pull requests, while
  `main` accepts only checked fast-forward promotion of the exact validated `develop` commit.

### Fixed

- **Content-Only Asset Parity**: Hosted asset strings and canonical uploaded references now compare
  by delivery semantics instead of producing false drift during managed promotion.
- **Editorial Magazine Composition**: Legacy variant normalization, location labels, gallery rail,
  numbered itinerary, responsive typography, padding, and crop behavior were aligned.
- **Valentina Social Metadata**: Social sharing metadata reuses the approved portrait asset instead
  of introducing a conflicting delivery role.

### Removed

- Obsolete preset/demo audit and invitation seed utilities, superseded reports and planning records,
  and the unused typography compatibility inventory.

### Verification

| Check              | Result                                                                                        |
| :----------------- | :-------------------------------------------------------------------------------------------- |
| Repository CI      | Passed — type-check, lint, policy validators, and Astro/Vercel build                          |
| Tests              | Passed — 502 suites passed, 1 skipped; 5745 tests passed, 1 skipped                           |
| Browser            | Passed — 42 Playwright tests                                                                  |
| Database contracts | Passed — RSVP and managed disposable contracts; Local, Preview, and Production audits CURRENT |

### Known issues

- Production dependency audit reports 8 high-severity transitive advisories and no critical
  advisories. Unsupported overrides remain intentionally excluded while Astro/Vercel upstream
  resolutions are monitored.
- Production migration history and structural object audit are CURRENT, while its global schema
  fingerprint differs from Local/Preview and remains a read-only diagnostic follow-up.
- One managed invitation remains pending Production promotion. No content or schema mutation is
  included in this checkpoint; a fresh critical backup and owner authorization remain mandatory
  before any future Production apply.

## [0.18.0-beta.1] - 2026-08-18

Release checkpoint consolidating invitation composition, delivery governance, operational status,
and managed publication changes since `v0.17.0-beta.1`.

### Added

- **Managed Invitation Profiles**: Leslie Perez and Renata invitation definitions, assets, content
  contracts, responsive presentation, and visual regression coverage.
- **Canonical Operational Status**: Dashboard status panel, typed evidence and remediation plans,
  publication details, and canonical status API replacing the legacy observability surface.
- **Owner Production Apply**: Production mutation orchestration with explicit permits, backup and
  preflight checks, paired patch previews, mutation contracts, and recovery integrity controls.
- **Invitation Delivery Governance**: Delivery metrics, CSS parity checks, deferred stylesheet
  promotion, and role-aware asset delivery contracts.

### Changed

- **Structural Variant Architecture**: Section-owned variants, portable invitation compositions,
  theme-shell ownership, and profile-specific visual rhythm rules are now enforced across content,
  rendering, and styles.
- **Managed Release Pipeline**: Local and hosted asset reconciliation now supports storage-provider
  abstraction, Cloudinary-era assets, source hash validation, and deterministic publication plans.
- **Database Operations**: Migration, backup, parity, disposable validation, and production patch
  tooling now share guarded orchestration and explicit operational evidence.

### Fixed

- **Invitation path-role image budgets**: Managed release and dashboard publish reject an uploaded
  image bound to a stricter visual role than its bytes allow (for example a desktop hero reused as
  `hero.backgroundImageMobile`). Transfer-weight ceilings remain the `IMAGE_ROLE_WEIGHT_TARGETS`
  SSOT.

## [0.17.0-beta.1] - 2026-08-11

Feature release consolidating Victoria & Roberto real wedding client invitation provisioning,
section-owned structural variants architecture, draft restoration and contract audit tooling, and
Git safety v2 lifecycle updates since `v0.16.0-beta.1`.

### Added

- **Victoria & Roberto Wedding Client Invitation**: Managed wedding client invitation
  (`/boda/victoria-y-roberto`) with custom visual profile, intersection treatments, editorial
  layout, typography scale, focal points, pending timeline status fallback, and artwork plate map
  previews on venue cards.
- **Section-Owned Structural Variants Architecture**: Section-level structural variants
  (`split-cover`, `split-map`, `split-groups`, `single-keepsake` gallery, `timeline-paper`
  itinerary) encapsulated into invitation profile styles, with independent gallery variant
  stylesheet resolution.
- **Draft Restoration & Contract Audit System**: Services and CLI tools for draft restoration
  (`invitation:draft-restore`, `invitation:draft-canonicalize`), contract audit
  (`invitation:draft-audit`), and section restore controls in `InvitationEditor`.
- **Markdown Table Readability Gate**: Markdown table formatting and validation script
  (`pnpm validate:markdown-tables` / `pnpm format:markdown-tables`) integrated into `lint-staged`
  and CI.

### Changed

- **SCSS Delivery & Theme Bundles**: Decoupled section variant stylesheets from preset bundles and
  refactored gallery SCSS using semantic palette tokens.
- **Git Safety Lifecycle v2**: Hardened pre-commit and lane lifecycle scripts
  (`pnpm agent:git-safety:start`, `pnpm agent:git-safety:finish`).

### Verification

| Check      | Result                                        |
| :--------- | :-------------------------------------------- |
| Type-check | Passed (0 errors, 0 warnings, 0 hints)        |
| Tests      | Passed (449 suites passed, 5097 tests passed) |
| Build      | Passed (Astro SSR + Vercel adapter)           |

## [0.16.0-beta.1] - 2026-08-07

Comprehensive release consolidating public RSVP SECURITY DEFINER RPC architecture, Daniela y Martín
real wedding invitation ship, CLI pipeline consolidations (`pnpm dbs`, `pnpm invitation:release`,
`pnpm db:migrate`), multi-lane worktrees, production disaster recovery workflows, admin user
authentication management, provisioning reconciliation tools, and agent governance matrices since
`v0.15.0-beta.1`.

### Added

- **Daniela y Martín Wedding Client Invitation**: Managed wedding client invitation
  (`/boda/daniela-y-martin`) with personalized access section, arch-led family section redesign,
  custom gifts/gallery composition, and updated footer branding.
- **CLI Pipeline Consolidations**:
  - `pnpm dbs`: Unified status command (`scripts/provision/dbs-cli.ts`) for cross-environment
    inspection (`Local`, `Preview`, `Production`) across `CONTENT` and `SCHEMA`.
  - `pnpm invitation:release`: Unified invitation release CLI
    (`scripts/provision/invitation-release-cli.ts`) consolidating publication workflows.
  - `pnpm db:migrate`: Unified schema migration orchestrator CLI (`scripts/db/migrate-cli.ts`)
    replacing environment-specific wrappers.
- **Public Guest RSVP Security RPCs**: Atomic `SECURITY DEFINER` Postgres RPCs (`submit_guest_rsvp`,
  `verify_guest_access`) eliminating direct public table mutation permissions, backed by schema
  contract gating, non-locking append-only mutation receipts (`invitation_mutation_receipts`), and
  isolated disposable contract tests.
- **Content Parity System**: CLI (`pnpm invitation:content-parity`), contract enforcement,
  preview-sync RSVP reset awareness, and governance integration across agent rules and domain docs.
- **Managed Reconciliation & Provisioning CLI**: Guided reconciliation for managed divergence
  (`c2512140`), identity rekey support for local invitation slug migrations (`3474ea8e`), decoupled
  `hostLoginAlias` (`59b01a20`), interactive section/field content prompts (`a7fc69c0`), and unified
  cross-environment inspection CLI (`pnpm dbs`).
- **Four-Lane Worktree Architecture**: Persistent 4-lane worktree layout (`dev-local`,
  `dev-preview`, `dev-extra`, `Integration`), worktree status CLI, pre-commit `detached-head` guard,
  stable per-lane Astro port assignment, Windows-safe PowerShell helper, and runtime environment
  bootstrap.
- **Admin Auth & Credentials Management**: Password reset and forced change flow with memorable
  word-digit passwords (`ChangePasswordModal`), admin rate-limiting (`74ac905d`), managed-user login
  alias editing (`076a0f5e`), and super-admin global event listing
  (`/dashboard/admin/invitaciones`).
- **Production Backup & Recovery Infrastructure**: Encrypted daily Production backup workflow
  (`62ca2aae`), critical backup manifest generator (`37de18f7`), disposable restore verifier
  (`db:restore:verify-disposable`), failure stderr reporting (`afb718e8`), and integrity profile
  cutover support (`9db6b02b`).
- **Alba Rosa Quiñones Invitation Enhancements**: Age lockup composition on Hero for milestone
  anniversaries/birthdays (`01467388`), senior-friendly typography/contrast, arch-led family layout,
  and surname spelling correction (`alba-rosa-quinones`).
- **Agent Governance Matrix**: Structural routing matrix (`.agent/routing-matrix.yaml`) and code
  ownership registry (`.agent/ownership.yaml`) with structure validation script
  (`pnpm validate:structure`).

### Changed

- **Editor & Publication Infrastructure**: Provenance tracking for draft mutations
  (`publication_provenance`), atomic editor metadata/restore RPCs (`3521dfaf`, `9ba24029`),
  thank-you preview parity via prior published content projection, and field identity preservation
  in section saves.
- **Screenshot Engine Architecture**: Modular extraction of capture submodules (`full-page`,
  `viewport`, `clip`) from monolithic `capture.ts` with document-space full-page capture and
  granular failure reporting.
- **Provision & DB Parity**: Decoupled CDN asset probes from promotion plan identity; added portable
  RSVP `pgcrypto` support and migration deployment compatibility.
- **Testing & CI Classification**: Deterministic Local Supabase URL stubs for zero-DB CI runs,
  `@extended` classification for live DB E2E tests, and webServer lifecycle hardening.

- **Observabilidad direct alignment**: when Local/Preview/Production current managed drafts match
  (including asset slots), delivery can be `ALIGNED` without legacy provenance; otherwise baseline
  three-way reconciliation still applies.
- **Free-tier Production recovery**: local Windows EFS critical backups support unattended daily
  reporting, category byte metrics, checksum verification, and 30-daily/12-monthly retention.

### Fixed

- **Database & Migration Safety**: Enforced `CONFIRM_PROD_MIGRATION` guard in production migration
  CLI, corrected auth boolean export nullability, and non-locking append-only receipt serialization.
- **CI & Local Scripts**: Handled non-existent files in changed-files detection script, direct
  `commitlint` invocation to avoid Windows `cmd.exe` path collisions, and `structuredClone`
  undefined guard in section merging.

### Removed

- **Legacy & Obsolete DB CLI Commands**: `pnpm db:sync`, `pnpm db:local:migrate`,
  `pnpm db:preview:migrate`, and `pnpm db:prod:migrate` (unified behind `pnpm db:migrate`).
- **Legacy Invitation Pipeline Commands**: `pnpm invitation:update`, `pnpm invitation:promote`, and
  `pnpm invitation:approvals:migrate` (unified behind `pnpm invitation:release`).
- **Approval Scaffolds & Evidence Artifacts**: Retired ad-hoc approval scaffolds and `-evidence`
  file artifacts from repository and governance docs.
- **Maintenance Cleanup**: Removed orphaned scripts, legacy segment worktree lanes, outdated asset
  dumps, and unneeded debug logs.

## [0.15.0-beta.1] - 2026-07-28

Alba Rosa Quiñones client invitation, premium motion system, and preview infrastructure since
`v0.14.0-beta.1`.

### Added

- **Alba Rosa Quiñones**: cumple 70 invitation on luxury-hacienda with Lane A Jardín Cobalto
  profile, 8 managed-release WebP assets, interludes content model, and intersection profiles.
- **Premium motion system**: unified reveal coordinator with tokenized premium recipes, ambient
  interlude, intersection profiles, bounded safety timer, and scroll-reveal contract.
- **Celestial Blue cinematic demo**: cinematic demo profile with editorial intersection treatments;
  motion audit and closure documentation.
- **Preview revision tracking**: draft revision gate replacing cache-busting version parameter;
  optimistic concurrency via provenance projection on drafts.
- **Asset delivery service**: provider-aware URL resolution for Supabase and Cloudinary with
  fallback chain.
- **Draft mutation service**: managed merge baseline resolution and draft mutation with provenance.
- **Invitation preparation system**: readiness classification, event completeness checks, image
  optimization, owner decision pack, and markdown state serialization.
- **Branch lane tooling v2.1**: migration parity, lane status, diagnosis, checkpoint, clearance,
  disposable remediation, and database-sensitive path detection scripts.
- **Locked RSVP preview component**: `LockedRsvpPreview.astro` for pre-RSVP gate state.
- **Celestial Blue paper credential theme**: personalized-access theme integration.
- **Itinerary timeline paper variant**: `_timeline-paper.scss` section theme.
- **Enchanted Rose location maps**: restored demo maps.

### Changed

- **Alba Rosa Quiñones**: final editorial redesign — neutral palette, simplified Hero (person →
  occasion → date), diagonal cuts, café removal, responsive fixes, integrated navy RSVP surface,
  arch-led Family layout.
- **Celestial Blue demo**: SVG displacement filter replaced with grain noise on family panel;
  gallery reduced from 10 to 8 images.
- **Envelope reveal**: integrated multi-renderer seals with wax-monogram anchor on flap fold;
  softened post-open hero scroll handoff.
- **Abril profile**: celestial-blue itinerary variant with Bodoni watermark; gifts section added.
- **Animations**: fail-open timer cleared on full reveal; parallax and competing transforms removed
  from interlude; entrances gated to revealed state.
- **Itinerary section**: stagger delays capped for celestial/enchanted presets.
- **Gallery**: content aspect ratio support in preview crops; key, layoutRole, and aspectRatio
  fields for metadata-driven layout.
- **Theme presets**: various refinements across celestial-blue, enchanted-rose, jewelry-box,
  luxury-hacienda, and premiere-floral.
- **Music**: autoplay suppressed in dev/demo mode.

### Fixed

- Multiple scroll-reveal selector and timing resolutions across invitation sections.
- Gallery count and title display alignment for celestial-blue.

### Data / model

- New migration: `20260727180000_managed_provenance_projection_baseline` (managed release provenance
  projection, optimistic concurrency on drafts).
- Shared content schema: intersection profiles field added.

## [0.14.0-beta.1]

Envelope seal system, new talent packs, and Celestial Blue evolution since `v0.13.0-beta.1`.

### Added

- **Envelope seal system**: wax-organic, wax-medallion, and wax-monogram renderers with resolution
  resolver, container-query size tiers, and seal-icon integration — supporting multi-renderer seal
  profiles per invitation.
- **Raster seal content**: document renderer model and envelope seal configuration in the content
  schema.
- **New talent packs**: Ice Loggia (Camila, 24 shots), Ice Waves (Camila), and Marble Moon (Camila,
  20 shots) with model documentation and shot prompts (`src/assets/images/talents/`).
- **Provision sourceHash validation**: reject stale file packages with mismatched source hashes
  during import.

### Changed

- **Celestial Blue demo**: Ice Loggia talent photo refresh, Look P interludes, family featured
  image, desktop hero crop, and cooler shared-light envelope/seal polish with deeper satin wax
  palette and richer shadows.
- **Wax-monogram seal**: redesigned with pressed atelier aesthetic and separator support.
- **Envelope reveal**: integrated multi-renderer seals with wax-monogram anchor on flap fold and
  shared-light sheen polish.
- **Celestial Blue reveal theme**: deeper satin wax palette and richer shadow profiles.

### Data / model

- Schema: dropped unused `deleted_events` view (`20260726170000_drop_deleted_events_view`).

## [0.13.0-beta.1] - 2026-07-25

Platform, managed-invitation lifecycle, and client-invitation evolution since `v0.12.0`.

### Added

- **Managed invitation lifecycle**: unified `invitation:update` pipeline with semantic plans,
  approval/provenance, asset reconciliation, legacy production adoption, safe partial-failure
  cleanup, and Spanish CLI presenter — replacing fragmented promote/package CLIs.
- **Cloudinary asset provider**: provider-neutral invitation asset columns, Cloudinary adapter,
  apply/import/reorganize helpers, and operator scripts (script-scoped credentials).
- **Client invitations**: Romina Ríos Chaparro visual/venue finalization; Abril Michelle Becerra Rea
  invitation definition, assets, and hero/gallery role work (detail in `docs/invitations/`; Abril
  production not verified in this checkpoint).
- **Location zoom**: optional map zoom on coordinate schema, intake mapper, and venue/map
  components; rustic static-tile map style option.
- **Preview E2E harness**: external Vercel Preview Playwright configs/modes (public / provision /
  publication) with hardened timing and idempotency checks.

### Changed

- **Platform baseline**: Astro 7.1.x (`@astrojs/vercel` 11.x, `@astrojs/react` 6.x, Vite 8) and a
  hybrid TypeScript arrangement (CLI **7.0.2** via `@typescript/native`; tooling API via
  `@typescript/typescript6` for ESLint / `astro check` / `ts-jest`). Coordinated latest-stable
  dependency refresh; Jest transforms only the ESM `htmlparser2` parser graph while Vite bundles
  that graph for Vercel SSR; ESLint 10 uses `eslint-plugin-import-x` for supported peers; global
  SCSS no longer uses Astro-scoped `:global()` (Lightning CSS safe).
- **Invitation SCSS delivery**: redundant per-section preset passthroughs removed; preset bundles
  remain the CSS delivery surface via the section CSS resolver.
- **Env contract alignment**: runtime typing and `.env.example` reconciled; Cloudinary credentials
  treated as script-only operational inputs (not app `ImportMetaEnv`).
- **Operator docs contract**: ownership matrix / invitation authority chain and layered CHANGELOG
  policy refreshed in `.agent/index.md` and `docs/core/release-process.md`.
- **Screenshot QA tooling**: section-based inventory, physical verification, and modular capture
  utilities for clearer operator workflows.
- **CI / validation**: shared validation runner and `validate:structure` gate in `pnpm run ci`;
  pre-commit runs lint-staged then source-based related Jest tests; E2E infra/visual tiers via
  `scripts/run-e2e-tier.mjs`; commit-validation workflow job split and display rename.

### Fixed

- **Vercel SSR sanitize-html**: bundle the full `sanitize-html` runtime graph so production SSR does
  not miss transitive parser modules.
- **Invitation root landmark**: replace invitation-root `<main>` wrapper with `<div>` to avoid
  nested landmark conflicts with the page layout.
- **EditorialMagazineHero screenshot marker**: keep section marker attributes for capture/audit
  tooling.
- **Provision diagnostics**: post-RPC event lookup, array comparison guards in update plans, and
  stronger preflight/asset reconciliation errors.

### Data / model

- Schema impact summary: managed invitation release provenance; atomic Romina legacy adoption (+
  digest schema); invitation-assets Cloudinary provider columns. Full history remains in
  `supabase/migrations/`.

### Verification

| Check      | Result                                                    |
| :--------- | :-------------------------------------------------------- |
| Type-check | Passed — 0 errors, 0 warnings, 0 hints                    |
| Tests      | Passed — 320 suites, 3983 tests; 1 suite / 1 test skipped |
| Build      | Passed — Astro SSR + Vercel adapter + sitemap             |

### Known caveats

- Database-dependent production use requires applying the summarized migrations before deploying
  dependent app/operator paths (`docs/core/release-process.md` → Database-dependent releases).

## [0.12.0] - 2026-07-20

Security and operational hardening checkpoint (tagged `v0.12.0`; changelog entry recorded
retrospectively at the `0.13.0-beta.1` prepare step).

### Fixed

- **CodeQL / security hardening**: unbiased ID generation via `crypto.randomInt`; exact and
  dot-delimited hostname validation for analytics/script domains; workflow `contents: read`
  permissions; operational security and alert remediation policy in gatekeeper rules.

## [0.11.0-beta.1] - 2026-07-07

### Added

- **América Johana XV client invitation**: full client invitation with celestial-blue preset, venue
  coordinates, gallery images, production SQL patches, PREFLIGHT safety checks, hero layout
  migration, and comprehensive test coverage
- **Primera Comunión event type**: new event type with showroom hero image, per-event CTA labels,
  alternate slugs, and demo items
- **Complete open graph landing page redesign**: new hero with crossfade and event photography,
  responsive hero backgrounds, event-type selector with tabbed showroom and phone mockups, Guest
  Experience section replacing About Us, ProductProof with comparison cards (antes/durante/
  resultado), PhotographicInterlude, HowItWorks section, Services as operations dossier panel,
  Pricing with package recommender quiz and tier-dynamic promo codes, testimonials as editorial
  quote rotator, phone-first contact form
- **Commercial analytics MVP**: GA4 forwarder, Meta Pixel, consent banner with vanilla client JS,
  route-policy-gated tracking, event ingestion service, lead auto-creation and repository,
  commercial dashboard page with attribution data, internal exclusion, event contract
- **Demo counterpart architecture**: `templateId` and `visualProfileId` in demo content, demo
  counterpart audit, demo showroom pages with lookbook layout and style selector
- **Screenshot QA tool**: full Playwright-based capture engine with plan resolution, per-section
  capture, audit mode with validation reports, section data attributes, landing full-page stitching,
  and interactive capture mode
- **RSVP personalized access copy**: customizable `personalizedAccess` copy per invitation content,
  editable from editor controls
- **Scroll-reveal entrance animations**: scroll-reveal CSS animations added across invitation
  sections
- **WhatsApp CTA preserveMessage opt-in**: `preserveMessage` flag to keep curated CTA text
- **Role-based agent architecture**: `.agent/agents/` role contracts for builder, copywriter, QA,
  and visual-director roles; routing rules and delegation patterns

### Changed

- **Landing page restructure**: reordered sections — showroom before proof, pricing before
  testimonials; data-driven section rendering from new content model
- **CI pipeline improvements**: E2E split into DB-free required suite (ci) and infra/visual reserved
  scripts; ci:quick fast feedback script; ci:diagnose debugging script; staged and working-tree
  validation scripts
- **Pricing restructure**: removal of recommendation CTA, restructured price card CTAs, package
  recommender quiz interface
- **Hero landing SCSS**: landing hero style overhaul with flexible layout, responsive padding,
  background image handling, and event-type selector integration
- **Consent banner**: React island replaced with vanilla client JavaScript
- **Contact form**: phone-first funnel restructure with WhatsApp CTA guard for placeholder phones
- **Section CSS resolver enhancement**: `resolveInvitationCssUrls` with footer variant resolution
  added to existing resolver
- **Dependencies**: added `@inquirer/prompts` for interactive CLI; stylelint with `--cache` in
  lint-staged
- **Git configuration**: `.hermes` added to gitignore, `.gitignore` extended for screenshot tooling,
  agent plans, and temporary work files

### Fixed

- América Johana mobile hero layout migrated to flexbox
- América Johana copy and envelope metadata updated to match client source of truth
- América Johana code-side hero overrides replaced with data patch
- Valentina Hernández schema-invalid `sectionStyles.hero` variant removed
- Content-resolver catches missing Supabase credentials so static demos still render
- Valentina Hernández production patch updated with `templateId` and hero sectionStyles removal
- DB owner claim query guards against already-owned invitations
- API returns 404 with no-store headers for invalid shortId routes (Cache-Control: no-store)
- Event-selector `hidden` attribute replaced with `inert` for correct accessibility
- RSVP default attendee count to `maxAllowedAttendees` for unresponded guests
- Contact form WhatsApp CTAs hidden when phone is a placeholder
- WebP assets reoptimized for smaller file sizes
- Envelope reveal accessibility: card made visible to assistive technology after opening

### Database / Migrations

- 1 Supabase migration for commercial analytics MVP (20260628000000)
- 1 production patch for América Johana XV: invitation payload (20260706)
- 1 existing production patch updated: Valentina Hernández XV (20260626)

### Tests / Validation

- **New test suites** (14): América Johana content, demo counterpart audit, commercial dashboard
  service, dashboard guest metrics, demo showroom data, landing services data, premium-demo quality
  gate, tracking events API, tracking ingestion service, tracking lead service, tracking policy,
  tracking route policy, Meta Pixel, screenshot utils
- **Updated suites**: DraftReview, RSVP, Valentina payload, Xareni Iyarit content, landing
  regressions e2e, RSVP Supabase tests, draft-content-mapper, event adapter, intake request service,
  invitation presenter, section-css-resolver-map, content-resolver, invitation-repository,
  lint-styles-changed, published route, event counter audit

### Deployment Notes

- Apply América Johana production patch (20260706)
- Re-apply Valentina Hernández patch for templateId and sectionStyles fix
- Run commercial analytics Supabase migration (20260628000000)
- Validate consent banner rendering and analytics opt-in/opt-out behavior
- Verify GA4 and Meta Pixel event delivery in production
- Confirm demo counterpart routing for all event types

### Known Caveats

- Windows-specific test (`dashboard.guests.happy`) remains skipped with `test.skip` due to a
  platform limitation in `spawn` — unchanged from `v0.10.0-beta.1`.
- Tests that depend on `git` may fail if `git` is not in `PATH` (CI environments without git).
- Production patches are additive and backward-compatible.
- Meta Pixel and GA4 tracking require environment variables: `PUBLIC_GA4_MEASUREMENT_ID`,
  `PUBLIC_META_PIXEL_ID`.
- Consent banner requires `PUBLIC_CONSENT_API_URL` for persistence.

## [0.10.0-beta.1] - 2026-06-28

### Added

- **Valentina Hernández XV invitation**: full client invitation with editorial-magazine theme,
  editorial cover reveal, asymmetric hero layout, mobile full-bleed hero, editorial takeover,
  section dividers, production payload and audit corrections
- **Xareni Iyarit XV invitation**: full client invitation with hero desktop background and demo
  payload, presentation options, multi-gift-registry support, and accompanying production patches
- **Editorial-magazine theme preset and demo**: new invitation theme with cover reveal variant,
  asymmetric hero, section overrides, visual hardening and polish
- **Editorial-rose demo preset and theme**: new demo with editorial rose styling
- **Presentation options system**: `presentationOptions` through schemas, editor controls
  (FamilySectionEditor, LocationSectionEditor, MetadataSection, EnvelopeSectionEditor), adapter
  mapping pipeline, and invitation component rendering with variant selection; `sealColor` field for
  envelope icon
- **Editorial cover reveal variant**: magazine-style cover reveal component and SCSS
  (`EditorialCoverReveal.astro`, `_editorial-cover.scss`)
- **Assign-owner feature**: API endpoint and editor UI to assign owners to unowned client
  invitations with publish block for unassigned invitations
- **Invitation preset resolver**: `invitation-preset-resolver` service with theme validation guard,
  used during draft creation and duplication
- **BackgroundImageDesktop pipeline**: `backgroundImageDesktop` field through schemas, editor,
  mapper, and invitation rendering for hero section
- **Multi-link store gift items**: `GiftItemLink` array support with presentation variant rendering
  in gift component
- **Seal icon color override**: `--env-seal-icon-override` CSS custom property for seal fill color
  customization
- **Cache-Control header**: `s-maxage=31536000, stale-while-revalidate` on public invitation route
  for CDN caching
- **Hero image optimization**: `getImage` integration for responsive hero background images
- **Per-preset font loading**: stylesheet loading per invitation preset instead of global font
  imports
- **HighPriority prop**: conditional `fetchpriority="high"` on hero images for LCP optimization
- **Hero tablet responsive band**: adaptive hero layout for tablet viewports
- **RSVP attendance collapse**: collapsible attendance section with cancel link and mobile
  compression
- **Cover CTA refinements**: updated copy, icon, and scroll-intent hint on editorial-cover reveal
- **Gifts label polish**: refined label formatting and presentation
- **InvitationError component**: extracted reusable error boundary for invitation routes
- **Location helper module**: `location-helper.ts` for shared venue rendering logic
- **Family helper module**: `family-helper.ts` for family presentation logic
- **Section CSS resolver**: `section-css-resolver.ts` and `section-css-resolver-map.ts` for
  per-section CSS chunk resolution

### Changed

- **Performance CSS restructuring**: per-theme CSS split into dedicated chunks
  (`src/styles/invitation-presets/`, `src/styles/invitation-sections-by-preset/`,
  `src/styles/invitation-sections/`); section-level CSS bundles extracted for hero, gallery, gifts,
  countdown, family, footer, header, itinerary, location, music-player, personalized-access, quote,
  reveal, rsvp, thank-you; gallery section CSS extracted; remaining section CSS split — reducing
  per-route CSS payload
- **Hero SCSS**: GPU layer promotion, BEM convention adoption, parallax reactivity optimized for
  mobile
- **SEO hardening**: canonical URLs use `resolvePublicSiteOrigin` utility instead of `Astro.site`;
  OG and Twitter URLs corrected; production detection fixed
- **Envelope reveal SCSS**: seal size refinement for premium-rose variant, responsive mobile layout
- **Gift component styling**: redundant border-color removed on leah-lexa button hover
- **Event adapter**: explicit property access in `pickVenueValue`; location theme defaults scoped to
  enchanted-rose preset only
- **Draft-to-published mapper**: rebuild snapshot from demo preset catalog on duplication
- **Section CSS resolver**: `Map.has` usage for preset existence checks instead of object key
  iteration
- **Event location helper**: shared venue rendering extracted into `location-helper.ts` with unit
  tests
- **Family contract**: `family-contract.ts` and `family-helper.ts` extracted from inline code
- **Intake editor**: presentation controls added to section editors; assign-owner UI in metadata
  section
- **Dependencies**: `astro` 6.4.6→6.4.8, `eslint-plugin-astro` 1.7.0→2.0.0, `sharp` 0.34.5→0.35.2,
  `supabase` 2.105.0→2.107.0, `typescript-eslint` 8.61.0→8.61.1
- **Lockfile**: pnpm-lock.yaml regenerated with updated dependency resolution

### Database / Migrations

- 4 production patches for Xareni Iyarit XV: hero desktop background (20260620120000), event publish
  (20260620120001), snapshot theme repair (20260620120002), assign owner (20260620120003)
- 1 production patch for Xareni gift registries (20260620120004)
- 1 production patch for Valentina Hernández XV (20260626)

### Fixed

- Music config preservation during content payload replacement in publish flow
- Valentina payload alignment with client source of truth
- Font CSS imports: `@use` with explicit namespaces for `sass:math`
- Audio lifecycle: pre-create audio element and refactor reveal-manager lifecycle
- Render-Timing headers: use `X-Render-Timing` instead of `Server-Timing` (stripped by Vercel edge);
  add unconditional baseline with `performance.now()` and try-catch guard
- SEO URL resolution: canonical, OG, and Twitter URLs use `resolvePublicSiteOrigin`; production
  detection uses `VERCEL_ENV` or `isProd`
- Xareni Iyarit event class slug corrected from `xv-xareni-iyarit` to `xareni-iyarit`
- Demo publish: removed redundant reread, use `published.content` directly
- Public route SSR rendering restored after CSS splitting refactor
- Cross-browser seal image: `-webkit-mask` prefix added for Safari support
- Invitation route: return 404 status instead of redirect for missing invitations
- Event adapter: location theme defaults only applied for enchanted-rose preset
- Fragment key removal from surname map in RSVP components
- Demo content: validate snapshot rebuild from demo preset catalog on duplication

### Tests / Validation

- **New test suites** (10+): Valentina Hernández payload validation, Xareni Iyarit
  content/presentation-options/schema/data mapping, assign-owner service, editorial-cover-reveal
  contract, family-helper, location-helper, invitation-preset-resolver, section-css-resolver-map
- **New E2E suites**: debug-styles (production-style audit), visual-qa-editorial-magazine,
  valentina-face-audit
- **Updated suites**: InvitationEditor, draft-content-mapper, draft-to-published.mapper,
  invitation-editor.schema, style-boundaries, theme-contract, display-status, page-data,
  validate-schema-script, use-invitation-editor, schema, assets discovery

### Deployment Notes

- Apply 5 Xareni Iyarit production patches in dependency order (hero desktop → publish → snapshot →
  assign-owner → gift registries)
- Apply Valentina Hernández XV production patch
- Verify Cache-Control headers on public invitation routes
- Validate editorial-magazine theme rendering for Valentina Hernández XV invitation
- Verify presentation options round-trip through editor, adapter, and invitation rendering
- Test assign-owner flow: metadata editor → endpoint → publish block behaviour

### Known Caveats

- Windows-specific test (`dashboard.guests.happy`) remains skipped with `test.skip` due to a
  platform limitation in `spawn` — unchanged from `v0.9.0-beta.1`.
- Tests that depend on `git` may fail if `git` is not in `PATH` (CI environments without git).
- Production patches are additive and backward-compatible.

## [0.9.0-beta.1] - 2026-06-19

### Added

- **Primera Comunión event type**: new `EventType` contract entry, migration, Luna y Estrella
  invitation content, and illustrated demo content with assets
- **Gated location reveal**: `LocationVisibility` type, `useGatedLocation` hook, server-side
  endpoint, RSVP-only location reveal with response editing UI
- **ICS calendar download**: add-to-calendar button and provider popover, ICS file generation with
  provider URLs for Google, Apple, Outlook
- **Godparent groups**: grouped godparents by honoree with mutual exclusivity enforcement,
  `fatherRole`/`motherRole` custom label fields
- **Venue enhancements**: per-platform map URL fields (Google Maps, Apple Maps, Waze), venue event
  labels, coordinate inputs with validation
- **Envelope presentation overrides**: `OpeningViewModel` resolver with two-honoree and guest label
  support, reveal preview states, editor opening fields
- **Admin mutation guard**: `requireAdminMutationAccess` helper combining rate-limit, CSRF, and
  session validation; consolidated admin events PATCH guard
- **Editor loading states**: loading operation state added to `useInvitationEditor`
- **Event-type-specific RSVP greetings**: default greeting messages per event type
- **Schema extensions**: envelope presentation overrides, gallery, location, itinerary, RSVP schemas
- **Graphify tooling**: core graph library with indexing, metrics, classification; CLI entry point;
  markdown report rendering; stale-graph guard; domain reports for intake-publishing,
  invitation-rendering, and theme-assets
- **Git safety harness**: agent-side Git write authorization and safety enforcement scripts
- **Per-theme canonical nav overrides**: navigation supports theme-based canonical URL overrides

### Changed

- `InvitationEditor`: extracted standalone section editors (`EnvelopeSectionEditor`,
  `GiftsSectionEditor`, `RsvpSectionEditor`, `SharingSectionEditor`); editor state consolidated into
  `EditorOperation` discriminated union; DraftEditor inline helpers extracted into reusable modules
- `page-data.ts`: render-plan and protected-location logic extracted to `render-plan.ts` and
  `gated-location.ts`
- Intake layer: mutation guard consolidated into `requireAdminMutationAccess`; delete action logic
  consolidated into ACTIONS lookup table; venue/envelope/section constants consolidated; event-type
  block filtering removed; `Object.keys` emptiness checks replaced with `isNonEmptyObject`;
  `SECTION_KEY_MAP` replaced with `DIRTY_KEY_TO_SECTION` lookup
- Event adapter: `LocationSection` type extracted, per-platform map URLs added, venue mapping
  simplified, sectionOrder made immutable
- Location policy: consolidated into single `location-policy.ts` module
- Shared utilities: `data-utils.ts`, `time-format.ts`, `family-contract.ts`, `rsvp-messages.ts`
  extracted from inline code
- RSVP: `enableResponseEditing` renamed to `allowResponseEditing` with platform default; exports and
  form field props cleaned up
- Gallery: `GalleryVariant` type alias renamed to `LayoutVariant`
- Styles: angelic-presence RSVP greeting and location visuals refined; celestial-blue header
  scrolled state added; leah-lexa gifts editorial accents and thank-you responsive layout improved
- Dependencies bumped: `nodemailer` 8.0.11 → 9.0.1, `astro` 6.4.4 → 6.4.6

### Database / Migrations

- 1 migration: `add_primera_comunion_event_type` (20260615180924)
- 4 production patches: `prepare_luna_y_estrella_primera_comunion`,
  `refine_luna_y_estrella_rsvp_copy`, `add_luna_y_estrella_godparent_groups`,
  `add_luna_y_estrella_location_map_url`
- 1 dev patch: `restore_leah_lexa_premium_envelope_fields`

### Fixed

- Analytics: remove isProd guard from Speed Insights, Analytics, and GA rendering; add Vite define
  for GA env var injection; add gaId fallback chain; read GA ID from env vars instead of
  `import.meta.env`; use `VERCEL_ENV` as fallback for `isProd`
- Editor: suppress no-draft warning for demo invitations; handle nullable itinerary items array
- Intake: use dedicated rate limit key for revoke endpoint
- Gated location: prevent caching of gated-location endpoint with improved fetch options
- Publish: preserve non-editable premium envelope fields through round-trip
- Production patches: add godparent groups and venue location data to Luna y Estrella published
  content
- Invitation: suppress browser default focus outline on RSVP confirmed-state status; improve
  revealed location UI with map link and conditional venue rendering; use direct icon module paths
  in `Gifts.astro`
- Envelope: reduce premium-rose seal size for proportional mobile layout
- Gifts: remove redundant border-color on leah-lexa button hover
- Content: update Luna y Estrella RSVP confirmed copy and location heading

### Tests / Validation

- **New test suites** (15+): `validateDraftContent`, Luna y Estrella published content validation,
  gated-location service, `useGatedLocation` hook, `location-policy`, ICS calendar
  (`build-calendar-event-input`, `download-calendar-file`, `ics`, `provider-urls`),
  `editor-schema-parity`, `admin-edit-context`, architecture boundary tests, `asset-slug`,
  `section-content-mapper`, `repair-asset-slug-sql`, `data-utils`, `demo-sync-invitation.service`,
  Graphify operational views
- **Updated suites**: `EditorPreviewPane`, `InvitationEditor`, `RSVP`, `header-navigation`,
  `demo-asset-import`, `demo-asset-service`, `draft-content-mapper`, `draft-to-published.mapper`,
  `event.adapter`, `envelope-reveal-contract`, `intake-field-visibility`, `intake-utils`,
  `invitation-editor.schema`, `invitation-editor.service`, `invitation.presenter`,
  `invitation.section-render-data`, `preview-url`, `publishing.service`, `time-normalization`

### Deployment Notes

- Apply `add_primera_comunion_event_type` migration (20260615180924) before deployment
- Apply 4 Luna y Estrella production patches in dependency order
- Verify analytics env injection with new VERCEL_ENV-based isProd guard
- Test gated location reveal flow end-to-end for Luna y Estrella
- Validate ICS calendar download on RSVP confirmed state
- Verify godparent group rendering in Family component

### Known Caveats

- Windows-specific test (`dashboard.guests.happy`) remains skipped with `test.skip` due to a
  platform limitation in `spawn` — unchanged from `v0.8.0-beta.1`.
- Tests that depend on `git` may fail if `git` is not in `PATH` (CI environments without git).
- The `add_primera_comunion_event_type` migration is additive and backward-compatible.

## [0.8.0-beta.1] - 2026-06-14

### Added

- **Baby-shower event type**: new `EventType` contract entry, migration, default RSVP subcopy, demo
  event, and Leah Lexa baby shower demo fixture
- **Multi-venue support**: `VenueEntry` type, `venues` array in location schemas, round-trip through
  draft mapper, adapter, and new `LocationSectionEditor` multi-venue UI
- **Reveal card redesign**: new data model, component layout, and styling with card texture assets
- **Gift store description**: canonical schemas with optional `storeDescription` field and intake
  mapping
- **Guest reminders**: `last_reminder_sent_at` schema column and migration, reminder-eligibility
  utility, backend endpoint (`record-reminder`), send-reminder CTA in card and table views
- **RSVP message preservation**: `appendGuestMessage` flow, confirmation message extraction as
  separate body copy
- **Guest message history**: `GuestMessageHistory` and `GuestDetailGroups` components extracted,
  formatted fallback timestamps
- **Envelope enhancements**: `cardLabel` and `cardTagline` through schemas, intake mappers, editor
  UI, and content schemas
- **Gallery single variant**: `single` presentation mode for one-image editorial galleries,
  pet-keepsake mode added
- **Interlude medium height**: compact variant for shorter emotional sections
- **Premium-rose wax seal**: new variant for envelope reveal
- **SQL safety infrastructure**: `sql-safety.ts` linting module, fail-closed CLI commands,
  `run-prod-patch.ts` runner, `blocked-db-push.mjs` guard
- **Preserve-local refresh workflow**: `preserve-local-lib.ts`,
  `refresh-local-from-prod-preserve-local.ts`, and supporting DB tooling
- **Demo content decoupling**: `isDemo` gate in publish flow, demo drift isolation,
  `demo-preset-catalog.ts`, `celestial-blue` demo replacing Leah Lexa static demo
- **OG/social improvements**: social crawler JS fallback redirect, CDN caching disabled for short
  URLs, runtime-only health endpoint
- **Script safety**: remote service role confirmation guard, centralised Supabase URL guard,
  redacted tokens in seed output
- **Agent infrastructure**: `invitation-production.md`, `database.md`, `manual-sql-manifest.md`
  rules; `AGENTS.md` entry point; `env-workflow.md` guide

### Changed

- `EnvvelopeReveal`: premium-rose seal variant with texture image support
- `Gallery` component: conditional eyebrow rendering, single-variant layout class resolution
- `ThankYou` component: premium editorial keepsake styling with celestial-blue refinements
- `GoogleMap` component: coordinate-based rendering from venue data
- `InvitationEditor`: metadata conflict recovery and separate OCC chains
- `GuestCard`/`GuestTableRow`: reminder CTA, priority share CTA, compact mobile summary
- Dashboard guests: standardised action button classes, presenter helpers cleaned up
- Adapter layer: venue coordinates, event slug resolution from `_assetSlug` content field
- Draft mapper: null-safety, multi-venue mapping, cardLabel/cardTagline mapping
- Merger service (`mergePublishedWithDraft`): preserves interludes, thankYou overlays; seeds draft
  from published
- Merge flow: `merge-content.service.ts` extracted and tested separately
- Intake editor: multi-venue editor, shared `venueLabel` utility, default reminder fallback
- Scripts: `validate-event-parity` migrated to `console.info`, `adopt-legacy-events` disabled,
  `new-invitation` fail-closed
- Eslint config: import ordering syntax, ts file pattern alignment
- Dependencies bumped: `@astrojs/vercel` 10.0.8, `framer-motion` 12.40.0, `nodemailer` 8.0.11,
  `eslint` 10.5.0, `jest` 30.4.2, `@supabase/supabase-js` 2.108.1, `typescript-eslint` 8.61.0, and
  others

### Database / Migrations

- 2 migrations: `add_baby_shower_event_type` (20260612000000), `add_guest_last_reminder_sent_at`
  (20260612000001)
- 2 production patches: `repair_samantha_guest_share_state`, `prepare_leah_lexa_baby_shower`
- 2 SQL recovery scripts: `repair-thankyou-overlay-cesar-ramses`, `restore-gallery-cesar-ramses`
- Migration 20260402000100 (`reconcile_event_slug_parity`) updated with PREFLIGHT_ABORT guard

### Fixed

- Publish: merge draft with prior published content to prevent data loss
- Preview: use effective merged content for dashboard preview
- Intake: preserve interludes and thankYou overlay fields through merge flow
- Intake: default empty reminder to fallback message in draft mapper
- Intake-publish: gate demo content fallback behind `isDemo` flag
- Schema: constrain venue coordinate bounds with min/max validation
- ThankYou: preserve overlay fields for sacred-keepsake variant
- Editor schema: add missing image field to thankYou section schema
- Events: decouple Leah Lexa invitation from demo baby shower asset slugs
- Guests: prevent double submission in `useSendInvitation` due to stale closure
- Short URLs: disable CDN caching, vary response by User-Agent
- Admin: add `is:global` to content-sync styles
- Scripts: redact sensitive token from seed invitation output
- Baby-shower: remove duplicate `mapUrl` from Leah Lexa demo event

### Added

- **Short ID resolver with OG metadata shell**: new `/i/[shortId]` short-code page,
  `InvitationOGShell.astro` component, OG meta tag rendering for social crawlers, and social crawler
  detection utility
- **Guest message sharing UX overhaul**: redesigned ShareMessagesModal with editor card, clickable
  template variables, server-side defaults, two-click reset, and ARIA labels; redesigned
  SendInvitationModal with preview mode and compact secondary actions; inline ShareComposer popup
  with invitation/reminder toggle; date-aware share message preview with date-based template
  variables
- **Reminder system**: reminder-eligibility utility, ReminderSettings types/schema/defaults,
  persistence through service and API, reminder batch flow, dashboard CTA and settings UI,
  `Por confirmar` status pill and review filter, `isUnconfirmedSharedGuest` utility and
  `unconfirmedShared` totals, `confirmationDeadline` field to invitation editor
- **eventTiming system**: timezone-aware schema, date-fns-tz dependency, timezone utilities, editor
  UI fields in LocationSectionEditor, mapper pipeline through draft and publishing
- **Social SEO**: `og:image:alt`, `ogDescription` field through editor/schemas/mappers/OG tags,
  `resolveShareDescription` fallback for invitation meta description
- **Guest form**: custom attendee count option with "Otro" input
- **Family parents order**: configurable parents order in Family component, editor dropdown, intake
  types/schemas/mappers
- **Editor enhancements**: sharing section UI with schemas/mappers/registry, envelope seal monogram
  field, `buildPreviewUrl` utility, `shareDateContext` in dashboard guest API and components,
  `firstSharedAt` wiring through sharing flow, `ShareFlowMode` types and utility, copy-success
  feedback and auto-close on share in single mode
- **ModalShell**: enhanced with subtitle, className, and improved ARIA
- **Neutral state color tokens** added to semantic token system
- **Share message renderer** and configurable share templates for RSVP

### Changed

- Dashboard styling refactored: focus patterns centralized into mixins, semantic state tokens
  adopted across form/button/phone-input components, media queries normalized, form field styles
  extracted from modals, intake and guest modal styles extracted into dedicated partials,
  `_intake-editor.scss` and `_intake-list.scss` partitioned from monolithic `_intake.scss`
- Countdown `eventDate` prop renamed to `targetIso` for timezone-aware countdown
- Invitation link generation simplified to prefer `/i/{shortId}` path
- Share message templates migrated to Spanish double-brace syntax, updated with friendlier wording
  and improved type safety; sharing config extracted with `resolveShareTemplates`, message variables
  and preview context constants; fields renamed to invitation/reminder
- Draft mapper refactored: null-safety, dead code removal, `Object.assign` replaced with direct
  property assignment
- Schemas enforced strict mode with modernized UUID validation
- Icon consolidation: `ICON_NAMES_TUPLE` extracted as shared export
- Dependencies bumped: `astro` 6.3.1→6.4.4, `@astrojs/react` 5.0.4→5.0.7, `eslint` 10.4.0→10.4.1,
  `@commitlint/config-conventional` 20.5.3→21.0.2, `eslint-import-resolver-typescript`
- pnpm lockfile deduplicated; Vercel security headers added for preview route

### Database / Migrations

- 1 migration: `add_first_shared_at` to `guest_invitations` (20260610000000)

### Fixed

- 404 status code and cache headers set for invitation routes
- Vercel preview route exclusion regex corrected in catch-all pattern
- Editor: activity editor collapse prevented on icon or time change in ItineraryEditor
- Editor: preview scale recalculated on frame resize
- Short-ID resolver: `ogDescription` populated for social preview fallback
- Import: invitation-link alias corrected from `@utils` to `@/utils`
- Mapper: stale `themeId` fallback removed from hero variant resolution
- Adopt-legacy: actual theme resolved from content files instead of hardcoded value
- Intake: form tokens migrated to semantic state and on-light variables
- Share state: `deliveryStatus` made the source of truth; `firstSharedAt` synced on delivery status
  transition
- Default message templates: `inviteUrl` removed, friendlier wording applied
- ShareComposer: country code support added and popover positioning fixed
- Sharing: legacy `whatsappTemplate` stripped from non-demo published content
- Draft-mapper: demo-only sharing fields prevented from leaking to client publications
- Invitation: defensive guards added, Astro site origin used in short-code page

### Tests / Validation

- **New test suites** (20+): eventTiming (time utilities, mappers, publishing flow),
  shortid-metadata, social-crawler, page-data, preview-url, message-type-resolver,
  share-message-defaults, share-message-renderer, sharing-config, update-share-messages,
  invitation-helpers, reminder-eligibility, reminder batch flow, GuestFormModal, ItineraryEditor,
  ShareMessagesModal, guests hooks, share-messages API, social-preview e2e audit
- **Updated suites**: guest-presenter, GuestCard, GuestDashboardApp review-filter,
  GuestExpandedActions, GuestTableRow, SendInvitationModal, ShareAction, draft-content-mapper,
  draft-to-published.mapper, publishing.service, event.adapter, header-navigation,
  invitation-editor.service, invitation-section-registry, rsvp-v2.service, service.limits,
  guest-dto, use-send-invitation, guest-factory, schema, time-normalization, invitation-link
- E2E social preview audit spec added

### Deployment Notes

- Apply `add_first_shared_at` migration (20260610000000) before deployment
- Verify short-ID route (`/i/[shortId]`) works with Vercel routing
- Validate OG metadata rendering for social crawlers on short-code page
- Test guest reminder flow end-to-end (eligibility → settings → batch send)
- Verify share message templates render correctly with date-based variables
- Test eventTiming pipeline across draft, editor, and published content
- Preview route security headers deployed with Vercel configuration update

### Validation

| Check      | Result                                                                    |
| :--------- | :------------------------------------------------------------------------ |
| Type-check | Passed — 0 errors, 0 warnings, 0 hints                                    |
| Tests      | 175 suites passed, 1 skipped; 2111 tests passed, 2 skipped                |
| Build      | Passed — event parity validated, server + client built, sitemap generated |

### Known Caveats

- Windows-specific test (`dashboard.guests.happy`) remains skipped with `test.skip` due to a
  platform limitation in `spawn` — unchanged from `v0.6.0-beta.1`.
- Tests that depend on `git` may fail if `git` is not in `PATH` (CI environments without git).
- The `add_first_shared_at` migration is additive and backward-compatible.

## [0.6.0-beta.1] - 2026-06-08

### Added

- Internal invitation editor with live preview, section registry, asset library integration, sidebar
  reorder/visibility controls, and embedded right-side preview pane
- Asset library with upload, metadata editing, archival, restore, usage tracking, API routes, and
  section image pickers
- Content publication workflow with draft/published states, content resolver, drift detection, and
  sync panel
- Dashboard intake workflow for invitation production with list, detail, draft review, metadata, and
  publish views
- Icon catalog with centralized metadata, normalization utilities, and migration tooling
- Navigation system with section-aware routing and conditional rendering
- Mobile hero image support with responsive source, asset picker integration, and
  backgroundImageMobile field
- Gallery per-device focal point controls with tablet viewport support and pointer-based interaction
- Countdown section redesign with responsive date display and simplified editor
- Location section improvements with indications array replacing dressCode and additionalIndications
- Music autoPlay toggle in music section
- RSVP customizable response messages for confirmed/declined status and hybrid access mode
- Dev MFA bypass for local development with safety guards
- Display status utility with inconsistency detection
- Asset slug utility for content-based asset resolution across editor and publishing
- Image asset field component with preview card and fallback states
- Focal point control with per-image state and collapsible controls in GalleryEditor
- Invitation section registry with public section definitions and sidebar group support
- Content source tracking and draft hydration with per-section source indicators
- Optimistic concurrency control for editor save operations
- Restore-from-published API endpoint and hook
- Spanish display label maps for editor UI text
- CSRF token utilities and locals-based authorization helpers
- Production-safe database workflow scripts with shared library
- Parity validation integrated into refresh-local-from-prod workflow
- Backup scripts for local draft tables and production databases
- Bootstrap script for local super admin setup
- Verification script for icon name migration with typed detection
- Data audit and legacy event adoption tools
- Seed script for mock invitation projects
- Rate limits for content sync operations
- Public route error boundary with graceful fallback
- Asset usage label helpers and empty state copy
- Config section definitions with sidebar group support
- Compact sidebar navigation controls with hover-reveal animation
- Helper text and placeholders to location section editor
- Unpublished content warning banner in editor
- Viewport dimensions display and preview stale message improvements
- Countdown event date preview in editor with neutral defaults
- Image fallback chain with visual display states
- Gift item title fallback and type label in editor
- WhatsApp field conditional display based on confirmation mode
- Semantic content selection and asset slug resolution in preview
- Theme capability system for portrait support
- Remote Supabase storage images enabled for Vercel optimization
- Placeholder support to TextArea component in editor
- Responsive preview scaling with resize observer
- Portrait enabled for sacred-keepsake and angelic-presence themes
- Theme-aware portrait, mobile background, and image grid in main section editor
- Demo hero desktop image for enchanted-rose event
- Asset library UI with archive filter, inline editing, and demo assets
- Uploaded assets table with storage helpers and asset repository
- InvitationAsset type, shared asset keys, and extracted asset source types
- Venue images merged from demo content in draft-to-published mapper
- Published assets resolved from demo preset and validated before publishing
- Shared editor constants for breakpoint and preview device types
- Layout-role gallery previews with pointer-based focal point control
- Persisted item-level focal points applied in public rendering
- MoveArrayItem utility extracted and section-content-mapper service
- Demo preset resolved for snapshot and empty content handling
- Slug roles separated for content and asset resolution
- Safe fallback for blank hero sections
- Null-safety for location adapter
- Stable image key in gallery editor using image key instead of JSON.stringify
- Request body serialization and init spread order improved in api-client
- Preview fallback chain with draft error handling
- Non-empty enabledBlocks validation in internal edit context
- Event-type based field visibility for intake blocks
- Soft-delete filter to intake repository queries
- RSVP event slug sync on republish with draft sectionOrder support
- Internal edit context separated from client intake workflow
- Rule-based inconsistency repair and WhatsApp deep link in dashboard intake
- Encryption key validation before token operations
- Approved-submission-only draft generation with admin fallback
- Real client PII removed from static content with DB-first resolution enforcement
- Default demo preset blocks loaded when request lacks enabledBlocks
- Capture link column in invitation list
- Project DTO enriched with capture link data
- Origin consumers migrated to resolveSiteOrigin
- ResolveSiteOrigin utility for centralized origin resolution
- InvitationProject-based claim code creation
- Standalone events admin page and CRUD removed
- Admin dashboard stats migrated to invitation-project metrics
- Invitation project list enriched with workflow status
- RSVP panel in invitation detail page
- RSVP event data exposed in project detail endpoint
- Draft generation without approved submission allowed
- Invitation project linked when publishing draft event
- InvitationProjectId added to EventRecord and event repository
- Owner validation and slug collision checks in publishing service
- Filter tabs and next-step column in invitation list
- Reusable StatusBadge, EmptyState, and DashboardPageHeader components
- Inline editing UI for submission review
- Endpoint for admin submission corrections
- Token ciphertext persistence and capture link resolution
- AES-256-GCM token encryption for recoverable capture links
- PhotoOrder, cropNotes, and priorityNotes fields to photos schema and block
- Shared FieldRow and VenueSection components with centralized labels and utils
- BuildPageContextFromViewModel extracted from prepareInvitationPageContext with unit coverage
- Asset slug filtered from content-resolver viewModel
- Interlude properties whitelisted to prevent property leak in event adapter
- Composite unique route key for published content
- Custom asset slug support for published content resolution
- Dynamic content source in invitation page route
- Content-resolver moved from invitations/ to invitation/ directory
- Content via resolver for public RSVP endpoint
- Event registered on draft publish
- EventType required for published content lookup
- Section mappers extracted and accessMode added to RSVP
- Demo content loaded during publish workflow
- Draft-to-published enriched with demo content fallback
- Content resolver for static and published sources
- Publish button in DraftReview component
- Publish draft service and API endpoint
- Published content repo and draft-to-published mapper
- DB-event-adapter for DB-driven invitation rendering
- Responsive mobile styles for DraftEditor
- DraftEditor save flow refactored with internal state
- Deep merge for partial draft content updates
- DraftEditor component with inline editing
- Admin API client and hook for draft content updates
- Draft update service and API PATCH endpoint
- Draft update schema, repository, and error code
- Draft review page with read-only preview
- Draft section UI in invitation detail page
- Draft generation backend with domain, API, and migration
- Typed ApiError in submission service
- Dashboard invitation project list page
- Unit tests for intake request and submission services
- Dashboard admin pages and components for intake management
- Public intake form page, block components, and submission flow
- Dashboard API routes for project and request management
- Intake DTOs, mappers, admin API client, and rate limits
- Repositories, services, and unit tests for intake
- Zod schemas, block definitions, and demo preset catalog
- Core types and database schema for intake
- Envelope enabled for enchanted-rose demo
- Soft-delete migration for intake tables
- Origin column to intake_requests table
- Invitation_project_id FK to events table
- Composite index for published content slug and event_type lookups
- Published_invitation_content table and migration

### Changed

- Event adapter simplified with asset resolver and pickVariant types
- Dashboard restructured from events to invitations with updated UI, hooks, pages, API routes, and
  admin layer
- Intake module extracted and organized with repositories, services, schemas, and mappers
- Icon system modernized with catalog-based approach replacing whitelist and runtime alias support
- Gallery layout strategies converted to declarative data objects
- Location section mapping simplified with demo content inheritance
- Intake mappers refactored with strong types and normalized date handling
- Deep clone replaced with native structuredClone across intake
- Photo gallery crops improved with responsive focal points and gallery overrides
- Section ordering enforced via sectionOrder field in invitation content schema
- Music player CSS custom properties replaced with var() fallbacks
- Asset images recompressed for hero, interlude, thank-you portrait, and gallery
- Validate-schema script deduplicated and cleaned up
- RSVP phone country code preservation through form input
- Guest progress bar replaced with CSS inline style and ARIA attributes
- Phone resolution logic extracted into resolve-phone-payload.ts with typed discriminated union
- Guest cards split into independent two-column CSS grid layout
- Status labels unified into single getPrimaryStatus function
- Mobile spacing consolidated across RSVP components
- Section scroll margin consolidated into CSS custom property
- Dependencies bumped: @supabase/supabase-js, nodemailer, sass-embedded, ts-jest, typescript-eslint
- Itinerary item validation paths formatted with activity-level labels in editor
- Interlude animation moved from root to \_\_media element
- Enchanted Rose gallery redesigned with salon wall aesthetic and scroll-reveal animation
- Enchanted Rose gifts section styling refreshed
- Enchanted Rose music player mobile styling refined
- Enchanted Rose demo gallery and gifts content updated
- Gifts section redesigned with decorative accent elements
- Gallery component extended with heading prop and eyebrow field
- Itinerary time display formatted with formatTime12h
- Draft-to-published mapper updated for legacy icon passthrough
- Publishing guard test added rejecting drafts with legacy itinerary icons
- Verify-icon-migration script refactored with typed detection and indication validation
- Db refresh script extracted reusable functions and added reuse-dump mode
- Demo itinerary times updated to 24h format
- Venue and itinerary times normalized to 24h format in draft mapper
- 12h-to-24h time normalization utilities added to intake
- Content sync resolveSourceEnvironment updated for CSR contexts
- ContentSyncPanel sub-components extracted and UX improved
- Demo content sync implemented with drift detection and publish flow
- Database README and workflow documentation updated with new commands and safety rules
- Db scripts renamed to consistent naming convention
- Shared helpers extracted and psql availability check added to scripts
- Icon system cleanup documented
- Legacy icon references updated to canonical names
- DressCode and additionalIndications replaced with indications array in location
- Icon whitelist removed from IconPickerField and ItineraryEditor
- Runtime alias support and hasIconName utility removed from icon registry
- Icon name normalization contract tests added
- CheckSeal and Heartbreak icons added to catalog; Envelope renamed to Enveloped
- Icon system migrated from legacy keys to unified catalog
- IconPickerField component added for icon selection
- Family labels, groups, and visibility mapping tests added
- Family section visibility and hasContent guard added to Family.astro
- Section labels editor, groups editor, and visibility toggle added to intake UI
- NormalizeDate extracted to utils; family labels, groups, and visibility mapped in mappers
- Family draft schema extracted with labels, groups, and visibility fields
- Enchanted-rose logo initials flex constrained to desktop breakpoints
- Navigation conditionally rendered in EventHeader
- SubtitlePrefix removed from schemas, mappers, adapters, and demo data
- Location spacing, sizing, and visual weight tightened and reduced
- Card hover effects and nav sweep extracted from core to themes in location
- Canonical nav derived from present sections
- Enchanted-rose hero typography, spacing, and overlay opacities refined
- Desktop navigation filtered to core sections
- Contact CTA hidden when WhatsApp phone is placeholder value
- Transform scale removed from music button pulse animation
- Candle-shadow color added and midnight-navy replaced in enchanted-rose gradients
- CLI argument parsing normalized and isDemo removed from ContentEvent
- Error handling improved and getPublicUrl reused in storage uploads
- Parity validation, schema transform, and copy-order tests added for db
- Refresh-copy.sql rewritten with FK-safe ordered copy loop
- Parity validation, table lookup, and dump transformation utilities added
- Supabase CLI dependency added and TypeScript enabled for scripts
- Database workflow documented and references updated across docs
- Validate-event-parity migrated to TypeScript with tsx runtime routing
- Location indications type handling simplified in adapter
- Partial draft object sections preserved during content hydration in editor
- Mobile viewport defaulted with inline CSS custom properties in preview
- Asset slug resolution improved with asset lookup resilience in preview
- Location indications derived from dressCode and additionalIndications in adapter
- Editable intro copy added and location indications restructured in editor
- Countdown made independent editable section in editor
- Empty content state detection simplified in preview
- Double type assertion added for frozen asset resolution in editor
- Sacred-keepsake transparent hero background at desktop breakpoint
- Deprecated image fallback service removed from intake
- Responsive source added for mobile background image in hero
- Main section restructured with theme-aware portrait, mobile background, and image grid in editor
- Description prop added to ImageAssetField and defaultPreview fallback simplified
- BackgroundImageMobile mapped and adapted through the pipeline
- Sidebar widened, sticky offset increased, and scroll padding added in editor
- Section scroll-margins offset for preview banner height in preview
- WhatsApp field conditionally shown based on confirmation mode in editor
- Redundant dirty indicator removed from sidebar navigation in editor
- ImageAssetField layout and labels polished in editor
- Filter parameter added and fetchAssets helper extracted in assets
- Sidebar navigation controls compacted with hover-reveal animation in editor
- GalleryEditor enhanced with collapsible focal controls and per-device per-image state
- UseAssetLibrary hook simplified with cleanup and direct fetch in editor
- Preview hash synced when public section is selected from sidebar in editor
- Main, family, and location section editors extracted in editor
- Internal editor public section registry plan archived
- Sidebar extracted into EditorSidebar component with reorder and visibility controls
- Unused hasDevMfaBypass variable removed from middleware
- Invitation asset library enhancement plan added
- Auth helpers extracted and middleware reorganized in test infra
- Shared sanitize and parseCookieHeader extracted to core/utils
- Asset library component tests added and updated
- Asset library scss styles added
- Asset library components refactored with accessibility and error handling
- Structured conflict details included in asset deletion error
- Completed invitation asset library plan archived
- Invitation asset library plan updated with Phase 4 snapshot integrity
- Asset library tests added for intake
- Asset services added for upload, list, delete, usage tracking, and CSRF utility in intake
- Database migration, schemas for uploaded assets, storage helpers, and asset repository added in
  intake
- CSRF token regeneration skipped for embedded preview route
- Internal editor split preview pane plan archived
- Middleware tests added for internal preview route authorization
- Toggle preview panel replaced with persistent right-side embedded preview pane
- Embed mode support added to internal preview route
- Per-device focal point fields added to data schemas in gallery
- Tests added for gallery presentation, restore, focal point, and editor flows
- Discard changes, photo notes in gallery, and publish confirmation modals added in editor
- Itinerary and publication editors compacted with collapsible details
- Spanish display label maps added for editor UI text
- SaveMetadata wrapped in arrow function to prevent immediate invocation in editor
- Security mocks simplified and CSRF validation error tests added in admin
- Locals-based authorization helpers added and dashboard guest endpoints refactored
- Redundant error wrapping removed in validateCsrfToken
- Session context populated in Astro.locals and auth delegated to layout
- Sidebar icon added for invitation production in dashboard
- RSVP content detected for accurate inconsistency warnings in intake
- Reusable components extracted and editor UX enhanced in intake
- Invitation dashboard premium plan added and superseded plans archived
- SQL repair script added for broken \_assetSlug values
- Invitation slug set as \_assetSlug for client invitations in intake
- Confirm modal component tests added
- Invitation list tests added and updated
- Editor test updated for new saveSection signature
- Published content shown as preview fallback in dashboard
- Save status and publish success improved in editor
- GetPublicSlug utility extracted
- Editor hydration fix implementation plan added
- Invitation list redesigned with search, tabs, metrics, and overflow menu
- Create invitation page added to dashboard
- Invitation editor UI components added
- Internal editor API routes and client bindings added
- Invitation editor service added with optimistic concurrency
- Editor-api module and repository methods added
- Draft-to-published mapping logic improved
- Shared and editor validation schemas added
- Supabase .branches directory ignored in config
- Unused ResizeObserver parameter removed and URL constants hoisted in RSVP
- Database schema overview added and RSVP documentation updated
- Corrective security migrations and schema audit added
- Supabase credentials centralized into shared module in server
- Completed and superseded plans archived
- Active implementation plans added
- Workflow definitions added for error remediation and governance
- Domain-specific skills added for agent capabilities
- Agent governance infrastructure and entrypoints added
- Documentation updated for Invitation domain rename
- Project references renamed to invitation in scripts
- UI components, hooks, and pages updated for Invitation rename in dashboard
- API routes and admin layer updated for Invitation rename in dashboard
- InvitationProject domain entity renamed to Invitation in intake
- Invitation_projects renamed to invitations with kind, lineage, and harden soft-delete in db
- Project metadata form added to edit page in dashboard
- EventDate validation relaxed and dates normalized in draft mapper
- Soft-delete and restore API added with admin hook and UI
- Dashboard UI adapted to internal-edit-first workflow
- Internal edit page added with mode-aware intake form in dashboard
- Internal edit service and API endpoint added in dashboard-intake
- Invitation labels renamed to project in list view in dashboard-intake
- Invitation project repository imported directly instead of service in preview
- Status warnings, action buttons, and inconsistent badge styles added
- InvitationList migrated to centralized display-status logic
- InvitationProject thin wrappers removed, DTO mapping inlined, and queries fixed
- Project repository imported directly from consumers
- Multi-line method signatures flattened to single-line calls in admin-api
- Unused pg devDependency removed
- ToErrorMessage error handling utility added
- Pg dependency added and lint-staged config reformatted
- Production flow for invitation publishing documented
- SubmissionSection sub-component extracted in invitation detail
- Dashboard labels renamed to RSVP and Produccion de invitaciones
- Rate-limit entity ID prefixed with operation in admin
- Block component registry extracted to dedicated module
- Field label maps extracted to shared labels module
- Deprecated Eventos nav item removed and session guard hardened
- Project status auto-updated to published on draft publish
- PhotosBlock migrated to declarative field config array
- Inline status labels consolidated into shared labels module
- DraftReview and SubmissionReview migrated to shared FieldRow/VenueSection
- DraftEditor migrated to config-driven field rendering with validation
- Pnpm updated to v11.5.0 and lint-staged config formatted

### Database / Migrations

- 18 migrations added (20260528-20260608) covering intake core, drafts, published content, assets,
  domain rename, security, and data normalization
- Intake core tables and schema established
- Draft content tables added with optimistic concurrency support
- Asset library tables with storage integration and usage tracking
- Domain renamed from invitation_projects to invitations with data preservation and foreign key
  updates
- Security hardening and corrective migrations applied
- Icon name normalization with preflight validation and safety guards
- Itinerary time normalization to 24h format with full range validation
- Location indication icon normalization with guarded migration
- Venue image backfill for Ayrin invitation as manual production patch
- Soft-delete support added for intake tables
- Token ciphertext storage for recoverable capture links
- Unique route key enforced for published content
- Icon migration preflight corrected with full range validation
- Event slug parity targets validated with exception on missing
- IconName normalization guarded against creating new fields
- Ayrin location repair relocated to guarded manual production patch
- Migration safety guards verified with comprehensive tests

### Fixed

- Migration safety guards added for iconName normalization, itinerary time preflight, and event slug
  parity
- Mobile responsiveness improved across invitation components
- RSVP stuck loading state prevented with timeout and concurrency guard
- Legacy confirmationMessage hidden when responseMessages.confirmed.title provided
- Enchanted Rose gallery lightbox footer missing color added
- Countdown glow softened and label text-wrap corrected
- Location card z-index removed and shadow softened
- RSVP card panel and overlay visuals refined
- Guest count default initialized to capacity instead of 1 (RSVP off-by-one)
- Null guestComment, invalid dates, and incorrect invite URL variable fixed
- Image layout shift prevented with explicit dimensions
- Guest message editing prevented through dashboard update path
- Sidebar collapse toggle ARIA labels and script scoping improved
- Share action button label descriptiveness improved
- TypeScript type annotation for sidebar collapse script fixed
- TypeScript literal string widening in getPrimaryStatus test table fixed
- Content publication resolveSourceEnvironment fixed for CSR contexts
- Asset slug resolution improved with lookup resilience
- Preview asset slug resolution fixed
- Partial draft object sections preserved during content hydration
- WhatsApp field shown based on confirmation mode
- Editor dirty indicator removed from sidebar navigation
- Internal asset references validated before publishing
- Demo preset resolved for snapshot and empty content handled
- Safe fallback added for blank hero sections
- Null-safety added for location adapter
- Stable image key used in gallery editor
- Request body serialization and init spread order improved
- Preview fallback chain improved with draft error handling
- Non-empty enabledBlocks validated in internal edit context
- Spanish orthography corrected across intake and dashboard modules
- Published content excluded from event parity missing check
- Rate-limit entity ID prefixed with operation
- Spanish accent marks corrected in DraftReview assertions
- Cesar Ramses event title updated with bullet separator
- SectionVariant renamed to resolveSectionVariant
- Property leak prevented in event adapter with interlude whitelist
- Hardcoded WhatsApp number moved to env var CONTACT_WHATSAPP
- Unicode escape sequences normalized to literal accented characters in RSVP
- Schema test contentRoots updated to remove deleted `src/content/events` directory
- Event parity validation gracefully handles missing `src/content/events` directory
- Demo location intro fields prevented from leaking into draft content
- Date formatting standardized with timeZone UTC across public components
- Gallery preview simplified to single selected crop mode

### Tests / Validation

- Added coverage for intake repositories, services, schemas, and mappers
- Added tests for editor components: AssetLibraryPanel, AssetPicker, AssetUploader, ConfirmModal,
  ContentSyncPanel, DraftEditor, DraftReview, EditorPreviewPane, EditorSidebar, GalleryEditor,
  ImageAssetField, IntakeForm, IntakeLinkPanel, InvitationEditor, InvitationList, SubmissionReview
- Added tests for asset operations: archive-restore, list-response, metadata-update, source-schema,
  usage-detection
- Added tests for content publication, content resolver, db-event-adapter, db-workflow-lib
- Added tests for demo asset import, demo asset service, demo publication service
- Added tests for display status, draft content mapper, draft generation, draft preview helper
- Added tests for draft-to-published mapper, draft update service, gallery presentation
- Added tests for icon normalization, intake field visibility, intake mapper
- Added tests for intake request repository/service, intake submission service
- Added tests for intake token, intake utils, invitation editor schema/service
- Added tests for invitation section registry, invitation repository
- Added tests for invitations domain migration, migration safety, origin
- Added tests for published route POC, publishing service, storage upload
- Added tests for theme contract, time normalization
- Added API tests for content sync, intake edit, intake editor restore-published
- Added component tests for RSVP, SendInvitationModal, ShareAction
- Added unit tests for admin edit service, admin rate limit, api client
- Added tests for dev MFA bypass, RSVP v2 auth authorization locals
- Updated existing tests for schema, adapter, theme, header navigation
- Updated event adapter, invitation presenter, render plan, section render data tests
- Updated style boundaries, theme presets, RSVP v2 service branches tests
- Migration safety verification tests added
- Icon normalization contract tests added
- Legacy icon passthrough tests added for draft-to-published mapper
- Guard test added rejecting drafts with legacy itinerary icons
- Persisted itinerary icon verification tests added

### Deployment Notes

- Sequential execution of 18 Supabase migrations required (20260528-20260608)
- Domain rename from invitation_projects to invitations includes data preservation and FK updates
  via migration
- Icon normalization migrations include safety guards and preflight validation
- Verify icon normalization on staging with production data snapshot before production deployment
- Validate content resolution for both static and published invitations after migration
- Test editor workflow end-to-end (create → edit → publish) after deployment
- Monitor migration execution times and logs during deployment
- Keep rollback plan available for database changes
- Verify asset library functionality with real uploads in staging
- Test RSVP flow with new content resolution logic
- Confirm navigation system works across all invitation variants
- Review manual production patch for Ayrin location repair before execution
- Validate itinerary time normalization with full range preflight check

### Validation

| Check      | Result                                                                    |
| :--------- | :------------------------------------------------------------------------ |
| Type-check | Passed — 0 errors, 0 warnings, 3 hints (deprecation warnings)             |
| Tests      | 160 suites passed, 1 skipped; 1821 tests passed, 2 skipped                |
| Build      | Passed — event parity validated, server + client built, sitemap generated |

### Known Caveats

- Windows-specific test (`dashboard.guests.happy`) remains skipped with `test.skip` due to a
  platform limitation in `spawn` — unchanged from `v0.5.0-beta.1`.
- Tests that depend on `git` may fail if `git` is not in `PATH` (CI environments without git).
- The `src/content/events` directory has been removed; static event content is now managed through
  the database-driven invitation system.

## [0.5.0-beta.1] - 2026-05-28

### Added

- Enchanted-rose section variants: location (intro header, map images), rsvp (ornate card layout),
  gallery (salon wall aesthetic), hero (overlays, ornaments, details panel), header, family, quote,
  footer, personalized-access, gifts, itinerary, countdown, music-player — full section variant
  coverage for the enchanted-rose theme
- `initSectionReveal` animation utility for section reveal animations on scroll
- Section reveal animations wired into enchanted-rose variants and `ThankYou` component
- Explicit section ordering via `sectionOrder` field in invitation content schema
- Configurable scroll label on hero with enchanted-rose variant
- Corner-brackets SCSS mixin applied to quote section
- Map images for ceremony and reception locations (enchanted-rose)
- Venue name prop and focal point data to demo hero
- Shared `createIntersectionObserver` extracted from interlude observer for cross-component reuse
- Music-player variant styling for enchanted-rose

### Changed

- Photo gallery crops improved with responsive focal points and gallery overrides for enchanted-rose
- Photo gallery layout class type system tightened
- Enchanted-rose gallery redesigned with salon wall aesthetic
- Ceremony/reception resolution unified in adapter layer; asset helpers simplified
- Corner-ornaments mixin unified across theme; redundant hero CSS removed
- Section index sorted forwards alphabetically
- Enchanted-rose location overlays and aspect ratios simplified
- Gallery background token simplified
- Hero engraved style simplified; token inheritance constraint enforced for `hero-label-color`
- Music-player CSS custom properties replaced with `var()` fallbacks
- Asset images recompressed (hero, interlude, thank-you portrait, gallery images)
- Validate-schema script deduplicated and cleaned up

### Fixed

- Countdown glow softened and label text-wrap corrected
- Unused location card z-index removed and shadow softened
- RSVP card panel and overlay visuals refined

### Tested

- Schema validation expectations updated for new section variants
- Variant partial boundary tests generalized
- Invitation presenter, render-plan, and section-render-data tests added
- Style-boundary tests expanded
- Theme-presets tests added
- Validate-schema script tests updated and deduplicated
- Header-navigation tests updated

### Validation

| Check      | Result                                                                    |
| :--------- | :------------------------------------------------------------------------ |
| Type-check | Passed — 0 errors, 0 warnings, 0 hints                                    |
| Tests      | 96 suites passed, 1 skipped; 1011 tests passed, 2 skipped                 |
| Build      | Passed — event parity validated, server + client built, sitemap generated |

### Known Caveats

- Windows-specific test (`dashboard.guests.happy`) remains skipped with `test.skip` due to a
  platform limitation in `spawn` — unchanged from `v0.4.1-beta.1`.
- Tests that depend on `git` may fail if `git` is not in `PATH` (CI environments without git).

## [0.4.1-beta.1] - 2026-05-25

### Fixed

- Gallery lightbox image height constrained with `max-height: 85svh` to prevent overflow on tall
  images

### Validation

| Check      | Result                                                                    |
| :--------- | :------------------------------------------------------------------------ |
| Type-check | Passed — 0 errors, 0 warnings, 0 hints                                    |
| Tests      | 96 suites passed, 1 suite skipped; 1000 tests passed, 2 skipped           |
| Build      | Passed — event parity validated, server + client built, sitemap generated |

### Known Caveats

- Windows-specific test (`dashboard.guests.happy`) remains skipped with `test.skip` due to a
  platform limitation in `spawn` — unchanged from `v0.4.0-beta.1`.
- Tests that depend on `git` may fail if `git` is not in `PATH` (CI environments without git).

## [0.4.0-beta.1] - 2026-05-25

### Added

- Group filter and group metrics in the guest dashboard for segment-based guest review
- Compact group chips on `GuestCard` and `GuestTableRow` for quick group identification
- Shared guest tag utilities (`src/lib/guests/guest-tags.ts`) unifying group and status helpers
- Collapsible/expanded message toggle on `GuestCard` and `GuestTableRow`, replacing the previous
  tooltip pattern
- Dedicated `resolvePhonePayload` module with discriminated union result for country-code-aware
  phone resolution

### Fixed

- RSVP phone country code preserved when typing plain national digits (dropdown no longer resets on
  input)
- Progress bar test assertion aligned with CSS custom property naming
- Note indicator in `GuestTableRow` now correctly uses the `hasMessage` helper

### Refactored

- Guest progress bar: replaced `useLayoutEffect`/JS-driven sizing with CSS inline style and ARIA
  attributes
- Phone resolution logic extracted from guest presenter into `resolve-phone-payload.ts` with typed
  discriminated union return

### Tested

- `makeGuest` extracted to shared test factory; `normalizeViewPercentage` coverage added
- Phone: `buildWhatsAppNumber` country code, `parsePhoneInput` international detection
- RSVP phone country code preservation through form input
- Phone: `resolvePhonePayload` with country code priority and error handling
- New test files: `GuestFilters.test.tsx`, `GuestGroupMetrics.test.tsx`, `GuestTableRow.test.tsx`,
  `guest-tags.test.ts`

### Validation

| Check      | Result                                                                    |
| :--------- | :------------------------------------------------------------------------ |
| Type-check | Passed — 0 errors, 0 warnings, 0 hints                                    |
| Tests      | 96 suites passed, 1 suite skipped; 1000 tests passed, 2 skipped           |
| Build      | Passed — event parity validated, server + client built, sitemap generated |

### Known Caveats

- Windows-specific test (`dashboard.guests.happy`) remains skipped with `test.skip` due to a
  platform limitation in `spawn` — unchanged from `v0.3.0-beta.1`.
- Tests that depend on `git` may fail if `git` is not in `PATH` (CI environments without git).

## [0.3.0-beta.1] - 2026-05-25

### Added

- Per-guest branding toggle: new API endpoint (`/api/dashboard/guests/[guestId]/toggle-branding`),
  dashboard UI, and Supabase migration (`add_guest_branding_flag`)
- Per-event branding visibility control via `brandingVisibility` in the invitation view model
- Configurable RSVP subcopy text per event
- Collapsible dashboard sidebar with `localStorage` persistence
- Guest message toggle with read-only display in the dashboard
- Guest review filter block for pending delivery, pending RSVP, and unread messages
- No-phone direct share flow (share without prior save)
- Native share utilities extracted into dedicated `invitation-share` module
- Viewport utility library (`src/lib/dom/viewport.ts`) with visible bounds, virtual keyboard
  detection, and smart scroll positioning
- Engagement progress bar using native `HTMLProgressElement` with normalized view percentage
- Branding removal rules and eligibility constants
- E2E layout verification and viewport integrity tests
- API tests for the toggle-branding endpoint
- RSVP guest count normalization and clamping tests
- Nav test utilities extracted into dedicated module
- Guest count upper limit raised for `cesar-ramses` test event (5 → 10)

### Changed

- RSVP compact mode: JavaScript-based logic replaced with CSS viewport-height sections
- RSVP `AnimatePresence` removed; replaced with CSS transitions and `data-state` attributes
- RSVP submit button now reveals with animation after attendance selection
- Guest edit modal reworked for improved mobile and desktop layouts
- Guest card layout simplified to CSS grid (removed manual flex calculations)
- Guest status labels unified into single `getPrimaryStatus` function (replaces separate label and
  class helpers)
- RSVP status labels renamed for accuracy across UI and tests
- Branding toggle relocated from floating menu to expanded actions panel
- Guest cards split into independent two-column layout
- Dashboard stats heading area restructured
- Section scroll margin consolidated into CSS custom property `--invitation-header-offset`
- `vh` units replaced with `svh` for mobile Safari viewport compatibility
- Reduced-motion overrides consolidated into dedicated SCSS partial
- Mobile footer now wraps gracefully; light background gap prevented
- SendInvitationModal sections restructured for clarity
- `pinyon-script` font dependency updated, `sharp` added
- Dependencies bumped: `@supabase/supabase-js` (`^2.105.3` → `^2.106.1`), `nodemailer` (`^8.0.7` →
  `^8.0.8`), `sass-embedded` (`^1.99.0` → `^1.100.0`), `ts-jest` (`^29.4.9` → `^29.4.11`),
  `typescript-eslint` (`^8.59.2` → `^8.59.4`)

### Fixed

- Guest count default initialized to effective capacity instead of 1 (RSVP off-by-one)
- Null `guestComment`, invalid dates, and incorrect invite URL variable in guest data handling
- Image layout shift prevented by adding explicit dimensions to invitation images
- Guest message editing prevented through the dashboard update path
- Sidebar collapse toggle ARIA labels and script scoping for accessibility
- Share action button label descriptiveness improved
- TypeScript type annotation for sidebar collapse script
- Guest cards layout now renders as independent two-column grid
- TypeScript literal string widening in `getPrimaryStatus` test table
- `stylelint` and `eslint` pre-existing warnings remain unchanged

### Refactored

- `RsvpShell` component extracted from RSVP; spacing tokens consolidated into shared CSS custom
  properties
- Mobile spacing consolidated across RSVP components
- Guest share flow: no-phone guests saved before native share
- `ShareAction` simplified using extracted share utilities
- Guest presenter refactored with `getPrimaryStatus` caching in `GuestCard` and `GuestTableRow`
- Guest card layout simplified with CSS grid
- Unused CSS for expanded actions divider removed
- Unused `attendanceStatus` prop removed from `GuestExpandedActions`
- Status labels and branding copy unified across UI, tests, and fixtures
- Nav test utilities extracted into `tests/helpers/nav-test-utils.ts`

### Tested

- **New files** (13):
  - `tests/e2e/layout-verify-fix.spec.ts` — e2e layout verification
  - `tests/e2e/rsvp-v2.e2e.test.ts` — expanded with new RSVP scenarios
  - `tests/api/dashboard.guests.toggle-branding.test.ts` — API toggle-branding
  - `tests/components/GuestReviewBlock.test.tsx` — review filter component
  - `tests/components/GuestDashboardApp.review-filter.test.tsx` — review filter integration
  - `tests/components/ShareAction.test.tsx` — share action component
  - `tests/lib/dom/viewport.test.ts` — viewport utility
  - `tests/unit/branding-removal.test.ts` — branding removal rules
  - `tests/unit/rsvp-guest-count.test.tsx` — guest count normalization
  - `tests/helpers/nav-test-utils.ts` — nav test utilities
- **Expanded**: `RSVP.test.tsx`, `GuestCard.test.tsx`, `GuestExpandedActions.test.tsx`,
  `SendInvitationModal.test.tsx`, `rsvp-v2.e2e.test.ts`
- **Consolidated**: `guest-presenter.test.ts` — tests unified for `getPrimaryStatus`
- **Updated**: schema, adapter, and theme tests for new fields

### Validation

| Check      | Result                                                                    |
| :--------- | :------------------------------------------------------------------------ |
| Type-check | Passed — 0 errors, 0 warnings, 0 hints                                    |
| Tests      | 91 suites passed, 1 suite skipped, 0 failed; 925 tests passed, 2 skipped  |
| Build      | Passed — event parity validated, server + client built, sitemap generated |

### Known Caveats

- Windows-specific test (`dashboard.guests.happy`) remains skipped with `test.skip` due to a
  platform limitation in `spawn` — unchanged from `v0.2.0-beta.1`.
- Tests that depend on `git` may fail if `git` is not in `PATH` (CI environments without git).
- The branding toggle migration is additive and backward-compatible; existing events without the
  flag default to branding visible.
- Verify that the additive branding toggle migration has been applied in the target environment
  before production promotion.

### Manual QA Recommended

Before promoting beyond beta:

1. RSVP flow across multiple invitation variants (premiere-floral, editorial, celestial-blue,
   enchanted-rose, jewelry-box, sacred-keepsake)
2. Attendance selection and guest count behavior (single, multiple, capacity boundary)
3. Mobile viewport behavior — small screens, virtual keyboard open/close, iOS Safari
4. Dashboard guest cards and status labels across attendance and delivery states
5. Guest edit/review modal — create, update, message toggle, branding toggle
6. Share/send flow — phone-present and no-phone guests
7. Branding visibility toggle — footer, contact CTA, thank-you branding
8. Collapsible sidebar — open/close, localStorage persistence across reloads
9. Dark/mobile dashboard layout — responsive grid, stats, filters
10. RSVP compact mode on mobile — section visibility after attendance selection

## [0.2.0-beta.1] - 2026-05-23

### Stable baseline

Primer checkpoint de release luego de la fase de estabilización/testing. Este tag congela el estado
verificado de los siguientes flujos:

- Guest dashboard (CRUD, búsqueda por teléfono, country code enforcement)
- RSVP (formulario, confirmación, temas premiere-floral, editorial, celestial blue)
- Phone input component con normalización internacional
- Invitaciones (envío, estados, gatekeeper)
- Import wizard con normalización de teléfonos internacionales
- Pruebas unitarias, de integración, API, componentes y E2E
- Infraestructura de pruebas (fixtures compartidos, helpers)

### Verification

| Check      | Result                                                                     |
| :--------- | :------------------------------------------------------------------------- |
| Lint       | Passed (1 pre-existing warning)                                            |
| Type-check | Passed                                                                     |
| Tests      | Passed (Windows test skipped with `test.skip` — known platform limitation) |
| Build      | Passed                                                                     |

### Known issues

- Las pruebas que dependen de `git` pueden fallar si `git` no está en `PATH` (aislado a entornos CI
  sin git).
- La prueba de Windows `dashboard.guests.happy` se salta con `test.skip` por una limitación de
  plataforma en `spawn`.

## [0.1.0] - 2024

### Added

- Estructura inicial del proyecto con Astro
- Sistema de invitaciones digitales
- Temas visuales (Jewelry Box, Luxury Hacienda)
- Sistema de tokens de diseño SCSS
- Integración con Vercel para despliegue
