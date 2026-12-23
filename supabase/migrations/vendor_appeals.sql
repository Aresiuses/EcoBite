-- =====================================================================
-- EcoBite v1.3 – Stall appeals, and a fix for stalls stuck on hold
-- Run once in Supabase Dashboard -> SQL Editor. Safe to re-run.
-- Needs food_safety_demerits.sql and tapau_buddy.sql to have been run first.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Fix: upholding the last report must also end the "pending review" hold
--    (same function as in food_safety_demerits.sql; only the "lift a hold" rule changed)
-- ---------------------------------------------------------------------
create or replace function public.admin_review_report(
    p_report_id public.quality_reports.id%type,
    p_decision  text,
    p_note      text default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
    v_uid         uuid := auth.uid();
    v_vendor_id   uuid;
    v_issue       text;
    v_status      text;
    v_added       integer := 0;
    v_active      integer;
    v_settings    json := public.demerit_settings();
    v_suspend_at  integer;
    v_suspended   boolean;
    v_reason      text;
    v_open_left   integer;
    v_open_reporters integer;
begin
    if not public.is_admin() then
        raise exception 'Admins only';
    end if;
    if p_decision not in ('upheld', 'dismissed') then
        raise exception 'Decision must be upheld or dismissed';
    end if;

    select vendor_id, issue_type::text, status::text
      into v_vendor_id, v_issue, v_status
      from public.quality_reports
     where id = p_report_id
       for update;

    if not found then
        raise exception 'Report not found';
    end if;
    if v_status <> 'open' then
        raise exception 'This report was already reviewed.';
    end if;

    -- Two separate statements with literal values so this works whether
    -- quality_reports.status is text or an enum.
    if p_decision = 'upheld' then
        update public.quality_reports
           set status = 'upheld', reviewed_by = v_uid, reviewed_at = now(), admin_note = p_note
         where id = p_report_id;

        v_added := public.demerit_points_for(v_issue);
        insert into public.vendor_demerits (vendor_id, report_id, issue_type, points, created_by)
        values (v_vendor_id, p_report_id::text, v_issue, v_added, v_uid)
        on conflict (report_id) do nothing;
    else
        update public.quality_reports
           set status = 'dismissed', reviewed_by = v_uid, reviewed_at = now(), admin_note = p_note
         where id = p_report_id;
    end if;

    v_active     := public.vendor_active_demerits(v_vendor_id);
    v_suspend_at := (v_settings->>'suspend_at')::int;

    select is_suspended, suspension_reason
      into v_suspended, v_reason
      from public.vendors
     where id = v_vendor_id
       for update;

    select count(*), count(distinct reporter_id) filter (where created_at > now() - interval '30 days')
      into v_open_left, v_open_reporters
      from public.quality_reports
     where vendor_id = v_vendor_id and status::text = 'open';

    if v_active >= v_suspend_at then
        -- Over the limit: suspend (or keep suspended) because of demerits.
        update public.vendors
           set is_suspended = true,
               suspension_reason = 'demerits',
               suspended_at = coalesce(case when coalesce(v_suspended, false) then suspended_at end, now())
         where id = v_vendor_id;
        v_suspended := true;
        v_reason := 'demerits';
    elsif coalesce(v_suspended, false)
          and coalesce(v_reason, '') <> 'demerits'
          and v_open_reporters < 2 then
        -- Lift a "pending review" hold once fewer than 2 different students have open reports
        -- (last 30 days), if under the demerit limit. Upheld reports count as reviewed too:
        -- before v1.3 only a dismissal lifted the hold, so a stall could stay stuck after its review.
        update public.vendors
           set is_suspended = false, suspension_reason = null, suspended_at = null
         where id = v_vendor_id;
        v_suspended := false;
        v_reason := null;
    end if;

    return json_build_object(
        'decision',       p_decision,
        'points_added',   v_added,
        'active_points',  v_active,
        'warning_at',     (v_settings->>'warning_at')::int,
        'suspend_at',     v_suspend_at,
        'is_suspended',   coalesce(v_suspended, false),
        'suspension_reason', v_reason,
        'open_reports_left', v_open_left
    );
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Appeals
-- ---------------------------------------------------------------------
create table if not exists public.vendor_appeals (
    id         uuid primary key default gen_random_uuid(),
    vendor_id  uuid not null references public.vendors(id) on delete cascade,
    message    text not null check (length(message) between 10 and 500),
    status     text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
    admin_note text,
    created_at timestamptz not null default now(),
    decided_at timestamptz,
    decided_by uuid
);
create unique index if not exists vendor_appeals_one_pending on public.vendor_appeals (vendor_id) where status = 'pending';
alter table public.vendor_appeals enable row level security;
revoke all on public.vendor_appeals from anon, authenticated;
grant select on public.vendor_appeals to authenticated;
drop policy if exists "Stalls see their own appeals" on public.vendor_appeals;
create policy "Stalls see their own appeals" on public.vendor_appeals
    for select using (exists (select 1 from public.vendors v where v.id = vendor_id and v.owner_id = auth.uid()));

create or replace function public.submit_vendor_appeal(p_message text)
returns void language plpgsql security definer set search_path = public as $$
declare
    v_vendor record;
    v_msg    text := trim(coalesce(p_message, ''));
    v_last   timestamptz;
begin
    select id, coalesce(is_suspended, false) as closed into v_vendor
      from public.vendors where owner_id = auth.uid() limit 1;
    if not found then raise exception 'Set up your stall first.'; end if;
    if not v_vendor.closed then raise exception 'Your stall is not suspended or on hold.'; end if;
    if length(v_msg) < 10 then raise exception 'Explain in at least a few words what happened or what you have fixed.'; end if;
    if length(v_msg) > 500 then raise exception 'Keep it under 500 characters.'; end if;
    if exists (select 1 from public.vendor_appeals where vendor_id = v_vendor.id and status = 'pending') then
        raise exception 'Your appeal is already waiting for an admin.';
    end if;
    select max(decided_at) into v_last from public.vendor_appeals where vendor_id = v_vendor.id and status = 'rejected';
    if v_last > now() - interval '3 days' then
        raise exception 'You can appeal again on %.',
            to_char((v_last + interval '3 days') at time zone 'Asia/Kuala_Lumpur', 'FMDD Mon, FMHH12:MI am');
    end if;
    insert into public.vendor_appeals (vendor_id, message) values (v_vendor.id, v_msg);
end;
$$;

create or replace function public.admin_vendor_appeals()
returns json language plpgsql stable security definer set search_path = public as $$
begin
    if not public.is_admin() then raise exception 'Admins only'; end if;
    return coalesce((
        select json_agg(json_build_object(
            'appeal_id', a.id, 'stall_name', v.stall_name, 'campus_hub', v.campus_hub,
            'owner_email', (select p.email from public.profiles p where p.id = v.owner_id),
            'message', a.message, 'sent_at', a.created_at,
            'over_limit', coalesce(v.suspension_reason, '') = 'demerits',
            'points', public.vendor_active_demerits(v.id),
            'suspend_at', (public.demerit_settings()->>'suspend_at')::int,
            'open_reports', (select count(*) from public.quality_reports q where q.vendor_id = v.id and q.status::text = 'open'),
            'earlier_appeals', (select count(*) from public.vendor_appeals e where e.vendor_id = v.id and e.status <> 'pending'),
            'reports', coalesce((
                select json_agg(json_build_object('at', q.created_at, 'issue_type', q.issue_type::text,
                                                  'description', q.description, 'status', q.status::text)
                                order by q.created_at desc)
                  from public.quality_reports q
                 where q.vendor_id = v.id and q.created_at > now() - interval '90 days'), '[]'::json)) order by a.created_at)
          from public.vendor_appeals a join public.vendors v on v.id = a.vendor_id
         where a.status = 'pending'), '[]'::json);
end;
$$;

-- Approve: a hold is lifted and the stall keeps its points; a suspension at the limit is reinstated
-- the usual way, which restarts the points from 0 (otherwise it would be suspended again at once).
create or replace function public.admin_decide_vendor_appeal(p_appeal_id uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
    v_vendor uuid;
    v_note   text := nullif(left(trim(coalesce(p_note, '')), 300), '');
begin
    if not public.is_admin() then raise exception 'Admins only'; end if;
    if p_approve is null then raise exception 'Approve or reject the appeal.'; end if;
    if not p_approve and v_note is null then raise exception 'Tell the vendor why the appeal is rejected.'; end if;
    update public.vendor_appeals
       set status = case when p_approve then 'approved' else 'rejected' end,
           admin_note = v_note, decided_at = now(), decided_by = auth.uid()
     where id = p_appeal_id and status = 'pending'
    returning vendor_id into v_vendor;
    if v_vendor is null then raise exception 'This appeal was already decided.'; end if;
    if p_approve then
        if public.vendor_active_demerits(v_vendor) >= (public.demerit_settings()->>'suspend_at')::int then
            perform public.admin_reinstate_vendor(v_vendor);
        else
            update public.vendors set is_suspended = false, suspension_reason = null, suspended_at = null where id = v_vendor;
        end if;
    end if;
end;
$$;

-- A stall that reopens another way (reports reviewed, Reinstate button) no longer needs its appeal
create or replace function public.vendors_close_appeal()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    if coalesce(old.is_suspended, false) and not coalesce(new.is_suspended, false) then
        update public.vendor_appeals set status = 'approved', decided_at = now(), decided_by = auth.uid()
         where vendor_id = new.id and status = 'pending';
    end if;
    return new;
end;
$$;
drop trigger if exists vendors_close_appeal on public.vendors;
create trigger vendors_close_appeal after update on public.vendors
    for each row execute function public.vendors_close_appeal();

revoke all on function public.submit_vendor_appeal(text) from public, anon;
revoke all on function public.admin_vendor_appeals() from public, anon;
revoke all on function public.admin_decide_vendor_appeal(uuid, boolean, text) from public, anon;
grant execute on function public.submit_vendor_appeal(text) to authenticated;
grant execute on function public.admin_vendor_appeals() to authenticated;
grant execute on function public.admin_decide_vendor_appeal(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Release stalls that are already stuck: reviewed, under the limit, fewer than 2 students waiting
-- ---------------------------------------------------------------------
update public.vendors v
   set is_suspended = false, suspension_reason = null, suspended_at = null
 where coalesce(v.is_suspended, false)
   and coalesce(v.suspension_reason, '') <> 'demerits'
   and public.vendor_active_demerits(v.id) < (public.demerit_settings()->>'suspend_at')::int
   and exists (select 1 from public.quality_reports q where q.vendor_id = v.id and q.status::text <> 'open')
   and (select count(distinct q.reporter_id) from public.quality_reports q
         where q.vendor_id = v.id and q.status::text = 'open' and q.created_at > now() - interval '30 days') < 2;

-- ---------------------------------------------------------------------
-- 4. Count stall appeals on the admin Overview (same as admin_panel.sql)
-- ---------------------------------------------------------------------
create or replace function public.admin_overview()
returns json language plpgsql stable security definer set search_path = public as $$
declare
    v_month timestamptz := date_trunc('month', now() at time zone 'Asia/Kuala_Lumpur') at time zone 'Asia/Kuala_Lumpur';
begin
    if not exists (select 1 from public.profiles where id = auth.uid() and role::text = 'admin') then
        raise exception 'Admins only.';
    end if;
    return json_build_object(
        'food_reports',     (select count(*) from public.quality_reports where status::text = 'open'),
        'tapau_disputes',   (select count(*) from public.tapau_members where case_status = 'disputed'),
        'appeals',          (select count(*) from public.tapau_appeals where status = 'pending')
                              + (select count(*) from public.vendor_appeals where status = 'pending'),
        'refunds',          (select count(*) from public.refund_requests where status = 'pending'),
        'stalls_suspended', (select count(*) from public.vendors where coalesce(is_suspended, false)),
        'meals_month',      (select coalesce(sum(portions_reserved), 0) from public.reservations
                              where status::text = 'claimed' and claimed_at >= v_month),
        'co2_month',        (select coalesce(sum(co2_prevented_kg), 0) from public.reservations
                              where status::text = 'claimed' and claimed_at >= v_month),
        'tapau_month',      (select count(*) from public.tapau_members where status = 'delivered' and delivered_at >= v_month),
        'subscribers',      (select count(distinct student_id) from public.subscriptions
                              where status = 'active' and starts_at <= now() and ends_at > now()),
        'payforward_pool',  public.payforward_balance()
    );
end;
$$;
revoke all on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;

notify pgrst, 'reload schema';
