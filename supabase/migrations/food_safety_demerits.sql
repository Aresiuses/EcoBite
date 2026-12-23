-- =====================================================================
-- EcoBite v1.1 – Graduated demerit points for upheld complaints (supervisor feedback #3)
-- Run once in Supabase Dashboard -> SQL Editor. Safe to re-run.
--
-- Before: an upheld quality report could suspend a stall straight away.
-- Now:    each upheld report adds demerit points based on how serious it was.
--         Points count for 90 days. A stall is warned at 3 points and
--         suspended only when it reaches 6. An admin can reinstate a stall,
--         which starts its count again from zero.
--
--   Issue type        Points
--   foreign_object      3
--   spoiled             3
--   undercooked         2
--   wrong_item          1
--   other               1
--
-- The precautionary hold that fires when several students report the same stall
-- (existing food-safety trigger on quality_reports) is NOT changed. When an admin
-- clears the last open report, that hold is lifted unless the stall is over the
-- demerit limit.
--
-- This file REPLACES public.admin_review_report(). Compared with the original
-- (Matteus's version, copied from Supabase on 19 Dec 2026) it keeps:
--   * the is_admin() check and the upheld/dismissed validation
--   * writing admin_note, reviewed_by, reviewed_at on the report
--   * lifting a precautionary hold on dismissal when fewer than 2 different students
--     have open reports on the stall in the last 30 days
-- and changes:
--   * "upheld" no longer suspends straight away: it adds demerit points, and the
--     stall is suspended only when it reaches the limit
--   * it returns a summary (points added, total, suspended?) instead of nothing
--
-- Stalls that the OLD version already suspended stay suspended. An admin can
-- reinstate them from the Reports tab (they appear under "Stall demerits").
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Rules (edit the numbers here to tune the system)
-- ---------------------------------------------------------------------
create or replace function public.demerit_points_for(p_issue_type text)
returns integer
language sql
immutable
as $$
    select case lower(coalesce(p_issue_type, 'other'))
        when 'foreign_object' then 3
        when 'spoiled'        then 3
        when 'undercooked'    then 2
        when 'wrong_item'     then 1
        else 1
    end;
$$;

create or replace function public.demerit_settings()
returns json
language sql
immutable
as $$
    select json_build_object(
        'warning_at',       3,   -- show a warning to the stall
        'suspend_at',       6,   -- suspend the stall
        'window_days',      90   -- points older than this no longer count
    );
$$;

-- ---------------------------------------------------------------------
-- 2. Columns and the demerit ledger
-- ---------------------------------------------------------------------
alter table public.vendors add column if not exists suspension_reason text;        -- 'demerits' | 'pending_review' | null
alter table public.vendors add column if not exists suspended_at      timestamptz;
alter table public.vendors add column if not exists demerit_reset_at  timestamptz;  -- set when an admin reinstates

alter table public.quality_reports add column if not exists reviewed_by  uuid references public.profiles(id) on delete set null;
alter table public.quality_reports add column if not exists reviewed_at  timestamptz;
alter table public.quality_reports add column if not exists admin_note   text;

create table if not exists public.vendor_demerits (
    id          uuid primary key default gen_random_uuid(),
    vendor_id   uuid not null references public.vendors(id) on delete cascade,
    report_id   text not null unique,           -- quality_reports.id (stored as text: works for uuid or bigint ids)
    issue_type  text,
    points      integer not null check (points > 0),
    created_at  timestamptz not null default now(),
    created_by  uuid references public.profiles(id) on delete set null
);

create index if not exists vendor_demerits_vendor_idx on public.vendor_demerits (vendor_id, created_at desc);

alter table public.vendor_demerits enable row level security;
grant select on public.vendor_demerits to authenticated;

do $$
begin
    if not exists (select 1 from pg_policies
                   where tablename = 'vendor_demerits' and policyname = 'Stalls see their own demerits') then
        create policy "Stalls see their own demerits" on public.vendor_demerits
            for select using (exists (select 1 from public.vendors v where v.id = vendor_id and v.owner_id = auth.uid()));
    end if;
    if not exists (select 1 from pg_policies
                   where tablename = 'vendor_demerits' and policyname = 'Admins see all demerits') then
        create policy "Admins see all demerits" on public.vendor_demerits
            for select using (public.is_admin());
    end if;
end $$;

-- ---------------------------------------------------------------------
-- 3. Active points for one stall (inside the window, after the last reset)
-- ---------------------------------------------------------------------
create or replace function public.vendor_active_demerits(p_vendor_id uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
    select coalesce(sum(d.points), 0)::integer
      from public.vendor_demerits d
      join public.vendors v on v.id = d.vendor_id
     where d.vendor_id = p_vendor_id
       and d.created_at > now() - make_interval(days => (public.demerit_settings()->>'window_days')::int)
       and d.created_at > coalesce(v.demerit_reset_at, '-infinity'::timestamptz);
$$;

revoke all on function public.vendor_active_demerits(uuid) from public, anon;

-- ---------------------------------------------------------------------
-- 4. Admin review (replaces the old version)
-- ---------------------------------------------------------------------
do $$
declare
    f record;
begin
    for f in
        select p.oid::regprocedure as sig
          from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.proname = 'admin_review_report'
    loop
        execute 'drop function ' || f.sig;
    end loop;
end $$;

create function public.admin_review_report(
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

do $$
declare
    f record;
begin
    for f in
        select p.oid::regprocedure as sig
          from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.proname = 'admin_review_report'
    loop
        execute 'revoke all on function ' || f.sig || ' from public, anon';
        execute 'grant execute on function ' || f.sig || ' to authenticated';
    end loop;
end $$;

-- ---------------------------------------------------------------------
-- 5. Admin reinstates a suspended stall (clean slate)
-- ---------------------------------------------------------------------
create or replace function public.admin_reinstate_vendor(p_vendor_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    if not public.is_admin() then
        raise exception 'Admins only';
    end if;
    update public.vendors
       set is_suspended = false,
           suspension_reason = null,
           suspended_at = null,
           demerit_reset_at = now()
     where id = p_vendor_id;
    if not found then
        raise exception 'Stall not found.';
    end if;
end;
$$;

revoke all on function public.admin_reinstate_vendor(uuid) from public, anon;
grant execute on function public.admin_reinstate_vendor(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Status for the stall's own screen, or for an admin (any stall)
-- ---------------------------------------------------------------------
create or replace function public.vendor_demerit_status(p_vendor_id uuid default null)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_uid       uuid := auth.uid();
    v_vendor    public.vendors%rowtype;
    v_is_admin  boolean;
    v_settings  json := public.demerit_settings();
    v_recent    json;
begin
    select public.is_admin() into v_is_admin;

    if p_vendor_id is null then
        select * into v_vendor from public.vendors where owner_id = v_uid limit 1;
    else
        select * into v_vendor from public.vendors where id = p_vendor_id;
    end if;

    if v_vendor.id is null then
        return null;
    end if;
    if v_vendor.owner_id <> v_uid and not v_is_admin then
        raise exception 'Not allowed.';
    end if;

    select coalesce(json_agg(json_build_object(
               'points', d.points, 'issue_type', d.issue_type, 'created_at', d.created_at,
               'expires_at', d.created_at + make_interval(days => (v_settings->>'window_days')::int))
             order by d.created_at desc), '[]'::json)
      into v_recent
      from public.vendor_demerits d
     where d.vendor_id = v_vendor.id
       and d.created_at > now() - make_interval(days => (v_settings->>'window_days')::int)
       and d.created_at > coalesce(v_vendor.demerit_reset_at, '-infinity'::timestamptz);

    return json_build_object(
        'vendor_id',         v_vendor.id,
        'stall_name',        v_vendor.stall_name,
        'active_points',     public.vendor_active_demerits(v_vendor.id),
        'warning_at',        (v_settings->>'warning_at')::int,
        'suspend_at',        (v_settings->>'suspend_at')::int,
        'window_days',       (v_settings->>'window_days')::int,
        'is_suspended',      coalesce(v_vendor.is_suspended, false),
        'suspension_reason', v_vendor.suspension_reason,
        'recent',            v_recent
    );
end;
$$;

revoke all on function public.vendor_demerit_status(uuid) from public, anon;
grant execute on function public.vendor_demerit_status(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 7. Admin overview: every stall that has points or is suspended
-- ---------------------------------------------------------------------
create or replace function public.admin_vendor_demerits()
returns table (
    vendor_id         uuid,
    stall_name        text,
    campus_hub        text,
    active_points     integer,
    is_suspended      boolean,
    suspension_reason text,
    suspended_at      timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
    if not public.is_admin() then
        raise exception 'Admins only';
    end if;

    return query
    select v.id, v.stall_name::text, v.campus_hub::text,
           public.vendor_active_demerits(v.id),
           coalesce(v.is_suspended, false), v.suspension_reason, v.suspended_at
      from public.vendors v
     where coalesce(v.is_suspended, false)
        or public.vendor_active_demerits(v.id) > 0
     order by coalesce(v.is_suspended, false) desc, public.vendor_active_demerits(v.id) desc;
end;
$$;

revoke all on function public.admin_vendor_demerits() from public, anon;
grant execute on function public.admin_vendor_demerits() to authenticated;
