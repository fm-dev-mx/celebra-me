-- @script-id: 20261207_prueba_celebra_qa_reset_2_delete
-- @purpose: Clear door check-ins, guest (RSVP) audit, engagement events and memory rows of the prueba-celebra QA event (step 2 of 3)
-- @env: production
-- @ticket: T1837 QA invitation prueba-celebra; run only through pnpm qa:prueba-celebra:reset -- --target production
-- @tables: public.guest_check_ins, public.guest_invitation_audit, public.guest_engagement_events, public.event_memory_audit_events, public.event_memory_items, public.event_memory_sessions
-- @operation: delete
-- @expected-rows-min: 1
-- @expected-rows-max: 5000
-- @requires-backup: true
-- @dry-run-query: select c.id::text from public.guest_check_ins c where c.event_id = (select e.id from public.events e where e.slug = 'prueba-celebra' and e.deleted_at is null) union all select a.id::text from public.guest_invitation_audit a where a.guest_invitation_id in (select g.id from public.guest_invitations g where g.event_id = (select e.id from public.events e where e.slug = 'prueba-celebra' and e.deleted_at is null)) union all select x.id::text from public.guest_engagement_events x where x.event_id = (select e.id from public.events e where e.slug = 'prueba-celebra' and e.deleted_at is null) union all select u.id::text from public.event_memory_audit_events u where u.event_id = (select e.id from public.events e where e.slug = 'prueba-celebra' and e.deleted_at is null) union all select i.id::text from public.event_memory_items i where i.event_id = (select e.id from public.events e where e.slug = 'prueba-celebra' and e.deleted_at is null) union all select n.id::text from public.event_memory_sessions n where n.event_id = (select e.id from public.events e where e.slug = 'prueba-celebra' and e.deleted_at is null)
-- @rollback: QA event only, no client data: the cleared rows are test traffic; restore them from the pre-apply backup if needed, otherwise nothing to restore (the seed insert patch rebuilds the seed check-in)

begin;

delete from public.guest_check_ins where event_id = (select e.id from public.events e where e.slug = 'prueba-celebra' and e.deleted_at is null);

delete from public.guest_invitation_audit where guest_invitation_id in (select g.id from public.guest_invitations g where g.event_id = (select e.id from public.events e where e.slug = 'prueba-celebra' and e.deleted_at is null));

delete from public.guest_engagement_events where event_id = (select e.id from public.events e where e.slug = 'prueba-celebra' and e.deleted_at is null);

delete from public.event_memory_audit_events where event_id = (select e.id from public.events e where e.slug = 'prueba-celebra' and e.deleted_at is null);

delete from public.event_memory_items where event_id = (select e.id from public.events e where e.slug = 'prueba-celebra' and e.deleted_at is null);

delete from public.event_memory_sessions where event_id = (select e.id from public.events e where e.slug = 'prueba-celebra' and e.deleted_at is null);

commit;
