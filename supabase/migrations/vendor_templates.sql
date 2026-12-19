-- =====================================================================
-- EcoBite v1.1 – Vendor listing templates (supervisor feedback #1)
-- Run once in Supabase Dashboard -> SQL Editor. Safe to re-run.
--
-- Turns menu_presets into full "drop templates": a template now also
-- remembers the usual portion count, pickup window, free/paid and allergens,
-- so a recurring drop is: tap template -> safety checklist -> live.
-- =====================================================================

alter table public.menu_presets add column if not exists default_portions        integer     default 5;
alter table public.menu_presets add column if not exists default_expiry_minutes  integer     default 45;
alter table public.menu_presets add column if not exists allergens               text[]      default '{}';
alter table public.menu_presets add column if not exists dietary_tags            text[]      default '{}';
alter table public.menu_presets add column if not exists use_count               integer     not null default 0;
alter table public.menu_presets add column if not exists last_used_at            timestamptz;
alter table public.menu_presets add column if not exists created_at              timestamptz default now();

-- Sanity limits (added as NOT VALID so old rows never block the migration)
do $$
begin
    if not exists (select 1 from pg_constraint where conname = 'menu_presets_default_portions_check') then
        alter table public.menu_presets
            add constraint menu_presets_default_portions_check
            check (default_portions is null or default_portions between 1 and 500) not valid;
    end if;
    if not exists (select 1 from pg_constraint where conname = 'menu_presets_default_expiry_check') then
        alter table public.menu_presets
            add constraint menu_presets_default_expiry_check
            check (default_expiry_minutes is null or default_expiry_minutes between 5 and 1440) not valid;
    end if;
end $$;

-- Vendors fully manage their own templates (read, add, edit, delete).
alter table public.menu_presets enable row level security;
grant select, insert, update, delete on public.menu_presets to authenticated;

do $$
begin
    if not exists (select 1 from pg_policies
                   where tablename = 'menu_presets' and policyname = 'Vendors manage their own menu templates') then
        create policy "Vendors manage their own menu templates" on public.menu_presets
            for all
            using (exists (select 1 from public.vendors v where v.id = vendor_id and v.owner_id = auth.uid()))
            with check (exists (select 1 from public.vendors v where v.id = vendor_id and v.owner_id = auth.uid()));
    end if;
end $$;

-- Bump a template's usage after it is published, so the most-used templates show first.
drop function if exists public.mark_template_used(uuid);

-- Takes text so it works whether menu_presets.id is a uuid or a bigint.
create or replace function public.mark_template_used(p_template_id text)
returns void
language sql
security invoker
set search_path = public
as $$
    update public.menu_presets
       set use_count = coalesce(use_count, 0) + 1,
           last_used_at = now()
     where id::text = p_template_id;
$$;

revoke all on function public.mark_template_used(text) from public, anon;
grant execute on function public.mark_template_used(text) to authenticated;
