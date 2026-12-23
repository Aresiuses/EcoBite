-- =====================================================================
-- EcoBite v1.2 – Student subscription, festival pricing, refunds and Pay Forward
-- Run once in Supabase Dashboard -> SQL Editor. Safe to re-run.
--
-- PAYMENTS ARE DEMO ONLY: no money moves. Every payment row is marked method 'demo_*'
-- and gets a DEMO- reference. Swap purchase_subscription() / donate_pay_forward() for a
-- real gateway (e.g. FPX via ToyyibPay/Billplz) later.
--
-- 1. Subscription: RM1 / month or RM10 / year. An active subscription is needed to
--    reserve food (enforced by a trigger on reservations, so it can't be skipped).
-- 2. Festival pricing: admin adds a promotion (e.g. "Chinese New Year", 20% off,
--    dates). The biggest active discount applies automatically.
-- 3. Refunds: if a subscription period ends with ZERO meals claimed, the student can
--    apply for a refund (within 14 days of the end). Admin approves or denies.
-- 4. Pay Forward: donations go into one pool. On Pay Forward Day (last day of the
--    month by default; admin may move it to another day in the last 7 days of THAT
--    month only), every paid meal reserved is covered by the pool until it runs out.
--    The stall is still paid: covered meals are recorded as owed to the vendor and
--    settled by admin.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. Settings (one row) – also used as the lock for the Pay Forward pool
-- ---------------------------------------------------------------------
create table if not exists public.membership_settings (
    id                    integer primary key default 1 check (id = 1),
    require_subscription  boolean not null default true,  -- turn off to let everyone reserve (e.g. demos)
    refund_window_days    integer not null default 14,
    updated_at            timestamptz default now()
);
insert into public.membership_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.subscription_plans (
    plan        text primary key check (plan in ('monthly', 'annual')),
    label       text not null,
    base_price  numeric(10,2) not null check (base_price >= 0),
    months      integer not null check (months > 0),
    updated_at  timestamptz default now()
);
insert into public.subscription_plans (plan, label, base_price, months) values
    ('monthly', 'Monthly', 1.00, 1),
    ('annual',  'Annual', 10.00, 12)
on conflict (plan) do nothing;

create table if not exists public.festival_promotions (
    id                uuid primary key default gen_random_uuid(),
    name              text not null,
    starts_on         date not null,
    ends_on           date not null,
    discount_percent  integer not null check (discount_percent between 1 and 100),
    applies_to        text[] not null default '{monthly,annual}',
    is_active         boolean not null default true,
    created_at        timestamptz default now(),
    check (ends_on >= starts_on)
);

create table if not exists public.payments (
    id          uuid primary key default gen_random_uuid(),
    user_id     uuid not null references public.profiles(id) on delete cascade,
    kind        text not null check (kind in ('subscription', 'donation')),
    amount      numeric(10,2) not null check (amount >= 0),
    method      text not null,                       -- demo_fpx | demo_card | demo_ewallet
    reference   text not null unique,                -- DEMO-XXXXXXXX
    status      text not null default 'paid' check (status in ('paid', 'refunded')),
    created_at  timestamptz not null default now()
);

create table if not exists public.subscriptions (
    id           uuid primary key default gen_random_uuid(),
    student_id   uuid not null references public.profiles(id) on delete cascade,
    plan         text not null references public.subscription_plans(plan),
    price_paid   numeric(10,2) not null,
    promo_name   text,
    starts_at    timestamptz not null,
    ends_at      timestamptz not null,
    payment_id   uuid references public.payments(id) on delete set null,
    status       text not null default 'active' check (status in ('active', 'refunded')),
    created_at   timestamptz not null default now()
);
create index if not exists subscriptions_student_idx on public.subscriptions (student_id, ends_at desc);

create table if not exists public.refund_requests (
    id               uuid primary key default gen_random_uuid(),
    subscription_id  uuid not null unique references public.subscriptions(id) on delete cascade,
    student_id       uuid not null references public.profiles(id) on delete cascade,
    reason           text check (char_length(reason) <= 500),
    claimed_count    integer not null default 0,     -- meals claimed in the period when applied
    amount           numeric(10,2) not null,
    status           text not null default 'pending' check (status in ('pending', 'approved', 'denied')),
    admin_note       text,
    reviewed_by      uuid references public.profiles(id) on delete set null,
    reviewed_at      timestamptz,
    created_at       timestamptz not null default now()
);

create table if not exists public.payforward_donations (
    id            uuid primary key default gen_random_uuid(),
    donor_id      uuid not null references public.profiles(id) on delete cascade,
    amount        numeric(10,2) not null check (amount > 0),
    payment_id    uuid references public.payments(id) on delete set null,
    message       text check (char_length(message) <= 200),
    is_anonymous  boolean not null default false,
    created_at    timestamptz not null default now()
);

create table if not exists public.payforward_promo_overrides (
    month       text primary key,                    -- 'YYYY-MM' (Malaysia time)
    promo_date  date not null,
    set_by      uuid references public.profiles(id) on delete set null,
    set_at      timestamptz default now()
);

create table if not exists public.payforward_coverage (
    id              uuid primary key default gen_random_uuid(),
    reservation_id  uuid not null unique,
    listing_id      uuid,
    vendor_id       uuid references public.vendors(id) on delete set null,
    student_id      uuid references public.profiles(id) on delete set null,
    amount          numeric(10,2) not null check (amount > 0),
    status          text not null default 'reserved' check (status in ('reserved', 'claimed', 'released')),
    settled_at      timestamptz,                     -- when admin paid the vendor
    settled_by      uuid references public.profiles(id) on delete set null,
    created_at      timestamptz not null default now()
);
create index if not exists payforward_coverage_vendor_idx on public.payforward_coverage (vendor_id, status);

-- ---------------------------------------------------------------------
-- 1. Row-level security (writes only through the functions below, except admin tables)
-- ---------------------------------------------------------------------
alter table public.membership_settings        enable row level security;
alter table public.subscription_plans         enable row level security;
alter table public.festival_promotions        enable row level security;
alter table public.payments                   enable row level security;
alter table public.subscriptions              enable row level security;
alter table public.refund_requests            enable row level security;
alter table public.payforward_donations       enable row level security;
alter table public.payforward_promo_overrides enable row level security;
alter table public.payforward_coverage        enable row level security;

grant select on public.membership_settings, public.subscription_plans, public.festival_promotions,
                public.payments, public.subscriptions, public.refund_requests,
                public.payforward_donations, public.payforward_promo_overrides,
                public.payforward_coverage to authenticated;
grant insert, update, delete on public.festival_promotions to authenticated;   -- admin only (RLS)
grant update on public.membership_settings to authenticated;                    -- admin only (RLS)

do $$
begin
    -- Everyone signed in can read prices, promotions and settings
    if not exists (select 1 from pg_policies where tablename = 'membership_settings' and policyname = 'Read membership settings') then
        create policy "Read membership settings" on public.membership_settings for select using (auth.role() = 'authenticated');
    end if;
    if not exists (select 1 from pg_policies where tablename = 'membership_settings' and policyname = 'Admins update membership settings') then
        create policy "Admins update membership settings" on public.membership_settings for update using (public.is_admin()) with check (public.is_admin());
    end if;
    if not exists (select 1 from pg_policies where tablename = 'subscription_plans' and policyname = 'Read plans') then
        create policy "Read plans" on public.subscription_plans for select using (auth.role() = 'authenticated');
    end if;
    if not exists (select 1 from pg_policies where tablename = 'festival_promotions' and policyname = 'Read promotions') then
        create policy "Read promotions" on public.festival_promotions for select using (auth.role() = 'authenticated');
    end if;
    if not exists (select 1 from pg_policies where tablename = 'festival_promotions' and policyname = 'Admins manage promotions') then
        create policy "Admins manage promotions" on public.festival_promotions for all using (public.is_admin()) with check (public.is_admin());
    end if;
    if not exists (select 1 from pg_policies where tablename = 'payforward_promo_overrides' and policyname = 'Read promo overrides') then
        create policy "Read promo overrides" on public.payforward_promo_overrides for select using (auth.role() = 'authenticated');
    end if;

    -- Own rows, plus admins see everything
    if not exists (select 1 from pg_policies where tablename = 'payments' and policyname = 'Own or admin payments') then
        create policy "Own or admin payments" on public.payments for select using (user_id = auth.uid() or public.is_admin());
    end if;
    if not exists (select 1 from pg_policies where tablename = 'subscriptions' and policyname = 'Own or admin subscriptions') then
        create policy "Own or admin subscriptions" on public.subscriptions for select using (student_id = auth.uid() or public.is_admin());
    end if;
    if not exists (select 1 from pg_policies where tablename = 'refund_requests' and policyname = 'Own or admin refunds') then
        create policy "Own or admin refunds" on public.refund_requests for select using (student_id = auth.uid() or public.is_admin());
    end if;
    if not exists (select 1 from pg_policies where tablename = 'payforward_donations' and policyname = 'Own or admin donations') then
        create policy "Own or admin donations" on public.payforward_donations for select using (donor_id = auth.uid() or public.is_admin());
    end if;
    if not exists (select 1 from pg_policies where tablename = 'payforward_coverage' and policyname = 'Student, stall or admin coverage') then
        create policy "Student, stall or admin coverage" on public.payforward_coverage for select using (
            student_id = auth.uid()
            or public.is_admin()
            or exists (select 1 from public.vendors v where v.id = vendor_id and v.owner_id = auth.uid())
        );
    end if;
end $$;

-- ---------------------------------------------------------------------
-- 2. Helpers
-- ---------------------------------------------------------------------
create or replace function public.my_today()
returns date language sql stable as $$
    select (now() at time zone 'Asia/Kuala_Lumpur')::date;
$$;

create or replace function public.demo_reference()
returns text language sql volatile as $$
    select 'DEMO-' || upper(substr(md5(gen_random_uuid()::text), 1, 8));
$$;

create or replace function public.has_active_subscription(p_student_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
    select exists (
        select 1 from public.subscriptions
         where student_id = p_student_id and status = 'active'
           and starts_at <= now() and ends_at > now()
    );
$$;

-- Current price of each plan after the best active festival discount
create or replace function public.current_plan_prices()
returns json language sql stable security definer set search_path = public as $$
    select coalesce(json_agg(row_to_json(x) order by x.months), '[]'::json)
      from (
        select p.plan, p.label, p.months, p.base_price,
               promo.name as promo_name,
               coalesce(promo.discount_percent, 0) as discount_percent,
               round(p.base_price * (100 - coalesce(promo.discount_percent, 0)) / 100.0, 2) as price,
               promo.ends_on as promo_ends_on
          from public.subscription_plans p
          left join lateral (
              select f.name, f.discount_percent, f.ends_on
                from public.festival_promotions f
               where f.is_active
                 and public.my_today() between f.starts_on and f.ends_on
                 and p.plan = any(f.applies_to)
               order by f.discount_percent desc
               limit 1
          ) promo on true
      ) x;
$$;
grant execute on function public.current_plan_prices() to authenticated;

-- Pay Forward Day for the month containing p_day (Malaysia time)
create or replace function public.payforward_promo_date(p_day date default null)
returns date language sql stable security definer set search_path = public as $$
    select coalesce(
        (select o.promo_date from public.payforward_promo_overrides o
          where o.month = to_char(coalesce(p_day, public.my_today()), 'YYYY-MM')),
        (date_trunc('month', coalesce(p_day, public.my_today())) + interval '1 month - 1 day')::date
    );
$$;

create or replace function public.payforward_balance()
returns numeric language sql stable security definer set search_path = public as $$
    select coalesce((select sum(amount) from public.payforward_donations), 0)
         - coalesce((select sum(amount) from public.payforward_coverage where status <> 'released'), 0);
$$;

-- ---------------------------------------------------------------------
-- 3. Student: membership status, subscribe, refunds
-- ---------------------------------------------------------------------
create or replace function public.my_membership()
returns json language plpgsql stable security definer set search_path = public as $$
declare
    v_uid uuid := auth.uid();
    v_window int := (select refund_window_days from public.membership_settings where id = 1);
begin
    if v_uid is null then raise exception 'Please log in again.'; end if;
    return json_build_object(
        'require_subscription', (select require_subscription from public.membership_settings where id = 1),
        'active',     public.has_active_subscription(v_uid),
        'active_until', (select max(ends_at) from public.subscriptions
                          where student_id = v_uid and status = 'active' and ends_at > now()),
        'refund_window_days', v_window,
        'subscriptions', coalesce((
            select json_agg(json_build_object(
                'id', s.id, 'plan', s.plan, 'price_paid', s.price_paid, 'promo_name', s.promo_name,
                'starts_at', s.starts_at, 'ends_at', s.ends_at, 'status', s.status,
                'payment_reference', pay.reference,
                'claimed_count', (select count(*) from public.reservations r
                                   where r.student_id = v_uid and r.status = 'claimed'
                                     and coalesce(r.claimed_at, r.created_at) >= s.starts_at
                                     and coalesce(r.claimed_at, r.created_at) <  s.ends_at),
                'refund_status', rr.status,
                'refund_note', rr.admin_note,
                'refund_eligible', s.status = 'active' and rr.id is null and s.price_paid > 0
                                   and s.ends_at <= now()
                                   and now() <= s.ends_at + make_interval(days => v_window)
                                   and not exists (select 1 from public.reservations r
                                                    where r.student_id = v_uid and r.status = 'claimed'
                                                      and coalesce(r.claimed_at, r.created_at) >= s.starts_at
                                                      and coalesce(r.claimed_at, r.created_at) <  s.ends_at)
            ) order by s.starts_at desc)
              from public.subscriptions s
              left join public.payments pay on pay.id = s.payment_id
              left join public.refund_requests rr on rr.subscription_id = s.id
             where s.student_id = v_uid), '[]'::json)
    );
end;
$$;
grant execute on function public.my_membership() to authenticated;

create or replace function public.purchase_subscription(p_plan text, p_method text, p_agreed boolean)
returns json language plpgsql security definer set search_path = public as $$
declare
    v_uid     uuid := auth.uid();
    v_price   numeric(10,2);
    v_promo   text;
    v_months  int;
    v_start   timestamptz;
    v_pay_id  uuid;
    v_ref     text := public.demo_reference();
    v_sub_id  uuid;
begin
    if v_uid is null then raise exception 'Please log in again.'; end if;
    if not coalesce(p_agreed, false) then
        raise exception 'Please agree to the Terms & Conditions and Refund Policy first.';
    end if;
    if p_method not in ('demo_fpx', 'demo_card', 'demo_ewallet') then
        raise exception 'Choose a payment method.';
    end if;
    if not exists (select 1 from public.profiles where id = v_uid and role = 'student') then
        raise exception 'Only student accounts can subscribe.';
    end if;

    select (x->>'price')::numeric, nullif(x->>'promo_name', ''), (x->>'months')::int
      into v_price, v_promo, v_months
      from json_array_elements(public.current_plan_prices()) x
     where x->>'plan' = p_plan;
    if v_months is null then raise exception 'Unknown plan.'; end if;

    -- A new subscription starts when the current one ends (no lost days)
    select greatest(now(), coalesce(max(ends_at), now())) into v_start
      from public.subscriptions
     where student_id = v_uid and status = 'active' and ends_at > now();

    insert into public.payments (user_id, kind, amount, method, reference)
    values (v_uid, 'subscription', v_price, p_method, v_ref)
    returning id into v_pay_id;

    insert into public.subscriptions (student_id, plan, price_paid, promo_name, starts_at, ends_at, payment_id)
    values (v_uid, p_plan, v_price, v_promo, v_start, v_start + make_interval(months => v_months), v_pay_id)
    returning id into v_sub_id;

    return json_build_object(
        'subscription_id', v_sub_id, 'plan', p_plan, 'amount', v_price, 'promo_name', v_promo,
        'reference', v_ref, 'starts_at', v_start, 'ends_at', v_start + make_interval(months => v_months)
    );
end;
$$;
grant execute on function public.purchase_subscription(text, text, boolean) to authenticated;

create or replace function public.request_subscription_refund(p_subscription_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare
    v_uid     uuid := auth.uid();
    v_sub     public.subscriptions%rowtype;
    v_claimed int;
    v_window  int := (select refund_window_days from public.membership_settings where id = 1);
begin
    select * into v_sub from public.subscriptions where id = p_subscription_id and student_id = v_uid for update;
    if not found then raise exception 'Subscription not found.'; end if;
    if v_sub.status <> 'active' then raise exception 'This subscription was already refunded.'; end if;
    if v_sub.price_paid <= 0 then raise exception 'Nothing to refund on a free subscription.'; end if;
    if v_sub.ends_at > now() then
        raise exception 'You can apply after this subscription period ends (%).',
            to_char(v_sub.ends_at at time zone 'Asia/Kuala_Lumpur', 'DD Mon YYYY');
    end if;
    if now() > v_sub.ends_at + make_interval(days => v_window) then
        raise exception 'Refunds must be requested within % days after the period ends.', v_window;
    end if;
    if exists (select 1 from public.refund_requests where subscription_id = p_subscription_id) then
        raise exception 'You already applied for a refund for this subscription.';
    end if;

    select count(*) into v_claimed from public.reservations r
     where r.student_id = v_uid and r.status = 'claimed'
       and coalesce(r.claimed_at, r.created_at) >= v_sub.starts_at
       and coalesce(r.claimed_at, r.created_at) <  v_sub.ends_at;
    if v_claimed > 0 then
        raise exception 'Not eligible: you collected % meal(s) during this subscription.', v_claimed;
    end if;

    insert into public.refund_requests (subscription_id, student_id, reason, claimed_count, amount)
    values (p_subscription_id, v_uid, nullif(trim(p_reason), ''), v_claimed, v_sub.price_paid);
end;
$$;
grant execute on function public.request_subscription_refund(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Student: Pay Forward
-- ---------------------------------------------------------------------
create or replace function public.payforward_status()
returns json language sql stable security definer set search_path = public as $$
    select json_build_object(
        'balance',        public.payforward_balance(),
        'promo_date',     public.payforward_promo_date(),
        'is_promo_day',   public.payforward_promo_date() = public.my_today(),
        'is_override',    exists (select 1 from public.payforward_promo_overrides
                                   where month = to_char(public.my_today(), 'YYYY-MM')),
        'donated_this_month', coalesce((select sum(amount) from public.payforward_donations
                                         where (created_at at time zone 'Asia/Kuala_Lumpur')::date
                                               >= date_trunc('month', public.my_today())::date), 0),
        'donors_this_month', (select count(distinct donor_id) from public.payforward_donations
                               where (created_at at time zone 'Asia/Kuala_Lumpur')::date
                                     >= date_trunc('month', public.my_today())::date),
        'meals_covered_this_month', (select count(*) from public.payforward_coverage
                                      where status <> 'released'
                                        and (created_at at time zone 'Asia/Kuala_Lumpur')::date
                                            >= date_trunc('month', public.my_today())::date),
        'my_total_donated', coalesce((select sum(amount) from public.payforward_donations
                                       where donor_id = auth.uid()), 0)
    );
$$;
grant execute on function public.payforward_status() to authenticated;

create or replace function public.donate_pay_forward(p_amount numeric, p_method text, p_message text, p_anonymous boolean)
returns json language plpgsql security definer set search_path = public as $$
declare
    v_uid    uuid := auth.uid();
    v_ref    text := public.demo_reference();
    v_pay_id uuid;
    v_amount numeric(10,2) := round(coalesce(p_amount, 0), 2);
begin
    if v_uid is null then raise exception 'Please log in again.'; end if;
    if v_amount < 1 or v_amount > 500 then raise exception 'Donations must be between RM1 and RM500.'; end if;
    if p_method not in ('demo_fpx', 'demo_card', 'demo_ewallet') then raise exception 'Choose a payment method.'; end if;

    insert into public.payments (user_id, kind, amount, method, reference)
    values (v_uid, 'donation', v_amount, p_method, v_ref) returning id into v_pay_id;

    insert into public.payforward_donations (donor_id, amount, payment_id, message, is_anonymous)
    values (v_uid, v_amount, v_pay_id, nullif(trim(p_message), ''), coalesce(p_anonymous, false));

    return json_build_object('amount', v_amount, 'reference', v_ref, 'balance', public.payforward_balance());
end;
$$;
grant execute on function public.donate_pay_forward(numeric, text, text, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Reservations: subscription gate + Pay Forward coverage (triggers)
-- ---------------------------------------------------------------------
create or replace function public.reservations_require_subscription()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    if (select require_subscription from public.membership_settings where id = 1)
       and not public.has_active_subscription(new.student_id) then
        raise exception 'An active EcoBite subscription is needed to reserve food. Subscribe in the Plan tab (RM1/month).';
    end if;
    return new;
end;
$$;

drop trigger if exists reservations_require_subscription on public.reservations;
create trigger reservations_require_subscription
    before insert on public.reservations
    for each row execute function public.reservations_require_subscription();

create or replace function public.reservations_apply_payforward()
returns trigger language plpgsql security definer set search_path = public as $$
declare
    v_price  numeric;
    v_vendor uuid;
    v_amount numeric(10,2);
begin
    if public.payforward_promo_date() <> public.my_today() then
        return new;
    end if;

    select discounted_price, vendor_id into v_price, v_vendor from public.listings where id = new.listing_id;
    v_amount := round(coalesce(v_price, 0) * coalesce(new.portions_reserved, 1), 2);
    if v_amount <= 0 then
        return new;
    end if;

    -- Lock so two reservations at the same moment can't both spend the last ringgit
    perform 1 from public.membership_settings where id = 1 for update;
    if public.payforward_balance() >= v_amount then
        insert into public.payforward_coverage (reservation_id, listing_id, vendor_id, student_id, amount)
        values (new.id, new.listing_id, v_vendor, new.student_id, v_amount)
        on conflict (reservation_id) do nothing;
    end if;
    return new;
exception when others then
    -- Never block a reservation because of Pay Forward bookkeeping
    raise warning 'Pay Forward coverage skipped: %', sqlerrm;
    return new;
end;
$$;

drop trigger if exists reservations_apply_payforward on public.reservations;
create trigger reservations_apply_payforward
    after insert on public.reservations
    for each row execute function public.reservations_apply_payforward();

-- Keep coverage in step with the reservation: collected -> owed to stall; cancelled/expired -> back to pool
create or replace function public.reservations_sync_payforward()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    if new.status is distinct from old.status then
        if new.status = 'claimed' then
            update public.payforward_coverage set status = 'claimed'
             where reservation_id = new.id and status = 'reserved';
        elsif new.status in ('cancelled', 'expired') then
            update public.payforward_coverage set status = 'released'
             where reservation_id = new.id and status = 'reserved';
        end if;
    end if;
    return new;
end;
$$;

drop trigger if exists reservations_sync_payforward on public.reservations;
create trigger reservations_sync_payforward
    after update of status on public.reservations
    for each row execute function public.reservations_sync_payforward();

-- Vendor: how much to collect for a pickup pass (before confirming the handover)
create or replace function public.reservation_payment_info(p_qr_token text)
returns json language plpgsql stable security definer set search_path = public as $$
declare
    v_row record;
begin
    select r.id, r.portions_reserved, l.item_name, l.discounted_price, l.vendor_id,
           coalesce((select c.amount from public.payforward_coverage c
                      where c.reservation_id = r.id and c.status <> 'released'), 0) as covered
      into v_row
      from public.reservations r
      join public.listings l on l.id = r.listing_id
     where r.qr_token::text = trim(p_qr_token);
    if not found then return null; end if;
    if not exists (select 1 from public.vendors v where v.id = v_row.vendor_id and v.owner_id = auth.uid())
       and not public.is_admin() then
        return null;
    end if;
    return json_build_object(
        'item_name',  v_row.item_name,
        'portions',   v_row.portions_reserved,
        'total',      round(coalesce(v_row.discounted_price, 0) * coalesce(v_row.portions_reserved, 1), 2),
        'covered',    v_row.covered,
        'to_collect', greatest(0, round(coalesce(v_row.discounted_price, 0) * coalesce(v_row.portions_reserved, 1), 2) - v_row.covered)
    );
end;
$$;
grant execute on function public.reservation_payment_info(text) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Admin
-- ---------------------------------------------------------------------
create or replace function public.admin_set_plan_price(p_plan text, p_price numeric)
returns void language plpgsql security definer set search_path = public as $$
begin
    if not public.is_admin() then raise exception 'Admins only'; end if;
    if p_price is null or p_price < 0 or p_price > 1000 then raise exception 'Enter a price between RM0 and RM1000.'; end if;
    update public.subscription_plans set base_price = round(p_price, 2), updated_at = now() where plan = p_plan;
    if not found then raise exception 'Unknown plan.'; end if;
end;
$$;
grant execute on function public.admin_set_plan_price(text, numeric) to authenticated;

-- Move this month's Pay Forward Day to another day in the last 7 days of THIS month.
-- Next month automatically goes back to the default (last day), because overrides are per month.
create or replace function public.admin_set_payforward_date(p_date date)
returns date language plpgsql security definer set search_path = public as $$
declare
    v_today date := public.my_today();
    v_last  date := (date_trunc('month', v_today) + interval '1 month - 1 day')::date;
begin
    if not public.is_admin() then raise exception 'Admins only'; end if;
    if p_date is null then
        delete from public.payforward_promo_overrides where month = to_char(v_today, 'YYYY-MM');
        return v_last;
    end if;
    if to_char(p_date, 'YYYY-MM') <> to_char(v_today, 'YYYY-MM') then
        raise exception 'Pick a date in the current month.';
    end if;
    if p_date < v_last - 6 then
        raise exception 'Pay Forward Day must be in the last 7 days of the month (% to %).',
            to_char(v_last - 6, 'DD Mon'), to_char(v_last, 'DD Mon');
    end if;
    if p_date < v_today then
        raise exception 'That date has already passed.';
    end if;
    insert into public.payforward_promo_overrides (month, promo_date, set_by, set_at)
    values (to_char(v_today, 'YYYY-MM'), p_date, auth.uid(), now())
    on conflict (month) do update set promo_date = excluded.promo_date, set_by = excluded.set_by, set_at = now();
    return p_date;
end;
$$;
grant execute on function public.admin_set_payforward_date(date) to authenticated;

create or replace function public.admin_list_refunds()
returns table (
    id uuid, student_id uuid, student_email text, student_name text, plan text, amount numeric,
    starts_at timestamptz, ends_at timestamptz, claimed_now integer, reason text,
    status text, admin_note text, created_at timestamptz
)
language plpgsql stable security definer set search_path = public as $$
begin
    if not public.is_admin() then raise exception 'Admins only'; end if;
    return query
    select rr.id, rr.student_id, p.email::text, p.full_name::text, s.plan, rr.amount,
           s.starts_at, s.ends_at,
           (select count(*)::int from public.reservations r
             where r.student_id = rr.student_id and r.status = 'claimed'
               and coalesce(r.claimed_at, r.created_at) >= s.starts_at
               and coalesce(r.claimed_at, r.created_at) <  s.ends_at),
           rr.reason, rr.status, rr.admin_note, rr.created_at
      from public.refund_requests rr
      join public.subscriptions s on s.id = rr.subscription_id
      left join public.profiles p on p.id = rr.student_id
     order by (rr.status = 'pending') desc, rr.created_at desc;
end;
$$;
grant execute on function public.admin_list_refunds() to authenticated;

create or replace function public.admin_review_refund(p_request_id uuid, p_decision text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare
    v_req public.refund_requests%rowtype;
begin
    if not public.is_admin() then raise exception 'Admins only'; end if;
    if p_decision not in ('approved', 'denied') then raise exception 'Decision must be approved or denied.'; end if;
    select * into v_req from public.refund_requests where id = p_request_id for update;
    if not found then raise exception 'Refund request not found.'; end if;
    if v_req.status <> 'pending' then raise exception 'This request was already reviewed.'; end if;

    update public.refund_requests
       set status = p_decision, admin_note = nullif(trim(p_note), ''), reviewed_by = auth.uid(), reviewed_at = now()
     where id = p_request_id;

    if p_decision = 'approved' then
        update public.subscriptions set status = 'refunded' where id = v_req.subscription_id;
        update public.payments set status = 'refunded'
         where id = (select payment_id from public.subscriptions where id = v_req.subscription_id);
    end if;
end;
$$;
grant execute on function public.admin_review_refund(uuid, text, text) to authenticated;

-- Money owed to stalls for meals the Pay Forward pool covered (collected, not yet settled)
create or replace function public.admin_payforward_payouts()
returns table (vendor_id uuid, stall_name text, meals integer, owed numeric)
language plpgsql stable security definer set search_path = public as $$
begin
    if not public.is_admin() then raise exception 'Admins only'; end if;
    return query
    select c.vendor_id, v.stall_name::text, count(*)::int, sum(c.amount)
      from public.payforward_coverage c
      left join public.vendors v on v.id = c.vendor_id
     where c.status = 'claimed' and c.settled_at is null
     group by c.vendor_id, v.stall_name
     order by sum(c.amount) desc;
end;
$$;
grant execute on function public.admin_payforward_payouts() to authenticated;

create or replace function public.admin_settle_payforward(p_vendor_id uuid)
returns numeric language plpgsql security definer set search_path = public as $$
declare
    v_total numeric;
begin
    if not public.is_admin() then raise exception 'Admins only'; end if;
    with s as (
        update public.payforward_coverage
           set settled_at = now(), settled_by = auth.uid()
         where vendor_id = p_vendor_id and status = 'claimed' and settled_at is null
        returning amount
    )
    select coalesce(sum(amount), 0) into v_total from s;
    return v_total;
end;
$$;
grant execute on function public.admin_settle_payforward(uuid) to authenticated;

-- Finance summary for the admin dashboard
create or replace function public.admin_finance_summary()
returns json language plpgsql stable security definer set search_path = public as $$
begin
    if not public.is_admin() then raise exception 'Admins only'; end if;
    return json_build_object(
        'active_subscribers', (select count(distinct student_id) from public.subscriptions
                                where status = 'active' and starts_at <= now() and ends_at > now()),
        'subscription_revenue_month', coalesce((select sum(amount) from public.payments
                                where kind = 'subscription' and status = 'paid'
                                  and (created_at at time zone 'Asia/Kuala_Lumpur')::date
                                      >= date_trunc('month', public.my_today())::date), 0),
        'subscription_revenue_total', coalesce((select sum(amount) from public.payments
                                where kind = 'subscription' and status = 'paid'), 0),
        'refunded_total', coalesce((select sum(amount) from public.payments
                                where kind = 'subscription' and status = 'refunded'), 0),
        'pending_refunds', (select count(*) from public.refund_requests where status = 'pending'),
        'require_subscription', (select require_subscription from public.membership_settings where id = 1)
    );
end;
$$;
grant execute on function public.admin_finance_summary() to authenticated;

-- Lock down: nobody but signed-in users may call these
do $$
declare
    f record;
begin
    for f in
        select p.oid::regprocedure as sig
          from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.proname in (
            'current_plan_prices','my_membership','purchase_subscription','request_subscription_refund',
            'payforward_status','donate_pay_forward','reservation_payment_info','admin_set_plan_price',
            'admin_set_payforward_date','admin_list_refunds','admin_review_refund','admin_payforward_payouts',
            'admin_settle_payforward','admin_finance_summary','has_active_subscription','payforward_balance',
            'payforward_promo_date')
    loop
        execute 'revoke all on function ' || f.sig || ' from public, anon';
        execute 'grant execute on function ' || f.sig || ' to authenticated';
    end loop;
end $$;
