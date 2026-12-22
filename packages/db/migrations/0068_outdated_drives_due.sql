-- Drives at an IRS rate added late (GAP-65, Q66). Hand-written (drizzle-kit --custom).

-- The organizations with a drive not yet submitted that was paid at an IRS rate a newer one had
-- already replaced on its date. `rates_from` is the day each IRS rate the app holds took effect,
-- and `known_through` the last day it knows the rate for: the rates are kept in the domain, so
-- the app passes them. The hourly report schedule asks this beside report_work_due(), then prices
-- them again inside each organization as the app. It runs as its owner because the schedule is in
-- no organization yet, and answers with organization ids only, so the app still reads no
-- tenant's rows outside withOrg().
CREATE FUNCTION outdated_drives_due(rates_from date[], known_through date) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT DISTINCT m.org_id FROM mileage_logs m
    JOIN expenses e ON e.org_id = m.org_id AND e.id = m.expense_id
   WHERE m.rate_source = 'irs-business'
     AND e.status IN ('needs_review', 'ready')
     AND e.amount_minor IS NOT NULL
     AND m.travel_date <= known_through
     AND EXISTS (
       SELECT 1 FROM unnest(rates_from) AS r(starts)
        WHERE r.starts > m.rate_effective_from AND r.starts <= m.travel_date)
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION outdated_drives_due(date[], date) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION outdated_drives_due(date[], date) TO expensewise_app;
