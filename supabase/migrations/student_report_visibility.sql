-- =====================================================================
-- EcoBite – let students see their own food-issue reports
-- Run once in Supabase Dashboard -> SQL Editor. Safe to re-run.
--
-- My Passes hides "Report food issue" for meals the student already reported
-- and shows the report's status (under review / upheld / reviewed). For that the
-- student must be able to read their OWN rows in quality_reports. Nobody can read
-- anyone else's reports, and nothing else about the table changes.
-- =====================================================================

do $$
begin
    if not exists (select 1 from pg_policies
                   where tablename = 'quality_reports' and policyname = 'Students view their own reports') then
        create policy "Students view their own reports" on public.quality_reports
            for select using (auth.uid() = reporter_id);
    end if;
end $$;
