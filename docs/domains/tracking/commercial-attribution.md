# Commercial Attribution

## Purpose

Celebra-me uses first-party deterministic attribution to connect anonymous commercial traffic to
identifiable leads. Attribution is resolved server-side through the tracking ingestion pipeline and
contact form API. No third-party cookies are used.

## Mexico consent

Consent follows Mexico ARCO practice. Categories: `necessary` (always on), `analytics` (gates GA4),
`marketing` (gates Meta Pixel and any GTM marketing tags). Default before user choice: analytics and
marketing off. Analytics and marketing consent can be withdrawn at any time.

## GA4 vs GTM ownership

First-party tracking is the source of truth. GA4 is behavioral analytics and is loaded directly, not
through GTM. Meta Pixel is ad optimisation only. GTM is not activated; if added later it must not
bypass app route policy or consent policy.

## Retention

- Commercial analytics (`tracking_events`, `visitor_sessions`): 13 months. The daily engagement
  maintenance cron (`43 10 * * *`, `src/lib/server/scheduled-jobs.ts`) calls
  `public.purge_commercial_analytics` in batches of 5,000 rows (at most 20 batches per run) and logs
  the deleted counts as `[commercial][retention] completed`. The rule lives only in
  `public.commercial_analytics_retention_cutoff`: on 2027-11-24 the events of 2026-10-23 and earlier
  are deleted. Sessions go once they are past retention and no event, lead or order references them;
  events and sessions that a lead or an order references are kept, so the purge never rewrites
  `leads`, `customers`, `sales_orders` or `meta_conversion_*`.
- Meta conversion outbox (`meta_conversion_events`): browser `PageView`, `ViewContent`, `Contact`
  and `Lead` rows, plus CRM `LeadQuoted`, `LeadPaid` and `LeadLost` rows, that are `sent` or
  `skipped` are deleted 30 days after `created_at` (their delivery attempts cascade). The
  quarter-hour Production cron (`*/15 * * * *`) calls `public.purge_meta_conversion_retention` after
  the outbox sweep, in batches of 500 rows (at most 4 batches per run), and logs
  `[meta-capi][retention] completed`; it runs even while delivery is disabled. The rule lives only
  in `public.meta_conversion_retention_cutoff`: on 2026-11-30 the rows created before 2026-10-31 go.
  `Purchase` rows (owned by a sales order), rows still `pending`, `sending`, `failed` or
  `ambiguous`, and rows an operator recovered are kept. Meta only accepts server events up to 7 days
  old and deduplicates within 48 hours, so 30 days covers every retry.
- Marketing withdrawals (`visitor_consent_withdrawals`): kept while any stored visitor session
  started on or before the withdrawal's `updated_at`; the same purge deletes a withdrawal once it is
  older than the oldest stored session. In practice that follows the 13-month session retention;
  with no stored session nothing is deleted.
- Marketing-audience retention: not established in this repository; requires an explicit privacy
  decision before being treated as a current contract.
- Contact/lead data: duration of the commercial relationship + 2 years

## Identifier Chain

```
visitor_id  →  session_id  →  lead
```

| Identifier   | Generated in                     | Stored in                                                               | Persistence     |
| ------------ | -------------------------------- | ----------------------------------------------------------------------- | --------------- |
| `visitor_id` | `client.ts` — `localStorage`     | `tracking_events.visitor_id`, `visitor_sessions.visitor_id`             | Device-lifetime |
| `session_id` | `client.ts` — `sessionStorage`   | `leads.session_id`, `tracking_events.session_id`, `visitor_sessions.id` | Tab lifetime    |
| `lead_code`  | `client.ts` — `CM-XXXXXX` format | `leads.lead_code` (unique)                                              | Persistent      |

### Attribution resolution

Visitor attribution is resolved through `visitor_sessions`:

```
leads.session_id → visitor_sessions.id → visitor_sessions.visitor_id
```

`leads` stores `session_id`, not `visitor_id` directly. `tracking_events` stores both `visitor_id`
and `session_id`.

**UTMs.** `client.ts` reads `utm_source`, `utm_medium`, `utm_campaign`, `utm_content` and `utm_term`
from the landing URL, keeps them in `sessionStorage` for the tab, and sends them with every event.
`visitor_sessions` keeps the first-touch values, so `demo_viewed` and `whatsapp_contact_clicked`
resolve to the ad through `session_id`. Long values are shortened (120 characters for source and
medium, 180 for the rest), never rejected. A value with an unexpanded macro such as `{{ad.id}}` is
dropped, so it never counts as an ad. Nothing is kept before consent: a visitor who leaves the
landing URL before accepting cookies arrives without UTMs. One who accepts while still on it keeps
them, because the page view sent at that moment reads that URL.

## Lead Sources

### WhatsApp clicks

A `whatsapp_contact_clicked` tracking event carrying a non-empty `lead_code` in `event_properties`
triggers automatic lead creation during ingestion (`ingestion.service.ts`).

| Behaviour    | Detail                                                                           |
| ------------ | -------------------------------------------------------------------------------- |
| Channel      | `whatsapp`                                                                       |
| Status       | `new`                                                                            |
| Consent      | `consent_contact: true` (user initiated contact), `consent_marketing`: see below |
| Name/contact | `null` initially — filled later through manual reconciliation                    |
| Intent       | Early commercial intent, NOT a qualified lead, sale, or confirmed customer       |

`consent_marketing` is the visitor's real answer in the cookie banner at the click: `true` only when
the event's `consentSnapshot.marketing` is exactly `true`. A second tap in the same session keeps
the lead as stored, and leads saved before this rule keep `false`. Leads that never passed through
the banner (captured by hand, or created from a demo follow-up) always store `false`.

The WhatsApp URL is rewritten client-side to embed the canonical `lead_code` (`CM-XXXXXX`) in the
message text. The visitor can quote it in the chat so the operator finds the lead in the CRM.

### Direct WhatsApp path

Every WhatsApp button of the landing and of the demos opens the chat at once; there is no form
before it. The click handler appends one `Folio CM-XXXXXX` line to the button's message (which
already carries its `Ref.`) only when the visitor accepted analytics or marketing cookies. A second
tap in the same tab reuses the folio, so the server stores one lead. Without consent the message
keeps its `Ref.` and nothing is stored or sent. A demo's own message is kept; the demo pieces
(`DemoConversion`, `DemoFloatingQuote`) no longer carry `data-preserve-message`, which would skip
the folio.

### Landing sections and buttons

The landing (`src/pages/index.astro`) has eight sections. Each carries a `data-track-section`, and
`section_seen` fires once per section and page view when 40 % of it is on screen:

| Section      | Anchor              | `data-track-section` | WhatsApp buttons (`data-track-cta`)                 |
| ------------ | ------------------- | -------------------- | --------------------------------------------------- |
| Cover        | `#inicio`           | `hero`               | `whatsapp-hero` (the header adds `whatsapp-header`) |
| Demos        | `#tipo-evento`      | `event-types`        | `whatsapp-vitrina`, one per demo, `Ref. …-VITRINA`  |
| How it works | `#como-funciona`    | `how-it-works`       | `whatsapp-steps`                                    |
| Party day    | `#dia-de-la-fiesta` | `party-day`          | none; links to `/album-qr` and `/pase-qr`           |
| Testimonials | `#testimonios`      | `testimonials`       | none                                                |
| Price        | `#pricing`          | `pricing`            | `pricing_completa`                                  |
| Questions    | `#faq-section`      | `faq`                | none                                                |
| Closing      | `#contacto`         | `contact`            | `contact_whatsapp`                                  |

The mobile sticky bar sends `whatsapp-sticky`. The demo tabs and thumbnails send `cta_clicked` with
`event_showroom_tab` and `demo_pick_<slug>`, and «Ver demo» sends `demo_open_<slug>`; the demo page
then sends `demo_viewed` and, on the first tap on its envelope, `envelope_opened`. The event anchors
`#xv`, `#boda`, `#bautizo`, `#primera-comunion`, `#cumpleanos` and `#graduacion` sit inside the
demos section and open that event's tab. Old ids (`product-proof`, `promo-band`, `guest-experience`)
stop arriving from this landing on; compare section figures across the change only by the ids above.

The site no longer sends the `Lead` event: `form_submitted` is not produced by any page, and the
phone that helped Meta match a person is not collected. `Contact` (`whatsapp_contact_clicked`)
continues, and the campaign optimizes conversations, not that `Lead`. The retired «Aparta su fecha»
form (T1986) stored `leads.event_date`, `celebrant_names` and `demo_slug` and customers by phone;
those columns, the migration and the rows already stored stay, and the commercial dashboard keeps
reading them. `form_started` / `form_submitted` stay in the event contract so old rows and the Meta
outbox keep validating.

An order created from the dashboard without a session takes `lead_id` and `session_id` from the
given lead, or from the customer's latest lead (`findLeadOrderAttribution`), so the deposit
`Purchase` carries that visit's fbp/fbc. A given lead must exist and belong to that customer:
another customer's lead answers `409` and saves nothing, and a lead nobody owns is linked to the
customer.

### Invitation data link («Datos de su invitación»)

Once an order is confirmed (`confirmed`, `deposit_paid` or `paid` — no deposit required), the
order's panel in Pedidos and the Sales Workspace issues a private link `/mi-invitacion/<token>` and
a prefilled `wa.me` message to the customer's WhatsApp (the message only thanks for a deposit when a
payment is recorded). The client fills in the invitation texts, family, venues (Google Maps links),
itinerary, gift registry and music in a step-by-step mobile form; photos still arrive by WhatsApp.
Once submitted, an invitation draft can be created from the order (`create_order_invitation_draft`)
for `confirmed`, `deposit_paid` or `paid` orders (quotes and cancelled orders remain rejected).

- **Table:** `invitation_data_requests`, one row per `sales_orders` row (service role only). It
  stores the SHA-256 of the token, never the token: the dashboard shows the link once, and «Generar
  enlace nuevo» replaces the hash, so the previous link stops working while the answers stay. Links
  expire 60 days after they are issued.
- **Issue:** `POST /api/dashboard/commercial/orders/:orderId/invitation-data`
  (`action: issue-link | mark-reviewed`) for `confirmed`, `deposit_paid` or `paid` orders; `GET`
  returns the state and answers.
- **Client API:** `POST /api/mi-invitacion` (`action: load | save | submit`, token in the body so it
  stays out of request logs; 120 requests per IP per minute). Answers are validated against the
  field list in `src/lib/invitation-data/form.ts`; drafts may be partial, sending needs the
  celebrant names and the event date. Empty forms are prefilled from the order's lead
  (`celebrant_names`, `event_date`).
