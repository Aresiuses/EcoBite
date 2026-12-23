-- =====================================================================
-- EcoBite v1.2 – Where students collect rewards (lecturer feedback)
-- Run AFTER sustainability_module.sql and reward_voucher_qr.sql. Safe to re-run.
--
--   * Drink / food vouchers (reward_store.category = 'voucher'): QR can be used at ANY
--     registered vendor.
--   * Item rewards (container, merch, other): collected at the PARTNER STALL of the
--     student's desasiswa. Each desasiswa has one partner stall. Admin picks it from the
--     vendor list (grouped by desasiswa) and the vendor must ACCEPT before it counts.
--   * A reward a stall offers itself (reward_store.vendor_id set) stays at that stall.
--   * New vouchers expire 7 days after redeeming. Older vouchers keep no expiry.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Vendors belong to a desasiswa (set by the vendor in Stall profile, or by admin)
-- ---------------------------------------------------------------------
alter table public.vendors add column if not exists desasiswa text;

-- ---------------------------------------------------------------------
-- 2. One partner stall per desasiswa (invite -> vendor accepts/declines)
-- ---------------------------------------------------------------------
create table if not exists public.desasiswa_partners (
    desasiswa     text primary key,
    vendor_id     uuid not null references public.vendors(id) on delete cascade,
    status        text not null default 'invited' check (status in ('invited', 'accepted', 'declined')),
    invited_by    uuid references public.profiles(id) on delete set null,
    invited_at    timestamptz not null default now(),
    responded_at  timestamptz
);

alter table public.desasiswa_partners enable row level security;
grant select on public.desasiswa_partners to authenticated;

do $$
begin
    if not exists (select 1 from pg_policies where tablename = 'desasiswa_partners' and policyname = 'Signed-in users can view partner stalls') then
        create policy "Signed-in users can view partner stalls" on public.desasiswa_partners
            for select using (auth.role() = 'authenticated');
    end if;
end $$;

-- ---------------------------------------------------------------------
-- 3. Redemptions remember where to collect and when they expire
-- ---------------------------------------------------------------------
alter table public.reward_redemptions add column if not exists collect_vendor_id uuid
    references public.vendors(id) on delete set null;
alter table public.reward_redemptions add column if not exists collect_scope text;   -- any_vendor | partner_stall | offering_stall
alter table public.reward_redemptions add column if not exists expires_at timestamptz;

create or replace function public.is_item_reward(p_category text)
returns boolean language sql immutable as $$
    select coalesce(lower(p_category), 'other') <> 'voucher';
$$;

-- Fills collect point + expiry when redeem_reward() inserts a redemption.
-- Blocks an item reward when the student's desasiswa has no accepted partner stall,
-- so points are never spent on something nobody can hand over.
create or replace function public.reward_redemptions_set_collection()
returns trigger language plpgsql security definer set search_path = public as $$
declare
    v_category   text;
    v_offer_vid  uuid;
    v_desasiswa  text;
    v_partner    uuid;
begin
    select category, vendor_id into v_category, v_offer_vid
      from public.reward_store where id = new.reward_id;

    if v_offer_vid is not null then
        new.collect_scope := 'offering_stall';
        new.collect_vendor_id := v_offer_vid;
    elsif public.is_item_reward(v_category) then
        select desasiswa into v_desasiswa from public.profiles where id = new.student_id;
        select vendor_id into v_partner from public.desasiswa_partners
         where desasiswa = v_desasiswa and status = 'accepted';
        if v_partner is null then
            raise exception 'Your desasiswa (%) has no partner stall for reward items yet, so this item can''t be redeemed. Try a drink voucher instead.',
                coalesce(v_desasiswa, 'not set');
        end if;
        new.collect_scope := 'partner_stall';
        new.collect_vendor_id := v_partner;
    else
        new.collect_scope := 'any_vendor';
        new.collect_vendor_id := null;
    end if;

    new.expires_at := coalesce(new.expires_at, now() + interval '7 days');
    return new;
end;
$$;

drop trigger if exists reward_redemptions_set_collection on public.reward_redemptions;
create trigger reward_redemptions_set_collection
    before insert on public.reward_redemptions
    for each row execute function public.reward_redemptions_set_collection();

