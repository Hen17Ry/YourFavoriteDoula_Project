-- Tout ou rien : sans cette transaction, une erreur au milieu laisserait la base à moitié changée.
BEGIN;

-- CreateEnum
CREATE TYPE "staff_status" AS ENUM ('INVITED', 'ACTIVE', 'DISABLED');

-- CreateEnum
CREATE TYPE "account_notice_kind" AS ENUM ('DOULA_CHANGED', 'WORK_GIVEN');

-- AlterEnum
ALTER TYPE "call_notice_kind" ADD VALUE 'REASSIGNED';
ALTER TYPE "call_notice_kind" ADD VALUE 'HANDED_OVER';

-- DropForeignKey
ALTER TABLE "enrollments" DROP CONSTRAINT "enrollments_cohort_id_fkey";

-- DropIndex
DROP INDEX "messages_mother_id_created_at_idx";

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "staff_status" "staff_status";
-- Les doulas et administrateurs déjà présents gardent leur accès.
UPDATE "users" SET "staff_status" = 'ACTIVE' WHERE "role" <> 'MOTHER';

-- AlterTable
ALTER TABLE "call_notices" ADD COLUMN     "doula_id" UUID;
UPDATE "call_notices" n SET "doula_id" = c."doula_id" FROM "discovery_calls" c WHERE c."id" = n."call_id" AND n."party" = 'DOULA';

-- AlterTable
ALTER TABLE "doula_calendars" ADD COLUMN     "ready_at" TIMESTAMPTZ(3);
-- Une doula déjà réservable le reste.
UPDATE "doula_calendars" c SET "ready_at" = c."created_at" WHERE c."meeting_url" IS NOT NULL AND (
  EXISTS (SELECT 1 FROM "availability_hours" h WHERE h."doula_id" = c."doula_id")
  OR EXISTS (SELECT 1 FROM "availability_exceptions" e WHERE e."doula_id" = c."doula_id" AND e."kind" = 'OPEN'));

-- AlterTable
-- Doula d'une inscription : celle du groupe, sinon celle de ses rendez-vous, sinon la seule doula du site.
-- S'il y en a plusieurs et que rien ne permet de choisir, la migration s'arrête sans rien changer.
CREATE FUNCTION pg_temp.only_doula() RETURNS uuid LANGUAGE sql AS $$
  SELECT CASE WHEN count(*) = 1 THEN min("id"::text)::uuid END FROM "users" WHERE "role" = 'DOULA';
$$;
ALTER TABLE "enrollments" ADD COLUMN     "doula_id" UUID;
UPDATE "enrollments" e SET "doula_id" = COALESCE(
  (SELECT g."doula_id" FROM "cohorts" g WHERE g."id" = e."cohort_id"),
  (SELECT a."doula_id" FROM "appointments" a WHERE a."enrollment_id" = e."id" ORDER BY a."starts_at" DESC LIMIT 1),
  pg_temp.only_doula());
ALTER TABLE "enrollments" ALTER COLUMN "doula_id" SET NOT NULL;

-- AlterTable
ALTER TABLE "messages" ADD COLUMN     "doula_id" UUID;
UPDATE "messages" m SET "doula_id" = COALESCE(
  (SELECT u."id" FROM "users" u WHERE u."id" = m."sender_id" AND u."role" = 'DOULA'),
  (SELECT e."doula_id" FROM "enrollments" e WHERE e."user_id" = m."mother_id" ORDER BY e."starts_at" DESC LIMIT 1),
  pg_temp.only_doula());
ALTER TABLE "messages" ALTER COLUMN "doula_id" SET NOT NULL;

-- AlterTable
-- « Partagé avec la doula » devient « partagé avec cette doula ». Dans le doute, plus partagé.
ALTER TABLE "plans" ADD COLUMN     "shared_with_doula_id" UUID;
UPDATE "plans" p SET "shared_with_doula_id" = (
  SELECT e."doula_id" FROM "enrollments" e WHERE e."user_id" = p."user_id" ORDER BY e."starts_at" DESC LIMIT 1
) WHERE p."shared_with_doula";
ALTER TABLE "plans" DROP COLUMN "shared_with_doula";

-- AlterTable
-- « Partagé avec la doula » devient « partagé avec cette doula ». Dans le doute, plus partagé.
ALTER TABLE "medical_notes" ADD COLUMN     "shared_with_doula_id" UUID;
UPDATE "medical_notes" p SET "shared_with_doula_id" = (
  SELECT e."doula_id" FROM "enrollments" e WHERE e."user_id" = p."user_id" ORDER BY e."starts_at" DESC LIMIT 1
) WHERE p."shared_with_doula";
ALTER TABLE "medical_notes" DROP COLUMN "shared_with_doula";

-- CreateTable
CREATE TABLE "doula_invitations" (
    "doula_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "doula_invitations_pkey" PRIMARY KEY ("doula_id")
);

-- CreateTable
CREATE TABLE "account_notices" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" "account_notice_kind" NOT NULL,
    "doula_id" UUID,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "claimed_at" TIMESTAMPTZ(3),
    "tries" INTEGER NOT NULL DEFAULT 0,
    "sent_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "account_notices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_events" (
    "id" UUID NOT NULL,
    "actor_id" UUID,
    "action" TEXT NOT NULL,
    "target_id" UUID,
    "details" JSONB NOT NULL DEFAULT '{}',
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "min_notice_hours" INTEGER NOT NULL DEFAULT 1,
    "open_days" INTEGER NOT NULL DEFAULT 90,
    "call_retention_days" INTEGER,
    "retention_reviewed_by" TEXT,
    "retention_reviewed_on" DATE,
    "contact_email" TEXT,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "doula_invitations_token_hash_key" ON "doula_invitations"("token_hash");

