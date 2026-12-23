-- =====================================================================
-- EcoBite v1.3 – Tapau Buddy
-- Run once in Supabase Dashboard -> SQL Editor. Safe to re-run.
-- Needs: membership_payforward.sql (Pay Forward coverage) to have been run first.
--
-- A student who is already collecting a meal can bring back up to 3 more for
-- others in the same desasiswa.
--   offer_tapau            buddy opens a run on their own reservation
--   join_tapau             another student reserves the same meal through the run
--   lookup_tapau_group     vendor scans the group QR: list of meals + total
--   claim_tapau_group      vendor confirms: every meal is claimed in one go
--   lookup/confirm_tapau_handover   buddy scans each student's handover QR
--
-- Every meal stays an ORDINARY reservation. This file never changes
-- reserve_surplus_food or verify_qr_claim; it calls them. So stock, points,
-- CO2e, subscriptions and Pay Forward keep working exactly as before, and if
-- a run is cancelled everyone can still collect with their own pass.
--
-- Anti-abuse: one run and at most 3 extra meals at a time; every meal is a real
-- reservation at that stall in the student's own name; and a meal that is never
-- scanned at handover costs demerits + eco-points automatically (section 3b).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------
create table if not exists public.tapau_runs (
    id                  uuid primary key default gen_random_uuid(),
    host_id             uuid not null references public.profiles(id) on delete cascade,
    host_reservation_id uuid not null references public.reservations(id) on delete cascade,
    listing_id          uuid not null references public.listings(id) on delete cascade,
    desasiswa           text not null,
    meeting_point       text not null,
    slots               integer not null check (slots between 1 and 3),
    slots_taken         integer not null default 0,
    status              text not null default 'open' check (status in ('open', 'collected', 'cancelled')),
    collect_by          timestamptz not null,   -- the buddy's own pickup deadline
    collected_at        timestamptz,
    handover_by         timestamptz,            -- 60 min after collection, or listing expiry if sooner
    created_at          timestamptz not null default now()
);

create table if not exists public.tapau_members (
    id               uuid primary key default gen_random_uuid(),
    run_id           uuid not null references public.tapau_runs(id) on delete cascade,
    host_id          uuid not null references public.profiles(id) on delete cascade,
    student_id       uuid not null references public.profiles(id) on delete cascade,
    reservation_id   uuid not null unique references public.reservations(id) on delete cascade,
    item_name        text,
    status           text not null default 'joined' check (status in ('joined', 'left', 'collected', 'delivered')),
    amount_due       numeric(10,2) not null default 0,  -- what the student pays back to the buddy
    bonus_points     integer not null default 0,        -- given to the buddy on delivery
    host_says_no_show boolean not null default false,
    student_says_missing boolean not null default false,
    delivered_at     timestamptz,
    created_at       timestamptz not null default now()
);

-- Already ran an earlier version of this file? Bring it up to date.
alter table public.tapau_members add column if not exists first_report_at timestamptz;
-- No-show case: the buddy says the student didn't come, or the student says in advance that they can't.
--   waiting  -> the student has 24 hours to give a reason
--   given    -> the buddy has 24 hours to accept or dispute it
--   disputed -> an admin decides
--   resolved -> finished; see case_outcome
alter table public.tapau_members add column if not exists case_status   text;
alter table public.tapau_members add column if not exists case_reason   text;
alter table public.tapau_members add column if not exists case_note     text;
alter table public.tapau_members add column if not exists case_due      timestamptz;
alter table public.tapau_members add column if not exists case_outcome  text;
alter table public.tapau_members add column if not exists case_closed_at timestamptz;
alter table public.tapau_members add column if not exists owes_buddy    boolean not null default false;
alter table public.tapau_members add column if not exists repaid_at     timestamptz;
alter table public.tapau_members drop constraint if exists tapau_members_case_check;
alter table public.tapau_members add constraint tapau_members_case_check check (
    (case_status is null or case_status in ('waiting', 'given', 'disputed', 'resolved'))
    and (case_reason is null or case_reason in ('class_late', 'emergency', 'buddy_absent', 'other')));
alter table public.tapau_members drop constraint if exists tapau_members_status_check;
alter table public.tapau_members add constraint tapau_members_status_check
    check (status in ('joined', 'left', 'collected', 'delivered', 'missed'));
drop function if exists public.tapau_strikes(uuid, text);

-- Every penalty, one row each. Never deleted: an admin pardon sets cleared_at.
create table if not exists public.tapau_penalties (
    id          uuid primary key default gen_random_uuid(),
    student_id  uuid not null references public.profiles(id) on delete cascade,
    run_id      uuid references public.tapau_runs(id) on delete set null,
    member_id   uuid references public.tapau_members(id) on delete set null,
    demerits    integer not null check (demerits > 0),
    points_lost integer not null default 0,
    reason      text not null,
    created_at  timestamptz not null default now(),
    cleared_at  timestamptz,
    cleared_by  uuid
);
create index if not exists tapau_penalties_student_idx on public.tapau_penalties (student_id, created_at);

-- One run per reservation; one active place per student in a run
create unique index if not exists tapau_runs_one_open_per_reservation
    on public.tapau_runs (host_reservation_id) where status <> 'cancelled';
create unique index if not exists tapau_members_one_place
    on public.tapau_members (run_id, student_id) where status <> 'left';
create index if not exists tapau_runs_open_idx on public.tapau_runs (desasiswa, status, collect_by);
create index if not exists tapau_members_host_idx on public.tapau_members (host_id);
create index if not exists tapau_members_student_idx on public.tapau_members (student_id);

-- QR codes live apart from the tables the app can read, so nobody can copy someone else's code.
create table if not exists public.tapau_codes (
    code      text primary key,
    run_id    uuid not null references public.tapau_runs(id) on delete cascade,
    member_id uuid references public.tapau_members(id) on delete cascade  -- null = the run's group code
);

-- ---------------------------------------------------------------------
-- 2. Row-Level Security: read-only for the app; all writes go through the functions
-- ---------------------------------------------------------------------
alter table public.tapau_runs    enable row level security;
alter table public.tapau_members enable row level security;
alter table public.tapau_codes   enable row level security;
alter table public.tapau_penalties enable row level security;

revoke all on public.tapau_runs, public.tapau_members, public.tapau_codes, public.tapau_penalties from anon, authenticated;
grant select on public.tapau_runs, public.tapau_members, public.tapau_penalties to authenticated;

drop policy if exists "Students see their own tapau penalties" on public.tapau_penalties;
create policy "Students see their own tapau penalties" on public.tapau_penalties
    for select using (student_id = auth.uid());

drop policy if exists "Students see runs in their desasiswa" on public.tapau_runs;
create policy "Students see runs in their desasiswa" on public.tapau_runs
    for select using (
        host_id = auth.uid()
        or desasiswa = (select p.desasiswa from public.profiles p where p.id = auth.uid())
    );

drop policy if exists "Buddy and student see their handover" on public.tapau_members;
create policy "Buddy and student see their handover" on public.tapau_members
    for select using (student_id = auth.uid() or host_id = auth.uid());

