-- =====================================================================
-- EcoBite v1.1 – Multi-select food categories (listings + menu presets)
-- Run once in Supabase Dashboard -> SQL Editor. Safe to re-run.
--
-- A dish can now be several categories at once (e.g. rice + chicken).
--   food_categories  text[]  every category the vendor picked
--   food_category    text    unchanged: the FIRST pick, still used for the CO2e factor,
--                            so verify_qr_claim and older screens keep working.
-- =====================================================================

alter table public.listings     add column if not exists food_categories text[] default '{}';
alter table public.menu_presets add column if not exists food_categories text[] default '{}';

-- Old rows: copy the single category into the new list
update public.listings
   set food_categories = array[food_category]
 where (food_categories is null or cardinality(food_categories) = 0)
   and food_category is not null;

update public.menu_presets
   set food_categories = array[food_category]
 where (food_categories is null or cardinality(food_categories) = 0)
   and food_category is not null;

-- Keep the two in step for any insert/update that only sets one of them
create or replace function public.sync_food_categories()
returns trigger
language plpgsql
as $$
begin
    if new.food_categories is null or cardinality(new.food_categories) = 0 then
        if new.food_category is not null then
            new.food_categories := array[new.food_category];
        end if;
    elsif new.food_category is null or not (new.food_category = any(new.food_categories)) then
        new.food_category := new.food_categories[1];
    end if;
    return new;
end;
$$;

drop trigger if exists listings_sync_food_categories on public.listings;
create trigger listings_sync_food_categories
    before insert or update on public.listings
    for each row execute function public.sync_food_categories();

drop trigger if exists menu_presets_sync_food_categories on public.menu_presets;
create trigger menu_presets_sync_food_categories
    before insert or update on public.menu_presets
    for each row execute function public.sync_food_categories();