-- CreateIndex
CREATE INDEX "account_notices_user_id_idx" ON "account_notices"("user_id");

-- CreateIndex
CREATE INDEX "admin_events_at_idx" ON "admin_events"("at");

-- CreateIndex
CREATE INDEX "cohorts_doula_id_idx" ON "cohorts"("doula_id");

-- CreateIndex
CREATE UNIQUE INDEX "cohorts_id_doula_id_key" ON "cohorts"("id", "doula_id");

-- CreateIndex
CREATE INDEX "enrollments_doula_id_idx" ON "enrollments"("doula_id");

-- CreateIndex
CREATE INDEX "messages_mother_id_doula_id_created_at_idx" ON "messages"("mother_id", "doula_id", "created_at");

-- AddForeignKey
ALTER TABLE "doula_invitations" ADD CONSTRAINT "doula_invitations_doula_id_fkey" FOREIGN KEY ("doula_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_notices" ADD CONSTRAINT "account_notices_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_notices" ADD CONSTRAINT "account_notices_doula_id_fkey" FOREIGN KEY ("doula_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "call_notices" ADD CONSTRAINT "call_notices_doula_id_fkey" FOREIGN KEY ("doula_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_cohort_id_doula_id_fkey" FOREIGN KEY ("cohort_id", "doula_id") REFERENCES "cohorts"("id", "doula_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_doula_id_fkey" FOREIGN KEY ("doula_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_doula_id_fkey" FOREIGN KEY ("doula_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plans" ADD CONSTRAINT "plans_shared_with_doula_id_fkey" FOREIGN KEY ("shared_with_doula_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medical_notes" ADD CONSTRAINT "medical_notes_shared_with_doula_id_fkey" FOREIGN KEY ("shared_with_doula_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ===========================================================================
-- Règles écrites à la main : Prisma ne sait pas les décrire dans schema.prisma.
-- ===========================================================================

INSERT INTO "settings" ("id", "updated_at") VALUES (1, CURRENT_TIMESTAMP);

ALTER TABLE "users"
  ADD CONSTRAINT "users_staff_status_by_role" CHECK (("role" = 'MOTHER') = ("staff_status" IS NULL));

ALTER TABLE "doula_invitations"
  ADD CONSTRAINT "doula_invitations_hash_format" CHECK ("token_hash" ~ '^[0-9a-f]{64}$');

ALTER TABLE "call_notices"
  ADD CONSTRAINT "call_notices_doula_by_party" CHECK (("party" = 'DOULA') = ("doula_id" IS NOT NULL));

-- Un message est écrit par la mère ou par la doula de cet échange, personne d'autre.
ALTER TABLE "messages"
  ADD CONSTRAINT "messages_sender_in_conversation" CHECK ("sender_id" IS NULL OR "sender_id" IN ("mother_id", "doula_id"));

ALTER TABLE "settings"
  ADD CONSTRAINT "settings_one_row" CHECK ("id" = 1),
  ADD CONSTRAINT "settings_ranges" CHECK ("min_notice_hours" BETWEEN 1 AND 336 AND "open_days" BETWEEN 1 AND 90),
  ADD CONSTRAINT "settings_retention_range" CHECK ("call_retention_days" BETWEEN 30 AND 3650),
  ADD CONSTRAINT "settings_retention_review" CHECK (
    ("retention_reviewed_by" IS NULL) = ("retention_reviewed_on" IS NULL)
    AND ("retention_reviewed_by" IS NULL OR ("call_retention_days" IS NOT NULL AND length(trim("retention_reviewed_by")) > 0))
  );

CREATE INDEX "account_notices_pending" ON "account_notices" ("created_at") WHERE "sent_at" IS NULL AND "cancelled_at" IS NULL;

-- Le journal de l'administration ne se modifie pas et ne s'efface pas, même par une erreur dans le code.
CREATE FUNCTION "refuse_journal_change"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'admin_events_append_only' USING ERRCODE = 'restrict_violation';
END $$;
CREATE TRIGGER "admin_events_append_only" BEFORE UPDATE OR DELETE ON "admin_events"
  FOR EACH ROW EXECUTE FUNCTION "refuse_journal_change"();
CREATE TRIGGER "admin_events_no_truncate" BEFORE TRUNCATE ON "admin_events"
  FOR EACH STATEMENT EXECUTE FUNCTION "refuse_journal_change"();

-- Il reste toujours au moins un administrateur actif. Le verrou met deux départs simultanés l'un après l'autre.
CREATE FUNCTION "keep_one_admin"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('last-admin', 5));
  IF NOT EXISTS (SELECT 1 FROM users WHERE role = 'ADMIN' AND staff_status = 'ACTIVE') THEN
    RAISE EXCEPTION 'last_active_admin' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER "users_keep_one_admin_update" AFTER UPDATE OF "role", "staff_status" ON "users"
  FOR EACH ROW WHEN (OLD."role" = 'ADMIN' AND OLD."staff_status" = 'ACTIVE' AND (NEW."role" <> 'ADMIN' OR NEW."staff_status" <> 'ACTIVE'))
  EXECUTE FUNCTION "keep_one_admin"();
CREATE TRIGGER "users_keep_one_admin_delete" AFTER DELETE ON "users"
  FOR EACH ROW WHEN (OLD."role" = 'ADMIN' AND OLD."staff_status" = 'ACTIVE') EXECUTE FUNCTION "keep_one_admin"();

COMMIT;
