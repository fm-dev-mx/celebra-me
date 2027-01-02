# Database Overview

**Last Updated:** 2026-12-05

**Owns:** current Supabase/Postgres schema overview, entity relationships, and major data flows.

**Does not own:** migration/ops procedures — those live in
[`docs/database-workflow.md`](../../database-workflow.md). Content promote/mirror vs RSVP isolation
lives in
[`docs/core/content-parity-rsvp-isolation.md`](../../core/content-parity-rsvp-isolation.md). See the
Ownership Matrix in [`.agent/ownership.yaml`](../../../.agent/ownership.yaml).

This document describes the current Celebra-me Supabase/Postgres schema, entity relationships, and
major data flows.

## ERD (Entity Relationship Diagram)

```mermaid
erDiagram
    invitations ||--o{ invitation_content_drafts : "invitation_project_id"
    invitations ||--o{ published_invitation_content : "invitation_project_id"
    invitations ||--o{ invitation_assets : "invitation_id"
    invitations ||--o| events : "invitation_project_id"
    invitations ||--|| invitation_access_controls : "invitation_id"
    invitations {
        uuid id PK
        text kind "demo | client"
        uuid source_invitation_id "demo lineage"
        text slug UK "nullable"
        text title
        text event_type "xv | boda | bautizo | cumple | baby-shower"
        text status "draft..published"
        text base_demo_id
        text theme_id
        jsonb snapshot
        text client_name
        text client_email
        text client_whatsapp
        boolean photos_received
        uuid created_by FK
        timestamptz archived_at
        timestamptz created_at
        timestamptz updated_at
    }

    invitation_access_controls {
        uuid invitation_id PK "FK invitations, cascade"
        text payment_status "unpaid | paid"
        text public_access "enabled | disabled"
        text internal_note "admin only, never rendered"
        integer version "optimistic lock"
        timestamptz updated_at
        uuid updated_by FK
    }

    events ||--o{ guest_invitations : event_id
    events ||--o{ event_memberships : event_id
    events {
        uuid id PK
        uuid owner_user_id FK
        text slug UK
        text event_type
        text title
        text status "draft | published | archived"
        uuid invitation_project_id FK "nullable"
        int branding_removal_guest_limit "0 = add-on off"
        date event_date "derived from published content"
        date rsvp_deadline "nullable"
        timestamptz published_at
        timestamptz deleted_at
        timestamptz created_at
        timestamptz updated_at
    }

    guest_invitations {
        uuid id PK
        uuid invite_id UK
        uuid event_id FK
        text short_id UK "nullable"
        text full_name
        text phone "nullable"
        text country_code "nullable"
        text email "nullable"
        text[] tags
        jsonb metadata
        int max_allowed_attendees
        text attendance_status "pending | confirmed | declined"
        int attendee_count
        text guest_comment
        text delivery_status "generated | shared"
        timestamptz first_viewed_at
        timestamptz last_viewed_at
        timestamptz responded_at
        text last_response_source "link | admin | generic_link"
        text entry_source "dashboard | generic_public"
        boolean is_viewed
        int view_percentage
        boolean hide_celebra_me_branding
        timestamptz first_shared_at
        timestamptz last_reminder_sent_at
        timestamptz last_memories_reminder_sent_at
        boolean is_test
        int open_count
        timestamptz first_opened_at
        timestamptz last_opened_at
        timestamptz last_previewed_at
        smallint max_progress_milestone "0 | 25 | 50 | 75 | 100"
        timestamptz rsvp_form_viewed_at
        timestamptz rsvp_form_started_at
        text legacy_guest_id
        text legacy_event_slug
        timestamptz deleted_at
        timestamptz created_at
        timestamptz updated_at
    }

    guest_invitations ||--o{ guest_engagement_events : guest_invitation_id
    guest_engagement_events {
        bigint id PK
        uuid client_event_id UK
        uuid guest_invitation_id FK "null once anonymized"
        uuid event_id FK
        text event_name
        timestamptz occurred_at
        timestamptz received_at
        uuid page_view_id "nullable"
        text traffic_class "guest | host | test | bot | non_production"
        text device_class
        jsonb properties
        timestamptz anonymized_at
    }

    guest_invitation_audit {
        uuid id PK
        uuid guest_invitation_id FK
        text actor_type "guest | host | system"
        text event_type "created | viewed | status_changed | message_updated | shared_whatsapp"
        jsonb payload
        timestamptz created_at
    }

    event_memberships {
        uuid id PK
        uuid event_id FK
        uuid user_id FK
        text membership_role "owner | manager"
        timestamptz deleted_at
        timestamptz created_at
        timestamptz updated_at
    }

    app_user_roles {
        uuid user_id PK, FK
        text role "super_admin | host_client"
        timestamptz created_at
        timestamptz updated_at
    }

    invitation_content_drafts {
        uuid id PK
        uuid invitation_project_id FK
        jsonb content
        text status "draft | reviewed | approved"
        timestamptz deleted_at
        timestamptz created_at
        timestamptz updated_at
    }

    published_invitation_content {
        uuid id PK
        uuid invitation_project_id FK
        text slug
        text event_type
        jsonb content
        int version
        timestamptz published_at
        timestamptz deleted_at
        timestamptz created_at
        timestamptz updated_at
    }

    invitation_assets {
        uuid id PK
        uuid invitation_id FK
        text display_name
        text default_alt_text
        text bucket
        text storage_path
        text mime_type
        int width
        int height
        int file_size
        timestamptz deleted_at
        timestamptz created_at
        timestamptz updated_at
    }

    audit_logs {
        uuid id PK
        uuid actor_id FK "nullable"
        text action
        text target_table
        uuid target_id
        jsonb old_data
        jsonb new_data
        timestamptz created_at
    }
```

