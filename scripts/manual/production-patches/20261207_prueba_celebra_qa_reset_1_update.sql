-- @script-id: 20261207_prueba_celebra_qa_reset_1_update
-- @purpose: Return the prueba-celebra QA event guests, access control and memory space to their seed values (step 1 of 3)
-- @env: production
-- @ticket: T1837 QA invitation prueba-celebra; run only through pnpm qa:prueba-celebra:reset -- --target production
-- @tables: public.guest_invitations, public.invitation_access_controls, public.event_memory_settings
-- @operation: update
-- @expected-rows-min: 1
-- @expected-rows-max: 50
-- @requires-backup: true
-- @dry-run-query: select g.id::text from public.guest_invitations g where g.event_id = (select e.id from public.events e where e.slug = 'prueba-celebra' and e.deleted_at is null) and g.deleted_at is null union all select a.invitation_id::text from public.invitation_access_controls a where a.invitation_id = (select e.invitation_project_id from public.events e where e.slug = 'prueba-celebra' and e.deleted_at is null) union all select s.event_id::text from public.event_memory_settings s where s.event_id = (select e.id from public.events e where e.slug = 'prueba-celebra' and e.deleted_at is null)
-- @rollback: QA event only, no client data: restore the listed guest_invitations, invitation_access_controls and event_memory_settings rows of event slug prueba-celebra from the pre-apply backup, or re-run the patch set to reach the seed state again

begin;

update public.guest_invitations
set max_allowed_attendees = 1, attendance_status = 'pending', attendee_count = 0,
max_allowed_children = 0, children_count = 0, guest_comment = '', delivery_status = 'generated',
last_response_source = 'link', responded_at = null, first_viewed_at = null, last_viewed_at = null,
first_shared_at = null, last_reminder_sent_at = null, last_memories_reminder_sent_at = null,
is_viewed = false, view_percentage = 0, open_count = 0, first_opened_at = null, last_opened_at = null,
last_previewed_at = null, max_progress_milestone = 0, rsvp_form_viewed_at = null, rsvp_form_started_at = null,
is_test = true, deleted_at = null, checked_in_count = 0,
first_checked_in_at = null, last_checked_in_at = null
where event_id = (select e.id from public.events e where e.slug = 'prueba-celebra' and e.deleted_at is null) and full_name = 'QA 1 lugar' and deleted_at is null;

update public.guest_invitations
set max_allowed_attendees = 4, attendance_status = 'pending', attendee_count = 0,
max_allowed_children = 0, children_count = 0, guest_comment = '', delivery_status = 'generated',
last_response_source = 'link', responded_at = null, first_viewed_at = null, last_viewed_at = null,
first_shared_at = null, last_reminder_sent_at = null, last_memories_reminder_sent_at = null,
is_viewed = false, view_percentage = 0, open_count = 0, first_opened_at = null, last_opened_at = null,
last_previewed_at = null, max_progress_milestone = 0, rsvp_form_viewed_at = null, rsvp_form_started_at = null,
is_test = true, deleted_at = null, checked_in_count = 0,
first_checked_in_at = null, last_checked_in_at = null
where event_id = (select e.id from public.events e where e.slug = 'prueba-celebra' and e.deleted_at is null) and full_name = 'QA 4 lugares' and deleted_at is null;

update public.guest_invitations
set max_allowed_attendees = 2, attendance_status = 'confirmed', attendee_count = 2,
max_allowed_children = 0, children_count = 0, guest_comment = '', delivery_status = 'generated',
last_response_source = 'link', responded_at = now(), first_viewed_at = null, last_viewed_at = null,
first_shared_at = null, last_reminder_sent_at = null, last_memories_reminder_sent_at = null,
is_viewed = false, view_percentage = 0, open_count = 0, first_opened_at = null, last_opened_at = null,
last_previewed_at = null, max_progress_milestone = 0, rsvp_form_viewed_at = null, rsvp_form_started_at = null,
is_test = true, deleted_at = null, checked_in_count = 2,
first_checked_in_at = now(), last_checked_in_at = now()
where event_id = (select e.id from public.events e where e.slug = 'prueba-celebra' and e.deleted_at is null) and full_name = 'QA Ya en puerta' and deleted_at is null;

update public.guest_invitations
set max_allowed_attendees = 3, attendance_status = 'pending', attendee_count = 0,
max_allowed_children = 0, children_count = 0, guest_comment = '', delivery_status = 'generated',
last_response_source = 'link', responded_at = null, first_viewed_at = null, last_viewed_at = null,
first_shared_at = null, last_reminder_sent_at = null, last_memories_reminder_sent_at = null,
is_viewed = false, view_percentage = 0, open_count = 0, first_opened_at = null, last_opened_at = null,
last_previewed_at = null, max_progress_milestone = 0, rsvp_form_viewed_at = null, rsvp_form_started_at = null,
is_test = true, deleted_at = null, checked_in_count = 0,
first_checked_in_at = null, last_checked_in_at = null
where event_id = (select e.id from public.events e where e.slug = 'prueba-celebra' and e.deleted_at is null) and full_name = 'QA Sin confirmar' and deleted_at is null;

update public.guest_invitations
set deleted_at = now()
where event_id = (select e.id from public.events e where e.slug = 'prueba-celebra' and e.deleted_at is null) and deleted_at is null and full_name not in ('QA 1 lugar', 'QA 4 lugares', 'QA Ya en puerta', 'QA Sin confirmar');

update public.invitation_access_controls
set payment_status = 'unpaid', public_access = 'enabled', updated_at = now()
where invitation_id = (select e.invitation_project_id from public.events e where e.slug = 'prueba-celebra' and e.deleted_at is null);

update public.event_memory_settings
set enabled = true, max_event_objects = 3000, max_event_bytes = 10000000000,
max_session_files = 30, max_session_videos = 6, max_session_bytes = 629145600,
upload_starts_at = case when upload_ends_at < now() + interval '30 days' then now() - interval '1 day' else upload_starts_at end,
upload_ends_at = case when upload_ends_at < now() + interval '30 days' then now() + interval '120 days' else upload_ends_at end,
retention_ends_at = case when upload_ends_at < now() + interval '30 days' then now() + interval '148 days' else retention_ends_at end,
updated_at = now()
where event_id = (select e.id from public.events e where e.slug = 'prueba-celebra' and e.deleted_at is null);

commit;