-- ---------------------------------------------------------------------
-- 4. Student: where would I collect each reward?
-- ---------------------------------------------------------------------
create or replace function public.my_reward_collection()
returns json language sql stable security definer set search_path = public as $$
    select json_build_object(
        'desasiswa', p.desasiswa,
        'partner', (select json_build_object('vendor_id', v.id, 'stall_name', v.stall_name, 'campus_hub', v.campus_hub)
                      from public.desasiswa_partners dp join public.vendors v on v.id = dp.vendor_id
                     where dp.desasiswa = p.desasiswa and dp.status = 'accepted')
    )
    from public.profiles p where p.id = auth.uid();
$$;
grant execute on function public.my_reward_collection() to authenticated;

-- ---------------------------------------------------------------------
-- 5. Scanning rules (replace the v1.1 versions)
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
    v_valid      boolean;
begin
    if v_uid is null then
        raise exception 'Please log in again.';
    end if;

    select id into v_vendor_id from public.vendors where owner_id = v_uid limit 1;
    select public.is_admin() into v_is_admin;
    if v_vendor_id is null and not v_is_admin then
        raise exception 'Only stall accounts can check reward vouchers.';
    end if;

    select rr.id, rr.redemption_code, coalesce(rr.status, 'issued') as status, rr.used_at,
           rr.redeemed_at, rr.created_at, rr.expires_at, rr.collect_scope,
           coalesce(rr.collect_vendor_id, rs.vendor_id) as collect_vid,
           coalesce(rs.title, rs.reward_name, 'Reward') as title, rs.category,
           cv.stall_name as collect_stall, cv.campus_hub as collect_hub,
           p.full_name as student_name
      into v_row
      from public.reward_redemptions rr
      left join public.reward_store rs on rs.id = rr.reward_id
      left join public.vendors cv on cv.id = coalesce(rr.collect_vendor_id, rs.vendor_id)
      left join public.profiles p on p.id = rr.student_id
     where rr.redemption_code = v_code;

    if not found then
        raise exception 'Voucher % was not found. Check the code and try again.', v_code;
    end if;

    v_valid := v_row.collect_vid is null or v_row.collect_vid = v_vendor_id or v_is_admin;

    return json_build_object(
        'code',          v_row.redemption_code,
        'title',         v_row.title,
        'category',      v_row.category,
        'status',        v_row.status,
        'used_at',       v_row.used_at,
        'issued_at',     coalesce(v_row.redeemed_at, v_row.created_at),
        'expires_at',    v_row.expires_at,
        'expired',       v_row.expires_at is not null and v_row.expires_at <= now() and v_row.status <> 'used',
        'student_name',  v_row.student_name,
        'collect_scope', coalesce(v_row.collect_scope, case when v_row.collect_vid is null then 'any_vendor' else 'offering_stall' end),
        'reward_stall',  v_row.collect_stall,
        'reward_hub',    v_row.collect_hub,
        'valid_here',    v_valid
    );
end;
$$;

revoke all on function public.lookup_reward_voucher(text) from public, anon;
grant execute on function public.lookup_reward_voucher(text) to authenticated;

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
    v_expires    timestamptz;
    v_collect    uuid;
    v_title      text;
    v_stall      text;
begin
    if v_uid is null then
        raise exception 'Please log in again.';
    end if;

    select id into v_vendor_id from public.vendors where owner_id = v_uid limit 1;
    if v_vendor_id is null then
        raise exception 'Set up your Stall Profile before accepting vouchers.';
    end if;

    select rr.id, coalesce(rr.status, 'issued'), rr.used_at, rr.expires_at,
           coalesce(rr.collect_vendor_id, rs.vendor_id), coalesce(rs.title, rs.reward_name, 'Reward')
      into v_id, v_status, v_used_at, v_expires, v_collect, v_title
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
    if v_expires is not null and v_expires <= now() then
        raise exception 'Voucher % expired on %.', v_code,
            to_char(v_expires at time zone 'Asia/Kuala_Lumpur', 'DD Mon YYYY');
    end if;
    if v_collect is not null and v_collect <> v_vendor_id then
        select stall_name into v_stall from public.vendors where id = v_collect;
        raise exception 'This voucher must be collected at %.', coalesce(v_stall, 'another stall');
    end if;

    update public.reward_redemptions
       set status = 'used',
           used_at = now(),
           used_by_vendor_id = v_vendor_id
     where id = v_id;

    return json_build_object('code', v_code, 'title', v_title, 'used_at', now());
end;
$$;

revoke all on function public.use_reward_voucher(text) from public, anon;
grant execute on function public.use_reward_voucher(text) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Vendor: set own desasiswa, answer a partner invitation
-- ---------------------------------------------------------------------
create or replace function public.vendor_set_desasiswa(p_desasiswa text)
returns void language plpgsql security definer set search_path = public as $$
begin
    update public.vendors set desasiswa = nullif(trim(p_desasiswa), '') where owner_id = auth.uid();
    if not found then raise exception 'Save your Stall Profile first.'; end if;