## Major Data Flows

### Invitation Creation

Managed client invitations are created only through the definition registry +
`pnpm invitation:release` (Local/Preview). Owner Production apply is
`pnpm prod:apply -- --slug <slug> --apply`. The Dashboard has no create or duplicate endpoint, and
it lists and edits only `kind = 'client'` rows. Demos are versioned content
(`src/invitations/demos/*/content.json`) rendered from Git; they are not mirrored into the database,
and no service copies a demo into a client record.

### Internal Admin Editing

Admin opens `/dashboard/invitaciones/[id]/editar` → the invitation editor reads `invitations`,
`invitation_content_drafts` and `published_invitation_content` and saves section changes to the
draft. There is no client capture form; content comes from managed definitions and the editor.

### Publishing

Admin clicks "Publicar" → `publishDraft()` service:

1. Reads draft from `invitation_content_drafts`
2. Maps draft content via `mapDraftToPublished()`
3. If `kind=client`: creates/updates `events` row (RSVP sync)
4. Upserts `published_invitation_content` (one row per `(event_type, slug)`)
5. Updates `invitations.status = 'published'`
6. Updates `invitation_content_drafts.status = 'approved'`

### Public Route Resolution (Content Serving)

Visitor → `/{eventType}/{slug}` → `resolveInvitationContent()`:

1. Tries `published_invitation_content` lookup via `(event_type, slug)`, embedding the linked
   invitation's `invitation_access_controls` row in the same read
