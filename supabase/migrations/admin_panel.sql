-- =====================================================================
-- EcoBite v1.3 – Admin Panel overview
-- Run once in Supabase Dashboard -> SQL Editor, after tapau_buddy.sql and vendor_appeals.sql. Safe to re-run.
-- Read-only: counts of everything waiting for an admin, plus this month's figures.
-- =====================================================================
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