end;
$$;
grant execute on function public.vendor_set_desasiswa(text) to authenticated;

create or replace function public.my_partner_invitations()
returns json language sql stable security definer set search_path = public as $$
    select coalesce(json_agg(json_build_object(
               'desasiswa', dp.desasiswa, 'status', dp.status,
               'invited_at', dp.invited_at, 'responded_at', dp.responded_at)
             order by dp.desasiswa), '[]'::json)
      from public.desasiswa_partners dp
      join public.vendors v on v.id = dp.vendor_id
     where v.owner_id = auth.uid();
$$;
grant execute on function public.my_partner_invitations() to authenticated;

create or replace function public.vendor_respond_partner(p_desasiswa text, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
    update public.desasiswa_partners dp
       set status = case when p_accept then 'accepted' else 'declined' end,
           responded_at = now()
      from public.vendors v
     where dp.desasiswa = p_desasiswa and v.id = dp.vendor_id and v.owner_id = auth.uid();
    if not found then raise exception 'Invitation not found.'; end if;
end;
$$;
grant execute on function public.vendor_respond_partner(text, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 7. Admin: list vendors, set a vendor's desasiswa, invite/remove partner stalls
-- ---------------------------------------------------------------------
create or replace function public.admin_list_vendors()
returns table (
    vendor_id uuid, stall_name text, campus_hub text, desasiswa text, is_suspended boolean,
    partner_for text[]
)
language plpgsql stable security definer set search_path = public as $$
begin
    if not public.is_admin() then raise exception 'Admins only'; end if;
    return query
    select v.id, v.stall_name::text, v.campus_hub::text, v.desasiswa, coalesce(v.is_suspended, false),
           coalesce((select array_agg(dp.desasiswa || ':' || dp.status order by dp.desasiswa)
                       from public.desasiswa_partners dp where dp.vendor_id = v.id), '{}')
      from public.vendors v
     order by v.desasiswa nulls last, v.stall_name;
end;
$$;
grant execute on function public.admin_list_vendors() to authenticated;

create or replace function public.admin_set_vendor_desasiswa(p_vendor_id uuid, p_desasiswa text)
returns void language plpgsql security definer set search_path = public as $$
begin
    if not public.is_admin() then raise exception 'Admins only'; end if;
    update public.vendors set desasiswa = nullif(trim(p_desasiswa), '') where id = p_vendor_id;
    if not found then raise exception 'Stall not found.'; end if;
end;
$$;
grant execute on function public.admin_set_vendor_desasiswa(uuid, text) to authenticated;

-- Invite (or replace) the partner stall for a desasiswa. The vendor must accept.
create or replace function public.admin_invite_partner(p_desasiswa text, p_vendor_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
    if not public.is_admin() then raise exception 'Admins only'; end if;
    if nullif(trim(p_desasiswa), '') is null then raise exception 'Pick a desasiswa.'; end if;
    if not exists (select 1 from public.vendors where id = p_vendor_id) then raise exception 'Stall not found.'; end if;
    insert into public.desasiswa_partners (desasiswa, vendor_id, status, invited_by, invited_at, responded_at)
    values (trim(p_desasiswa), p_vendor_id, 'invited', auth.uid(), now(), null)
    on conflict (desasiswa) do update
        set vendor_id = excluded.vendor_id, status = 'invited', invited_by = excluded.invited_by,
            invited_at = now(), responded_at = null;
end;
$$;
grant execute on function public.admin_invite_partner(text, uuid) to authenticated;

create or replace function public.admin_remove_partner(p_desasiswa text)
returns void language plpgsql security definer set search_path = public as $$
begin
    if not public.is_admin() then raise exception 'Admins only'; end if;
    delete from public.desasiswa_partners where desasiswa = p_desasiswa;
end;
$$;
grant execute on function public.admin_remove_partner(text) to authenticated;

do $$
declare
    f record;
begin
    for f in
        select p.oid::regprocedure as sig
          from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.proname in (
            'my_reward_collection','vendor_set_desasiswa','my_partner_invitations','vendor_respond_partner',
            'admin_list_vendors','admin_set_vendor_desasiswa','admin_invite_partner','admin_remove_partner')
    loop
        execute 'revoke all on function ' || f.sig || ' from public, anon';
        execute 'grant execute on function ' || f.sig || ' to authenticated';
    end loop;
end $$;
