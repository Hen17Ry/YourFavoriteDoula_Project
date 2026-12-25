-- Le code « restrict_violation » était lu par Prisma comme une clé étrangère : la vraie raison disparaissait.
CREATE OR REPLACE FUNCTION "refuse_journal_change"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'admin_events_append_only';
END $$;

CREATE OR REPLACE FUNCTION "keep_one_admin"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('last-admin', 5));
  IF NOT EXISTS (SELECT 1 FROM users WHERE role = 'ADMIN' AND staff_status = 'ACTIVE') THEN
    RAISE EXCEPTION 'last_active_admin';
  END IF;
  RETURN NULL;
END $$;