-- ---------------------------------------------------------------------
-- 3. Small helpers (not callable from the app)
-- ---------------------------------------------------------------------
create or replace function public.tapau_name(p_id uuid)
returns text language sql stable security definer set search_path = public as $$
    -- up to two given names: "Ali bin Abu" -> "Ali", "Arunpillai A/L Raghavan" -> "Arunpillai"
    select coalesce(
        nullif(trim(concat_ws(' ', split_part(g.given, ' ', 1), split_part(g.given, ' ', 2))), ''),
        'A student')
    from (select regexp_replace(trim(p.full_name), '\s+(bin|binti|bt|anak|a/l|a/p|s/o|d/o)\s.*$', '', 'i') as given
            from public.profiles p where p.id = p_id) g;
$$;
revoke all on function public.tapau_name(uuid) from public, anon, authenticated;

-- What one reservation still costs at the counter (after Pay Forward)
create or replace function public.tapau_amount_due(p_reservation_id uuid)
returns numeric language sql stable security definer set search_path = public as $$
    select greatest(0, round(
        coalesce(l.discounted_price, 0) * coalesce(r.portions_reserved, 1)
        - coalesce((select c.amount from public.payforward_coverage c
                     where c.reservation_id = r.id and c.status <> 'released'), 0), 2))
      from public.reservations r join public.listings l on l.id = r.listing_id
     where r.id = p_reservation_id;
