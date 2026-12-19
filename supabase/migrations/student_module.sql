-- =====================================================================
-- EcoBite – Student Module (Module 1) migration
-- Run once in Supabase Dashboard -> SQL Editor. Safe to re-run.
-- Only adds what's missing; existing tables, RPCs and policies are untouched.
-- (profiles.dietary_prefs and profiles.allergies already exist.)
-- =====================================================================

-- 1. UC-S02: preferred pickup hubs + new-drop alert toggle
alter table public.profiles add column if not exists preferred_hubs   text[]  default '{}';
alter table public.profiles add column if not exists notify_new_drops boolean default true;

-- 2. UC-S09: pickup feedback (separate table so students never need UPDATE rights on reservations)
create table if not exists public.reservation_feedback (
    id             uuid primary key default gen_random_uuid(),
    reservation_id uuid not null unique references public.reservations(id) on delete cascade,
    student_id     uuid not null references public.profiles(id) on delete cascade,
    rating         smallint not null check (rating between 1 and 5),
    comment        text check (char_length(comment) <= 300),
    created_at     timestamptz not null default now()
);

alter table public.reservation_feedback enable row level security;

do $$
begin
    -- Students read their own feedback
    if not exists (select 1 from pg_policies
                   where tablename = 'reservation_feedback' and policyname = 'Students can view their own feedback') then
        create policy "Students can view their own feedback" on public.reservation_feedback
            for select using (auth.uid() = student_id);
    end if;

    -- Students can only rate their own *claimed* reservations
    if not exists (select 1 from pg_policies
                   where tablename = 'reservation_feedback' and policyname = 'Students can rate their own claimed reservations') then
        create policy "Students can rate their own claimed reservations" on public.reservation_feedback
            for insert with check (
                auth.uid() = student_id
                and exists (
                    select 1 from public.reservations r
                    where r.id = reservation_id
                      and r.student_id = auth.uid()
                      and r.status = 'claimed'
                )
            );
    end if;
end $$;

-- 3. Realtime on reservations, so the student's pass flips to "Collected"
--    the moment the vendor scans it. (listings is already in the publication.)
do $$
begin
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and tablename = 'reservations') then
        alter publication supabase_realtime add table public.reservations;
    end if;
end $$;
