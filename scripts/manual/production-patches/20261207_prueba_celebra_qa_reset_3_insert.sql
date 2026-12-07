-- @script-id: 20261207_prueba_celebra_qa_reset_3_insert
-- @purpose: Create the missing prueba-celebra QA seed guests, the seed door check-in and the memory space (step 3 of 3)
-- @env: production
-- @ticket: T1837 QA invitation prueba-celebra; run only through pnpm qa:prueba-celebra:reset -- --target production
-- @tables: public.guest_invitations, public.guest_check_ins, public.event_memory_settings
-- @operation: insert
-- @expected-rows-min: 0
-- @expected-rows-max: 8
-- @requires-backup: true
-- @dry-run-query: select s.name from (select 'QA 1 lugar' as name union all select 'QA 4 lugares' as name union all select 'QA Ya en puerta' as name union all select 'QA Sin confirmar' as name) s where not exists (select 1 from public.guest_invitations g where g.event_id = (select e.id from public.events e where e.slug = 'prueba-celebra' and e.deleted_at is null) and g.full_name = s.name and g.deleted_at is null) union all select g.id::text from public.guest_invitations g where g.event_id = (select e.id from public.events e where e.slug = 'prueba-celebra' and e.deleted_at is null) and g.full_name = 'QA Ya en puerta' and g.deleted_at is null and not exists (select 1 from public.guest_check_ins c where c.guest_invitation_id = g.id) union all select e.id::text from public.events e where e.slug = 'prueba-celebra' and e.deleted_at is null and e.status = 'published' and not exists (select 1 from public.event_memory_settings s where s.event_id = e.id)
-- @rollback: Delete the QA seed guests (full_name starting with "QA ") of event slug prueba-celebra and its event_memory_settings row; they carry no client data

begin;

insert into public.guest_invitations
(event_id, full_name, max_allowed_attendees, attendance_status, attendee_count, is_test, checked_in_count)
select e.id, 'QA 1 lugar', 1, 'pending', 0, true, 0
from public.events e
where e.slug = 'prueba-celebra' and e.deleted_at is null
and not exists (select 1 from public.guest_invitations g where g.event_id = e.id and g.full_name = 'QA 1 lugar' and g.deleted_at is null);

insert into public.guest_invitations
(event_id, full_name, max_allowed_attendees, attendance_status, attendee_count, is_test, checked_in_count)
select e.id, 'QA 4 lugares', 4, 'pending', 0, true, 0
from public.events e
where e.slug = 'prueba-celebra' and e.deleted_at is null
and not exists (select 1 from public.guest_invitations g where g.event_id = e.id and g.full_name = 'QA 4 lugares' and g.deleted_at is null);

insert into public.guest_invitations
(event_id, full_name, max_allowed_attendees, attendance_status, attendee_count, is_test, checked_in_count, responded_at, first_checked_in_at, last_checked_in_at)
select e.id, 'QA Ya en puerta', 2, 'confirmed', 2, true, 2, now(), now(), now()
from public.events e
where e.slug = 'prueba-celebra' and e.deleted_at is null
and not exists (select 1 from public.guest_invitations g where g.event_id = e.id and g.full_name = 'QA Ya en puerta' and g.deleted_at is null);

insert into public.guest_invitations
(event_id, full_name, max_allowed_attendees, attendance_status, attendee_count, is_test, checked_in_count)
select e.id, 'QA Sin confirmar', 3, 'pending', 0, true, 0
from public.events e
where e.slug = 'prueba-celebra' and e.deleted_at is null
and not exists (select 1 from public.guest_invitations g where g.event_id = e.id and g.full_name = 'QA Sin confirmar' and g.deleted_at is null);

insert into public.guest_check_ins (event_id, guest_invitation_id, people)
select g.event_id, g.id, 2
from public.guest_invitations g
where g.event_id = (select e.id from public.events e where e.slug = 'prueba-celebra' and e.deleted_at is null) and g.full_name = 'QA Ya en puerta' and g.deleted_at is null
and not exists (select 1 from public.guest_check_ins c where c.guest_invitation_id = g.id);

insert into public.event_memory_settings
(event_id, public_slug, enabled, time_zone, upload_starts_at, upload_ends_at, retention_ends_at,
max_event_objects, max_event_bytes, max_session_files, max_session_videos, max_session_bytes, entitlement)
select e.id, e.slug, true, 'America/Mexico_City', now() - interval '1 day', now() + interval '120 days', now() + interval '148 days',
3000, 10000000000, 30, 6, 629145600, 'courtesy'
from public.events e
where e.slug = 'prueba-celebra' and e.deleted_at is null and e.status = 'published'
and not exists (select 1 from public.event_memory_settings s where s.event_id = e.id);

commit;
