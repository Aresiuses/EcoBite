-- =====================================================================
-- EcoBite – Student Module: cancel a reservation
-- Run once in Supabase Dashboard -> SQL Editor. Safe to re-run.
--
-- A student can cancel their own uncollected ('pending') pass.
-- The portion goes back to the listing so other students can reserve it.
-- Runs as one transaction, so the reservation and the listing never get out of sync.
-- =====================================================================

create or replace function public.cancel_reservation(p_reservation_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_res public.reservations%rowtype;
begin
    -- Lock the student's own reservation
    select * into v_res
      from public.reservations
     where id = p_reservation_id
       and student_id = auth.uid()
       for update;

    if not found then
        raise exception 'Reservation not found.';
    end if;

    if v_res.status <> 'pending' then
        raise exception 'Only passes that have not been collected yet can be cancelled.';
    end if;

    update public.reservations
       set status = 'cancelled'
     where id = v_res.id;

    -- Put the portion back; re-open the listing if it had sold out and has not expired
    update public.listings
       set remaining_portions = remaining_portions + coalesce(v_res.portions_reserved, 1),
           status = case
                        when status = 'sold_out' and expires_at > now() then 'active'
                        else status
                    end
     where id = v_res.listing_id;
end;
$$;

revoke all on function public.cancel_reservation(uuid) from public;
grant execute on function public.cancel_reservation(uuid) to authenticated;
