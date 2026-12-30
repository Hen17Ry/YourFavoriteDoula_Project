-- AlterTable
ALTER TABLE "users" ADD COLUMN     "guide_hidden_at" TIMESTAMPTZ(3),
ADD COLUMN     "terms_accepted_at" TIMESTAMPTZ(3),
ADD COLUMN     "terms_version" TEXT;

-- AlterTable
ALTER TABLE "settings" ADD COLUMN     "call_minutes" INTEGER NOT NULL DEFAULT 20,
ADD COLUMN     "first_reminder_hours" INTEGER NOT NULL DEFAULT 24,
ADD COLUMN     "last_reminder_minutes" INTEGER NOT NULL DEFAULT 60;

-- AlterTable
ALTER TABLE "discovery_calls" ADD COLUMN     "not_suitable_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "messages" ADD COLUMN     "appointment_id" UUID;

-- CreateTable
CREATE TABLE "mail_texts" (
    "key" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "mail_texts_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "messages_appointment_id_idx" ON "messages"("appointment_id");

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Écrit à la main : ce que Prisma ne sait pas décrire.
-- Un seul rappel vient avant l'autre, et un appel tient dans des quarts d'heure raisonnables.
ALTER TABLE "settings"
  ADD CONSTRAINT "settings_call_minutes" CHECK ("call_minutes" BETWEEN 10 AND 60),
  ADD CONSTRAINT "settings_reminders" CHECK ("first_reminder_hours" BETWEEN 3 AND 72 AND "last_reminder_minutes" BETWEEN 15 AND 120);
-- Conclure « pas adapté » demande un appel qui a eu lieu.
ALTER TABLE "discovery_calls" ADD CONSTRAINT "discovery_calls_not_suitable" CHECK ("not_suitable_at" IS NULL OR "status" = 'COMPLETED');
-- Les conditions acceptées et leur date vont ensemble, et seulement pour une mère.
ALTER TABLE "users" ADD CONSTRAINT "users_terms" CHECK (num_nonnulls("terms_version", "terms_accepted_at") <> 1 AND ("terms_version" IS NULL OR "role" = 'MOTHER'));
ALTER TABLE "mail_texts" ADD CONSTRAINT "mail_texts_size" CHECK (length("text") BETWEEN 1 AND 600);