- **Corrections:** after sending, the link stays open; every save keeps the form received and moves
  `last_saved_at`.
- **Owner notice:** the Sales Workspace lists received forms whose latest save is newer than
  `owner_reviewed_at` («Datos de invitación por revisar») until the owner marks them as reviewed.
- **Meta:** the first submission queues one `CompleteRegistration` outbox row per order
  (`event_id = complete_registration:<orderId>`, `trigger_status = invitation_data_submitted`, no
  value). It is measurement only and is delivered like `Purchase`: the order's session, the order's
  lead consent and `action_source: chat`, with the row's creation time as the event time.
- **Privacy:** the page is `noindex`, `no-store`, sends no referrer and loads no analytics (its
  route classifies as `unknown`); `mi-invitacion` is a reserved invitation slug.

### Lead record and origin

Every lead row is also the owner's lead record («ficha»), shown at `/dashboard/fichas` (search by
CM- code, phone or name and change the stage in one form). Owner:
`src/lib/commercial/lead-record.ts` and `lead-record.service.ts`; API
`/api/dashboard/commercial/lead-records` and `lead-ad-codes`.

- **Origin fields:** `route` (`landing` or `chat`), `utm_campaign` (campaign), `utm_content` (ad),
  `ad_code`, `fbc`, `fbp`, `fbclid`, `ttclid` and `ctwa_clid`. `ctwa_clid` stays empty until it is
  read from the WhatsApp API.
- **Landing route:** the lead form keeps creating the CM- code and now also stores `utm_content`
  and, with marketing consent only, the TikTok `ttclid` (read from the landing URL like `fbclid`).
