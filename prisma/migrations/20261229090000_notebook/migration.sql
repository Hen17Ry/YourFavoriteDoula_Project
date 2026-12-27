-- Étape 11 : « Mon carnet » (plans, rendez-vous médicaux, partages). Les deux anciennes tables, « plans » et « medical_notes »,
-- n'ont jamais servi : aucun écran n'y écrivait. La migration s'arrête, sans rien changer, si l'une d'elles contient une ligne.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "plans") OR EXISTS (SELECT 1 FROM "medical_notes") THEN
    RAISE EXCEPTION 'plans ou medical_notes contient des données : rien n''a été changé';
  END IF;
END $$;

-- CreateEnum
CREATE TYPE "visit_reminder" AS ENUM ('EMAIL', 'WEB_PUSH');

-- AlterEnum
ALTER TYPE "consent_type" ADD VALUE 'NOTEBOOK';

-- DropForeignKey
ALTER TABLE "plans" DROP CONSTRAINT "plans_shared_with_doula_id_fkey";

-- DropForeignKey
ALTER TABLE "medical_notes" DROP CONSTRAINT "medical_notes_user_id_fkey";

-- DropForeignKey
ALTER TABLE "medical_notes" DROP CONSTRAINT "medical_notes_shared_with_doula_id_fkey";

-- AlterTable
ALTER TABLE "plans" DROP COLUMN "content",
DROP COLUMN "shared_with_doula_id",
ADD COLUMN     "key_id" TEXT NOT NULL,
ADD COLUMN     "sealed" TEXT NOT NULL;

-- DropTable
DROP TABLE "medical_notes";

-- DropEnum
DROP TYPE "medical_note_kind";

-- CreateTable
CREATE TABLE "medical_visits" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "starts_at" TIMESTAMPTZ(3),
    "timezone" TEXT NOT NULL,
    "sealed" TEXT NOT NULL,
    "key_id" TEXT NOT NULL,
    "revision" UUID NOT NULL,
    "reminder" "visit_reminder",
    "reminder_hours" INTEGER,
    "remind_at" TIMESTAMPTZ(3),
    "remind_claimed_at" TIMESTAMPTZ(3),
    "reminded_at" TIMESTAMPTZ(3),
    "reminder_stopped" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "medical_visits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notebook_shares" (
    "id" UUID NOT NULL,
    "mother_id" UUID NOT NULL,
    "doula_id" UUID NOT NULL,
    "enrollment_id" UUID NOT NULL,
    "plan_id" UUID,
    "visit_id" UUID,
    "granted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawn_at" TIMESTAMPTZ(3),

    CONSTRAINT "notebook_shares_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "medical_visits_user_id_idx" ON "medical_visits"("user_id");

-- CreateIndex
CREATE INDEX "medical_visits_remind_at_idx" ON "medical_visits"("remind_at");

-- CreateIndex
CREATE INDEX "notebook_shares_mother_id_idx" ON "notebook_shares"("mother_id");

-- CreateIndex
CREATE INDEX "notebook_shares_doula_id_idx" ON "notebook_shares"("doula_id");

-- AddForeignKey
ALTER TABLE "medical_visits" ADD CONSTRAINT "medical_visits_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notebook_shares" ADD CONSTRAINT "notebook_shares_mother_id_fkey" FOREIGN KEY ("mother_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notebook_shares" ADD CONSTRAINT "notebook_shares_doula_id_fkey" FOREIGN KEY ("doula_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notebook_shares" ADD CONSTRAINT "notebook_shares_enrollment_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "enrollments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notebook_shares" ADD CONSTRAINT "notebook_shares_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notebook_shares" ADD CONSTRAINT "notebook_shares_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "medical_visits"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Écrit à la main : ce que Prisma ne sait pas décrire.
-- Un partage porte sur un plan ou sur un rendez-vous, jamais les deux.
ALTER TABLE "notebook_shares" ADD CONSTRAINT "notebook_shares_one_subject" CHECK (num_nonnulls("plan_id", "visit_id") = 1);
ALTER TABLE "notebook_shares" ADD CONSTRAINT "notebook_shares_dates" CHECK ("withdrawn_at" IS NULL OR "withdrawn_at" >= "granted_at");
-- Un seul accord en cours par élément.
CREATE UNIQUE INDEX "notebook_shares_active_plan" ON "notebook_shares" ("plan_id") WHERE "withdrawn_at" IS NULL AND "plan_id" IS NOT NULL;
CREATE UNIQUE INDEX "notebook_shares_active_visit" ON "notebook_shares" ("visit_id") WHERE "withdrawn_at" IS NULL AND "visit_id" IS NOT NULL;
-- Un rappel est complet ou absent, et il lui faut une date.
ALTER TABLE "medical_visits" ADD CONSTRAINT "medical_visits_reminder" CHECK (
  (num_nonnulls("reminder", "reminder_hours", "remind_at") = 0) OR (num_nonnulls("reminder", "reminder_hours", "remind_at", "starts_at") = 4 AND "remind_at" < "starts_at")
);

-- Sa doula change : tous ses partages s'arrêtent, dans la même opération. Elle les redonne si elle veut.
CREATE FUNCTION close_notebook_shares() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE notebook_shares SET withdrawn_at = GREATEST(now(), granted_at) WHERE mother_id = NEW.user_id AND withdrawn_at IS NULL;
  RETURN NULL;
END $$;
CREATE TRIGGER enrollments_close_shares AFTER UPDATE OF doula_id ON enrollments
  FOR EACH ROW WHEN (OLD.doula_id IS DISTINCT FROM NEW.doula_id) EXECUTE FUNCTION close_notebook_shares();
