-- Door check-in: void a recorded entry.
--
-- A host (or the door, right after a mistaken scan) can take an entry back. The entry stays in
-- guest_check_ins with voided_at set, and the guest's counters are rebuilt from the entries that
-- are not voided, under the same guest row lock door_check_in takes, so a void and a scan of the
-- same pass never interleave. door_check_in now also returns the id of the entry it wrote.

begin;

alter table public.guest_check_ins
  add column if not exists voided_at timestamptz null;

commit;

-- Functions in their own transaction: the revoke below only initializes the new function's
-- privileges. door_check_in keeps the grants it already has (create or replace preserves them).
begin;

create or replace function public.door_check_in(
  p_event_id uuid,
  p_invite_id uuid,
  p_people integer
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_guest public.guest_invitations%rowtype;
  v_status text;
  v_check_in_id uuid;
begin
  if p_event_id is null or p_invite_id is null
     or p_people is null or p_people < 1 or p_people > 20 then
    raise exception using errcode = 'P0001', message = 'door_check_in_invalid_input';
  end if;

  select gi.*
    into v_guest
    from public.guest_invitations gi
    join public.events e on e.id = gi.event_id
   where gi.invite_id = p_invite_id
     and gi.event_id = p_event_id
     and gi.deleted_at is null
     and e.deleted_at is null
   for update of gi;

  if not found then
    return pg_catalog.jsonb_build_object('status', 'not_found');
  end if;

  if v_guest.checked_in_count >= v_guest.max_allowed_attendees then
    v_status := 'full';
  elsif v_guest.checked_in_count + p_people > v_guest.max_allowed_attendees then
    v_status := 'over_capacity';
  else
    v_status := 'ok';
    update public.guest_invitations
       set checked_in_count = v_guest.checked_in_count + p_people,
           first_checked_in_at = coalesce(v_guest.first_checked_in_at, pg_catalog.now()),
           last_checked_in_at = pg_catalog.now()
     where id = v_guest.id
    returning * into v_guest;

    insert into public.guest_check_ins (event_id, guest_invitation_id, people)
    values (p_event_id, v_guest.id, p_people)
    returning id into v_check_in_id;
  end if;

  return pg_catalog.jsonb_build_object(
    'status', v_status,
    'checkInId', v_check_in_id,
    'fullName', v_guest.full_name,
    'maxAllowedAttendees', v_guest.max_allowed_attendees,
    'checkedInCount', v_guest.checked_in_count,
    'attendanceStatus', v_guest.attendance_status,
    'attendeeCount', v_guest.attendee_count,
    'firstCheckedInAt', v_guest.first_checked_in_at,
    'lastCheckedInAt', v_guest.last_checked_in_at
  );
end;
$function$;

create or replace function public.door_void_check_in(
  p_event_id uuid,
  p_check_in_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_guest_id uuid;
  v_guest public.guest_invitations%rowtype;
  v_voided_now boolean;
  v_count integer;
  v_first timestamptz;
  v_last timestamptz;
begin
  if p_event_id is null or p_check_in_id is null then
    raise exception using errcode = 'P0001', message = 'door_void_check_in_invalid_input';
  end if;

  select ci.guest_invitation_id
    into v_guest_id
    from public.guest_check_ins ci
   where ci.id = p_check_in_id
     and ci.event_id = p_event_id;

  if not found then
    return pg_catalog.jsonb_build_object('status', 'not_found');
  end if;

  -- Same lock as door_check_in: a void and a scan of this pass run one after the other.
  select gi.*
    into v_guest
    from public.guest_invitations gi
   where gi.id = v_guest_id
     and gi.event_id = p_event_id
   for update of gi;

  if not found then
    return pg_catalog.jsonb_build_object('status', 'not_found');
  end if;

  update public.guest_check_ins
     set voided_at = pg_catalog.now()
   where id = p_check_in_id
     and voided_at is null;
  v_voided_now := found;

  select coalesce(sum(ci.people), 0)::integer, min(ci.created_at), max(ci.created_at)
    into v_count, v_first, v_last
    from public.guest_check_ins ci
   where ci.guest_invitation_id = v_guest.id
     and ci.voided_at is null;

  update public.guest_invitations
     set checked_in_count = greatest(v_count, 0),
         first_checked_in_at = v_first,
         last_checked_in_at = v_last
   where id = v_guest.id
  returning * into v_guest;

  return pg_catalog.jsonb_build_object(
    'status', case when v_voided_now then 'ok' else 'already_voided' end,
    'checkInId', p_check_in_id,
    'inviteId', v_guest.invite_id,
    'fullName', v_guest.full_name,
    'maxAllowedAttendees', v_guest.max_allowed_attendees,
    'checkedInCount', v_guest.checked_in_count,
    'attendanceStatus', v_guest.attendance_status,
    'attendeeCount', v_guest.attendee_count,
    'firstCheckedInAt', v_guest.first_checked_in_at,
    'lastCheckedInAt', v_guest.last_checked_in_at
  );
end;
$function$;

revoke all on function public.door_void_check_in(uuid, uuid) from public, anon, authenticated;
grant execute on function public.door_void_check_in(uuid, uuid) to service_role;

commit;

notify pgrst, 'reload schema';