- **Chat route:** the owner keeps a catalog of per-ad codes in `lead_ad_codes` (e.g. `A07`, written
  in the ad's prefilled WhatsApp message). Capturing a known, active code from the first message
  creates the lead with `route = chat`, a new CM- code, the code's campaign and ad, contact consent
  and no marketing consent. Unknown or inactive codes are rejected.
- **Stages:** `new`, `qualified`, `order_confirmed`, `order_cancelled`, `paid_delivered`, `lost`.
  `lost` requires `lost_reason` (`price`, `date`, `other_option`, `no_reply`); leaving `lost` clears
  it. Entering a stage stamps `stage_changed_at` and that stage's own `<stage>_at` column, so each
  column keeps the last time the stage was entered. `package_value` is the quoted package in MXN.
- **Independence:** `stage` is separate from the legacy `leads.status`. Only `qualified` and
  `order_confirmed` on a landing lead queue CAPI events (see CRM sales-stage events below); the
  other CRM lead-stage events still follow the existing order actions.

#### Card moved by its sale

An order with a `lead_id` moves that lead's card on its own. Rules: `planLeadCard` in
`src/lib/commercial/lead-card-sync.ts`; reads and writes: `lead-card-sync.service.ts`, always
through `updateLeadStage`.

| What happens to the order                                   | Card                                                      |
| ----------------------------------------------------------- | --------------------------------------------------------- |
| Registered in Ventas or Pedidos, or first deposit           | `order_confirmed`, `package_value` = order total          |
| Fully paid (or a courtesy) **and** its invitation published | `paid_delivered`, passing through `order_confirmed`       |
| Cancelled                                                   | `order_cancelled`, unless another sale of the card counts |
| Quote or draft                                              | Nothing until it becomes a sale                           |

- **Only forward.** `new` → `qualified` → `order_confirmed` → `paid_delivered`. A more advanced
  stage set by hand stays. Cancelling is the only step back. A card in `lost` or `order_cancelled`
  comes back only with a new sale, a confirmed quote, a first deposit or «Reintentar».
- **Quotes from Pedidos.** Pedidos creates the order as `quoted`. «Confirmar sin anticipo» (`POST`
  `orders/{orderId}/confirm`) makes it `confirmed` without a payment and moves the card; repeating
  it changes nothing, and a cancelled or lost order answers 409.
- **Value.** On a card already in its stage, `package_value` is written only when empty or when the
  price of the sale changed. An unknown past price writes nothing.
- **The sale comes first.** The order is saved before the card moves. If the card fails, the API
  still answers success with `leadCard.status = failed`, and Ventas and Pedidos show «Reintentar»
  (`POST` `quick-sales/{orderId}` with `action: sync-lead`). After publishing an invitation the card
  moves in the background: a failure there is only logged, and any later change of the order moves
  the card.
- **Two people at once.** Each write names the stage it read; a card changed in between is read and
  decided again once.
- **Meta.** Moving the card queues the same CRM events as doing it by hand. Past sales and
  courtesies queue none, and QA orders do not move the card. Cancelling, or turning a sale into a
  courtesy, skips the card's events not yet sent; a corrected price also corrects the unsent
  `Purchase`.
- **Limits.** Marking a sale as QA skips the unsent events but does not move the card back: correct
  it in Fichas. Invitations published from the command line
  (`scripts/db/publication-application-flow.ts`) do not move the card. Two sales saved at the same
  instant with the same folio are both accepted.

## `lead_created` Event Rule

`lead_created` is a first-party tracking event fired server-side after lead persistence. It follows
a three-valued guard:

| `findLeadByCode()` returns | Behaviour                                                                                                         |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Existing `StoredLead`      | Lead already exists. Do NOT emit `lead_created`. Return the existing lead.                                        |
| `null`                     | Confirmed new lead. Emit exactly one `lead_created`. Upsert the lead.                                             |
| Throws / lookup failure    | Preserve the operational upsert (lead capture is more important than event counting). Do NOT emit `lead_created`. |

This rule applies to WhatsApp click leads, the only public lead source since the landing contact
form was removed. Older rows may still carry `lead_channel=contact_form`.

The `lead_created` event carries:

- `lead_code` — the stable attribution code
- `lead_channel` — the click channel, for example `whatsapp`
- `routePath` — `/api/tracking/events`
- `consentSnapshot` — `{ necessary: true, analytics: false, marketing: false }`

## GA4 Status

`generate_lead` is **not active** in the current implementation.

- `lead_created` is emitted **server-side** only.
- The GA4 forwarder (`ga4-forwarder.ts`) runs **client-side** via `gtag('event', ...)`.
- These two boundaries do not meet. The mapping is commented out with an explanation.

Future options to enable `generate_lead`:

- Dispatch `lead_created` client-side (requires adding it to the client tracking pipeline)
- Implement server-side GA4 Measurement Protocol to forward from the API route directly

Verification: `tests/unit/ga4-forwarder.test.ts` pins the `gtag` command shape (native `Arguments`,
`send_page_view: false`, exactly one `page_view`) in jsdom. `pnpm test:e2e:ga4` repeats both consent
scenarios in a real browser against a production-mode server on port 4340, through the consent
banner and the `gtag` loader. The same command runs `tests/e2e/demo-opening-tracking.spec.ts` (one
stored opening per demo page, and a first visit through the banner: one page view, one demo view and
one opening after accepting, nothing after rejecting, no repeats after withdrawing and accepting
again) and `tests/e2e/tracking-chain.spec.ts` (one view and one click per tap, the Pixel `eventID`
equal to our `eventId`, rejected, analytics-only and withdrawn consent, and no send from a real
invitation). Repository CI runs it whenever the browser tier runs, so every change to `src/**` is
covered.

## Exclusions

The following are explicitly excluded from commercial attribution:

- RSVP guest records and tracking
- Personalized invitation routes
- Real (published) invitation routes
- Dashboard admin auth
- Consent banner UI
- Meta Pixel behaviour (forwarding decisions are orthogonal to attribution)
- Public browser writes to administrative demo milestones

The product pages `/album-qr` and `/pase-qr` are commercial routes, measured like the landing. Route
exclusion is enforced by `route-policy.ts`. See `docs/domains/rsvp/architecture.md` for the separate
guest tracking mechanism.

## Meta Event Architecture

Meta Pixel remains a downstream consumer of the first-party tracking contract. The browser-safe
configuration lives behind `PUBLIC_META_PIXEL_ID` and `PUBLIC_META_PIXEL_ENABLED`; no server-only
secrets are exposed client-side.

### Browser-side event map

| First-party event          | Meta event    | When it fires                                                                  | Metadata sent                                                                                                       | Dedup key                 |
| -------------------------- | ------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| `page_viewed`              | `PageView`    | Page load with marketing consent, or its acceptance                            | `content_category=page`, optional `content_name`, `source_area`                                                     | —                         |
| `demo_viewed`              | `ViewContent` | Same moments as `page_viewed`, on demo routes                                  | `content_name`, `content_category=demo`, `event_type`, `source_area`                                                | —                         |
| `package_viewed`           | `ViewContent` | Pricing/package card first becomes visible in the browser session              | `content_name`, `content_category=package`, `source_area`                                                           | —                         |
| `whatsapp_contact_clicked` | `Contact`     | Commercial WhatsApp CTA click; then the custom `WhatsAppClick` copy            | `content_name`, `content_category`, optional `event_type`, `source_area`, `value`, `currency=MXN`                   | Technical `event_id` UUID |
| `form_submitted`           | `Lead`        | Retired: no page sends it since T1986; old rows still map; also `lead_created` | `content_name=contact`, `content_category=lead_form`, optional `event_type`, `source_area`, `value`, `currency=MXN` | Technical `event_id` UUID |

Notes:

- Meta payloads intentionally exclude guest identity, RSVP data, names, email, phone, free-text
  messages, invite tokens, and claim codes.
- Browser `eventID` uses only the per-activation technical UUID. Consultation codes are never sent
  to GA4, Meta, or the public data layer. Server Purchase IDs remain unchanged.
- `Contact` is the conversion ads optimize for (owner decision of 2026-10-24). The custom
  `WhatsAppClick` copy carries the same parameters and `eventID`, so custom conversions built on it
  keep counting; Meta deduplicates by event name plus ID, so the two never merge.
- `Contact` and `Lead` events carry an estimated value in MXN (`value`, `currency: 'MXN'`) across
  both the Meta Pixel and CAPI. The value is calculated as `leadToSaleRate × averageTicket`
  (`(totalSales / totalLeads) × (totalRevenue / totalSales) = totalRevenue / totalLeads`),
  recalculated monthly by a scheduled job (`runMetaEstimatedLeadValueRecalculation` / cron
  `0 3 1 * *` and daily analytics maintenance). While there is no data or zero sales/leads, a
  constant fallback value (`150 MXN`, `DEFAULT_FALLBACK_ESTIMATED_LEAD_VALUE_MXN`) applies. A sale
  is an order in `confirmed`, `deposit_paid` or `paid`, valued by its agreed `total_amount` even
  before any payment. Cancelled orders, past sales (`is_past_sale`) and active `test_qa` records
  never count; leads also exclude spam, past sales and `test_qa`. Before 2026-12-22 the value used
  paid amounts and included cancelled orders, past sales and QA records, so stored values from both
  sides of that date are not comparable.
- Pixel loading stays route-gated and consent-gated through `route-policy.ts`, `consent-client.ts`,
  and `meta-pixel.ts`.
- `package_viewed` fires once per package per browser session: the seen package IDs live in
  sessionStorage (`cm_package_views`), so a reload or a return to the landing page does not send
  another `ViewContent` for the same card.
- Internal traffic: the `cm_ignore_tracking=true` cookie (one year, readable by scripts on purpose)
  marks a device as the owner's. With it, the client tracker sends no first-party events, the Pixel
  neither loads nor forwards, and server ingestion drops anything that still arrives, so the owner's
  own visits never reach Meta. Signing in as `super_admin` sets it. For a phone or any browser
  without signing in, open `https://www.celebra-me.com/interno` once on that device; the route sets
  the cookie and redirects to `/`. Repeat after clearing cookies or site data; `/interno?salir=1`
  (or `?interno=0`) removes the mark.

### Guest-route isolation

Commercial Meta events do **not** run on:

- real invitation routes such as `/xv/<slug>` when the slug is a real invitation,
- personalized invitation links such as `/i/<token>` or `?invite=...`,
- RSVP guest APIs,
- dashboard/auth routes,
- generic API routes,
- preview/local environments.

This isolation is enforced by `classifyTrackingRoute()` and prevents ordinary invitation-guest
activity from contaminating acquisition data.

## Conversions API (CAPI) and Sales Workspace

The Conversions API (CAPI) reports confirmed `Purchase` events and mirrors the browser `PageView`,
`ViewContent` (demo or package view), `Contact` (WhatsApp click) and `Lead` (form submission) events
server-side, so ad blockers and iOS do not lose them. It is supported by an interactive
administration workspace in the «Ventas» view of `/dashboard/commercial` for super admins; the state
of the deliveries is in its «Técnico» view.

### Architecture Flow

```
1. Admin marks Order Deposit Paid
   → calls markCommercialOrderDepositPaid() in orders.service.ts
2. Ledger Row Inserted
   → upsertMetaConversionEvent() creates a 'pending' Purchase row in meta_conversion_events
3. Asynchronous Dispatch
   → deliverMetaConversionEvent() is fired in the background with a timeout
4. Consent and Sale Checks
   → Skips with CONSENT_REQUIRED unless the lead stored marketing consent and its session still
     grants it (same rule as the CRM stages), so a later withdrawal stops the event
   → Skips past sales (PAST_SALE) and courtesies (ORDER_COURTESY)
5. Meta Graph API Delivery
   → Hashes email/phone (digits-only E.164 without leading '+') via SHA-256
   → Adds fbp/fbc, the session client IP and user agent (unhashed, as Meta requires) and a
     SHA-256 external_id (session visitor_id, else customer_id)
   → Sets action_source=chat: the deposit is agreed over WhatsApp and registered in the dashboard
   → Enforces route safety on event_source_url (fallback to homepage if guest path)
   → Dispatches POST to Graph API v26.0 with the access token in the JSON body, never in the URL
6. Status Update
   → Updates ledger status: 'pending' → 'sending' → 'sent' or 'failed' / 'skipped'
```

### Browser PageView, ViewContent, Contact and Lead events

1. Tracking ingestion accepts `page_viewed` (`PageView`), `demo_viewed` or `package_viewed`
   (`ViewContent`), `whatsapp_contact_clicked` (`Contact`) or `form_submitted` (`Lead`) and, only on
   the Production deploy identity, on a Meta-allowed route and with marketing consent, calls
   `enqueueBrowserConversionEvent()` with the first-party event as `trigger`. It inserts a `pending`
   row with that trigger as `trigger_status` and `event_id` set to the tracking event UUID, the same
   value the Pixel sends as `eventID`, so Meta deduplicates the two copies. A replayed event ID
   keeps the first row. A failed insert is logged and never rejects the tracking event. When the
   session already has a lead with `consent_marketing` and a `customer_id` (the «Aparta su fecha»
   form), `findSessionLeadCustomerId()` puts that customer on the row, so its later `PageView`,
   `ViewContent` and `Contact` carry the hashed phone like the form's own `Lead`.
2. Browser rows carry `session_id` (no foreign key, so the analytics purge stays free) and
   `event_source_path` instead of an order and customer (migrations
   `20261025120000_meta_conversion_contact_lead` and `20261026000000_meta_conversion_view_events`;
   the shape check pairs each event with its own triggers and keeps Purchase rows as strict as
   before). Contact and Lead rows additionally carry an estimated lead value (`value`,
   `currency='MXN'`) recalculated monthly, while PageView and ViewContent keep `value: null`. A
   visitor who accepts marketing with the page open gets one `PageView`, with the `eventID` of the
   `page_viewed` stored at that moment. The Pixel sends its own `PageView`, without `eventID` or
   server copy, in two cases: analytics was accepted first and marketing later, because that page's
   `page_viewed` was already stored without marketing consent; and `fbevents.js` failed to load and
   the visitor saved the preferences again on the same page, which starts the Pixel anew.
3. Delivery sends `action_source=website`, the click path as `event_source_url` (route policy still
   applies), the row creation time as `event_time`, and `custom_data` with `value` and `currency`
   whenever `value` is non-null (Contact and Lead). It skips with `CONSENT_REQUIRED` when the
   session's latest consent snapshot no longer grants marketing, and with
   `MISSING_CLIENT_USER_AGENT` when the session has no user agent, which Meta requires for website
   events. Withdrawing marketing consent in the banner posts the stored visitor ID to
   `POST /api/tracking/consent` (rate-limited, needs no tracking consent). The route calls
   `record_visitor_marketing_withdrawal`, which keeps the newest withdrawal per visitor in
   `visitor_consent_withdrawals` and turns marketing off on every stored session of that visitor, so
   rows still queued for those sessions are skipped. The banner keeps an unconfirmed withdrawal in
   localStorage and resends it on every page load until the server answers. Consent snapshots carry
   the visitor's decision time (`decidedAt`), and the
   `trg_visitor_sessions_keep_marketing_withdrawal` trigger (insert and update) keeps marketing off
   unless the snapshot carries a strictly newer decision, so a tracking request sent before the
   withdrawal cannot turn it back on, even for a session stored after the withdrawal.
4. When the request has a Worker context, ingestion delivers the new row right after the response
   (`runAfterResponse` → `deliverMetaConversionEvent`), so Meta receives it within seconds. A
   replayed event ID inserts no row and delivers nothing. The claim keeps the cron from sending the
   same row twice.
5. The Production-only `*/15 * * * *` cron is the fallback: it runs the platform usage collector and
   then `processPendingMetaConversionEvents()` (up to 20 due rows, oldest first, so at most 1,920
   rows a day; one page view queues one `PageView` plus one `ViewContent` per demo page or package
   card seen). The sweep skips outside Production and while `META_CAPI_DELIVERY_MODE=disabled`, so
   rows stay `pending` instead of being marked `skipped`. A batch with failed or ambiguous
   deliveries fails the job (the rows are retried later). The checks of paid orders in Comercial >
   Técnico look only at the Purchase and settlement rows.

### Withdrawal by email or WhatsApp

`privacidad.astro` (section 5) lets a person who cleared or blocked their cookies withdraw by
writing to `contacto@celebra-me.com`; section 4 also lets a customer leave the Meta customer list by
email or WhatsApp. The owner handles both in «Ventas»:

1. Search the person by phone, email or folio and open the client.
2. In «Datos», open «Permiso para anuncios» and press «Retirar permiso de anuncios».
3. If the person already bought, delete their row from the client file for Meta before **every**
   upload: the file is built again from the confirmed orders and does not know who withdrew. Remove
   them from the audience too if it was already uploaded.
4. Answer the message: confirm it, and ask them to turn ads off in «Configurar cookies» on each
   device they use, because the browser Pixel follows the choice stored there. Label the
   conversation «Sin anuncios» in the mailbox (or in WhatsApp): those conversations are the record
   of the requests and the list to check in step 3.

A client without a folio has no button: with no lead, no order event is sent. Steps 3 and 4 still
apply. A person who is not in «Ventas» has no stored lead, so there is nothing to switch off. The
button calls `POST /api/dashboard/commercial/consent-withdrawals`, which sets
`leads.consent_marketing` to `false` on the client's folios and on every other lead with the same
phone or email, and records the withdrawal of each linked visitor through
`record_visitor_marketing_withdrawal` (their analytics choice stays). `hasLeadMarketingConsent()`
then skips queued and future lead and order events. Only a new consent given by the person turns it
on again.

### CRM lead-stage events

The commercial outbox also sends CRM stage events for existing lead milestones: `quote_sent` maps to
`LeadQuoted`, marking an order's deposit paid maps its linked lead to `LeadPaid`, and the `lost`
demo follow-up maps to `LeadLost`. The current app has no generic lead-status mutation endpoint, so
these events follow the existing quote, deposit-paid and loss actions. These rows use
`crm_lead_quoted`, `crm_lead_paid` or `crm_lead_lost` as `trigger_status`, have a stable `event_id`
per lead and stage, and carry `lead_id` without an order, customer, value or event source URL. The
existing foreign key clears `lead_id` if a lead is deleted, so pending outbox rows do not block that
deletion. The `custom_data` identifies `event_source=crm`, `lead_event_source=Celebra-me` and the
stage; `action_source` is `system_generated`.

The queue checks `leads.consent_marketing` before inserting and, when the lead has a session, also
requires that session's latest marketing-consent snapshot (`hasLeadMarketingConsent()`). Delivery
applies the same rule again, also to the order events (`Purchase`, `CompleteRegistration`,
`OrderSettled`). A visitor who withdraws and later accepts again in the same session is sent again;
accepting in another session does not reactivate the earlier lead. Delivery also skips a stage when
every order of its lead is a courtesy or marked `test_qa`.

A CRM stage sends as user data the lead's stored `fbp`/`fbc`, the hashed country (`mx`) and one
hashed contact key: the lead's phone, otherwise the phone of the client linked to the lead card
(`leads.customer_id`), otherwise that client's email. Landing leads usually have no phone of their
own because the visitor goes straight to WhatsApp, so the client's phone is the common case. A raw
phone or email, IP address or user agent is never included. Meta rejects an event whose only user
data is the country, so delivery skips a stage with no phone, email, `fbp` or `fbc`
(`MISSING_LEAD_MATCH_DATA`). A skipped row is not queued again when the data is added later. CRM
stage rows use the outbox creation time as `event_time`, do not include `event_source_url`, and
follow the same retry lifecycle and 30-day terminal-row retention as browser events. In the current
workspace, `paid` is emitted when the deposit is registered; there is no separate full-payment
transition API.

### CRM sales-stage events

Saving a landing lead's stage, on the lead card or through its sale, queues two more CRM stages with
the same consent, stable `event_id` and user-data rules:

- `qualified` queues a standard `Lead` with `trigger_status = crm_lead_qualified` and no value.
- `order_confirmed` also queues the qualified `Lead` (an order confirmed directly still counts as
  qualified), then a `Purchase` with `trigger_status = crm_lead_order_confirmed` and the lead's
  `package_value` as `value` in MXN. No Purchase is queued while `package_value` is empty or zero.

Chat-route leads are left out: they are captured without marketing consent. Both stages go out with
`action_source = chat`, and their `custom_data` adds `value` and `currency` when the row has a
value. Meta rejects chat events older than seven days, so delivery skips a row created more than
seven days earlier with `EVENT_TOO_OLD`.

Meta does not deduplicate two server Purchases with different event IDs, so a lead has one Purchase:
delivery skips the deposit Purchase (`PURCHASE_SENT_AT_ORDER_CONFIRMED`) while the lead's
confirmed-order Purchase exists in any status other than `skipped`, and skips the confirmed-order
Purchase (`PURCHASE_SENT_AT_DEPOSIT`) when the lead's deposit Purchase is `sending`, `sent` or
`ambiguous` (it may already have reached Meta). A `pending` or `failed` confirmed-order row that
delivery would skip, because the lead has no match data or the row is older than seven days, does
not hold back the deposit Purchase. A confirmed-order row skipped after the deposit Purchase was
already held back leaves that lead without a Purchase.

### Environment Variables

- **Variable:** `META_CAPI_DELIVERY_MODE`
  - **Values / Purpose:** `disabled` (default), `test` (sends test payload), or `production` (live
    Graph API calls; set on the Production Worker, which delivers live)
- **Variable:** `META_CAPI_ACCESS_TOKEN`
  - **Values / Purpose:** Meta Graph API access token
- **Variable:** `META_PIXEL_ID`
  - **Values / Purpose:** Meta Pixel Identifier (fallback to `PUBLIC_META_PIXEL_ID`)
- **Variable:** `META_TEST_EVENT_CODE`
  - **Values / Purpose:** Required in `test` mode to register events in Meta Events Manager

### Match keys

The Pixel and CAPI send the same `external_id`: the SHA-256 hex of the first-party visitor ID
(`cm_visitor_id`, trimmed and lowercased). The Pixel passes it to `fbq('init', id, { external_id })`
with `autoConfig` off; it initializes without it when no visitor ID is stored.

Both sides also send the customer country, because Meta asks for it on every event even when all
customers share one country: the Pixel always initializes with `country: 'mx'` (it hashes the value
itself), and every CAPI event, browser or CRM, carries `country` as the SHA-256 of `mx`.

Browser-triggered CAPI events that carry a `customer_id` also send the customer's name and city,
hashed with SHA-256 after Meta's normalization (lowercase letters only, spaces and punctuation
removed). Each value is sent as two candidates, with and without accents (`maría` and `maria`),
because Meta's guide asks for Roman letters while its own SDK keeps accents. `fn` is the first word
of `display_name`; `ln` lists the last one or two remaining surnames, each joined with its particles
(`de`, `del`, `la`, `las`, `los`, `y`, `san`, `van`, `von`) and also bare, so «Gloria de la Garza»
sends `delagarza` and `garza`. The lead form suggests cities from
`src/lib/commercial/mexican-cities.ts`: every locality of 100,000 people or more in the INEGI 2020
census, under its common name with the INEGI official and municipality names as aliases, plus a few
smaller cities. The server stores the canonical name for a listed city or alias («Cd. Juárez», «CDJ»
→ «Ciudad Juárez»; an unlisted city is kept as typed); a state after a comma picks between
same-named cities («Guadalupe, Zac.»), otherwise the larger one wins. `ct` is that city
(`ciudadjuárez`, `ciudadjuarez`) and `st` is its state under both its common and INEGI official
names (`coahuila`, `coahuiladezaragoza`); an unlisted city sends no `st`. CRM lead-stage events do
not send them.

