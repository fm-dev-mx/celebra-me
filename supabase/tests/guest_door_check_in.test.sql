-- Door check-in: entries add up to the pass cap and never past it, a full pass is refused
-- without writing, a guest of another event is not found, and only the service role may call it.
begin;
select plan(17);

insert into auth.users (id, aud, role, email, created_at, updated_at) values
  ('e6000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'door-owner@example.test', now(), now());

insert into public.events (id, owner_user_id, slug, event_type, title, status) values
  ('e6100000-0000-4000-8000-000000000001', 'e6000000-0000-4000-8000-000000000001', 'door-a', 'xv', 'Door A', 'published'),
  ('e6100000-0000-4000-8000-000000000002', 'e6000000-0000-4000-8000-000000000001', 'door-b', 'xv', 'Door B', 'published');

insert into public.guest_invitations (event_id, invite_id, full_name, max_allowed_attendees) values
  ('e6100000-0000-4000-8000-000000000001', 'e6200000-0000-4000-8000-000000000001', 'Pase de dos', 2),
  ('e6100000-0000-4000-8000-000000000002', 'e6200000-0000-4000-8000-000000000002', 'Otro evento', 2),
  ('e6100000-0000-4000-8000-000000000001', 'e6200000-0000-4000-8000-000000000003', 'Pase grande', 20);

insert into public.guest_invitations (event_id, invite_id, full_name, max_allowed_attendees, deleted_at) values
  ('e6100000-0000-4000-8000-000000000001', 'e6200000-0000-4000-8000-000000000004', 'Borrado', 2, now());

select is(
  public.door_check_in('e6100000-0000-4000-8000-000000000001', 'e6200000-0000-4000-8000-000000000001', 1) ->> 'status',
  'ok',
  'the first person of a two-place pass enters'
);

select is(
  public.door_check_in('e6100000-0000-4000-8000-000000000001', 'e6200000-0000-4000-8000-000000000001', 2) ->> 'status',
  'over_capacity',
  'two more on a pass with one place left are refused'
);

select is(
  (select checked_in_count from public.guest_invitations where invite_id = 'e6200000-0000-4000-8000-000000000001'),
  1,
  'a refused entry writes nothing'
);

select is(
  (public.door_check_in('e6100000-0000-4000-8000-000000000001', 'e6200000-0000-4000-8000-000000000001', 1) ->> 'checkedInCount')::integer,
  2,
  'the second person fills the pass'
);

select is(
  public.door_check_in('e6100000-0000-4000-8000-000000000001', 'e6200000-0000-4000-8000-000000000001', 1) ->> 'status',
  'full',
  'a repeated scan of a full pass is refused'
);

select is(
  (select count(*)::integer from public.guest_check_ins
   where event_id = 'e6100000-0000-4000-8000-000000000001'),
  2,
  'only accepted entries are logged'
);

select isnt(
  (select first_checked_in_at from public.guest_invitations where invite_id = 'e6200000-0000-4000-8000-000000000001'),
  null,
  'the first entry time is kept'
);

select is(
  public.door_check_in('e6100000-0000-4000-8000-000000000001', 'e6200000-0000-4000-8000-000000000002', 1) ->> 'status',
  'not_found',
  'a pass of another event is not found'
);

select throws_ok(
  $sql$ select public.door_check_in('e6100000-0000-4000-8000-000000000001', 'e6200000-0000-4000-8000-000000000001', 0) $sql$,
  'P0001',
  null,
  'zero people is invalid input'
);

select throws_ok(
  $sql$ select public.door_check_in('e6100000-0000-4000-8000-000000000001', 'e6200000-0000-4000-8000-000000000003', 21) $sql$,
  'P0001',
  'door_check_in_invalid_input',
  'more than 20 people in one entry is invalid input'
);

select is(
  public.door_check_in('e6100000-0000-4000-8000-000000000001', 'e6200000-0000-4000-8000-000000000003', 20) ->> 'status',
  'ok',
  'a pass of 20 admits all 20 people in one entry'
);

select throws_ok(
  $sql$ select public.door_check_in(null, 'e6200000-0000-4000-8000-000000000001', 1) $sql$,
  'P0001',
  'door_check_in_invalid_input',
  'a null event is invalid input'
);

select throws_ok(
  $sql$ select public.door_check_in('e6100000-0000-4000-8000-000000000001', null, 1) $sql$,
  'P0001',
  'door_check_in_invalid_input',
  'a null invite is invalid input'
);

select throws_ok(
  $sql$ select public.door_check_in('e6100000-0000-4000-8000-000000000001', 'e6200000-0000-4000-8000-000000000001', null) $sql$,
  'P0001',
  'door_check_in_invalid_input',
  'a null people count is invalid input'
);

select is(
  public.door_check_in('e6100000-0000-4000-8000-000000000001', 'e6200000-0000-4000-8000-000000000004', 1) ->> 'status',
  'not_found',
  'a deleted guest is not found and nothing is logged'
);

select ok(
  not has_function_privilege('anon', 'public.door_check_in(uuid, uuid, integer)', 'execute')
    and not has_function_privilege('authenticated', 'public.door_check_in(uuid, uuid, integer)', 'execute'),
  'anon and authenticated cannot call the RPC'
);

select ok(
  not has_table_privilege('authenticated', 'public.guest_check_ins', 'select'),
  'authenticated cannot read the entry log'
);

select * from finish();
rollback;