2. Applies the access state
   ([payment and access](../invitations/payment-access-and-preview.md#server-control-points))
3. Falls back to static Astro content collection for demo entries
4. Non-demo static entries are explicitly blocked (must come from DB)

### Asset Library

Admin uploads through `/api/dashboard/intake/[id]/assets/**` create `invitation_assets` metadata
rows for a specific invitation. In Local lanes, binaries are stored in Supabase Storage local
(`invitation-assets` bucket); in Preview and Production, binaries are hosted on R2 with SHA-256
deduplication. Postgres stores provider, display names, alt text, object paths, MIME type, size,
dimensions, secure URLs, and soft-delete state.

### RSVP Linkage

When a client invitation is published, the atomic publication RPC (`publish_invitation_atomic()`)
locks the `events` row linked by `invitation_project_id` or matching `slug`, then updates it or
creates one. The partial unique index `idx_events_unique_invitation_project` enforces at most one
event per project. A linked event in `archived` status (RSVP disabled from the invitation panel)
keeps that status and its `published_at` through publication and managed releases; any other status
becomes `published`. Reactivating RSVP is an explicit admin action
(`PATCH /api/dashboard/admin/events/:eventId` with `status: 'published'`).

### Event Memberships

`event_memberships` links a host account to an event (one row per `event_id` + `user_id`, soft
deleted). `membership_role` is `owner` (visible as "Anfitrión principal") or `manager`
("Colaborador"). Both manage guests; only `owner` opens the guest memories organizer. The
administrator creates every host and membership. In `/dashboard/usuarios` the administrator picks
the role when assigning an event (default `owner`) and can change it in place; assigning an event
the user already holds updates the role and is audited as `change_event_membership_role` with the
previous row. The membership API still defaults to `manager` when a caller omits the role.

### Guest Memories

Guest photo/video spaces live in `event_memory_settings` (one per event; window, retention, quotas,
entitlement), `event_memory_sessions`, `event_memory_items`, and `event_memory_audit_events`
(`supabase/migrations/*event_memor*`). The client-named `valentina_memory_*` catalog is retired by
`20261012200200_retire_valentina_memories.sql`. Behavior, Workers, and quotas are owned by
[`docs/core/architecture.md`](../../core/architecture.md) (Event memories).

### Commercial Access State

`invitation_access_controls` (`20261013100000_invitation_access_controls.sql`) holds one row per
invitation with `payment_status` (`unpaid` | `paid`) and `public_access` (`enabled` | `disabled`).
An `AFTER INSERT` trigger on `invitations` creates each row unpaid and enabled. The only write path
is the service-role RPC `set_invitation_access_control()` (optimistic `version`, `audit_logs` row in
the same transaction, client invitations that are not archived only). Archiving keeps the row.
Behavior: [`payment-access-and-preview.md`](../invitations/payment-access-and-preview.md).

### Scheduled Analytics, Platform Usage & Operational Ledgers

- **Engagement snapshots & Meta Insights** (`invitation_engagement_snapshots`,
  `invitation_engagement_historical_estimates`, `meta_ads_insights_daily`): maintained by the
  unified daily cron `43 10 * * *` (`engagement_maintenance` in `src/lib/server/scheduled-jobs.ts`;
  Meta Insights runs on Production only). `meta_organic_insights_daily` keeps its stored rows and
  has no writer or reader.
- **Platform usage snapshots** (`platform_usage_snapshots`): written every 15 minutes by the unified
  Production-only cron `*/15 * * * *` (`platform_usage` in `src/lib/server/scheduled-jobs.ts`, which
  also sweeps the Meta CAPI conversion outbox and purges expired conversion rows).
- **Auth, door check-in & commercial ledgers**: `trusted_devices` stores revocable AAL2 trusted
  devices (`src/lib/server/`); `guest_check_ins` records event-door reception check-ins (an entry is
  voided, never deleted: `voided_at` is set by `door_void_check_in`, which rebuilds the pass
  counters from the entries left under the guest row lock); commercial attribution and sales tables
  (`sales_order_payments`, `sales_order_corrections`, `lead_ad_codes`, `invitation_data_requests`,
  `visitor_consent_withdrawals`, `commercial_demo_followups`, `commercial_record_classifications`,
  `meta_conversion_recoveries`) are documented in
  [`commercial-attribution.md`](../tracking/commercial-attribution.md).

### WhatsApp Inbox

`20261229170000_whatsapp_inbox.sql` adds the storage of the WhatsApp Cloud API inbox, used only
through `src/lib/whatsapp/inbox.repository.ts`:

- `whatsapp_conversations`: one row per Meta `user_id`. `phone_e164` is optional and not unique
  (Meta omits it for people with a username, and the `user_id` changes with the number). The phone
  links the chat to `customers` and `leads` while those links are empty.
- `whatsapp_messages`: one row per `wamid`, so a webhook Meta delivers twice is stored once.
- `whatsapp_message_statuses`: one row per (`wamid`, `status`), without a foreign key because a
  status may arrive before its message.

Meta delivers to the public route `/api/webhooks/whatsapp`, which accepts only bodies signed with
`WHATSAPP_APP_SECRET` and answers 503 while its secrets are missing. A storage failure answers 5xx
so Meta sends the webhook again; storage slower than 3 seconds also answers 5xx while the attempt
under way finishes in the background. Logs carry counts and error codes, never texts, phones or
`wamid`s.

`src/lib/whatsapp/reply.service.ts` stores a reply before it calls Meta, with a `local:` placeholder
instead of a `wamid`. The row takes the real `wamid` when Meta accepts it, gets a `failed` status
when Meta refuses it, and keeps the placeholder without a status when the outcome is unknown: Meta
may have delivered it, so it is never sent again.

Photos and audios are copied to the private R2 bucket bound as `WHATSAPP_MEDIA`, under
`whatsapp-media/<conversation id>/`, after each webhook and again when someone opens one that is not
there yet (Meta keeps them 7 days). The daily cron deletes them after 12 months. Privacy deletions
must go through `deleteWhatsAppChats()`, never the RPC alone, because it also deletes those files.
Preview binds `celebra-me-whatsapp-media-staging` and Production `celebra-me-whatsapp-media`, both
without a public URL or custom domain. A bucket must exist before its binding reaches
`wrangler.jsonc`, or the deployment fails.

Privacy requests use `export_whatsapp_chats()` and `delete_whatsapp_chats()`, by `user_id` or by
phone. The daily `engagement_maintenance` cron calls `purge_whatsapp_chats()`, which deletes in
batches every chat without messages for 12 months. Neither writes customers, leads or orders.

Administrators read and answer the chats in `/dashboard/whatsapp`, through
`/api/dashboard/whatsapp/*` (`chats`, `thread`, `media`, `read`, `reply` and `client`). Reading
needs a strong admin session, and writing also needs the CSRF token. «Crear la ficha» (`client`) is
the only action that creates a lead, and only when the phone of the chat matches no customer or
lead.

### Archive / Restore

Admin clicks "Archivar" → `archive_invitation()` RPC:

- Sets `invitations.archived_at = now()`
- Soft-deletes `published_invitation_content`, `invitation_content_drafts` and `events`
- Records `audit_logs` entry

Admin clicks "Restaurar" → `restore_invitation()` RPC:

- Clears `archived_at`
- Restores all soft-deleted children
- Restores event status to 'published' if published content exists

## Index Strategy

| Table                          | Index                                                 | Purpose                                    |
| ------------------------------ | ----------------------------------------------------- | ------------------------------------------ |
| `invitations`                  | `idx_invitations_archived_at`                         | Active row filtering                       |
| `events`                       | `idx_events_deleted_at`                               | Active row filtering                       |
| `events`                       | `idx_events_unique_invitation_project`                | 1:1 enforcement                            |
| `events`                       | `idx_events_invitation_project_id`                    | FK lookup                                  |
| `guest_invitations`            | `guest_invitations_event_country_phone_active_unique` | Unique (event, country, phone) active only |
| `published_invitation_content` | `published_invitation_content_event_type_slug_key`    | UNIQUE constraint for route key            |
| `invitation_assets`            | `idx_invitation_assets_storage_path`                  | Immutable Storage object path uniqueness   |
| `invitation_assets`            | `idx_invitation_assets_invitation`                    | Active assets per invitation               |

## Key Constraints

- `published_invitation_content`: UNIQUE `(event_type, slug)` — route identity
- `guest_invitations`: Partial UNIQUE INDEX
  `(event_id, country_code, phone) WHERE deleted_at IS NULL`
- `events`: Partial UNIQUE INDEX `(invitation_project_id) WHERE invitation_project_id IS NOT NULL`
- `invitations.slug`: UNIQUE (nullable — only set for published invitations)
- `invitation_assets`: UNIQUE `(bucket, storage_path)` — Storage paths are never reused

## Security Model

- **RLS enabled** on all application tables
- **SECURITY DEFINER functions** hardened with `set search_path = 'public'`
  (`20260601000002_corrective_security.sql`)
- **Host-scoped RLS for dashboard RSVP**: dashboard guest and event reads and edits send the host's
  JWT and are authorized by RLS. Privileged guest writes (bulk import, public RSVP, soft delete) run
  through service-role-only RPCs after BFF authorization; direct service-role guest DML is revoked.
  See `docs/domains/rsvp/database.md`.
- **Server-side service_role**: other server-only repositories (invitations, intake, assets) use
  `useServiceRole: true` behind server-side auth checks.
- **Public read access**: Only `published_invitation_content` has a public RLS select policy.
- **Admin-only access**: `invitations` and `invitation_content_drafts` are locked to
  `is_admin_user()` (`intake_requests` and `intake_submissions` were retired in
  `20261012200000_retire_claim_codes_and_intake_capture.sql`).
- **Service-role only**: `audit_logs`, `deleted_*` views, archive/restore RPCs,
  `invitation_access_controls` (read), `set_invitation_access_control()` (the only write path),
  `platform_usage_snapshots`, `meta_ads_insights_daily`, `meta_organic_insights_daily`,
  `trusted_devices` and `whatsapp_*` (RLS forced, no browser policies).
- **Asset metadata**: `invitation_assets` is managed by service-role API routes; binaries live in
  Supabase Storage locally and on R2 in Preview/Production (see Asset Library above).

## Migration Strategy

Migration history is append-only: never rewrite, delete, or squash an applied migration; add a
corrective migration instead. Every target (persistent-local, disposable-test, Preview, Production),
its commands and the owner gate are in [`docs/database-workflow.md`](../../database-workflow.md);
the operator cards are in [`cheatsheets/schema-migrate.md`](cheatsheets/schema-migrate.md).