Since T1986 nothing writes the `cm_meta_ph` localStorage key: the «Aparta su fecha» form that wrote
it was retired and its writer function removed. Browsers that stored it earlier still hold `ph` (the
SHA-256 hex of the phone's E.164 digits, the value `normalizeAndHashPhone()` sends for
`customers.phone_e164`) with an expiry 90 days after it was written, so `readMetaPhoneMatchKey()`
keeps adding it until then: `fbq('init', id, { external_id, ph })`. The plain phone was never stored
in the browser. The key is read only while marketing consent holds; an expired, malformed or
consent-less value is deleted on read, and `saveConsent()` deletes it when marketing consent is
withdrawn. On the server side, browser rows of the same session get the lead's customer (see step 1
above), so CAPI sends the same `ph`.

`visitor_sessions.client_ip_address` and `client_user_agent` (migration
`20261024180000_visitor_sessions_client_signals`) are written by tracking ingestion only when the
event carries marketing consent, keep their first value like the other first-touch columns, and
follow the 13-month commercial analytics retention. The IP comes from `getClientIp()`
(`CF-Connecting-IP` on Workers). The application that writes them needs the migration applied first,
because PostgREST rejects unknown columns on the session upsert. `/privacidad` discloses this
server-side send (owner decision d242): the signals stay 13 months with the visit, or as long as the
contact record when a lead or order still references the session, because
`purge_commercial_analytics` keeps referenced sessions.

### Route Privacy Policy

Meta Graph API events must never leak guest identity or invitation routes. The delivery service
parses the session's `landing_path` and verifies it using `classifyTrackingRoute()`:

- If the route has `metaAllowed: true` (e.g., `/`, `/privacidad`, `/demos/xv`), the CAPI payload
  sets `event_source_url` to the actual landing URL.
- Otherwise, it falls back to `https://www.celebra-me.com/` to protect guest anonymity.

### Sales Workspace Administration

Super admins open the workspace at `/dashboard/commercial`; «Ventas» is its first view. The
workspace enables:

1. **Search**: Find leads by code (`CM-XXXXXX`), phone, or email.
2. **Reconciliation**: Convert leads into `customers` with E.164 normalized details.
3. **Order Creation**: Register quoted or confirmed orders with event type, package, total amount
   (MXN), and optional suggested deposit amount.
4. **Order Display**: Each order card shows:
   - Order number (`CMO-YYYYMMDD-XXXXXX`)
   - Event type (human-readable label, e.g., "XV años")
   - Package name (when available)
   - Total amount, amount paid, and outstanding balance
   - Status badge (Confirmado, Cotizado, Anticipo Pagado, Totalmente Pagado, Cancelado, Perdido)
   - Deposit paid or fully paid timestamp when available
5. **Deposit Paid Transition**: Mark a confirmed/quoted order as `deposit_paid`. This is the only
   trigger for CAPI `Purchase` outbox events.
6. **CAPI Queue Control**: View CAPI outbox ledger logs (status, value, attempts, errors) and
   manually trigger batch processing or retry individual skipped/failed events.

### Past clients and referrals

Migration `20261102180000_past_clients_and_referrals.sql` adds past sales and the referral program.
It must be applied (owner-authorized, guarded workflow) before the application code that uses it is
deployed; merging it does not apply it.

**Past sales.** An order created with «Venta anterior» stores `is_past_sale = true` and its real
`sold_at` date, and flags the linked lead `is_past_sale`. A past sale never reaches Meta:

- `register_commercial_deposit_purchase` returns `conversion_event: null` and inserts no outbox row,
  so no CAPI `Purchase` is sent when its deposit is marked paid;
- `enqueueMetaCrmLeadStageEvent` re-reads `leads.is_past_sale` and enqueues no CRM stage event;
- `enqueueMetaCrmLeadSalesStageEvents` returns early for a past sale;
- past sales get no friend discount, spend no credit and award no referrer credit.

**Referral link.** Each customer has a `referral_code` (4–16 `A-Z0-9`). The link is
`https://www.celebra-me.com/?ref=CODE`. The browser keeps the `ref` value with the session, and lead
capture stores it on the lead as `referral_code_used` together with the referrer's `external_id`.
When a lead was already attributed, the first referrer wins. A code that resolves to the same
customer (self-referral) is ignored.

**Who is rewarded.** The code on the order decides both the discount and the credit; the lead keeps
the link it came from. For a prospect who came from a link, the new order form shows «Recomendó»
with the name and fills in the code:

| Code on the order         | Friend        | Credit goes to        |
| ------------------------- | ------------- | --------------------- |
| Left as filled in         | 10 % discount | Who shared the link   |
| Changed to another client | 10 % discount | The owner of that one |
| Taken out                 | No discount   | Nobody                |
| One that nobody has       | Not saved     | Not saved             |

A form that sends no code leaves the decision to the link: the older sales screen, a client who buys
again, or a referrer lookup that failed. The referrer is then credited, and through the quick sale
registry the friend pays the price as written, without the discount.

**Rewards.**

| Who      | Reward                                                     | When                                    |
| -------- | ---------------------------------------------------------- | --------------------------------------- |
| Friend   | 10 % off the current package price (`discount_amount`)     | Order created with a valid code         |
| Referrer | $200 MXN credit (`referral_credit_mxn`) per confirmed sale | Friend's deposit is registered          |
| Referrer | Credit is spent on their own next order, $1 MXN floor      | Order created with «Usar saldo a favor» |

`total_amount` is always the **net** amount after the discount and credit. The CAPI `Purchase` value
reads `total_amount`, so Meta receives the net amount. The manual lead-record CRM `Purchase` uses
the `packageValue` the operator types; enter the net amount there too.

**Meta customer list.** `GET /api/dashboard/commercial/customers?export=meta-csv` (strong admin
session, `no-store`) downloads `celebra-me-clientes-meta.csv` with the columns
`phone,fn,ln,ct,st,country`. It lists only customers with a confirmed sale, one row per E.164 phone,
`country` defaulting to `MX`. A Mexican city found in `src/lib/commercial/mexican-cities.ts` is
written under its canonical name (`cd juarez` → `Ciudad Juárez`) with its state in `st`; any other
city is kept as stored and `st` stays empty. RSVP and guest data are never part of it. The file is
uploaded to Meta by the owner by hand; no code uploads it. The privacy notice
(`src/pages/privacidad.astro`, sections 2, 4, 6 and 7) discloses this use and the opt-out; remove a
customer who opts out before the next upload.

