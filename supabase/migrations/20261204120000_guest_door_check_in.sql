-- Door check-in: per-event secret door access plus atomic guest entry counting.
--
-- Door staff have no account. The host generates a secret door link per event; only the sha256 hex of
-- the token is stored (null = door access off). Entry counting runs behind the BFF through a
-- service-role-only RPC that locks the guest row, so two scanners cannot exceed the invited cap.

begin;

alter table public.events
  add column if not exists door_access_token_hash text null,
  add column if not exists door_access_created_at timestamptz null;

create unique index if not exists events_door_access_token_hash_key
  on public.events (door_access_token_hash)
  where door_access_token_hash is not null;

alter table public.guest_invitations
  add column if not exists checked_in_count integer not null default 0
    constraint guest_invitations_checked_in_count_range check (checked_in_count between 0 and 20),
  add column if not exists first_checked_in_at timestamptz null,
  add column if not exists last_checked_in_at timestamptz null;

commit;

-- New objects in their own transaction: the revokes below only initialize their privileges.
begin;

create table public.guest_check_ins (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  guest_invitation_id uuid not null references public.guest_invitations(id) on delete cascade,
  people integer not null check (people between 1 and 20),
  created_at timestamptz not null default now()
);

create index if not exists guest_check_ins_event_created_idx
  on public.guest_check_ins (event_id, created_at);
create index if not exists guest_check_ins_guest_idx
  on public.guest_check_ins (guest_invitation_id);

-- RLS on and no policies: only the service role (which bypasses RLS) can read or write.
alter table public.guest_check_ins enable row level security;
revoke all on table public.guest_check_ins from public, anon, authenticated;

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
    values (p_event_id, v_guest.id, p_people);
  end if;

  return pg_catalog.jsonb_build_object(
    'status', v_status,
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

revoke all on function public.door_check_in(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.door_check_in(uuid, uuid, integer) to service_role;
grant select, insert, update, delete on table public.guest_check_ins to service_role;

commit;

notify pgrst, 'reload schema';
