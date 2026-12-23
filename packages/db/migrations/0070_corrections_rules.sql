-- Corrections of approved expenses, held by the database whoever asks (FR-EXP-03, ADR-0056).
-- Hand-written (drizzle-kit --custom).

-- A reversal cancels an approved expense to the cent, in its currency and on its date; a new
-- version replaces an approved one, and is one version on.
CREATE FUNCTION check_correction() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
DECLARE
  was expenses%ROWTYPE;
BEGIN
  SELECT * INTO was FROM expenses e
   WHERE e.org_id = NEW.org_id AND e.id = coalesce(NEW.reversal_of_id, NEW.replaces_id);
  IF was.id IS NULL OR was.status NOT IN ('approved', 'settled') OR was.reversal_of_id IS NOT NULL THEN
    RAISE EXCEPTION 'correction: only an approved expense is corrected'
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.reversal_of_id IS NOT NULL
     AND (NEW.amount_minor, NEW.currency, NEW.transaction_date)
           IS DISTINCT FROM (-was.amount_minor, was.currency, was.transaction_date) THEN
    RAISE EXCEPTION 'correction: a reversal cancels what was approved, to the cent'
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.replaces_id IS NOT NULL AND NEW.version <> was.version + 1 THEN
    RAISE EXCEPTION 'correction: a new version is one on from the version it replaces'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER corrections_checked BEFORE INSERT ON expenses
  FOR EACH ROW WHEN (NEW.reversal_of_id IS NOT NULL OR NEW.replaces_id IS NOT NULL)
  EXECUTE FUNCTION check_correction();
--> statement-breakpoint

-- As migration 0047, and: a reversal changes only in where it is claimed, how far along it is and
-- the names it was submitted with; and what an expense corrects is set when it is made, for good.
CREATE OR REPLACE FUNCTION lock_approved_expenses() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF OLD.status IN ('approved', 'settled')
     AND ((to_jsonb(NEW) - ARRAY['status', 'updated_at'])
            IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status', 'updated_at'])
          OR NOT (NEW.status = OLD.status OR (OLD.status = 'approved' AND NEW.status = 'settled'))) THEN
    RAISE EXCEPTION 'locked: expense % is %, and is corrected by a reversal', OLD.id, OLD.status
      USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.reversal_of_id IS NOT NULL
     AND (to_jsonb(NEW) - ARRAY['status', 'updated_at', 'report_id', 'category_name', 'type_name'])
           IS DISTINCT FROM
         (to_jsonb(OLD) - ARRAY['status', 'updated_at', 'report_id', 'category_name', 'type_name']) THEN
    RAISE EXCEPTION 'locked: expense % is a reversal, and stays as it was made', OLD.id
      USING ERRCODE = 'check_violation';
  END IF;
  IF (NEW.reversal_of_id, NEW.replaces_id, NEW.version)
       IS DISTINCT FROM (OLD.reversal_of_id, OLD.replaces_id, OLD.version) THEN
    RAISE EXCEPTION 'locked: what expense % corrects is set when it is made', OLD.id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION check_correction() FROM PUBLIC;
--> statement-breakpoint

-- As migration 0068, and: an approved drive counts too, until it is corrected (Q66, option C).
CREATE OR REPLACE FUNCTION outdated_drives_due(rates_from date[], known_through date) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT DISTINCT m.org_id FROM mileage_logs m
    JOIN expenses e ON e.org_id = m.org_id AND e.id = m.expense_id
   WHERE m.rate_source = 'irs-business'
     AND (e.status IN ('needs_review', 'ready')
       OR (e.status IN ('approved', 'settled') AND NOT EXISTS (
             SELECT 1 FROM expenses r WHERE r.org_id = e.org_id AND r.reversal_of_id = e.id)))
     AND e.amount_minor IS NOT NULL
     AND m.travel_date <= known_through
     AND EXISTS (
       SELECT 1 FROM unnest(rates_from) AS r(starts)
        WHERE r.starts > m.rate_effective_from AND r.starts <= m.travel_date)
$$;