#### CRM how-to (owner)

1. **Registrar un cliente anterior:** en «Vincular o crear cliente», llene nombre, teléfono, ciudad
   y país, y marque «Cliente anterior».
2. **Registrar una venta anterior:** en «Crear una nueva orden», marque «Venta anterior» y escriba
   la fecha real de la venta. Esa orden no se envía a Meta.
3. **Compartir el enlace de recomendación:** en la ficha del cliente, «Enlace de recomendación»
   muestra el código, el enlace y el saldo a favor. «Copiar mensaje de WhatsApp» copia un mensaje en
   «usted» que menciona los precios actualizados.
4. **Venta de un recomendado:** si el prospecto llegó con `?ref=`, el pedido nuevo muestra quién lo
   recomendó con su código ya puesto; si no, escríbalo en «Código de recomendación». El código del
   pedido decide quién recibe los $200 MXN de saldo: si lo cambia, son para el dueño del código
   nuevo; si lo borra, no hay descuento ni saldo. En la pantalla anterior de pedidos el código no
   aparece puesto: si lo deja vacío, los $200 son para quien compartió el enlace. El descuento se ve
   en la tarjeta de la orden y es de 10 %.
5. **Lista para Meta:** «Descargar lista de clientes para Meta (CSV)» descarga el archivo para
   subirlo a una audiencia personalizada.

### Quick sale registry (`/dashboard/ventas`)

Migration `20261129120000_quick_sale_registry.sql` is additive. It adds nullable `sale_source`,
`cancelled_at`, `cancelled_by` and `cancel_reason` columns plus `refunded_amount` (default 0) to
`sales_orders`, and one service-role-only function, `cancel_commercial_sales_order`. Existing orders
keep a null `sale_source`, which the dashboard reads as «Desconocido». Apply it only through the
guarded local/Preview workflow; Production is applied by the owner with the release.

The super-admin page `/dashboard/ventas` records one sale in about two minutes, without SQL. Hosts
are redirected to `/dashboard/invitados`. The API is `/api/dashboard/commercial/quick-sales`
(`GET ?view=recent|invitations|summary`, `GET ?view=lead&folio=CM-XXXXXX`, `POST` create) and
`/api/dashboard/commercial/quick-sales/{orderId}` (`PATCH` edit, `POST` with `action` `payment`,
`cancel`, `correct-price`, `mark-test` or `sync-lead`). Reads need a strong admin session; writes
need admin mutation access and are rate limited.

`/dashboard/ventas` is the fast entry point; `/dashboard/pedidos` stays the single place to filter
orders by stage or balance and to see the customer with payments and referrals. The recent-sales
list links there instead of repeating those views.

| Field         | Rule                                                                                          |
| ------------- | --------------------------------------------------------------------------------------------- |
| Invitation    | Optional. One sale per invitation; a second one is refused with the existing order number.    |
| Folio         | Optional `CM-XXXXXX` of the client's card. See «Folio» below.                                 |
| Customer      | An email and a phone of two different customers are refused until the person picks one.       |
| Package       | `PACKAGE_CATALOG` in `src/data/promo-campaign.data.ts` (Invitación Completa), or `custom`.    |
| Current price | `packagePriceOn` proposes the price of the day the client wrote; today by default. See below. |
| Charged price | `total_amount` is the **net** price. Below the regular price, the gap is `discount_amount`.   |
| Payment       | Full, partial (amount ≤ price) or none. More payments are added later from the list.          |
| Amounts       | «1899», «1,899», «1.899» and «1899.50» are read; any other separator use is refused.          |
| Sale date     | Mexico City date, never in the future. It decides the month the sale counts for.              |
| Origin        | `SALE_SOURCES` in `src/lib/commercial/quick-sale/sale-sources.ts`; required for new sales.    |
| Retroactive   | «Venta pasada» makes price and origin optional (`unknown`); it is a past sale, never sent.    |
| Idempotency   | One key per sale attempt, kept when fields are edited. See «Retries» below.                   |

**Current price.** `getPackagePrice` and the campaign of `PROMO_SCHEDULE` decide it, so the form
changes price on its own when a campaign starts or ends. Prices of Invitación Completa:

| Day the client wrote     | Campaign tier | Price  |
| ------------------------ | ------------- | ------ |
| 2026-11-01 to 2026-12-15 | `fuerte`      | $899   |
| 2026-12-16 to 2027-02-28 | `promo`       | $999   |
| A day without a campaign | `regular`     | $2,299 |

The day the client wrote is not stored; it only picks the price to propose. The calendar in
`src/data/promo-campaign.data.ts` is the source; this table is an example.

**Folio.** The form looks the folio up while it is typed, shows whose card it is and where the
client came from, and fills in the origin only if the person has not chosen one. The server checks
it again before saving anything and refuses with `lead_code_rejected`, shown next to the field:
wrong shape (`400`), unknown folio (`404`), already on another sale that counts, or the card of
another customer (`409`). A card with no customer yet is compared by its own WhatsApp and email,
never by name. The folio of a cancelled or QA sale can be used again. The order keeps the card in
`lead_id`, and the card moves on its own (see «Card moved by its sale»). Without a folio the order
takes the customer's latest lead; a past sale takes only one created up to the day it was sold, so
it never closes a newer request.

**Retries.** The server looks the key up before it writes anything. If the sale exists, it returns
that sale with `replayed: true`, adding the first payment or the cancellation if the earlier attempt
stopped before them. If either is missing and the price sent now is another one, or the customer is
another one in any case, it answers `409 sale_already_saved` and the person continues from the list.
Payments follow the same rule: the same key and amount return the saved payment, including the first
one (stored as `deposit:<key>`); the same key with another amount answers
`409 payment_already_saved` with the amount already saved. The payment form renews its key only
after that answer.

**Customer choice.** When the email and the phone belong to different customers, the API answers
`409 customer_conflict` with both in `details.customers`, and saves nothing. The form asks whose
sale it is and sends that `customerId`; an id that is not one of the two is refused. It also asks
when a folio's card belongs to one of the two. «Nuevo pedido» sends the folio it found by phone only
for the owner of that phone.

**Summary.** `buildSalesSummary` groups sales by Mexico City month: count, revenue, collected money,
discounts, average ticket (priced sales only) and revenue by origin. Cancelled sales leave revenue
and are reported apart with their refunds. Orders with an active `test_qa` classification are never
counted.

**Cancel or refund.** Cancelling needs a reason (3–500 characters) and caps the refund at
`amount_paid`. It skips the order's Meta events that are still `pending` or `failed`; events already
`sent` cannot be withdrawn from Meta. It also takes back the referral credit the order gave
(`referrer_credit_awarded`) from what the referrer has not spent: the balance stops at $0 and
nothing is charged for the rest. The order keeps that amount as history, and both cancel screens say
so before saving. Orders cancelled before migration
`20261222180000_cancel_retires_referral_credit.sql` keep the referrer's balance as it was.
Cancelling twice is a no-op. A cancelled sale cannot be edited.

**Correct a price.** «Editar» raises the price of a sale that still has a balance, even when part of
it is paid; the balance grows by the difference. Lowering a price after a payment (other than on a
past sale) goes through «Corregir precio», which asks for a reason. The price of a settled sale
cannot go up: cancel it and record it again. The new price is saved only if the status and the
amount paid are still the ones it was checked against; otherwise the API answers `409` and saves
nothing.

**Mark as QA test.** «Marcar como prueba (QA)» writes a `test_qa` classification on the
`sales_order` with a reason. The CAPI sender checks `findTestQaClassification`
(`src/lib/commercial/meta-capi/test-qa-guard.ts`) before every send: an event whose event row,
order, lead or customer is classified `test_qa` is skipped with `TEST_QA` and never reaches Meta.

#### Registro de ventas (owner)

1. Abra «Ventas» en el panel. Si viene de una invitación, el enlace `?invitacion=` ya la elige. Si
   el cliente tiene folio (CM-…), escríbalo: la ficha avanza sola y se propone el origen. Si aparece
   «la ficha del cliente no se movió», la venta sí quedó guardada; pulse «Reintentar».
2. Escriba el nombre del cliente, elija paquete, precio cobrado, pago, fecha y origen, y pulse
   «Registrar venta». La lista y el resumen del mes se actualizan. El precio vigente ya viene
   puesto; si el cliente escribió otro día, cambie «Día en que escribió el cliente» y se propone el
   de ese día. Un precio menor al regular se guarda como descuento.
3. Para un pago posterior use «Registrar pago»; para corregir origen, fecha, tipo o precio use
   «Editar»; para una cancelación use «Cancelar o reembolsar».
4. Para capturar ventas anteriores marque «Venta pasada (captura retroactiva)». Precio y origen
   pueden quedar como desconocidos.
5. Para un pedido de prueba use «Marcar como prueba (QA)». Deja de contar y no se envía a Meta.
6. Para filtrar por etapa o saldo, o ver el cliente con sus pagos, abra «Pedidos». Un pedido
   cotizado que el cliente aceptó sin pagar se confirma con «Confirmar sin anticipo».

#### Carga en lote de ventas pasadas

`pnpm sales:past` arma la hoja de las invitaciones sin venta y la carga de una vez en Local o
Preview. Producción no es un destino del comando: sus ventas se cargan desde el panel publicado
(sección «Cargar ventas pasadas desde una hoja» de Ventas): se sube la hoja, se ve la vista previa
en seco fila por fila y, al confirmar, se registran en tandas de 8 filas por petición
(`POST /api/dashboard/commercial/quick-sales/past-sales`). Repetir la carga es seguro. Las ventas
pasadas nunca se envían a Meta.

```bash
pnpm sales:past -- --template .agent/tmp/reports/ventas-pasadas.csv
pnpm sales:past -- --file .agent/tmp/reports/ventas-pasadas.csv
pnpm sales:past -- --file .agent/tmp/reports/ventas-pasadas.csv --apply
```

La primera crea la hoja (nunca sobrescribe una existente), la segunda es un ensayo que no escribe y
la tercera registra. La hoja tiene datos de clientes: no la agregue a Git.

