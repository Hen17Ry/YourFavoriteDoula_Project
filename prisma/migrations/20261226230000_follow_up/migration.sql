-- Étape 8 : séances, rendez-vous et messages chiffrés.
-- Deux colonnes disparaissent. Si elles contiennent quelque chose, tout s'arrête ici, sans rien changer.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "messages") THEN RAISE EXCEPTION 'La table messages contient des textes en clair : les chiffrer avant cette migration'; END IF;
  IF EXISTS (SELECT 1 FROM "appointments" WHERE "meeting_url" IS NOT NULL) THEN RAISE EXCEPTION 'appointments.meeting_url contient des liens : les reprendre avant cette migration'; END IF;
END $$;

-- CreateEnum
CREATE TYPE "hours_purpose" AS ENUM ('BOTH', 'CALLS', 'APPOINTMENTS');

-- CreateEnum
CREATE TYPE "session_status" AS ENUM ('SCHEDULED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "agenda_notice_kind" AS ENUM ('BOOKED', 'MOVED', 'CANCELLED', 'DAY_BEFORE', 'HOUR_BEFORE');

-- CreateEnum
CREATE TYPE "template_kind" AS ENUM ('URGENT', 'NORMAL');

-- AlterEnum
ALTER TYPE "account_notice_kind" ADD VALUE 'MESSAGE_WAITING';
ALTER TYPE "account_notice_kind" ADD VALUE 'HELP_ASKED';

-- DropIndex
DROP INDEX "cohort_sessions_cohort_id_starts_at_key";

-- AlterTable
ALTER TABLE "account_notices" ADD COLUMN     "send_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "settings" ADD COLUMN     "message_retention_days" INTEGER,
ADD COLUMN     "message_retention_enabled_at" TIMESTAMPTZ(3),
ADD COLUMN     "message_retention_reviewed_by" TEXT,
ADD COLUMN     "message_retention_reviewed_on" DATE,
ADD COLUMN     "reply_hours" INTEGER NOT NULL DEFAULT 24;

-- AlterTable
ALTER TABLE "availability_hours" ADD COLUMN     "purpose" "hours_purpose" NOT NULL DEFAULT 'BOTH';

-- AlterTable
ALTER TABLE "availability_exceptions" ADD COLUMN     "purpose" "hours_purpose" NOT NULL DEFAULT 'BOTH';

-- AlterTable
ALTER TABLE "cohort_sessions" ADD COLUMN     "dated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "moves" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "position" INTEGER,
ADD COLUMN     "status" "session_status" NOT NULL DEFAULT 'SCHEDULED';

-- Le numéro d'une séance est son rang d'aujourd'hui. Il ne change plus ensuite.
UPDATE "cohort_sessions" s SET "position" = r.n, "dated_at" = s."created_at"
  FROM (SELECT "id", row_number() OVER (PARTITION BY "cohort_id" ORDER BY "starts_at") AS n FROM "cohort_sessions") r WHERE r."id" = s."id";
ALTER TABLE "cohort_sessions" ALTER COLUMN "position" SET NOT NULL;

-- AlterTable
ALTER TABLE "enrollments" ADD COLUMN     "booking_reopened_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "appointments" DROP COLUMN "meeting_url",
ADD COLUMN     "dated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "moves" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "messages" DROP COLUMN "body",
DROP COLUMN "updated_at",
ADD COLUMN     "edited_at" TIMESTAMPTZ(3),
ADD COLUMN     "key_id" CHAR(8) NOT NULL,
ADD COLUMN     "sealed" TEXT NOT NULL,
ADD COLUMN     "send_id" UUID NOT NULL;

-- CreateTable
CREATE TABLE "session_dates" (
    "id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "until" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "session_dates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agenda_notices" (
    "id" UUID NOT NULL,
    "kind" "agenda_notice_kind" NOT NULL,
    "user_id" UUID NOT NULL,
    "appointment_id" UUID,
    "session_id" UUID,
    "for_start" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "claimed_at" TIMESTAMPTZ(3),
    "tries" INTEGER NOT NULL DEFAULT 0,
    "sent_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agenda_notices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conversations" (
    "mother_id" UUID NOT NULL,
    "doula_id" UUID NOT NULL,
    "settled_at" TIMESTAMPTZ(3),

    CONSTRAINT "conversations_pkey" PRIMARY KEY ("mother_id","doula_id")
);

-- CreateTable
CREATE TABLE "message_shares" (
    "id" UUID NOT NULL,
    "mother_id" UUID NOT NULL,
    "doula_id" UUID NOT NULL,
    "granted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawn_at" TIMESTAMPTZ(3),

    CONSTRAINT "message_shares_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reply_templates" (
    "id" UUID NOT NULL,
    "doula_id" UUID NOT NULL,
    "kind" "template_kind" NOT NULL DEFAULT 'NORMAL',
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reply_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "help_requests" (
    "id" UUID NOT NULL,
    "doula_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMPTZ(3),

    CONSTRAINT "help_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "session_dates_session_id_idx" ON "session_dates"("session_id");

-- CreateIndex
CREATE INDEX "agenda_notices_user_id_idx" ON "agenda_notices"("user_id");

-- CreateIndex
CREATE INDEX "agenda_notices_appointment_id_idx" ON "agenda_notices"("appointment_id");

-- CreateIndex
CREATE INDEX "agenda_notices_session_id_idx" ON "agenda_notices"("session_id");

-- CreateIndex
CREATE INDEX "message_shares_mother_id_doula_id_idx" ON "message_shares"("mother_id", "doula_id");

-- CreateIndex
CREATE INDEX "reply_templates_doula_id_idx" ON "reply_templates"("doula_id");

-- CreateIndex
CREATE INDEX "help_requests_doula_id_idx" ON "help_requests"("doula_id");

-- CreateIndex
CREATE INDEX "cohort_sessions_starts_at_idx" ON "cohort_sessions"("starts_at");

-- CreateIndex
CREATE UNIQUE INDEX "cohort_sessions_cohort_id_position_key" ON "cohort_sessions"("cohort_id", "position");

-- CreateIndex
CREATE INDEX "messages_key_id_idx" ON "messages"("key_id");

-- CreateIndex
CREATE UNIQUE INDEX "messages_sender_id_send_id_key" ON "messages"("sender_id", "send_id");

-- AddForeignKey
ALTER TABLE "session_dates" ADD CONSTRAINT "session_dates_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "cohort_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agenda_notices" ADD CONSTRAINT "agenda_notices_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agenda_notices" ADD CONSTRAINT "agenda_notices_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agenda_notices" ADD CONSTRAINT "agenda_notices_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "cohort_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_mother_id_fkey" FOREIGN KEY ("mother_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_doula_id_fkey" FOREIGN KEY ("doula_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_shares" ADD CONSTRAINT "message_shares_mother_id_fkey" FOREIGN KEY ("mother_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_shares" ADD CONSTRAINT "message_shares_doula_id_fkey" FOREIGN KEY ("doula_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reply_templates" ADD CONSTRAINT "reply_templates_doula_id_fkey" FOREIGN KEY ("doula_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "help_requests" ADD CONSTRAINT "help_requests_doula_id_fkey" FOREIGN KEY ("doula_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Écrit à la main : Prisma ne voit pas ce qui suit.
ALTER TABLE "cohort_sessions" ADD CONSTRAINT "cohort_sessions_position" CHECK ("position" >= 1);
ALTER TABLE "agenda_notices"
  ADD CONSTRAINT "agenda_notices_one_subject" CHECK (("appointment_id" IS NULL) <> ("session_id" IS NULL));
-- Un même rappel n'existe qu'une fois par personne et par heure : il ne peut pas partir deux fois.
CREATE UNIQUE INDEX "agenda_notices_one_reminder" ON "agenda_notices" ("user_id", "kind", COALESCE("appointment_id", "session_id"), "for_start")
  WHERE "kind" IN ('DAY_BEFORE', 'HOUR_BEFORE') AND "cancelled_at" IS NULL;
CREATE INDEX "agenda_notices_pending" ON "agenda_notices" ("created_at") WHERE "sent_at" IS NULL AND "cancelled_at" IS NULL;

-- Un texte en clair n'entre pas dans cette table, même par une requête écrite à la main.
ALTER TABLE "messages"
  ADD CONSTRAINT "messages_sealed_format" CHECK ("sealed" ~ '^v1(\.[A-Za-z0-9_-]+){3}$'),
  ADD CONSTRAINT "messages_key_format" CHECK ("key_id" ~ '^[0-9a-f]{8}$');
CREATE UNIQUE INDEX "message_shares_one_active" ON "message_shares" ("mother_id", "doula_id") WHERE "withdrawn_at" IS NULL;
CREATE UNIQUE INDEX "reply_templates_one_urgent" ON "reply_templates" ("doula_id") WHERE "kind" = 'URGENT';
CREATE UNIQUE INDEX "help_requests_one_open" ON "help_requests" ("doula_id") WHERE "closed_at" IS NULL;

ALTER TABLE "availability_exceptions" ADD CONSTRAINT "availability_exceptions_purpose" CHECK ("kind" = 'OPEN' OR "purpose" = 'BOTH');
ALTER TABLE "settings"
  ADD CONSTRAINT "settings_reply_hours" CHECK ("reply_hours" BETWEEN 1 AND 240),
  ADD CONSTRAINT "settings_message_retention_range" CHECK ("message_retention_days" BETWEEN 30 AND 3650),
  ADD CONSTRAINT "settings_message_retention_review" CHECK (
    ("message_retention_reviewed_by" IS NULL) = ("message_retention_reviewed_on" IS NULL)
    AND ("message_retention_reviewed_by" IS NULL OR ("message_retention_days" IS NOT NULL AND length(trim("message_retention_reviewed_by")) > 0))),
  ADD CONSTRAINT "settings_message_retention_enabled" CHECK ("message_retention_enabled_at" IS NULL OR "message_retention_reviewed_by" IS NOT NULL);

-- Une séance annulée libère l'agenda de sa doula, comme un appel ou un rendez-vous annulé.
CREATE OR REPLACE FUNCTION "refuse_agenda_overlap"("doula" uuid, "source" text, "row_id" uuid, "from_time" timestamptz, "to_time" timestamptz)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF (source <> 'appointments' AND EXISTS (
        SELECT 1 FROM appointments a WHERE a.doula_id = doula AND a.status <> 'CANCELLED' AND a.starts_at < to_time AND a.ends_at > from_time))
    OR (source <> 'discovery_calls' AND EXISTS (
        SELECT 1 FROM discovery_calls c WHERE c.doula_id = doula AND c.status <> 'CANCELLED' AND c.starts_at < to_time AND c.ends_at > from_time))
    OR EXISTS (
        SELECT 1 FROM cohort_sessions s JOIN cohorts g ON g.id = s.cohort_id
        WHERE g.doula_id = doula AND s.id <> row_id AND s.status <> 'CANCELLED' AND s.starts_at < to_time AND s.ends_at > from_time)
  THEN
    RAISE EXCEPTION 'doula_agenda_no_overlap' USING ERRCODE = 'exclusion_violation', CONSTRAINT = 'doula_agenda_no_overlap';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION "check_session_overlap"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  doula uuid;
BEGIN
  IF NEW.status = 'CANCELLED' THEN RETURN NEW; END IF;
  SELECT g.doula_id INTO doula FROM cohorts g WHERE g.id = NEW.cohort_id;
  PERFORM lock_doula_agenda(doula);
  PERFORM refuse_agenda_overlap(doula, 'cohort_sessions', NEW.id, NEW.starts_at, NEW.ends_at);
  RETURN NEW;
END $$;
DROP TRIGGER "cohort_sessions_agenda" ON "cohort_sessions";
CREATE TRIGGER "cohort_sessions_agenda" BEFORE INSERT OR UPDATE OF "cohort_id", "starts_at", "ends_at", "status" ON "cohort_sessions"
  FOR EACH ROW EXECUTE FUNCTION "check_session_overlap"();

CREATE OR REPLACE FUNCTION "check_cohort_overlap"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM lock_doula_agenda(NEW.doula_id);
  PERFORM refuse_agenda_overlap(NEW.doula_id, 'cohort_sessions', s.id, s.starts_at, s.ends_at) FROM cohort_sessions s WHERE s.cohort_id = NEW.id AND s.status <> 'CANCELLED';
  RETURN NEW;
END $$;
