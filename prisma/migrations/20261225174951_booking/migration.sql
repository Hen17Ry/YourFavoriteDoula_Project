/*
  Warnings:

  - You are about to drop the column `cal_booking_uid` on the `appointments` table. All the data in the column will be lost.
  - You are about to drop the column `cal_booking_uid` on the `discovery_calls` table. All the data in the column will be lost.
  - You are about to drop the column `meeting_url` on the `discovery_calls` table. All the data in the column will be lost.

*/
-- CreateEnum
CREATE TYPE "call_channel" AS ENUM ('VIDEO', 'PHONE');

-- CreateEnum
CREATE TYPE "call_notice_kind" AS ENUM ('BOOKED', 'MOVED', 'CANCELLED', 'EXISTING', 'DAY_BEFORE', 'HOUR_BEFORE');

-- CreateEnum
CREATE TYPE "call_party" AS ENUM ('GUEST', 'DOULA');

-- CreateEnum
CREATE TYPE "exception_kind" AS ENUM ('BLOCKED', 'OPEN');

-- DropIndex
DROP INDEX "appointments_cal_booking_uid_key";

-- DropIndex
DROP INDEX "discovery_calls_cal_booking_uid_key";

-- AlterTable
ALTER TABLE "appointments" DROP COLUMN "cal_booking_uid";

-- AlterTable
ALTER TABLE "discovery_calls" DROP COLUMN "cal_booking_uid",
DROP COLUMN "meeting_url",
ADD COLUMN     "channel" "call_channel" NOT NULL DEFAULT 'VIDEO',
ADD COLUMN     "moves" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "phone" TEXT;

-- CreateTable
CREATE TABLE "call_links" (
    "token_hash" TEXT NOT NULL,
    "call_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "call_links_pkey" PRIMARY KEY ("token_hash")
);