$$;
revoke all on function public.tapau_amount_due(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3b. Penalties
--   Meal collected but never scanned at handover:
--     nobody said anything             -> 1 demerit each (both had to do the scan)
--     only the student reported it     -> 2 demerits for the buddy
--     buddy says the student was a no-show -> the student must explain within 24 hours:
--         no reason                    -> 2 demerits
--         accepted, first in 30 days   -> none
--         accepted, again in 30 days   -> 1 demerit
--         admin rejects the reason     -> 2 demerits
--         buddy admits not being there -> 1 demerit for the buddy
--         admin finds buddy at fault, or buddy ignores that claim -> 2 demerits for the buddy
--       Unless the buddy was at fault, the student still owes the price of the meal and
--       cannot reserve ANY food until the buddy confirms the money was returned.
--   Buddy never collected the food     -> 1 demerit for the buddy
--   Each demerit also costs 10 eco-points (never below 0).
--   2 demerits = 1 offence; a single demerit is only a warning. In the last 90 days:
--     1st offence  no food and no Tapau Buddy for 3 days
--     2nd offence  the same for 7 days
--     3rd offence  suspended until an admin clears it
--   If the student owes the buddy, they must pay first, and the days are counted
--   from the moment the buddy confirms the money.
-- ---------------------------------------------------------------------
create or replace function public.tapau_penalise(p_student uuid, p_run uuid, p_member uuid, p_demerits integer, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare
    v_lost integer;
begin
    select least(greatest(coalesce(eco_points, 0), 0), p_demerits * 10)::integer into v_lost
      from public.profiles where id = p_student for update;
    update public.profiles set eco_points = coalesce(eco_points, 0) - v_lost where id = p_student;
    insert into public.tapau_penalties (student_id, run_id, member_id, demerits, points_lost, reason)
    values (p_student, p_run, p_member, p_demerits, coalesce(v_lost, 0), p_reason);
end;
$$;
revoke all on function public.tapau_penalise(uuid, uuid, uuid, integer, text) from public, anon, authenticated;

create or replace function public.tapau_standing(p_id uuid)
returns table (demerits integer, suspended boolean, no_reserve_until timestamptz, no_tapau_until timestamptz)
language sql stable security definer set search_path = public as $$
    with active as (
        select p.demerits, p.member_id, p.created_at,
               sum(p.demerits) over (order by p.created_at, p.id) as running
          from public.tapau_penalties p
         where p.student_id = p_id and p.cleared_at is null
           and p.created_at > now() - interval '90 days'
    ), total as (
        select coalesce(sum(a.demerits), 0)::integer as d from active a
    ), latest as (
        -- the penalty that completed the latest offence (every 2 demerits)
        select a.created_at, a.member_id from active a
         where floor(a.running / 2.0) > floor((a.running - a.demerits) / 2.0)
         order by a.created_at desc limit 1
    ), wait as (
        select t.d,
               greatest(l.created_at, (select m.repaid_at from public.tapau_members m
                                        where m.id = l.member_id and m.student_id = p_id))
               + case when t.d >= 4 then interval '7 days' else interval '3 days' end as until
          from total t left join latest l on true
    )
    select w.d, w.d >= 6,
           case when w.d between 2 and 5 and w.until > now() then w.until end,
           case when w.d between 2 and 5 and w.until > now() then w.until end
      from wait w;
$$;
revoke all on function public.tapau_standing(uuid) from public, anon, authenticated;

create or replace function public.tapau_check_allowed(p_id uuid)
returns void language plpgsql stable security definer set search_path = public as $$
declare
    v      record;
    v_debt record;
begin
    select * into v from public.tapau_standing(p_id);
    if v.suspended then
        raise exception 'Your account is suspended from reserving food after repeated Tapau Buddy misuse. You can appeal in the Pass tab.';
    end if;
    select public.tapau_name(m.host_id) as buddy, m.amount_due into v_debt
      from public.tapau_members m
     where m.student_id = p_id and m.owes_buddy
     order by m.created_at limit 1;
    if found then
        raise exception 'Pay % back RM% first.%', v_debt.buddy, to_char(v_debt.amount_due, 'FM990.00'),
            case when v.demerits >= 4 then ' After they confirm it, you wait 7 days before you can reserve food.'
                 when v.demerits >= 2 then ' After they confirm it, you wait 3 days before you can reserve food.'
                 else ' You can reserve food again once they confirm it in their Pass tab.' end;
    end if;
    if v.no_reserve_until is not null then
        raise exception 'You missed a Tapau Buddy handover, so you cannot reserve food until %.',
            to_char(v.no_reserve_until at time zone 'Asia/Kuala_Lumpur', 'FMDD Mon, FMHH12:MI am');
    end if;
end;
$$;
revoke all on function public.tapau_check_allowed(uuid) from public, anon, authenticated;

-- Ends a no-show case and applies its result. Callers hold the lock on the member row.
create or replace function public.tapau_close_case(p_member uuid, p_outcome text)
returns void language plpgsql security definer set search_path = public as $$
declare
    m        public.tapau_members%rowtype;
    v_repeat boolean;
begin
    select * into m from public.tapau_members where id = p_member for update;
    if m.case_status is null or m.case_status = 'resolved' then return; end if;

    -- Misses that were the buddy's fault never count against the student
    v_repeat := exists (select 1 from public.tapau_members x
                         where x.student_id = m.student_id and x.id <> m.id
                           and x.case_status = 'resolved' and x.case_closed_at > now() - interval '30 days'
                           and x.case_outcome in ('no_reason', 'accepted', 'rejected'));

    update public.tapau_members
       set status = 'missed', case_status = 'resolved', case_outcome = p_outcome,
           case_closed_at = now(), case_due = null,
           owes_buddy = case when p_outcome in ('buddy_admitted', 'buddy_fault') then false
                             when m.case_status = 'given' or m.case_status = 'disputed' then
                                  -- keep "already repaid" if the buddy confirmed it while the case was open
                                  m.amount_due > 0 and (m.owes_buddy or m.case_reason = 'buddy_absent')
                             else m.amount_due > 0 end
     where id = m.id;

    if p_outcome = 'no_reason' then
        perform public.tapau_penalise(m.student_id, m.run_id, m.id, 2, 'Did not show up and gave no reason');
    elsif p_outcome = 'rejected' then
        perform public.tapau_penalise(m.student_id, m.run_id, m.id, 2, 'Did not show up; reason rejected by an admin');
    elsif p_outcome = 'accepted' and v_repeat then
        perform public.tapau_penalise(m.student_id, m.run_id, m.id, 1, 'Missed another handover within 30 days');
    elsif p_outcome = 'buddy_admitted' then
        perform public.tapau_penalise(m.host_id, m.run_id, m.id, 1, 'Was not at the meeting point');
    elsif p_outcome = 'buddy_fault' then
        perform public.tapau_penalise(m.host_id, m.run_id, m.id, 2, 'Did not hand over a meal');
    end if;
end;
$$;
revoke all on function public.tapau_close_case(uuid, text) from public, anon, authenticated;

-- Applies overdue penalties. Runs whenever any student's app refreshes, so no scheduler is needed.
-- Both sides get 1 hour after the handover deadline to report, and at least 30 minutes to answer a report.
create or replace function public.tapau_settle()
returns void language plpgsql security definer set search_path = public as $$
declare
    m record;
    t record;
begin
    for m in
        select x.* from public.tapau_members x
          join public.tapau_runs r on r.id = x.run_id
         where x.status = 'collected' and x.case_status is null
           and now() > greatest(r.handover_by + interval '1 hour', x.first_report_at + interval '30 minutes')
         order by x.id
           for update of x skip locked
    loop
        update public.tapau_members set status = 'missed' where id = m.id;
        if m.student_says_missing and not m.host_says_no_show then
            perform public.tapau_penalise(m.host_id, m.run_id, m.id, 2, 'Did not hand over a meal');
        elsif m.host_says_no_show and not m.student_says_missing then
            perform public.tapau_penalise(m.student_id, m.run_id, m.id, 2, 'Did not collect a meal from the buddy');
        else
            perform public.tapau_penalise(m.host_id, m.run_id, m.id, 1, 'Handover QR was never scanned');
            perform public.tapau_penalise(m.student_id, m.run_id, m.id, 1, 'Handover QR was never scanned');
        end if;
    end loop;

    -- No-show cases that ran out of time
    for m in
        select x.* from public.tapau_members x
         where x.case_status in ('waiting', 'given') and x.case_due < now()
         order by x.id
           for update of x skip locked
    loop
        perform public.tapau_close_case(m.id, case
            when m.case_status = 'waiting' then 'no_reason'
            when m.case_reason = 'buddy_absent' then 'buddy_fault'   -- the buddy never answered the claim
            else 'accepted' end);
    end loop;

    -- Buddy took orders, then never went to the stall
    for t in
        select r.* from public.tapau_runs r
         where r.status = 'open' and r.collect_by < now() - interval '5 minutes'
         order by r.id
           for update skip locked
    loop
        update public.tapau_runs set status = 'cancelled' where id = t.id;
        update public.tapau_members set status = 'left' where run_id = t.id and status = 'joined';
        if found then
            perform public.tapau_penalise(t.host_id, t.id, null, 1, 'Offered to tapau but never collected the food');
        end if;
    end loop;
end;
$$;
revoke all on function public.tapau_settle() from public, anon, authenticated;

-- The same rules block every food reservation, not only Tapau Buddy
create or replace function public.reservations_check_tapau_demerits()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    perform public.tapau_check_allowed(new.student_id);
    return new;
end;
$$;
drop trigger if exists reservations_check_tapau_demerits on public.reservations;
create trigger reservations_check_tapau_demerits
    before insert on public.reservations
    for each row execute function public.reservations_check_tapau_demerits();

-- ---------------------------------------------------------------------
-- 4. Keep runs in step with the reservations underneath
-- ---------------------------------------------------------------------
create or replace function public.reservations_sync_tapau()
returns trigger language plpgsql security definer set search_path = public as $$
declare
    v_run uuid;
begin
    if new.status is not distinct from old.status or new.status::text in ('pending', 'expired') then
        return new;  -- time running out is handled by tapau_settle()
    end if;
    -- The buddy cancelled, or collected alone: close the run. Everyone else keeps their own pass.
    update public.tapau_runs set status = 'cancelled'
     where host_reservation_id = new.id and status = 'open'
    returning id into v_run;
    if v_run is not null then
        update public.tapau_members set status = 'left' where run_id = v_run and status = 'joined';
        return new;
    end if;
    -- A student cancelled, or went to the stall themselves: free the place.
    update public.tapau_members set status = 'left'
     where reservation_id = new.id and status = 'joined'
    returning run_id into v_run;
    if v_run is not null then
        update public.tapau_runs set slots_taken = greatest(0, slots_taken - 1) where id = v_run;
    end if;
    return new;
end;
$$;

drop trigger if exists reservations_sync_tapau on public.reservations;
create trigger reservations_sync_tapau
    after update of status on public.reservations
    for each row execute function public.reservations_sync_tapau();

-- ---------------------------------------------------------------------
-- 5. Student: offer, join, cancel
-- ---------------------------------------------------------------------
create or replace function public.offer_tapau(p_reservation_id uuid, p_slots integer, p_meeting_point text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
    v_uid  uuid := auth.uid();
    v_des  text;
    v_res  record;
    v_run  uuid;
    v_meet text := left(trim(coalesce(p_meeting_point, '')), 60);
begin
    if v_uid is null then raise exception 'Please log in again.'; end if;
    if p_slots is null or p_slots not between 1 and 3 then
        raise exception 'You can carry 1 to 3 extra meals.';
    end if;
    if length(v_meet) < 3 then raise exception 'Say where in your desasiswa to meet.'; end if;

    select nullif(trim(desasiswa), '') into v_des from public.profiles where id = v_uid;
    if v_des is null then
        raise exception 'Your profile has no desasiswa, so neighbours could not find you.';
    end if;
    perform 1 from public.profiles where id = v_uid for update;  -- two taps can't open two runs
    perform public.tapau_settle();
    perform public.tapau_check_allowed(v_uid);
    if exists (select 1 from public.tapau_members m where m.host_id = v_uid and m.status = 'collected' and m.case_status is null) then
        raise exception 'Hand over the meals you are already carrying before you start another run.';
    end if;

    select r.id, r.listing_id, r.status::text as status, r.pickup_deadline, l.expires_at
      into v_res
      from public.reservations r join public.listings l on l.id = r.listing_id
     where r.id = p_reservation_id and r.student_id = v_uid
       for update of r;
    if not found then raise exception 'Reservation not found.'; end if;
    if v_res.status <> 'pending' or v_res.pickup_deadline <= now() then
        raise exception 'This pass can no longer be collected.';
    end if;
    if v_res.expires_at < now() + interval '30 minutes' then
        raise exception 'This food must be eaten within 30 minutes, so there is no safe time to carry it back.';
    end if;
    if exists (select 1 from public.tapau_members m where m.reservation_id = v_res.id and m.status = 'joined') then
        raise exception 'Someone is already bringing this meal to you.';
    end if;
    if exists (select 1 from public.tapau_runs t where t.host_id = v_uid and t.status = 'open' and t.collect_by > now()) then
        raise exception 'You already have a tapau run open.';
    end if;

    insert into public.tapau_runs (host_id, host_reservation_id, listing_id, desasiswa, meeting_point, slots, collect_by)
    values (v_uid, v_res.id, v_res.listing_id, v_des, v_meet, p_slots, v_res.pickup_deadline)
    returning id into v_run;
    insert into public.tapau_codes (code, run_id)
    values ('TG-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)), v_run);
    return v_run;
end;
$$;

create or replace function public.join_tapau(p_run_id uuid)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare
    v_uid    uuid := auth.uid();
    v_run    public.tapau_runs%rowtype;
    v_list   record;
    v_res    uuid;
    v_member uuid;
begin
    if v_uid is null then raise exception 'Please log in again.'; end if;

    -- Lock the run so two students can't take the last place
    select * into v_run from public.tapau_runs where id = p_run_id for update;
    if not found or v_run.status <> 'open' or v_run.collect_by <= now() then
        raise exception 'This tapau run has closed.';
    end if;
    if v_run.host_id = v_uid then raise exception 'This is your own run.'; end if;
    if not exists (select 1 from public.profiles p
                    where p.id = v_uid and p.role::text = 'student' and p.desasiswa = v_run.desasiswa) then
        raise exception 'Only students of the same desasiswa can join.';
    end if;
    if v_run.slots_taken >= v_run.slots then raise exception 'All places in this run are taken.'; end if;
    if exists (select 1 from public.tapau_members m
                where m.run_id = v_run.id and m.student_id = v_uid and m.status <> 'left') then
        raise exception 'You have already joined this run.';
    end if;
    perform public.tapau_check_allowed(v_uid);

    if exists (select 1 from public.tapau_members m where m.student_id = v_uid and m.case_status = 'waiting') then
        raise exception 'First explain why you missed your last handover (Pass tab).';
    end if;

    select l.item_name, coalesce(v.is_suspended, false) as suspended,
           exists (select 1
                     from jsonb_array_elements_text(coalesce(to_jsonb(l.allergens), '[]'::jsonb)) a
                     join jsonb_array_elements_text(coalesce(to_jsonb(p.allergies), '[]'::jsonb)) b
                       on lower(trim(a.value)) = lower(trim(b.value))) as allergic
      into v_list
      from public.listings l
      join public.vendors v on v.id = l.vendor_id
      join public.profiles p on p.id = v_uid
     where l.id = v_run.listing_id;
    if v_list.suspended then raise exception 'This stall is temporarily suspended.'; end if;
    if v_list.allergic then raise exception 'This meal contains something on your allergy list.'; end if;

    -- The team's own atomic reservation. It uses gen_random_bytes(), which Supabase keeps in the
    -- "extensions" schema, so this function's search_path must include it. (stock, subscription, Pay Forward all apply)
    execute format('select public.reserve_surplus_food(p_listing_id := %L, p_student_id := %L, p_portions := 1)',
                   v_run.listing_id, v_uid);
    select r.id into v_res from public.reservations r
     where r.student_id = v_uid and r.listing_id = v_run.listing_id and r.status::text = 'pending'
     order by r.created_at desc limit 1;
    if v_res is null then raise exception 'Could not reserve this meal. Please try again.'; end if;

    insert into public.tapau_members (run_id, host_id, student_id, reservation_id, item_name)
    values (v_run.id, v_run.host_id, v_uid, v_res, v_list.item_name)
    returning id into v_member;
    insert into public.tapau_codes (code, run_id, member_id)
    values ('TH-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)), v_run.id, v_member);
    update public.tapau_runs set slots_taken = slots_taken + 1 where id = v_run.id;
    return v_member;
end;
$$;

create or replace function public.cancel_tapau(p_run_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
    update public.tapau_runs set status = 'cancelled'
     where id = p_run_id and host_id = auth.uid() and status = 'open';
    if not found then raise exception 'This run can no longer be cancelled.'; end if;
    -- Members keep their reservations, but no longer belong to a run
    update public.tapau_members set status = 'left' where run_id = p_run_id and status = 'joined';
end;
$$;

-- ---------------------------------------------------------------------
-- 6. Student: what the app shows
-- ---------------------------------------------------------------------
-- Open runs in my desasiswa (Feed cards)
create or replace function public.list_tapau_runs()
returns json language sql stable security definer set search_path = public as $$
    select coalesce(json_agg(x order by x.collect_by), '[]'::json) from (
        select t.id as run_id, t.listing_id, t.meeting_point, t.collect_by,
               t.slots - t.slots_taken as slots_left,
               public.tapau_name(t.host_id) as host_name,
               l.item_name, l.discounted_price as price, v.stall_name, v.campus_hub
          from public.tapau_runs t
          join public.profiles me on me.id = auth.uid() and me.desasiswa = t.desasiswa and me.role::text = 'student'
          join public.listings l on l.id = t.listing_id
          join public.vendors v on v.id = l.vendor_id
         where t.status = 'open' and t.collect_by > now()
           and t.host_id <> me.id
           and t.slots_taken < t.slots
           and l.remaining_portions > 0 and l.expires_at > now()
           and not coalesce(v.is_suspended, false)
           and not exists (select 1 from public.tapau_members m
                            where m.run_id = t.id and m.student_id = me.id and m.status <> 'left')
    ) x;
$$;

-- My own run and the meals others are bringing me, with the QR codes only I may see
create or replace function public.my_tapau()
returns json language plpgsql volatile security definer set search_path = public as $$
begin
    perform public.tapau_settle();
    return (select json_build_object(
        'hosting', (
            select json_build_object(
                'run_id', t.id, 'reservation_id', t.host_reservation_id, 'status', t.status,
                'meeting_point', t.meeting_point, 'slots', t.slots, 'collect_by', t.collect_by,
                'collected_at', t.collected_at, 'handover_by', t.handover_by,
                'item_name', l.item_name, 'stall_name', v.stall_name,
                'code', (select c.code from public.tapau_codes c where c.run_id = t.id and c.member_id is null),
                'members', coalesce((
                    select json_agg(json_build_object(
                        'member_id', m.id, 'name', public.tapau_name(m.student_id), 'status', m.status,
                        'amount_due', case when m.status = 'joined' then public.tapau_amount_due(m.reservation_id) else m.amount_due end,
                        'reported', m.host_says_no_show, 'accused', m.student_says_missing, 'case_status', m.case_status) order by m.created_at)
                      from public.tapau_members m where m.run_id = t.id and m.status <> 'left'), '[]'::json))
              from public.tapau_runs t
              join public.listings l on l.id = t.listing_id
              join public.vendors v on v.id = l.vendor_id
             where t.host_id = auth.uid()
               and ((t.status = 'open' and t.collect_by > now())
                 or (t.status = 'collected' and t.handover_by is not null
                     and exists (select 1 from public.tapau_members m
                                  where m.run_id = t.id and m.status = 'collected'
                                    and (m.case_status is null or t.handover_by > now()))))
             order by t.created_at desc limit 1),
        'joined', coalesce((
            select json_agg(json_build_object(
                'member_id', m.id, 'run_id', m.run_id, 'reservation_id', m.reservation_id, 'status', m.status,
                'item_name', m.item_name, 'host_name', public.tapau_name(m.host_id),
                'meeting_point', t.meeting_point, 'collect_by', t.collect_by,
                'collected_at', t.collected_at, 'handover_by', t.handover_by,
                'amount_due', case when m.status = 'joined' then public.tapau_amount_due(m.reservation_id) else m.amount_due end,
                'reported', m.student_says_missing, 'accused', m.host_says_no_show, 'case_status', m.case_status,
                'code', (select c.code from public.tapau_codes c where c.member_id = m.id)) order by m.created_at desc)
              from public.tapau_members m join public.tapau_runs t on t.id = m.run_id
             where m.student_id = auth.uid()
               and ((m.status = 'joined' and t.status = 'open' and t.collect_by > now())
                 or (m.status = 'collected' and (m.case_status is null or t.handover_by > now())))), '[]'::json),
        -- No-show cases that still need someone to do something
        'cases', coalesce((
            select json_agg(json_build_object(
                'member_id', m.id, 'run_id', m.run_id, 'i_am_buddy', m.host_id = auth.uid(),
                'other_name', public.tapau_name(case when m.host_id = auth.uid() then m.student_id else m.host_id end),
                'item_name', m.item_name, 'meeting_point', t.meeting_point, 'status', m.case_status,
                'reason', m.case_reason, 'note', m.case_note, 'due', m.case_due, 'outcome', m.case_outcome,
                'owes', m.owes_buddy, 'amount', m.amount_due) order by m.created_at desc)
              from public.tapau_members m join public.tapau_runs t on t.id = m.run_id
             where auth.uid() in (m.host_id, m.student_id)
               and m.case_status is not null and (m.case_status <> 'resolved' or m.owes_buddy)), '[]'::json),
        'carried', (select count(*) from public.tapau_members m where m.host_id = auth.uid() and m.status = 'delivered'),
        'bonus_points', (select coalesce(sum(m.bonus_points), 0) from public.tapau_members m
                          where m.host_id = auth.uid() and m.status = 'delivered'),
        'standing', (select json_build_object('demerits', s.demerits, 'suspended', s.suspended,
                            'no_reserve_until', s.no_reserve_until, 'no_tapau_until', s.no_tapau_until,
                            'last_reason', (select p.reason from public.tapau_penalties p
                                             where p.student_id = auth.uid() and p.cleared_at is null
                                             order by p.created_at desc limit 1))
                       from public.tapau_standing(auth.uid()) s)
    ));
end;
$$;

-- ---------------------------------------------------------------------
-- 7. Vendor: group QR
-- ---------------------------------------------------------------------
-- Finds the run behind a group code and checks this stall may collect it
create or replace function public.tapau_group_run(p_code text)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare
    v_run record;
begin
    select t.id, t.status, t.collect_by, v.owner_id, v.stall_name into v_run
      from public.tapau_codes c
      join public.tapau_runs t on t.id = c.run_id
      join public.listings l on l.id = t.listing_id
      join public.vendors v on v.id = l.vendor_id
     where c.code = upper(trim(p_code)) and c.member_id is null;
    if not found then raise exception 'Group code not found.'; end if;
    if v_run.owner_id is distinct from auth.uid() then
        raise exception 'These meals are from %, not your stall.', v_run.stall_name;
    end if;
    if v_run.status = 'collected' then raise exception 'This group has already collected its meals.'; end if;
    if v_run.status = 'cancelled' then
        raise exception 'This tapau run was cancelled. Each student can use their own pass.';
    end if;
    if v_run.collect_by <= now() then
        raise exception 'The pickup time has passed. Each student can check their own pass.';
    end if;
    return v_run.id;
end;
$$;
revoke all on function public.tapau_group_run(text) from public, anon, authenticated;

-- The reservations a group scan would claim right now
create or replace function public.tapau_group_meals(p_run_id uuid)
returns table (reservation_id uuid, member_id uuid, student_id uuid, qr_token text, portions integer, amount numeric)
language sql stable security definer set search_path = public as $$
    select r.id, x.member_id, r.student_id, r.qr_token::text, coalesce(r.portions_reserved, 1)::integer,
           public.tapau_amount_due(r.id)
      from (select t.host_reservation_id as rid, null::uuid as member_id, t.created_at from public.tapau_runs t where t.id = p_run_id
            union all
            select m.reservation_id, m.id, m.created_at from public.tapau_members m
             where m.run_id = p_run_id and m.status = 'joined') x
      join public.reservations r on r.id = x.rid
     where r.status::text = 'pending' and r.pickup_deadline > now()
     order by (x.member_id is not null), x.created_at;
$$;
revoke all on function public.tapau_group_meals(uuid) from public, anon, authenticated;

create or replace function public.lookup_tapau_group(p_code text)
returns json language plpgsql stable security definer set search_path = public as $$
declare
    v_run uuid := public.tapau_group_run(p_code);
begin
    return (select json_build_object(
        'item_name', (select l.item_name from public.tapau_runs t join public.listings l on l.id = t.listing_id where t.id = v_run),
        'host_name', (select public.tapau_name(t.host_id) from public.tapau_runs t where t.id = v_run),
        'meals', json_agg(json_build_object(
            'name', public.tapau_name(g.student_id), 'is_host', g.member_id is null,
            'portions', g.portions, 'amount', g.amount)),
        'count', count(*),
        'total', coalesce(sum(g.amount), 0))
      from public.tapau_group_meals(v_run) g);
end;
$$;

create or replace function public.claim_tapau_group(p_code text, p_expected_count integer, p_byoc boolean default false)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare
    v_id     uuid := public.tapau_group_run(p_code);
    v_run    public.tapau_runs%rowtype;
    v_list   record;
    v_meal   record;
    v_ids    uuid[] := '{}';
    v_total  numeric := 0;
begin
    select * into v_run from public.tapau_runs where id = v_id for update;
    if v_run.status <> 'open' then raise exception 'This group has already collected its meals.'; end if;
    select l.vendor_id, l.expires_at, l.item_name into v_list from public.listings l where l.id = v_run.listing_id;

    if (select count(*) from public.tapau_group_meals(v_id)) is distinct from p_expected_count::bigint then
        raise exception 'Someone joined or left just now. Scan the group QR again.';
    end if;

    -- Mark the run first, so the sync trigger knows these claims belong to it
    update public.tapau_runs
       set status = 'collected', collected_at = now(),
           handover_by = least(now() + interval '60 minutes', v_list.expires_at)
     where id = v_id;

    for v_meal in select * from public.tapau_group_meals(v_id) loop
        if v_meal.member_id is not null then
            update public.tapau_members set status = 'collected', amount_due = v_meal.amount where id = v_meal.member_id;
        end if;
        -- The team's own claim check, once per meal. Any failure undoes the whole group.
        execute format('select public.verify_qr_claim(p_qr_token := %L, p_vendor_id := %L, p_byoc_verified := %L)',
                       v_meal.qr_token, v_list.vendor_id, coalesce(p_byoc, false) and v_meal.member_id is null);
        if (select r.status::text from public.reservations r where r.id = v_meal.reservation_id) is distinct from 'claimed' then
            raise exception 'One of the meals could not be verified. Nothing was collected.';
        end if;
        v_ids   := v_ids || v_meal.reservation_id;
        v_total := v_total + v_meal.amount;
    end loop;

    return (select json_build_object(
        'item_name', v_list.item_name, 'count', count(*), 'total', v_total,
        'co2_kg', coalesce(sum(r.co2_prevented_kg), 0), 'points', coalesce(sum(r.points_awarded), 0))
      from public.reservations r where r.id = any (v_ids));
end;
$$;

-- ---------------------------------------------------------------------
-- 8. Handover: buddy scans each student's code
-- ---------------------------------------------------------------------
create or replace function public.tapau_handover_member(p_code text)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare
    v_row record;
begin
    select m.id, m.host_id, m.status, t.handover_by into v_row
      from public.tapau_codes c
      join public.tapau_members m on m.id = c.member_id
      join public.tapau_runs t on t.id = m.run_id
     where c.code = upper(trim(p_code));
    if not found then raise exception 'Handover code not found.'; end if;
    if v_row.host_id is distinct from auth.uid() then raise exception 'This student is waiting for a different buddy.'; end if;
    if v_row.status = 'delivered' then raise exception 'This meal was already handed over.'; end if;
    if v_row.status <> 'collected' then raise exception 'Collect the meals from the stall first.'; end if;
    if v_row.handover_by <= now() then
        raise exception 'The safe handover time has passed. For food safety, this meal should not be eaten.';
    end if;
    return v_row.id;
end;
$$;
revoke all on function public.tapau_handover_member(text) from public, anon, authenticated;

create or replace function public.lookup_tapau_handover(p_code text)
returns json language plpgsql stable security definer set search_path = public as $$
declare
    v_id uuid := public.tapau_handover_member(p_code);
begin
    return (select json_build_object('name', public.tapau_name(m.student_id), 'item_name', m.item_name, 'amount_due', m.amount_due)
              from public.tapau_members m where m.id = v_id);
end;
$$;

create or replace function public.confirm_tapau_handover(p_code text, p_paid boolean)
returns json language plpgsql security definer set search_path = public as $$
declare
    v_id    uuid := public.tapau_handover_member(p_code);
    v_bonus constant integer := 5;
    v_m     public.tapau_members%rowtype;
begin
    select * into v_m from public.tapau_members where id = v_id for update;
    if v_m.status <> 'collected' then raise exception 'This meal was already handed over.'; end if;
    if v_m.amount_due > 0 and not coalesce(p_paid, false) then
        raise exception 'Confirm that you were paid back first.';
    end if;
    update public.tapau_members
       set status = 'delivered', delivered_at = now(), bonus_points = v_bonus,
           host_says_no_show = false, student_says_missing = false,
           case_status = null, case_reason = null, case_note = null, case_due = null, owes_buddy = false
     where id = v_id;
    update public.profiles set eco_points = coalesce(eco_points, 0) + v_bonus where id = v_m.host_id;
    return json_build_object('name', public.tapau_name(v_m.student_id), 'item_name', v_m.item_name, 'bonus', v_bonus);
end;
$$;

-- Either side can say the handover failed, from 15 minutes after collection
create or replace function public.report_tapau_miss(p_member_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
    v_row record;
begin
    select m.id, m.host_id, m.student_id, m.status, m.case_status, m.student_says_missing, t.collected_at into v_row
      from public.tapau_members m join public.tapau_runs t on t.id = m.run_id
     where m.id = p_member_id and auth.uid() in (m.host_id, m.student_id)
       for update of m;
    if not found then raise exception 'Handover not found.'; end if;
    if v_row.status <> 'collected' then raise exception 'This meal is not waiting for handover.'; end if;
    if v_row.case_status is not null then raise exception 'This missed handover is already being handled.'; end if;
    if now() < v_row.collected_at + interval '15 minutes' then
        raise exception 'Give it 15 minutes after the food is collected, then report.';
    end if;
    if auth.uid() = v_row.student_id then
        update public.tapau_members
           set first_report_at = coalesce(first_report_at, now()), student_says_missing = true
         where id = v_row.id;
    elsif v_row.student_says_missing then
        -- Each says the other wasn't there: only an admin can decide
        update public.tapau_members
           set host_says_no_show = true, case_status = 'disputed', case_reason = 'buddy_absent'
         where id = v_row.id;
    else
        update public.tapau_members
           set first_report_at = coalesce(first_report_at, now()), host_says_no_show = true,
               case_status = 'waiting', case_due = now() + interval '24 hours'
         where id = v_row.id;
    end if;
end;
$$;

-- Student: why I didn't come (after a report), or why I can't come (before one)
create or replace function public.explain_tapau_miss(p_member_id uuid, p_reason text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
    v_row  record;
    v_note text := nullif(left(trim(coalesce(p_note, '')), 200), '');
begin
    if p_reason is null or p_reason not in ('class_late', 'emergency', 'buddy_absent', 'other') then
        raise exception 'Choose a reason.';
    end if;
    if p_reason = 'other' and length(coalesce(v_note, '')) < 5 then
        raise exception 'Write a short note to explain.';
    end if;
    select m.id, m.status, m.case_status, m.case_due, m.amount_due, m.student_says_missing, t.collected_at into v_row
      from public.tapau_members m join public.tapau_runs t on t.id = m.run_id
     where m.id = p_member_id and m.student_id = auth.uid()
       for update of m;
    if not found then raise exception 'Handover not found.'; end if;
    if v_row.status = 'joined' then
        raise exception 'Your meal has not been collected yet. Cancel your reservation instead.';
    end if;
    if v_row.status <> 'collected' or v_row.case_status in ('given', 'disputed', 'resolved') or v_row.case_due < now() then
        raise exception 'This can no longer be explained.';
    end if;
    if v_row.case_status is null and v_row.student_says_missing then
        raise exception 'You already reported that you did not get this meal.';
    end if;
    if p_reason = 'buddy_absent' and now() < v_row.collected_at + interval '15 minutes' then
        raise exception 'Give your buddy 15 minutes after collecting the food.';
    end if;
    update public.tapau_members
       set case_status = 'given', case_reason = p_reason, case_note = v_note, case_due = now() + interval '24 hours',
           owes_buddy = v_row.amount_due > 0 and p_reason <> 'buddy_absent'
     where id = v_row.id;
end;
$$;

-- Buddy: accept the reason, or send it to an admin
create or replace function public.respond_tapau_reason(p_member_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
    v_row record;
begin
    select m.id, m.case_status, m.case_reason into v_row from public.tapau_members m
     where m.id = p_member_id and m.host_id = auth.uid() for update;
    if not found or v_row.case_status is distinct from 'given' then
        raise exception 'There is no reason waiting for your answer.';
    end if;
    if p_accept is null then raise exception 'Accept or dispute the reason.'; end if;
    if p_accept then
        perform public.tapau_close_case(v_row.id,
            case when v_row.case_reason = 'buddy_absent' then 'buddy_admitted' else 'accepted' end);
    else
        update public.tapau_members set case_status = 'disputed', case_due = null where id = v_row.id;
    end if;
end;
$$;

-- Buddy: the student returned the money
create or replace function public.confirm_tapau_repaid(p_member_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
    update public.tapau_members set owes_buddy = false, repaid_at = now()
     where id = p_member_id and host_id = auth.uid() and owes_buddy;
    if not found then raise exception 'Nothing is owed for this meal.'; end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 8a. Chat: one private group chat per run (the buddy + everyone who joined)
--     Open until 24 hours after the handover deadline, so a repayment can still be arranged.
-- ---------------------------------------------------------------------
create table if not exists public.tapau_messages (
    id         bigint generated always as identity primary key,
    run_id     uuid not null references public.tapau_runs(id) on delete cascade,
    sender_id  uuid not null references public.profiles(id) on delete cascade,
    body       text not null check (length(body) between 1 and 300),
    created_at timestamptz not null default now()
);
create index if not exists tapau_messages_run_idx on public.tapau_messages (run_id, id);
alter table public.tapau_messages enable row level security;
revoke all on public.tapau_messages from anon, authenticated;
grant select on public.tapau_messages to authenticated;  -- read only (needed for Realtime); RLS limits it to the run

create or replace function public.tapau_in_run(p_run_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
    select exists (select 1 from public.tapau_runs t where t.id = p_run_id and t.host_id = auth.uid())
        or exists (select 1 from public.tapau_members m
                    where m.run_id = p_run_id and m.student_id = auth.uid() and m.status <> 'left');
$$;

drop policy if exists "People in the run read its chat" on public.tapau_messages;
create policy "People in the run read its chat" on public.tapau_messages
    for select using (public.tapau_in_run(run_id));

create or replace function public.send_tapau_message(p_run_id uuid, p_body text)
returns void language plpgsql security definer set search_path = public as $$
declare
    v_uid  uuid := auth.uid();
    v_body text := trim(coalesce(p_body, ''));
begin
    if not public.tapau_in_run(p_run_id) then raise exception 'You are not in this tapau run.'; end if;
    if length(v_body) = 0 then raise exception 'Write a message first.'; end if;
    if length(v_body) > 300 then raise exception 'Keep it under 300 characters.'; end if;
    if not exists (select 1 from public.tapau_runs t
                    where t.id = p_run_id
                      and ((t.status = 'open' and t.collect_by > now())
                        or (t.status = 'collected' and t.handover_by + interval '24 hours' > now()))) then
        raise exception 'This chat has closed.';
    end if;
    if (select count(*) from public.tapau_messages c
         where c.sender_id = v_uid and c.created_at > now() - interval '1 minute') >= 15 then
        raise exception 'You are sending messages too fast. Wait a moment.';
    end if;
    insert into public.tapau_messages (run_id, sender_id, body) values (p_run_id, v_uid, v_body);
end;
$$;

create or replace function public.list_tapau_messages(p_run_id uuid)
returns json language plpgsql stable security definer set search_path = public as $$
begin
    if not public.tapau_in_run(p_run_id) then raise exception 'You are not in this tapau run.'; end if;
    return coalesce((
        select json_agg(json_build_object('id', c.id, 'mine', c.sender_id = auth.uid(), 'name', public.tapau_name(c.sender_id),
                                          'is_buddy', c.sender_id = t.host_id, 'body', c.body, 'at', c.created_at) order by c.id)
          from public.tapau_messages c join public.tapau_runs t on t.id = c.run_id
         where c.run_id = p_run_id), '[]'::json);
end;
$$;

-- ---------------------------------------------------------------------
-- 8b. Admin: see and clear demerits
-- ---------------------------------------------------------------------
create or replace function public.admin_tapau_demerits()
returns json language plpgsql volatile security definer set search_path = public as $$
begin
    if not exists (select 1 from public.profiles where id = auth.uid() and role::text = 'admin') then
        raise exception 'Admins only.';
    end if;
    perform public.tapau_settle();
    return coalesce((
        select json_agg(json_build_object(
            'student_id', x.student_id, 'name', p.full_name, 'email', p.email, 'desasiswa', p.desasiswa,
            'demerits', s.demerits, 'suspended', s.suspended,
            'no_reserve_until', s.no_reserve_until, 'no_tapau_until', s.no_tapau_until,
            'reasons', coalesce(x.reasons, '[]'::json), 'owed', x.owed) order by s.demerits desc)
          from (select w.student_id,
                       (select json_agg(tp.reason order by tp.created_at desc) from public.tapau_penalties tp
                         where tp.student_id = w.student_id and tp.cleared_at is null
                           and tp.created_at > now() - interval '90 days') as reasons,
                       (select coalesce(sum(m.amount_due), 0) from public.tapau_members m
                         where m.student_id = w.student_id and m.owes_buddy) as owed
                  from (select student_id from public.tapau_penalties
                         where cleared_at is null and created_at > now() - interval '90 days'
                        union
                        select student_id from public.tapau_members where owes_buddy) w) x
          join public.profiles p on p.id = x.student_id
          cross join lateral public.tapau_standing(x.student_id) s), '[]'::json);
end;
$$;

create or replace function public.admin_clear_tapau_demerits(p_student_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
    if not exists (select 1 from public.profiles where id = auth.uid() and role::text = 'admin') then
        raise exception 'Admins only.';
    end if;
    update public.tapau_penalties set cleared_at = now(), cleared_by = auth.uid()
     where student_id = p_student_id and cleared_at is null;
    update public.tapau_appeals set status = 'approved', decided_at = now(), decided_by = auth.uid()
     where student_id = p_student_id and status = 'pending';
    -- Way out if a buddy never confirms a repayment
    update public.tapau_members set owes_buddy = false where student_id = p_student_id and owes_buddy;
end;
$$;

create or replace function public.admin_tapau_disputes()
returns json language plpgsql stable security definer set search_path = public as $$
begin
    if not exists (select 1 from public.profiles where id = auth.uid() and role::text = 'admin') then
        raise exception 'Admins only.';
    end if;
    return coalesce((
        select json_agg(json_build_object(
            'member_id', m.id, 'item_name', m.item_name, 'meeting_point', t.meeting_point,
            'collected_at', t.collected_at, 'handover_by', t.handover_by, 'amount', m.amount_due,
            'buddy', coalesce(b.full_name, b.email), 'student', coalesce(p.full_name, p.email),
            'reason', m.case_reason, 'note', m.case_note,
            -- the run's chat is evidence: who said they were where, and when
            'chat', coalesce((select json_agg(json_build_object('name', public.tapau_name(c.sender_id), 'body', c.body, 'at', c.created_at)
                                              order by c.created_at, c.id)
                                from public.tapau_messages c where c.run_id = t.id), '[]'::json)) order by t.collected_at)
          from public.tapau_members m
          join public.tapau_runs t on t.id = m.run_id
          join public.profiles b on b.id = m.host_id
          join public.profiles p on p.id = m.student_id
         where m.case_status = 'disputed'), '[]'::json);
end;
$$;

-- p_decision: 'accept' the reason, 'reject' it, or 'buddy' = the buddy was at fault
create or replace function public.admin_decide_tapau_dispute(p_member_id uuid, p_decision text)
returns void language plpgsql security definer set search_path = public as $$
begin
    if not exists (select 1 from public.profiles where id = auth.uid() and role::text = 'admin') then
        raise exception 'Admins only.';
    end if;
    if p_decision is null or p_decision not in ('accept', 'reject', 'buddy') then raise exception 'Unknown decision.'; end if;
    perform 1 from public.tapau_members where id = p_member_id and case_status = 'disputed' for update;
    if not found then raise exception 'This dispute was already decided.'; end if;
    perform public.tapau_close_case(p_member_id,
        case p_decision when 'accept' then 'accepted' when 'reject' then 'rejected' else 'buddy_fault' end);
end;
$$;

-- ---------------------------------------------------------------------
-- 8c. Appeals: a suspended student asks for the account back, an admin decides
-- ---------------------------------------------------------------------
create table if not exists public.tapau_appeals (
    id         uuid primary key default gen_random_uuid(),
    student_id uuid not null references public.profiles(id) on delete cascade,
    message    text not null check (length(message) between 10 and 500),
    status     text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
    admin_note text,
    created_at timestamptz not null default now(),
    decided_at timestamptz,
    decided_by uuid
);
create unique index if not exists tapau_appeals_one_pending on public.tapau_appeals (student_id) where status = 'pending';
alter table public.tapau_appeals enable row level security;
revoke all on public.tapau_appeals from anon, authenticated;
grant select on public.tapau_appeals to authenticated;
drop policy if exists "Students see their own appeals" on public.tapau_appeals;
create policy "Students see their own appeals" on public.tapau_appeals
    for select using (student_id = auth.uid());

create or replace function public.submit_tapau_appeal(p_message text)
returns void language plpgsql security definer set search_path = public as $$
declare
    v_uid  uuid := auth.uid();
    v_msg  text := trim(coalesce(p_message, ''));
    v_last timestamptz;
begin
    if v_uid is null then raise exception 'Please log in again.'; end if;
    if not (select s.suspended from public.tapau_standing(v_uid) s) then
        raise exception 'Your account is not suspended.';
    end if;
    if length(v_msg) < 10 then raise exception 'Explain in at least a few words why your account should be reinstated.'; end if;
    if length(v_msg) > 500 then raise exception 'Keep it under 500 characters.'; end if;
    if exists (select 1 from public.tapau_appeals where student_id = v_uid and status = 'pending') then
        raise exception 'Your appeal is already waiting for an admin.';
    end if;
    select max(decided_at) into v_last from public.tapau_appeals where student_id = v_uid and status = 'rejected';
    if v_last > now() - interval '3 days' then
        raise exception 'You can appeal again on %.',
            to_char((v_last + interval '3 days') at time zone 'Asia/Kuala_Lumpur', 'FMDD Mon, FMHH12:MI am');
    end if;
    insert into public.tapau_appeals (student_id, message) values (v_uid, v_msg);
end;
$$;

-- Everything an admin needs to check the appeal against the terms
create or replace function public.admin_tapau_appeals()
returns json language plpgsql stable security definer set search_path = public as $$
begin
    if not exists (select 1 from public.profiles where id = auth.uid() and role::text = 'admin') then
        raise exception 'Admins only.';
    end if;
    return coalesce((
        select json_agg(json_build_object(
            'appeal_id', a.id, 'name', coalesce(p.full_name, p.email), 'email', p.email, 'desasiswa', p.desasiswa,
            'message', a.message, 'sent_at', a.created_at,
            'owed', (select coalesce(sum(m.amount_due), 0) from public.tapau_members m
                      where m.student_id = a.student_id and m.owes_buddy),
            'delivered', (select count(*) from public.tapau_members m
                           where m.status = 'delivered' and a.student_id in (m.student_id, m.host_id)),
            'earlier_appeals', (select count(*) from public.tapau_appeals e
                                 where e.student_id = a.student_id and e.status <> 'pending'),
            'history', coalesce((select json_agg(json_build_object(
                                    'at', tp.created_at, 'reason', tp.reason, 'demerits', tp.demerits,
                                    'item_name', m.item_name, 'student_reason', m.case_reason, 'student_note', m.case_note)
                                    order by tp.created_at desc)
                                   from public.tapau_penalties tp
                                   left join public.tapau_members m on m.id = tp.member_id and m.student_id = tp.student_id
                                  where tp.student_id = a.student_id and tp.cleared_at is null
                                    and tp.created_at > now() - interval '90 days'), '[]'::json)) order by a.created_at)
          from public.tapau_appeals a join public.profiles p on p.id = a.student_id
         where a.status = 'pending'), '[]'::json);
end;
$$;

-- Approve = reinstate: the offences are cleared, but a meal that is still unpaid stays owed.
create or replace function public.admin_decide_tapau_appeal(p_appeal_id uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
    v_student uuid;
    v_note    text := nullif(left(trim(coalesce(p_note, '')), 300), '');
begin
    if not exists (select 1 from public.profiles where id = auth.uid() and role::text = 'admin') then
        raise exception 'Admins only.';
    end if;
    if p_approve is null then raise exception 'Approve or reject the appeal.'; end if;
    if not p_approve and v_note is null then raise exception 'Tell the student why the appeal is rejected.'; end if;
    update public.tapau_appeals
       set status = case when p_approve then 'approved' else 'rejected' end,
           admin_note = v_note, decided_at = now(), decided_by = auth.uid()
     where id = p_appeal_id and status = 'pending'
    returning student_id into v_student;
    if v_student is null then raise exception 'This appeal was already decided.'; end if;
    if p_approve then
        update public.tapau_penalties set cleared_at = now(), cleared_by = auth.uid()
         where student_id = v_student and cleared_at is null;
    end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 9. Permissions + Realtime
-- ---------------------------------------------------------------------
do $$
declare
    f text;
begin
    foreach f in array array[
        'offer_tapau(uuid, integer, text)', 'join_tapau(uuid)', 'cancel_tapau(uuid)', 'list_tapau_runs()', 'my_tapau()',
        'lookup_tapau_group(text)', 'claim_tapau_group(text, integer, boolean)',
        'lookup_tapau_handover(text)', 'confirm_tapau_handover(text, boolean)', 'report_tapau_miss(uuid)',
        'tapau_in_run(uuid)', 'send_tapau_message(uuid, text)', 'list_tapau_messages(uuid)',
        'explain_tapau_miss(uuid, text, text)', 'respond_tapau_reason(uuid, boolean)', 'confirm_tapau_repaid(uuid)',
        'submit_tapau_appeal(text)', 'admin_tapau_appeals()', 'admin_decide_tapau_appeal(uuid, boolean, text)',
        'admin_tapau_disputes()', 'admin_decide_tapau_dispute(uuid, text)', 'admin_tapau_demerits()', 'admin_clear_tapau_demerits(uuid)'
    ] loop
        execute 'revoke all on function public.' || f || ' from public, anon';
        execute 'grant execute on function public.' || f || ' to authenticated';
    end loop;

    foreach f in array array['tapau_runs', 'tapau_members', 'tapau_messages'] loop
        if not exists (select 1 from pg_publication_tables
                        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = f) then
            execute 'alter publication supabase_realtime add table public.' || f;
        end if;
    end loop;
end $$;

notify pgrst, 'reload schema';