| Columna       | Cómo se llena                                                                            |
| ------------- | ---------------------------------------------------------------------------------------- |
| `fecha_venta` | `AAAA-MM-DD` o `DD/MM/AAAA`. Sin ella la fila se deja para después.                      |
| `paquete`     | `esencial`, `signature`, `atelier` o `custom` (o su nombre). Vacío cuenta como `custom`. |
| `precio`      | Precio cobrado en pesos. Vacío cuenta como desconocido.                                  |
| `anticipo`    | Total ya cobrado. Vacío cuenta como cero.                                                |
| `origen`      | Un valor de `SALE_SOURCES` o su etiqueta. Vacío cuenta como `unknown`.                   |

`slug` y `tipo_evento` identifican la invitación; `fecha_evento` y `notas` son solo de referencia.
Si hay una fila con error no se registra ninguna. Una invitación que ya tiene venta, o cuya venta
cargada se canceló, se omite. Si una corrida dejó una venta sin su pago, la siguiente lo registra.

### Single sales screen (`/dashboard/ventas/nueva`)

Super-admin page that shows each client once, from first contact to payment, with one next action.
The menu entry «Ventas» opens it. Ventas, Pedidos, Fichas and Comercial keep working as before and
are listed under «Vistas anteriores» inside it.

- **Read:** `GET /api/dashboard/commercial/clients` takes `filtro`, `q` and `offset`, or `cliente`
  (customer or lead id, order id, folio or order number) for one client.
  `client-directory.service.ts` reads every lead, customer, order and data request, leaves out the
  records classified as test (QA) and hands them to the pure `client-directory.ts`. Filters, counts
  and balances cover all the clients before the page of 20 is cut.
- **One person, one entry:** explicit links decide first (`leads.customer_id`,
  `customers.created_from_lead_id`, `sales_orders.lead_id`), then an exact phone or email of the
  customer or of its linked leads. A lead whose phone and email belong to different people joins
  neither, whatever the order of the rows, and names are never compared. An order without a lead is
  shown on its own.
- **Steps:** `client-journey.ts` derives Contactó, Pidió, Datos, Diseño and Pagada from the order,
  its data request and its invitation. Diseño ends when the invitation is published; the editor's
  `approved` status does not count. The payment has its own label.
- **Delivery:** it is the last step. A paid order still asks for the data and then for the design;
  once its invitation is published and not marked as paid in `invitation_access_controls` (a missing
  row counts as unpaid), it asks for «Marcar como pagada y entregar», which opens the invitation.
  Nothing marks it automatically.

| Filter            | Who is in it                                                                           |
| ----------------- | -------------------------------------------------------------------------------------- |
| `por-atender`     | Orders with a next action, and prospects who wrote or changed stage in the last 7 days |
| `prospectos`      | People with an open lead or a quote                                                    |
| `por-cobrar`      | Clients with a balance due                                                             |
| `todas`           | Everyone who can be identified                                                         |
| `sin-identificar` | Folios with neither name nor phone; never counted as pending                           |

Everything is saved through the endpoints the older screens already use:

- **«Le interesa» and «No compró»** (with its reason), through the same `PATCH` as Fichas.
- **«Nuevo pedido»**, through `POST /api/dashboard/commercial/quick-sales`. One box takes the folio
  or the phone and fills in what is known of that person, never over what was already written. The
  price in force stays in sight and «¿Ya pagó?» starts with no answer. A summary shows the price and
  what will change before anything is saved. The day the client wrote, the source, the invitation,
  the event date, quotes, referral codes and past sales (also cancelled ones) are under «Más
  opciones». A quote, an order with a referral reward and a cancelled past sale are saved without a
  payment. An unknown referral code, or the buyer's own, answers `400 referral_code_not_found` and
  saves nothing. A quote has no sale day (it counts on the day it is confirmed) and never spends the
  client's credit. The 10 % of a recommendation is only taken when its code is written.
- **«Registrar pago»**, through `POST /api/dashboard/commercial/quick-sales/{orderId}`, starting
  from the balance. An amount above the balance is refused before it is sent, and the server checks
  again.
- **«Más acciones» of an order:** confirm a quote, ask for the invitation data and open its draft,
  edit, correct the price or give it as a courtesy (with a reason), cancel and mark as test.
  Cancelling asks for the refund and then for a yes that names the client, the price, the refund and
  the referral credit it takes back.
- **«Ficha CM-…»:** stage, reason, package value, dates of each stage, origin and click identifiers.
  «Permiso para anuncios» withdraws the marketing consent of someone who asks in writing.
  «Recomendaciones y saldo a favor» has the client's code and credit.

Under the list, each tool loads when it is opened: month summary, upcoming events and stages,
unanswered quotes, chat leads and ad codes, demo follow-up, past-sales file and the customer file
for Meta. Forms the clients sent and nobody has reviewed are shown above the tools.

Each form keeps one idempotency key across retries, so an attempt whose answer was lost can be sent
again without recording it twice. A refused folio, phone, email, invitation or referral code is
explained next to its field.

**Two tabs.** Confirm, pay, edit (also only the name), correct price and cancel send
`expectedUpdatedAt`, the `updated_at` of the order on screen. If the order changed since, the API
answers `409 sale_changed`, saves nothing, and the panel shows the order as it is now. The value is
optional: the older screens do not send it. The panel also reads the order again when the answer of
a change is lost.

**Unanswered quotes.** `quote-reminders.service.ts` starts from real orders in `quoted`, not from a
lead status: a customer whose quote has no sale confirmed after it, whose lead is not `lost` and
whose event day has not passed. Each customer appears once, and test (QA) orders are left out. A
quote without a folio is not listed, because the permission to contact the person is stored in the
lead.

The address keeps the filter, the client and the open form: `pedido=nuevo`, or `pago`, `confirmar`,
`datos`, `editar`, `precio`, `cancelar` or `prueba` with the order id. It never keeps the search,
which can be personal data. When the session ends, the login page and the second verification step
come back to that address. What was typed in «Nuevo pedido» waits in the tab's `sessionStorage`
(`src/lib/client/order-draft.ts`) without «¿Ya pagó?» or the amount paid. It is offered only to the
person who wrote it, and is deleted when the order is saved, cancelled or the person logs out.

### Order Status Semantics

| Status         | Meaning                                      | CAPI Purchase Triggered                              |
| -------------- | -------------------------------------------- | ---------------------------------------------------- |
| `draft`        | Preliminary order, not yet quoted            | No                                                   |
| `quoted`       | Quote sent to customer                       | No                                                   |
| `confirmed`    | Customer confirmed verbally or by WhatsApp   | No                                                   |
| `deposit_paid` | First real deposit/anticipo payment received | **Yes** — exactly one `Purchase` on first transition |
| `paid`         | Order fully paid                             | No (second Purchase is not created)                  |
| `cancelled`    | Order cancelled by admin                     | No (deposit_paid is rejected)                        |
| `lost`         | Deal lost to competitor or abandoned         | No (deposit_paid is rejected)                        |

**Invalid transitions**: `cancelled`, `lost`, and `draft` orders cannot be moved to `deposit_paid`.
If attempted, the service returns a controlled Spanish error message.

### Payment Semantics and CAPI Purchase Value

After migration `20261026160000_meta_purchase_total_value.sql` is applied, each new `Purchase`
outbox row stores the order's **full `total_amount`** at the first `deposit_paid` transition. For
example, an order totaling MXN 1,800 with an MXN 899 deposit creates one Purchase worth MXN 1,800.
The RPC reads that total from the locked order; callers still submit only the actual payment.

The operator's payment remains `sales_orders.amount_paid` (MXN 899 in this example), preserving the
outstanding balance and internal payment tracking. The suggested `depositAmount` does not determine
the Purchase value. Marking the order fully paid does not create a second Purchase.

The outbox value is a snapshot, and CAPI delivers that stored value. Existing events, including
pending/failed deliveries and idempotent deposit retries, retain their original value; the migration
does not backfill, resend, or revalue historical events. Before application, the RPC still values
new Purchases at the actual deposit amount. Schema application is a separate owner-authorized step
after cross review; merging this migration does not prove it has been applied.

### CAPI Purchase Trigger Rules

1. **Only on `deposit_paid`**: The first real payment transition creates a `Purchase` outbox row.
2. **Idempotent**: Repeated `deposit_paid` calls for the same order return the existing outbox row
   without duplicating it.
3. **`paid` does not trigger Purchase**: Moving an order to fully paid status does not create a
   second `Purchase` event. The CAPI event is emitted only once on the first deposit payment.
4. **Event ID format**: `purchase:{orderId}:deposit_paid` — stable, deterministic, and used as the
   unique constraint key for idempotency.
5. **Currency**: Always `MXN`.
6. **Event Name**: Always `Purchase` for deposit rows (browser rows are `Contact` or `Lead`).
7. **Disabled mode**: When `META_CAPI_DELIVERY_MODE=disabled`, no Meta network request is made. The
   outbox status is set to `skipped` with a descriptive reason.

### Outbox Status Semantics

Each row in `meta_conversion_events` follows a strict lifecycle:

- **`pending` (Pendiente)**: The event is enqueued and waiting for background delivery or queue
  processing.
- **`sending` (Enviando...)**: Delivery is currently in progress.
- **`sent` (Enviado (CAPI))**: Delivery was successfully received by Meta Graph API.
- **`failed` (Error de Envío)**: Graph API rejected the event or a network error occurred. Employs
  exponential backoff before auto-retrying.
- **`skipped` (Ignorado (CAPI Desactivado))**: The event was skipped because
  `META_CAPI_DELIVERY_MODE` is set to `disabled`. The reason is preserved in `last_error_message`.
- **`ambiguous` (Entrega por confirmar)**: Meta may have accepted the event but local success
  persistence did not complete. This state is never retried automatically.

#### Manual Re-queuing / Retries

Recovery is a conditional server-side transition, not a resend shortcut. It requires a reason,
preserves `attempt_count`, records the actor and source state, and rejects terminal `sent`,
`pending`, active `sending`, and `skipped/CONSENT_REQUIRED` events. Recovery only returns the row to
`pending`; it does not synchronously deliver it.

#### Batch Processing

The **"Procesar Cola CAPI"** button queries due `pending` or `failed` events (up to 20 per batch).
`claim_meta_conversion_event` locks and rechecks the row, increments the attempt counter, assigns a
bounded lease, and inserts the immutable attempt record in one transaction. An empty result means
the event was ineligible or another worker owned it, so no Meta request is made. Retries always use
the existing stable `event_id`.

When `META_CAPI_DELIVERY_MODE=disabled`, all claimed events are marked as `skipped` without making
Meta network requests.

---

### Meta Events Manager Test-Mode Validation

To validate that your local/staging setup is correctly delivering conversion events without
contaminating production acquisition data:

