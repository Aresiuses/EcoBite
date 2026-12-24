-- =====================================================================
-- EcoBite v1.3 – Stall ratings
-- Run once in Supabase Dashboard -> SQL Editor, after student_module.sql. Safe to re-run.
-- Adds three read-only functions. No table, policy or existing function is changed.
--
--   stall_ratings()             everyone signed in: average and number of ratings per stall (Feed)
--   my_stall_reviews()          the vendor: their own stall's ratings and comments, WITHOUT student names
--   admin_stall_ratings()       admins: every stall with its average
--   admin_stall_reviews(uuid)   admins: one stall's ratings and comments, with student names
-- =====================================================================

create or replace function public.stall_ratings()
returns table (vendor_id uuid, average numeric, ratings integer)
language sql stable security definer set search_path = public as $$
    select l.vendor_id, round(avg(f.rating), 1), count(*)::integer
      from public.reservation_feedback f
      join public.reservations r on r.id = f.reservation_id
      join public.listings l on l.id = r.listing_id
     where auth.uid() is not null
     group by l.vendor_id;
$$;

-- Shared by the vendor and the admin view. Not callable from the app.
create or replace function public.stall_reviews(p_vendor_id uuid, p_names boolean)
returns json language sql stable security definer set search_path = public as $$
    with f as (
        select fb.rating, nullif(trim(fb.comment), '') as comment, fb.created_at, l.item_name, p.full_name
          from public.reservation_feedback fb
          join public.reservations r on r.id = fb.reservation_id
          join public.listings l on l.id = r.listing_id
          left join public.profiles p on p.id = fb.student_id
         where l.vendor_id = p_vendor_id
    )
    select json_build_object(
        'average', (select round(avg(rating), 1) from f),
        'ratings', (select count(*) from f),
        'stars',   (select json_agg((select count(*) from f where f.rating = n) order by n desc) from generate_series(1, 5) n), -- 5 stars first
        'reviews', coalesce((
            select json_agg(json_build_object(
                       'rating', x.rating, 'comment', x.comment, 'item_name', x.item_name, 'at', x.created_at,
                       'student', case when p_names then coalesce(x.full_name, 'Student') end) order by x.created_at desc)
              from (select * from f order by created_at desc limit 50) x), '[]'::json));
$$;

create or replace function public.my_stall_reviews()
returns json language plpgsql stable security definer set search_path = public as $$
declare
    v_vendor uuid;
begin
    select id into v_vendor from public.vendors where owner_id = auth.uid() limit 1;
    if v_vendor is null then raise exception 'Set up your stall first.'; end if;
    return public.stall_reviews(v_vendor, false);
end;
$$;

create or replace function public.admin_stall_ratings()
returns json language plpgsql stable security definer set search_path = public as $$
begin
    if not exists (select 1 from public.profiles where id = auth.uid() and role::text = 'admin') then
        raise exception 'Admins only.';
    end if;
    return (select coalesce(json_agg(x order by x.average asc nulls last, x.stall_name), '[]'::json) from (  -- lowest first
        select v.id as vendor_id, v.stall_name, v.campus_hub, s.average, coalesce(s.ratings, 0) as ratings
          from public.vendors v left join public.stall_ratings() s on s.vendor_id = v.id) x);
end;
$$;

create or replace function public.admin_stall_reviews(p_vendor_id uuid)
returns json language plpgsql stable security definer set search_path = public as $$
begin
    if not exists (select 1 from public.profiles where id = auth.uid() and role::text = 'admin') then
        raise exception 'Admins only.';
    end if;
    return public.stall_reviews(p_vendor_id, true);
end;
$$;

revoke all on function public.stall_reviews(uuid, boolean) from public, anon, authenticated;
revoke all on function public.stall_ratings(), public.my_stall_reviews(), public.admin_stall_ratings(), public.admin_stall_reviews(uuid) from public, anon;
grant execute on function public.stall_ratings(), public.my_stall_reviews(), public.admin_stall_ratings(), public.admin_stall_reviews(uuid) to authenticated;

notify pgrst, 'reload schema';
