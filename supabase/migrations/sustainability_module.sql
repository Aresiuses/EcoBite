-- =====================================================================
-- EcoBite – Sustainability Module (Module 3) migration
-- Run once in Supabase Dashboard -> SQL Editor. Safe to re-run.
--
-- Covers:
--   UC-SU02  Personal impact dashboard     -> view  sustainability_summary
--   UC-SU03  Points balance & history      -> reservations.points_awarded + reward_redemptions
--   UC-SU04  Browse redemption store       -> table reward_store
--   UC-SU05  Redeem points                 -> rpc   redeem_reward(p_reward_id)
--   UC-SU06  Check balance before redeem   -> inside redeem_reward
--   UC-SU07  Desasiswa leaderboard         -> view  desasiswa_leaderboard
--   UC-SU08  Manage reward items           -> RLS: admins (all) + vendors (their own offers)
--
-- If reward_store / reward_redemptions already exist, existing rows are kept;
-- only missing columns are added. The two views are rebuilt (views hold no data).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Reward store (UC-SU04, UC-SU08)
-- ---------------------------------------------------------------------
create table if not exists public.reward_store (
    id          uuid primary key default gen_random_uuid(),
    created_at  timestamptz not null default now()
);

alter table public.reward_store add column if not exists title        text;
alter table public.reward_store add column if not exists description  text;
alter table public.reward_store add column if not exists category     text    default 'voucher';  -- voucher | container | merch | other
alter table public.reward_store add column if not exists points_cost  integer default 50;
alter table public.reward_store add column if not exists stock        integer default 10;          -- null = unlimited
alter table public.reward_store add column if not exists vendor_id    uuid references public.vendors(id) on delete set null;
alter table public.reward_store add column if not exists is_active    boolean default true;

-- ---------------------------------------------------------------------
-- 2. Redemptions (UC-SU03, UC-SU05)
-- ---------------------------------------------------------------------
create table if not exists public.reward_redemptions (
    id          uuid primary key default gen_random_uuid(),
    created_at  timestamptz not null default now()
);

alter table public.reward_redemptions add column if not exists student_id      uuid references public.profiles(id) on delete cascade;
alter table public.reward_redemptions add column if not exists reward_id       uuid references public.reward_store(id) on delete set null;
alter table public.reward_redemptions add column if not exists points_spent    integer;
alter table public.reward_redemptions add column if not exists redemption_code text;
alter table public.reward_redemptions add column if not exists status          text default 'issued';  -- issued | used

-- ---------------------------------------------------------------------
-- 3. Row-Level Security
-- ---------------------------------------------------------------------
alter table public.reward_store       enable row level security;
alter table public.reward_redemptions enable row level security;

-- Table privileges (RLS below decides which rows). Students never insert redemptions directly.
grant select, insert, update, delete on public.reward_store to authenticated;
grant select on public.reward_redemptions to authenticated;

do $$
begin
    -- Everyone signed in can browse the store
    if not exists (select 1 from pg_policies
                   where tablename = 'reward_store' and policyname = 'Signed-in users can view rewards') then
        create policy "Signed-in users can view rewards" on public.reward_store
            for select using (auth.role() = 'authenticated');
    end if;

    -- Admins manage every reward (UC-SU08)
    if not exists (select 1 from pg_policies
                   where tablename = 'reward_store' and policyname = 'Admins manage rewards') then
        create policy "Admins manage rewards" on public.reward_store
            for all
            using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'))
            with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));
    end if;

    -- Vendors manage only the offers tied to their own stall (UC-SU08)
    if not exists (select 1 from pg_policies
                   where tablename = 'reward_store' and policyname = 'Vendors manage their own reward offers') then
        create policy "Vendors manage their own reward offers" on public.reward_store
            for all
            using (exists (select 1 from public.vendors v where v.id = vendor_id and v.owner_id = auth.uid()))
            with check (exists (select 1 from public.vendors v where v.id = vendor_id and v.owner_id = auth.uid()));
    end if;

    -- Students see only their own redemptions. Inserts happen through redeem_reward() only.
    if not exists (select 1 from pg_policies
                   where tablename = 'reward_redemptions' and policyname = 'Students view their own redemptions') then
        create policy "Students view their own redemptions" on public.reward_redemptions
            for select using (auth.uid() = student_id);
    end if;

    -- Vendors can see redemptions of their own offers (to honour the voucher code at the counter)
    if not exists (select 1 from pg_policies
                   where tablename = 'reward_redemptions' and policyname = 'Vendors view redemptions of their offers') then
        create policy "Vendors view redemptions of their offers" on public.reward_redemptions
            for select using (exists (
                select 1 from public.reward_store r
                join public.vendors v on v.id = r.vendor_id
                where r.id = reward_id and v.owner_id = auth.uid()
            ));
    end if;
end $$;