1. **Obtain Test Event Code**: Log in to Meta Events Manager $\rightarrow$ Select your Pixel
   $\rightarrow$ Navigate to **Test Events** tab $\rightarrow$ Note the code displayed (e.g.
   `TEST12345`).
2. **Configure Environment Variables**:
   ```env
   META_CAPI_DELIVERY_MODE=test
   META_CAPI_ACCESS_TOKEN=<your_graph_api_token>
   META_PIXEL_ID=<your_pixel_id>
   META_TEST_EVENT_CODE=<test_event_code_from_step_1>
   ```
3. **Trigger Event**: In the Sales Workspace, register a sales order and mark its deposit paid.
4. **Verify in Events Manager**: Look at the **Test Events** dashboard in Meta Events Manager. You
   should see a `Purchase` event show up immediately with:
   - Event Source: `Server`
   - Event ID matching: `purchase:{orderId}:deposit_paid`
   - Custom Data: Value (anticipo amount) and Currency (`MXN`)
   - Hashed parameters corresponding to customer identity.

---

### Production Deployment Gate Checklist

Before enabling live production delivery, verify:

- [ ] `META_CAPI_DELIVERY_MODE` is explicitly set to `production` in the Production Worker.
- [ ] `META_CAPI_ACCESS_TOKEN` is configured securely as a serverless secret.
- [ ] `META_PIXEL_ID` matches your production pixel.
- [ ] `META_TEST_EVENT_CODE` is deleted/unset.
- [ ] Test mode has been validated without errors in Events Manager.

---

### Privacy & Data Restrictions (Never Send to Meta)

To maintain absolute guest privacy, the server-side payload client strictly isolates acquisition
data. The following data **must never** be passed to Meta under any circumstances:

- RSVP details, dietary preferences, or attendance responses.
- Personalized guest URLs, short tokens, or claim codes.
- Invitation guest names, email, phone numbers, or free-text messages.
- Dashboard admin auth sessions.

Only the first-party commercial customer's normalized, SHA-256 hashed identity is ever sent for
deduplication.

## Production-readiness state model

`META_CAPI_DELIVERY_MODE` must remain `test` until the owner completes the production-readiness
checklist below. Commercial success and Meta delivery are separate outcomes: registering an anticipo
commits the order and its stable Purchase outbox row atomically; delivery may remain pending or need
technical attention without undoing the commercial payment.

### Atomic deposit invariant

The server calls `register_commercial_deposit_purchase` with the order, actual amount, actor,
timestamp, and deposit idempotency key. The function locks the order and permits only
`quoted|confirmed -> deposit_paid`. A retry with the same key and amount returns the authoritative
order and conversion; a different amount or key conflicts. The transaction always creates or returns
exactly one `purchase:{orderId}:deposit_paid` row and never overwrites an existing conversion's
delivery state or history.

Order creation also carries a unique idempotency key. Repeating the same request returns the same
order; reusing the key for different commercial data is a conflict.

### Queue transitions and recovery

| Source                      | Normal action              | Destination                                 | Manual recovery                      |
| --------------------------- | -------------------------- | ------------------------------------------- | ------------------------------------ |
| `pending`                   | Claim when eligible        | `sending`                                   | Not allowed                          |
| due `failed`                | Claim when eligible        | `sending`                                   | Allowed with reason                  |
| active `sending`            | Complete provider attempt  | `sent`, `failed`, `skipped`, or `ambiguous` | Not allowed                          |
| stale `sending`             | Operator-reviewed recovery | `pending`                                   | Allowed after lease expiry           |
| `sent`                      | None                       | Terminal                                    | Never allowed                        |
| `skipped/CONSENT_REQUIRED`  | None                       | Terminal until consent policy review        | Not allowed                          |
| other allowlisted `skipped` | Operator-reviewed recovery | `pending`                                   | Allowed with reason                  |
| `ambiguous`                 | Owner-approved recovery    | `pending`                                   | Allowed with reason; never automatic |

Every claim increments `attempt_count` in the database and inserts an immutable attempt record.
Every completion is fenced by the event ID, `sending` state, and active `claim_id`; a zero-row
completion is a lost claim and never changes the event again. A successful completion clears the
claim ID and lease timestamps. Recovery never resets the counter and records actor, reason, source
state, destination state, and time. A Meta success followed by failure to persist `sent` is
`ambiguous`, not a normal network failure. Operators must inspect Meta Test Events and the stable
`event_id` before approving another attempt.

Successful responses may retain `events_received`, `fbtrace_id`, and a bounded provider message.
Tokens, raw identity, hashes, full payloads, URLs with tokens, and unrestricted provider responses
must not be logged or stored. Persisted provider errors are sanitized, redacted, and capped at 300
characters with a safe fallback message.

#### Legacy sending rows without lease metadata

Rows created before leases may be `sending` with `claim_expires_at IS NULL`. They are never selected
for automatic processing. An owner may manually recover one only with a reason and authenticated
actor; recovery records `sending_legacy_no_lease → pending`, preserves `attempt_count` and
`event_id`, and does not dispatch in the same operation. Active leased `sending` rows remain
protected.

#### Historical paid orders without Purchase

Technical diagnostics list `deposit_paid` or `paid` orders that lack the stable
`purchase:{order_id}:deposit_paid` outbox row. This is read-only evidence, never an automatic repair
or resend. The owner must decide, record by record, whether to preserve the historical gap, correct
the commercial record through a separately approved process, or document why no conversion should
exist. This remediation never chooses or executes that decision.

### Test/QA record classification

`commercial_record_classifications` records reversible `test_qa` classifications for leads,
customers, orders, and conversion events. Active classifications are excluded from commercial
lead/revenue metrics, including linked records through a classified lead, customer, or order.
Original records and CAPI delivery history remain unchanged and visible in technical diagnostics.

Owner procedure after deployment:

1. Export a read-only inventory of suspected test records and their linked IDs.
2. Review each record; never infer test status only from name, date, or amount.
3. Use the authenticated commercial classifications API to classify one reviewed record at a time,
   including a reason. Do not run direct production SQL.
4. Verify commercial totals exclude the record while the queue in Comercial > Técnico still keeps
   its technical evidence.
5. If classification was wrong, revoke that classification with a reason; do not delete the row.

### Production activation checklist

- [ ] Migration history and deployed constraints/RPC grants match the reviewed migration.
- [ ] Atomic same-amount and conflicting-amount deposit tests pass.
- [ ] `sent`, `pending`, and active `sending` recovery attempts are rejected server-side.
- [ ] Stale claims and ambiguous delivery have been exercised in Meta test mode.
- [ ] Attempt counts remain monotonic and recovery history identifies the actor and reason.
- [ ] Classified QA records are excluded from commercial metrics but retained in diagnostics.
- [ ] CRM confirms `Anticipo registrado` independently from the CAPI state.
- [ ] Preview and Production variable scopes have been reviewed without exposing secret values.
- [ ] The owner has approved a separate go/no-go review. Changing delivery mode is not part of the
      remediation deployment.

Rollback: keep CAPI in `test`, stop queue recovery actions, preserve all
outbox/attempt/classification evidence, revert application behavior, and use a new corrective
migration for schema changes. Never regenerate stable event IDs or rewrite an applied migration.

---

## Celestial Blue conversion pilot

The pilot is selected for current exposure, not measured preference. Most demo traffic is driven by
operator-shared WhatsApp links. A design change or before/after difference cannot establish sales
causality.

- Public demo composition opts in only for `demo-xv-celestial-blue`. Two static WhatsApp links
  follow gallery and thank-you; the latter also links to the existing XV showroom.
- `data-preserve-message=true` protects the exact style message from promotional and folio rewrites.
  No new commercial CTA is added to real invitations. Links do not depend on JavaScript or
  analytics.
- `demo_viewed` still means demo page load, not envelope opening. A page that loads without consent
  sends it, with `page_viewed`, when the visitor accepts, once per load. One initialization per
  document prevents hydration/reopening duplicates. A genuine second activation has a new technical
  UUID.
- **Envelope opening.** The first tap that opens a demo's envelope or cover sends `envelope_opened`
  once per document, with `demo_slug`, to GA4 (`envelope_open`) and to `tracking_events`, so one
  `session_id` joins the demo view, the opening and the WhatsApp click. It never reaches Meta. An
  opening before the visitor accepts cookies is not stored: that visit counts as a view without an
  opening, so the stored share is a floor, not the real opening rate. The demo report divides the
  sessions that opened by the sessions that viewed the demo since the first stored opening; before
  that instant it reads «Sin medición», never zero.
- First-party browser events require analytics or marketing consent. GA4 and Meta retain their
  individual consent gates. On acceptance only the open page counts, from that moment: its view, and
  the sections and packages on screen. Earlier taps, scrolling and openings are not reconstructed; a
  depth is reported by the next scroll after accepting.
- **Cut-off 2026-12-22 (v0.95.0):** before that release, a first visit was not counted until a
  reload or a second page, so views were too low and some openings had no view. Do not compare
  views, sessions or opening rates from before it with later ones.
- The first-party event UUID is the tracking row ID. Repeated ingestion returns the existing row
  only for the same session and event name. Purchase idempotency is not modified.

### Measurement rollout

Mapping authored on 2026-09-25 and revised on 2026-10-24; **production effective date and deployment
SHA: pending validation**. The WhatsApp browser click went from standard `Contact` to custom
`WhatsAppClick` on 2026-09-25 and returns to standard `Contact` on 2026-10-24, with `WhatsAppClick`
kept as a custom copy. Historical records retain their original meaning. Neither event proves a
received conversation. Before release, validate current official Meta documentation, dataset
configuration, Test Events, GA4 mapping and QA exclusions under separately authorized provider
access. Server-side `Contact` and `Lead` delivery through the outbox was added on 2026-10-25.

### Dashboard views and administrative persistence

`/dashboard/commercial` has one address per view (`?vista=`), and each view reads only its own data
(`src/lib/commercial/commercial-views.ts`). An address without `vista` opens «Ventas»; one with
`days` and no `folio`, saved from the earlier demo report, opens «Demos».

