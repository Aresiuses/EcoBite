-- =====================================================================
-- EcoBite v1.1 – QR-based points redemption at the counter (supervisor feedback #2)
-- Run AFTER sustainability_module.sql. Safe to re-run.
--
-- Flow:
--   1. Student redeems a reward (existing redeem_reward RPC) -> gets code EB-XXXXXX.
--   2. Student shows a voucher QR (payload "ECOBITE-REWARD:EB-XXXXXX") in the app.
--   3. Vendor scans it in the Scan tab -> lookup_reward_voucher() previews it,
--      use_reward_voucher() marks it used. A voucher can only be used once,
--      and a stall-specific voucher only at that stall.
-- =====================================================================

alter table public.reward_redemptions add column if not exists used_at            timestamptz;
alter table public.reward_redemptions add column if not exists used_by_vendor_id  uuid references public.vendors(id) on delete set null;

-- Codes must be unique so a scan always points at exactly one voucher.
create unique index if not exists reward_redemptions_code_key
    on public.reward_redemptions (redemption_code)
    where redemption_code is not null;

-- Realtime: the student's voucher screen flips to "Used" the moment the vendor scans it.
do $$
begin
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and tablename = 'reward_redemptions') then
        alter publication supabase_realtime add table public.reward_redemptions;
    end if;
end $$;

-- ---------------------------------------------------------------------
-- Shared helper: normalise what the scanner read into a bare code.
-- Accepts "ECOBITE-REWARD:EB-1A2B3C", "eb-1a2b3c", " EB-1A2B3C ".
-- ---------------------------------------------------------------------
create or replace function public.normalise_voucher_code(p_raw text)
returns text
language sql
immutable
as $$
    select upper(trim(regexp_replace(coalesce(p_raw, ''), '^\s*ECOBITE-REWARD:', '', 'i')));
$$;

-- ---------------------------------------------------------------------
-- Preview a voucher before handing over the item (read-only).
-- ---------------------------------------------------------------------
create or replace function public.lookup_reward_voucher(p_code text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
    v_uid        uuid := auth.uid();
    v_vendor_id  uuid;
    v_is_admin   boolean;
    v_code       text := public.normalise_voucher_code(p_code);
    v_row        record;
begin
    if v_uid is null then
        raise exception 'Please log in again.';
    end if;

    select id into v_vendor_id from public.vendors where owner_id = v_uid limit 1;
    select exists (select 1 from public.profiles where id = v_uid and role = 'admin') into v_is_admin;
    if v_vendor_id is null and not v_is_admin then
        raise exception 'Only stall accounts can check reward vouchers.';
    end if;

    select rr.id, rr.redemption_code, coalesce(rr.status, 'issued') as status, rr.used_at,
           rr.redeemed_at, rr.created_at,
           coalesce(rs.title, rs.reward_name, 'Reward') as title, rs.category, rs.vendor_id,
           v.stall_name as reward_stall
      into v_row
      from public.reward_redemptions rr
      left join public.reward_store rs on rs.id = rr.reward_id
      left join public.vendors v on v.id = rs.vendor_id
     where rr.redemption_code = v_code;

    if not found then
        raise exception 'Voucher % was not found. Check the code and try again.', v_code;
    end if;

    return json_build_object(
        'code',          v_row.redemption_code,
        'title',         v_row.title,
        'category',      v_row.category,
        'status',        v_row.status,
        'used_at',       v_row.used_at,
        'issued_at',     coalesce(v_row.redeemed_at, v_row.created_at),
        'reward_stall',  v_row.reward_stall,
        -- true when this stall is allowed to accept it (any-stall vouchers have no vendor_id)
        'valid_here',    v_row.vendor_id is null or v_row.vendor_id = v_vendor_id or v_is_admin
    );
end;
$$;

revoke all on function public.lookup_reward_voucher(text) from public, anon;
grant execute on function public.lookup_reward_voucher(text) to authenticated;

-- ---------------------------------------------------------------------
-- Accept a voucher at the counter (atomic, one-time).
-- ---------------------------------------------------------------------
create or replace function public.use_reward_voucher(p_code text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
    v_uid        uuid := auth.uid();
    v_vendor_id  uuid;
    v_code       text := public.normalise_voucher_code(p_code);
    v_id         public.reward_redemptions.id%type;
    v_status     text;
    v_used_at    timestamptz;
    v_reward_vid uuid;
    v_title      text;
begin
    if v_uid is null then
        raise exception 'Please log in again.';
    end if;

    select id into v_vendor_id from public.vendors where owner_id = v_uid limit 1;
    if v_vendor_id is null then
        raise exception 'Set up your Stall Profile before accepting vouchers.';
    end if;

    -- Lock the voucher row so two scanners can't accept it at the same time.
    select rr.id, coalesce(rr.status, 'issued'), rr.used_at, rs.vendor_id,
           coalesce(rs.title, rs.reward_name, 'Reward')
      into v_id, v_status, v_used_at, v_reward_vid, v_title
      from public.reward_redemptions rr
      left join public.reward_store rs on rs.id = rr.reward_id
     where rr.redemption_code = v_code
       for update of rr;

    if not found then
        raise exception 'Voucher % was not found.', v_code;
    end if;
    if v_status = 'used' then
        raise exception 'Voucher % was already used on %.', v_code,
            to_char(v_used_at at time zone 'Asia/Kuala_Lumpur', 'DD Mon YYYY, HH24:MI');
    end if;
    if v_reward_vid is not null and v_reward_vid <> v_vendor_id then
        raise exception 'This voucher can only be used at the stall that offered it.';
    end if;

    update public.reward_redemptions
       set status = 'used',
           used_at = now(),
           used_by_vendor_id = v_vendor_id
     where id = v_id;

    return json_build_object(
        'code',    v_code,
        'title',   v_title,
        'used_at', now()
    );
end;
$$;

revoke all on function public.use_reward_voucher(text) from public, anon;
grant execute on function public.use_reward_voucher(text) to authenticated;