-- CreateTable
CREATE TABLE "call_notices" (
    "id" UUID NOT NULL,
    "call_id" UUID NOT NULL,
    "kind" "call_notice_kind" NOT NULL,
    "party" "call_party" NOT NULL,
    "for_start" TIMESTAMPTZ(3) NOT NULL,
    "send_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "note" TEXT,
    "claimed_at" TIMESTAMPTZ(3),
    "tries" INTEGER NOT NULL DEFAULT 0,
    "sent_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "call_notices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "doula_calendars" (
    "doula_id" UUID NOT NULL,
    "meeting_url" TEXT,
    "min_notice_hours" INTEGER NOT NULL DEFAULT 24,
    "open_days" INTEGER NOT NULL DEFAULT 30,
    "break_minutes" INTEGER NOT NULL DEFAULT 10,
    "max_per_day" INTEGER NOT NULL DEFAULT 4,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "doula_calendars_pkey" PRIMARY KEY ("doula_id")
);

-- CreateTable
CREATE TABLE "availability_hours" (
    "id" UUID NOT NULL,
    "doula_id" UUID NOT NULL,
    "weekday" INTEGER NOT NULL,
    "start_minute" INTEGER NOT NULL,
    "end_minute" INTEGER NOT NULL,

    CONSTRAINT "availability_hours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "availability_exceptions" (
    "id" UUID NOT NULL,
    "doula_id" UUID NOT NULL,
    "kind" "exception_kind" NOT NULL,
    "first_day" DATE NOT NULL,
    "last_day" DATE NOT NULL,
    "start_minute" INTEGER NOT NULL DEFAULT 0,
    "end_minute" INTEGER NOT NULL DEFAULT 1440,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "availability_exceptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "call_links_call_id_idx" ON "call_links"("call_id");

-- CreateIndex
CREATE INDEX "call_notices_call_id_idx" ON "call_notices"("call_id");

-- CreateIndex
CREATE INDEX "availability_hours_doula_id_idx" ON "availability_hours"("doula_id");

-- CreateIndex
CREATE INDEX "availability_exceptions_doula_id_last_day_idx" ON "availability_exceptions"("doula_id", "last_day");

-- CreateIndex
CREATE INDEX "discovery_calls_starts_at_idx" ON "discovery_calls"("starts_at");

-- AddForeignKey
ALTER TABLE "call_links" ADD CONSTRAINT "call_links_call_id_fkey" FOREIGN KEY ("call_id") REFERENCES "discovery_calls"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "call_notices" ADD CONSTRAINT "call_notices_call_id_fkey" FOREIGN KEY ("call_id") REFERENCES "discovery_calls"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doula_calendars" ADD CONSTRAINT "doula_calendars_doula_id_fkey" FOREIGN KEY ("doula_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "availability_hours" ADD CONSTRAINT "availability_hours_doula_id_fkey" FOREIGN KEY ("doula_id") REFERENCES "doula_calendars"("doula_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "availability_exceptions" ADD CONSTRAINT "availability_exceptions_doula_id_fkey" FOREIGN KEY ("doula_id") REFERENCES "doula_calendars"("doula_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ===========================================================================
-- Règles écrites à la main : Prisma ne sait pas les décrire dans schema.prisma.
-- ===========================================================================

ALTER TABLE "discovery_calls"
  ADD CONSTRAINT "discovery_calls_phone_only_by_phone" CHECK (("channel" = 'PHONE') = ("phone" IS NOT NULL)),
  ADD CONSTRAINT "discovery_calls_phone_format" CHECK ("phone" ~ '^\+?[0-9]{8,15}$');

ALTER TABLE "call_links"
  ADD CONSTRAINT "call_links_hash_format" CHECK ("token_hash" ~ '^[0-9a-f]{64}$');

ALTER TABLE "doula_calendars"
  ADD CONSTRAINT "doula_calendars_meeting_url_https" CHECK ("meeting_url" ~ '^https://[^[:space:]]+$' AND length("meeting_url") <= 300),
  ADD CONSTRAINT "doula_calendars_ranges" CHECK (
    "min_notice_hours" BETWEEN 1 AND 336 AND "open_days" BETWEEN 1 AND 90
    AND "break_minutes" BETWEEN 0 AND 120 AND "max_per_day" BETWEEN 1 AND 20
  );

-- Deux plages d'un même jour ne se chevauchent pas.
ALTER TABLE "availability_hours"
  ADD CONSTRAINT "availability_hours_weekday" CHECK ("weekday" BETWEEN 1 AND 7),
  ADD CONSTRAINT "availability_hours_minutes" CHECK ("start_minute" >= 0 AND "end_minute" <= 1440 AND "end_minute" > "start_minute"),
  ADD CONSTRAINT "availability_hours_no_overlap" EXCLUDE USING gist (
    "doula_id" WITH =, "weekday" WITH =, int4range("start_minute", "end_minute") WITH &&
  );
ALTER TABLE "availability_exceptions"
  ADD CONSTRAINT "availability_exceptions_days" CHECK ("last_day" >= "first_day" AND "last_day" - "first_day" <= 366),
  ADD CONSTRAINT "availability_exceptions_minutes" CHECK ("start_minute" >= 0 AND "end_minute" <= 1440 AND "end_minute" > "start_minute");

-- Un même rappel n'existe qu'une fois par personne et par heure d'appel : il ne peut pas partir deux fois.
CREATE UNIQUE INDEX "call_notices_one_reminder" ON "call_notices" ("call_id", "party", "kind", "for_start")
  WHERE "kind" IN ('DAY_BEFORE', 'HOUR_BEFORE') AND "cancelled_at" IS NULL;
-- Les messages encore à envoyer, relus chaque minute.
CREATE INDEX "call_notices_pending" ON "call_notices" ("send_at") WHERE "sent_at" IS NULL AND "cancelled_at" IS NULL;

-- L'agenda d'une doula est partagé entre trois tables : appels, rendez-vous et séances de groupe.
-- Un verrou par doula met les écritures à la suite, puis chaque écriture regarde les autres tables.
-- Les contraintes d'exclusion de la première migration restent, pour une même table.
CREATE FUNCTION "lock_doula_agenda"("doula" uuid) RETURNS void LANGUAGE sql AS $$
  SELECT pg_advisory_xact_lock(hashtextextended("doula"::text, 5));
$$;

CREATE FUNCTION "refuse_agenda_overlap"("doula" uuid, "source" text, "row_id" uuid, "from_time" timestamptz, "to_time" timestamptz)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF (source <> 'appointments' AND EXISTS (
        SELECT 1 FROM appointments a WHERE a.doula_id = doula AND a.status <> 'CANCELLED' AND a.starts_at < to_time AND a.ends_at > from_time))
    OR (source <> 'discovery_calls' AND EXISTS (
        SELECT 1 FROM discovery_calls c WHERE c.doula_id = doula AND c.status <> 'CANCELLED' AND c.starts_at < to_time AND c.ends_at > from_time))
    OR EXISTS (
        SELECT 1 FROM cohort_sessions s JOIN cohorts g ON g.id = s.cohort_id
        WHERE g.doula_id = doula AND s.id <> row_id AND s.starts_at < to_time AND s.ends_at > from_time)
  THEN
    RAISE EXCEPTION 'doula_agenda_no_overlap' USING ERRCODE = 'exclusion_violation', CONSTRAINT = 'doula_agenda_no_overlap';
  END IF;
END $$;

CREATE FUNCTION "check_booking_overlap"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'CANCELLED' THEN RETURN NEW; END IF;
  -- Noter « fait » ou « absente » ne change pas l'agenda
  IF TG_OP = 'UPDATE' AND OLD.status <> 'CANCELLED'
    AND (OLD.doula_id, OLD.starts_at, OLD.ends_at) = (NEW.doula_id, NEW.starts_at, NEW.ends_at) THEN RETURN NEW; END IF;
  PERFORM lock_doula_agenda(NEW.doula_id);
  PERFORM refuse_agenda_overlap(NEW.doula_id, TG_TABLE_NAME::text, NEW.id, NEW.starts_at, NEW.ends_at);
  RETURN NEW;
END $$;

CREATE FUNCTION "check_session_overlap"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  doula uuid;
BEGIN
  SELECT g.doula_id INTO doula FROM cohorts g WHERE g.id = NEW.cohort_id;
  PERFORM lock_doula_agenda(doula);
  PERFORM refuse_agenda_overlap(doula, 'cohort_sessions', NEW.id, NEW.starts_at, NEW.ends_at);
  RETURN NEW;
END $$;

-- Confier un groupe à une autre doula revérifie toutes ses séances.
CREATE FUNCTION "check_cohort_overlap"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM lock_doula_agenda(NEW.doula_id);
  PERFORM refuse_agenda_overlap(NEW.doula_id, 'cohort_sessions', s.id, s.starts_at, s.ends_at) FROM cohort_sessions s WHERE s.cohort_id = NEW.id;
  RETURN NEW;
END $$;

CREATE TRIGGER "appointments_agenda" BEFORE INSERT OR UPDATE OF "doula_id", "starts_at", "ends_at", "status" ON "appointments"
  FOR EACH ROW EXECUTE FUNCTION "check_booking_overlap"();
CREATE TRIGGER "discovery_calls_agenda" BEFORE INSERT OR UPDATE OF "doula_id", "starts_at", "ends_at", "status" ON "discovery_calls"
  FOR EACH ROW EXECUTE FUNCTION "check_booking_overlap"();
CREATE TRIGGER "cohort_sessions_agenda" BEFORE INSERT OR UPDATE OF "cohort_id", "starts_at", "ends_at" ON "cohort_sessions"
  FOR EACH ROW EXECUTE FUNCTION "check_session_overlap"();
CREATE TRIGGER "cohorts_agenda" AFTER UPDATE OF "doula_id" ON "cohorts"
  FOR EACH ROW WHEN (OLD."doula_id" IS DISTINCT FROM NEW."doula_id") EXECUTE FUNCTION "check_cohort_overlap"();