| View      | `vista`   | Answers                                                       | Reads                                                                                  |
| --------- | --------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| «Ventas»  | `ventas`  | Who to answer next                                            | The ten newest real leads (`sales-queue.server.ts`); one more read with `folio`        |
| «Números» | `numeros` | What needs attention today, how it goes, which ad works       | Eight weeks (`weekly-funnel.server.ts`), see [Numbers](#comercial--números)            |
| «Demos»   | `demos`   | Which demo is seen, opened and leads to WhatsApp              | The last 30 complete days (`demo-conversion-report.server.ts`)                         |
| «Técnico» | `tecnico` | Whether Meta receives the events and how well it matches them | Undelivered events and Purchases (`meta-delivery.server.ts`), the stored weekly review |

A read that fails is shown as unknown («Sin dato» or «No se pudo leer»), never as a zero or a
partial total, and never takes the rest of the page down. Paged reads continue to an empty page. No
view reads a whole table without a date or a state filter, except the short append-only follow-up
ledger. Record by record history stays in Fichas, Pedidos and Ventas.

**Demos.** The list is the canonical demo collection, including demos the showroom does not list. A
view, an opening or a tap counts only for visits that accepted cookies.

- «Vistas» are `demo_viewed` events; «WhatsApp» are sessions that tapped it on the demo or on its
  card. With no demo measured at all both read «Sin dato». A zero means no record was found, not
  that nobody wrote.
- «Abrieron» compares sessions that opened the envelope with the sessions that saw the demo since
  the first opening was stored, so older visits never read as unopened.
- The follow-up counts of the period are not a cohort conversion rate.

**Técnico.** The state looks at failures of the last seven days; older ones are counted apart, and
rows in the queue count at any age. QA records and past sales are left out. «Pagos por revisar»
lists paid orders without their event and orders with more collected than their price.

Migration `20260925182713_commercial_demo_followups.sql` is merged to `main`; read its apply state
per environment from `pnpm dbs`, not from this document. It adds an append-only milestone ledger
linked to existing leads and authenticated actors. It does not create a new CRM, alter order/payment
state, or emit provider events. Service-role SELECT/INSERT only; anonymous and authenticated direct
access is denied by privileges and RLS. The existing admin authentication, CSRF, runtime mutation
guard and rate limiting protect the POST endpoint.

A lead code selects an existing opportunity; only sharing/contact milestones can create a missing
opportunity, with no personal fields or marketing consent. Operators reuse the same code for the
same opportunity and link existing conversations manually. Each lead/demo/action is recorded once.
Retries preserve the request ID and return the original milestone without changing its timestamp.
This minimal ledger does not provide corrections or reopening; those require a separately reviewed
administrative workflow. Loss reasons use a closed list and default to “No informado”.

Payments use existing orders and the first confirmed-deposit timestamp. A payment is assigned only
when exactly one style was recorded as shared before that payment; ambiguous/unlinked payments
remain unattributed. Multiple styles and later shares cannot arbitrarily change historical credit.
Existing order and Purchase transitions remain owned by the Sales Workspace.

### Remaining acceptance gates

- Guarded migration review/apply and disposable-database privilege/idempotency verification.
- Authenticated dashboard end-to-end checks with complete, empty and unavailable data.
- Human mobile/desktop approval, complete visual regression and assistive-technology verification.
- Media quality/rights confirmation; no new assets or licenses have been acquired.
- Exact Preview artifact approval, separately authorized Production publication, and measurement
  cutover timestamp. Local source and tests do not prove deployed behavior.

## Comercial > Números

What the business gets, what it spends and what each result costs.
`src/lib/commercial/weekly-funnel.ts` calculates, `weekly-funnel.server.ts` reads, `numbers-view.ts`
writes the texts and `numbers-attention.ts` decides what needs someone today.

| «Requiere atención hoy»     | Shown when                                                                                            |
| --------------------------- | ----------------------------------------------------------------------------------------------------- |
| Pedidos con saldo           | A confirmed or partly paid order has a balance; past sales are left out                               |
| Leads sin etapa             | A lead of the eight weeks is still «Nuevo» after seven days                                           |
| Pedidos sin origen          | An order of the last four weeks has no source, so the cost per Meta order reads higher than it is     |
| Envíos a Meta sin confirmar | An event failed or stayed unconfirmed in the last seven days                                          |
| Sin gasto en anuncios       | The last day with spend is 3 to 28 days back: a pause or a failed collection, and the text asks which |

A check that could not run is named, so an empty list always means that nothing is pending.

It covers the last eight **completed** Monday–Sunday weeks (America/Mazatlan) and compares the last
four with the four before them. The week in progress is left out.

| Figure                             | Source                                                 | Rule                                                                                            |
| ---------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Spend                              | `meta_ads_insights_daily`, `campaign` level, `unified` | Sum of `raw.spend`; the internal snapshots of the same table use other windows and are not read |
| Conversations                      | Same rows, `raw.conversations_started`                 | Sum of `onsite_conversion.messaging_conversation_started_7d`                                    |
| Cost per conversation              | Both                                                   | Spend / conversations, only when every day with spend was collected with conversations          |
| Qualified leads                    | `leads.qualified_at` and the dates of the order stages | First of those dates; not sent back to «Nuevo»                                                  |
| Lost leads                         | `leads.lost_at`, `lost_reason`                         | Still in stage `lost`                                                                           |
| Orders, revenue, collected         | `listQuickSales` → `buildSalesSummary`                 | Same sale date and totals as the sales registry; cancelled orders out                           |
| Cost per Meta order                | Spend and orders                                       | Spend / orders from `meta_whatsapp`, `meta_messenger` and `meta_instagram`                      |
| Orders of unknown source           | `sales_orders.sale_source`                             | Empty or `unknown`, out of all orders of the range                                              |
| Leads without a stage after 7 days | `leads.stage`                                          | Still «Nuevo», out of the leads of the eight weeks that arrived at least seven days ago         |

- **By campaign** the last four weeks add up the same rows per campaign: spend, conversations, cost
  of each one and days with spend. Orders cannot be split by campaign yet.
- **Unknown is never zero.** A source that fails, a week with nothing stored from Meta or a zero
  denominator shows «Sin dato»; the other figures still show. Meta omits an action it has nothing to
  report for, so the collector stores `conversations_started: null` in that case.
- **Partial days** travel with every ads figure: «N de 7 días» in the weekly table and «N de 28
  días» in the cards, costs included. Meta sends no row for a day without delivery, so a paused
  campaign looks the same as a missed collection, and a cost over missed days reads lower than the
  real one.
- **The change in percent** of an ads figure or cost needs all 28 days stored in both ranges.
- **Stage dates** keep the last time a lead entered each stage. A lead moved from «Nuevo» straight
  to «Pedido confirmado», «Cancelado» or «Pagado y entregado» counts as qualified on the first of
  those dates; one moved straight to «Perdido» does not. A sale registered with its folio moves the
  card on its own, so its lead counts as qualified once, on the earliest of those dates. A sale with
  no card counts as an order and adds no qualified lead.
- **Collected** is what those orders have paid so far, not the cash received in that week.
- QA records are left out of leads and orders, and past-sale leads out of leads.
- Meta days follow the time zone of the ad account and are frozen at the next-day collection: a
  conversation that Meta attributes later is not added.
- **Cut-off 2026-12-22 (v0.95.0):** conversations exist only for days collected from the release
  that carries that change; earlier days are «Sin dato».

## Automated weekly Meta review

The daily analytics cron (`43 10 * * *`) creates one persisted report for the last completed
Monday–Sunday commercial week (America/Mazatlan). It runs after the existing Insights collector, on
Production only, and catches up on the next daily run if Monday was missed. No additional cron
trigger or migration is needed. Comercial > Técnico (super admins only) shows the stored report;
viewing it never calls Meta or sends a notice.

Reports reuse the aggregate snapshot convention of the monthly lead-value calculation:
`meta_ads_insights_daily`, account `meta_commercial`, level `campaign`, object
`weekly_review_1348260657445453`, attribution window `weekly_review_v1`, date = week end. Normal
Insights reads select `unified`, so report rows do not affect ad totals. Each row holds validated
aggregates only, with no commercial identity fields, provider envelopes or credentials. Report
retention follows the existing Insights table (no automatic purge is introduced).

The report holds how many days of the week have collected ads, the state of the deliveries to Meta
and the dataset quality. A source that could not be read is stored as `null` and marks the report
for attention. The business figures of the week are not copied into it: Comercial > Números reads
them live. Reports stored before 2026-12-22 carry extra totals that are ignored. Dataset quality and
delivery state are observations taken when the report is made. Dataset quality reads Graph v26
`dataset_quality` for pixel `1348260657445453`: per-event EMQ, event coverage and the
browser/server/overall `event_id` deduplication feedback. Missing metrics and source errors stay
unknown. The report is a weekly snapshot; it is not recomputed when retrying a notice.

Attention means a missing source/metric, incomplete daily coverage, a delivery state other than
correct, EMQ below 6/10, event coverage below 75%, or deduplication coverage below 75%. These are
local review thresholds, not a promise of ad performance or proof that Meta matched a user.

### Owner setup and activation

`META_DATASET_QUALITY_ACCESS_TOKEN` is a separate, server-only system-user dataset read token; do
not replace `META_GRAPH_ACCESS_TOKEN` (Insights) or `META_CAPI_ACCESS_TOKEN` (delivery). The owner
must verify actual dataset access and permissions in Meta. A token's existence or `ads_read` scope
alone does not establish successful access to the Dataset Quality API.

`META_WEEKLY_REVIEW_WEBHOOK_URL` is an optional server-only HTTPS target selected by the owner. The
receiver must accept JSON and honor `Idempotency-Key`; the URL can contain a provider-issued
credential and must be treated as a secret. The payload contains only `event`, `week`, a Spanish
notice, `needsAttention` and the relative dashboard `path`, never the report or commercial data. A
2xx response means the receiver accepted the notice, not that a human read it. Redirects are
refused. A failed/unconfigured notice retries on the next daily run using the stored report and the
same key. Delivery is at least once: concurrent triggers or a crash after acceptance but before the
status write can repeat it, so receiver-side idempotency is required.

After approval of the exact destination **Production Worker `celebra-me`**, the owner can run these
commands from the repository checkout and enter values only at Wrangler's interactive prompt:

```sh
pnpm exec wrangler secret put META_DATASET_QUALITY_ACCESS_TOKEN --env production --name celebra-me
pnpm exec wrangler secret put META_WEEKLY_REVIEW_WEBHOOK_URL --env production --name celebra-me
```

These commands affect the active Worker deployment; coordinate them with the authorized release.
They are preparation instructions, not authorization to execute them. Never paste the values into
chat, command arguments or tracked files. No secrets, permissions or deployments are changed by the
implementation PR. Activation and a real dataset/webhook smoke require separate approval.

## Future Work

- Lead Management MVP: `new → contacted → quoted → won/lost` lifecycle
- Purchase/revenue attribution: `lead_id → order_id → revenue`
- Optional GA4 Measurement Protocol for server-side `generate_lead`
- Optional transactional lead creation if concurrency becomes relevant