-- ---------------------------------------------------------------------
-- 4. Atomic redemption RPC (UC-SU05 + UC-SU06)
--    Locks the student's row and the reward row so two taps / two phones
--    can never spend the same points or the last item twice.
-- ---------------------------------------------------------------------
create or replace function public.redeem_reward(p_reward_id uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
    v_uid      uuid := auth.uid();
    v_title    text;
    v_cost     integer;
    v_stock    integer;
    v_active   boolean;
    v_balance  integer;
    v_code     text;
    v_id       uuid;
begin
    if v_uid is null then
        raise exception 'Please log in again.';
    end if;

    select title, points_cost, stock, coalesce(is_active, true)
      into v_title, v_cost, v_stock, v_active
      from public.reward_store
     where id = p_reward_id
       for update;

    if not found or not v_active then
        raise exception 'This reward is no longer available.';
    end if;
    if v_stock is not null and v_stock <= 0 then
        raise exception 'Sorry, this reward is out of stock.';
    end if;

    select coalesce(eco_points, 0)::integer
      into v_balance
      from public.profiles
     where id = v_uid
       for update;

    -- UC-SU06: check balance before approving
    if v_balance < v_cost then
        raise exception 'Not enough points: you have % and need %.', v_balance, v_cost;
    end if;

    update public.profiles
       set eco_points = coalesce(eco_points, 0) - v_cost
     where id = v_uid;

    update public.reward_store
       set stock = stock - 1
     where id = p_reward_id
       and stock is not null;

    v_code := 'EB-' || upper(substr(md5(gen_random_uuid()::text), 1, 6));

    insert into public.reward_redemptions (student_id, reward_id, points_spent, redemption_code, status)
    values (v_uid, p_reward_id, v_cost, v_code, 'issued')
    returning id into v_id;

    return json_build_object(
        'redemption_id', v_id,
        'reward_title',  v_title,
        'code',          v_code,
        'points_spent',  v_cost,
        'new_balance',   v_balance - v_cost
    );
end;
$$;

revoke all on function public.redeem_reward(uuid) from public, anon;
grant execute on function public.redeem_reward(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Views (rebuilt every run — they hold no data)
-- ---------------------------------------------------------------------
do $$
begin
    if exists (select 1 from pg_views where schemaname = 'public' and viewname = 'sustainability_summary') then
        execute 'drop view public.sustainability_summary';
    end if;
    if exists (select 1 from pg_views where schemaname = 'public' and viewname = 'desasiswa_leaderboard') then
        execute 'drop view public.desasiswa_leaderboard';
    end if;
end $$;

-- UC-SU02: one row for the logged-in student.
-- security_invoker = on -> runs with the student's own RLS, so nobody can read someone else's totals.
create view public.sustainability_summary
with (security_invoker = on) as
select
    p.id                                                                     as student_id,
    p.desasiswa,
    coalesce(p.eco_points, 0)::integer                                       as points_balance,
    count(r.id)                                                              as meals_rescued,
    coalesce(sum(r.portions_reserved * l.weight_per_portion_kg), 0)::numeric(10,2) as food_rescued_kg,
    coalesce(sum(r.co2_prevented_kg), 0)::numeric(10,2)                      as co2_saved_kg,
    coalesce(sum(r.points_awarded), 0)::integer                              as points_earned,
    count(r.id) filter (where r.byoc_verified)                               as byoc_count,
    coalesce(sum(r.portions_reserved * l.discounted_price), 0)::numeric(10,2) as amount_paid_rm,
    coalesce((select sum(x.points_spent) from public.reward_redemptions x
              where x.student_id = p.id), 0)::integer                        as points_spent
from public.profiles p
left join public.reservations r on r.student_id = p.id and r.status = 'claimed'
left join public.listings     l on l.id = r.listing_id
where p.id = auth.uid()
group by p.id, p.desasiswa, p.eco_points;

grant select on public.sustainability_summary to authenticated;

-- UC-SU07: Desasiswa ranking, normalised per resident. No individual student is shown.
-- Runs as the view owner so it can aggregate across students (only totals leave the view).
create view public.desasiswa_leaderboard as
select
    p.desasiswa,
    count(distinct p.id)                                                    as residents,
    count(distinct r.student_id)                                            as active_students,
    count(r.id)                                                             as meals_rescued,
    coalesce(sum(r.co2_prevented_kg), 0)::numeric(10,2)                     as co2_saved_kg,
    (coalesce(sum(r.co2_prevented_kg), 0) / nullif(count(distinct p.id), 0))::numeric(10,3)
                                                                            as co2_per_resident_kg
from public.profiles p
left join public.reservations r on r.student_id = p.id and r.status = 'claimed'
where p.role = 'student'
  and p.desasiswa is not null
group by p.desasiswa;

grant select on public.desasiswa_leaderboard to authenticated;

-- ---------------------------------------------------------------------
-- 6. Demo rewards (only inserted when the store is empty)
-- ---------------------------------------------------------------------
insert into public.reward_store (title, description, category, points_cost, stock)
select * from (values
    ('RM3 Cafeteria Voucher',   'Use at any participating USM cafeteria stall.',      'voucher',   60,  30),
    ('RM5 Cafeteria Voucher',   'Use at any participating USM cafeteria stall.',      'voucher',   100, 20),
    ('Reusable Food Container', 'Bring it on your next claim for BYOC bonus points.', 'container', 150, 15),
    ('Reusable Steel Straw Set','Steel straws with cleaning brush.',                  'merch',     80,  25),
    ('Free Drink Voucher',      'One free drink at a partner stall.',                 'voucher',   40,  40)
) as v(title, description, category, points_cost, stock)
where not exists (select 1 from public.reward_store);
