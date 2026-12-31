-- CreateEnum
CREATE TYPE "recording_state" AS ENUM ('RUNNING', 'CLOSING', 'READY', 'FAILED');

-- AlterEnum


ALTER TYPE "agenda_notice_kind" ADD VALUE 'SOON';
ALTER TYPE "agenda_notice_kind" ADD VALUE 'MISSED';

-- AlterEnum


ALTER TYPE "call_notice_kind" ADD VALUE 'SOON';
ALTER TYPE "call_notice_kind" ADD VALUE 'MISSED';
ALTER TYPE "call_notice_kind" ADD VALUE 'FOLLOW_UP';

-- AlterTable
ALTER TABLE "discovery_calls" ADD COLUMN     "not_suitable_note" TEXT;

-- AlterTable
ALTER TABLE "settings" ADD COLUMN     "backup_link_enabled_at" TIMESTAMPTZ(3),
ADD COLUMN     "push_reminder_minutes" INTEGER NOT NULL DEFAULT 10,
ADD COLUMN     "recording_days" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "recording_enabled_at" TIMESTAMPTZ(3),
ALTER COLUMN "last_reminder_minutes" SET DEFAULT 120;

-- CreateTable
CREATE TABLE "rooms" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "call_id" UUID,
    "appointment_id" UUID,
    "session_id" UUID,
    "opened_at" TIMESTAMPTZ(3),
    "started_at" TIMESTAMPTZ(3),
    "ended_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rooms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "room_members" (
    "id" UUID NOT NULL,
    "room_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "identity" TEXT NOT NULL,
    "joined_at" TIMESTAMPTZ(3),
    "left_at" TIMESTAMPTZ(3),
    "excluded_at" TIMESTAMPTZ(3),

    CONSTRAINT "room_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "room_events" (
    "id" TEXT NOT NULL,
    "room_id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "room_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "call_questions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "call_id" UUID,
    "appointment_id" UUID,
    "session_id" UUID,
    "sealed" TEXT NOT NULL,
    "key_id" TEXT NOT NULL,
    "shared_at" TIMESTAMPTZ(3),
    "done_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "call_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recordings" (
    "id" UUID NOT NULL,
    "room_id" UUID NOT NULL,
    "mother_id" UUID NOT NULL,
    "doula_id" UUID NOT NULL,
    "state" "recording_state" NOT NULL DEFAULT 'RUNNING',
    "consented_at" TIMESTAMPTZ(3) NOT NULL,
    "text_version" TEXT NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMPTZ(3),
    "job_id" TEXT,
    "sealed_key" TEXT,
    "key_id" TEXT,
    "size" INTEGER,
    "seconds" INTEGER,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "recordings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "rooms_name_key" ON "rooms"("name");

-- CreateIndex
CREATE UNIQUE INDEX "rooms_call_id_key" ON "rooms"("call_id");

-- CreateIndex
CREATE UNIQUE INDEX "rooms_appointment_id_key" ON "rooms"("appointment_id");

-- CreateIndex
CREATE UNIQUE INDEX "rooms_session_id_key" ON "rooms"("session_id");

-- CreateIndex
CREATE INDEX "rooms_opened_at_idx" ON "rooms"("opened_at");

-- CreateIndex
CREATE UNIQUE INDEX "room_members_identity_key" ON "room_members"("identity");

-- CreateIndex
CREATE INDEX "room_members_user_id_idx" ON "room_members"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "room_members_room_id_user_id_key" ON "room_members"("room_id", "user_id");

-- CreateIndex
CREATE INDEX "room_events_room_id_idx" ON "room_events"("room_id");

-- CreateIndex
CREATE INDEX "room_events_at_idx" ON "room_events"("at");

-- CreateIndex
CREATE INDEX "call_questions_user_id_idx" ON "call_questions"("user_id");

-- CreateIndex
CREATE INDEX "call_questions_key_id_idx" ON "call_questions"("key_id");

-- CreateIndex
CREATE UNIQUE INDEX "recordings_job_id_key" ON "recordings"("job_id");

-- CreateIndex
CREATE INDEX "recordings_mother_id_idx" ON "recordings"("mother_id");

-- CreateIndex
CREATE INDEX "recordings_doula_id_idx" ON "recordings"("doula_id");

-- CreateIndex
CREATE INDEX "recordings_expires_at_idx" ON "recordings"("expires_at");

-- AddForeignKey
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_call_id_fkey" FOREIGN KEY ("call_id") REFERENCES "discovery_calls"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "cohort_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_members" ADD CONSTRAINT "room_members_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_members" ADD CONSTRAINT "room_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_events" ADD CONSTRAINT "room_events_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "call_questions" ADD CONSTRAINT "call_questions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "call_questions" ADD CONSTRAINT "call_questions_call_id_fkey" FOREIGN KEY ("call_id") REFERENCES "discovery_calls"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "call_questions" ADD CONSTRAINT "call_questions_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "call_questions" ADD CONSTRAINT "call_questions_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "cohort_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recordings" ADD CONSTRAINT "recordings_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recordings" ADD CONSTRAINT "recordings_mother_id_fkey" FOREIGN KEY ("mother_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recordings" ADD CONSTRAINT "recordings_doula_id_fkey" FOREIGN KEY ("doula_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Écrit à la main : ce que Prisma ne sait pas décrire.
-- Une salle, une question : un seul sujet, toujours.
ALTER TABLE "rooms"
  ADD CONSTRAINT "rooms_one_subject" CHECK (num_nonnulls("call_id", "appointment_id", "session_id") = 1),
  -- Au hasard, sans rien dire de la personne ni du rendez-vous
  ADD CONSTRAINT "rooms_name" CHECK ("name" ~ '^[A-Za-z0-9_-]{32}$');
ALTER TABLE "room_members"
  ADD CONSTRAINT "room_members_identity" CHECK ("identity" ~ '^[A-Za-z0-9_-]{16}$'),
  ADD CONSTRAINT "room_members_times" CHECK ("left_at" IS NULL OR "joined_at" IS NOT NULL);
ALTER TABLE "call_questions"
  -- Un texte en clair n'entre pas dans cette table, même par une requête écrite à la main.
  ADD CONSTRAINT "call_questions_sealed" CHECK ("sealed" ~ '^v1(\.[A-Za-z0-9_-]+){3}$' AND "key_id" ~ '^[0-9a-f]{8}$'),
  ADD CONSTRAINT "call_questions_one_subject" CHECK (num_nonnulls("call_id", "appointment_id", "session_id") = 1);
-- Un enregistrement prêt a toujours sa clé chiffrée. Rien ne se garde sans fin.
ALTER TABLE "recordings"
  ADD CONSTRAINT "recordings_ready" CHECK ("state" <> 'READY' OR ("sealed_key" IS NOT NULL AND "key_id" IS NOT NULL AND "ended_at" IS NOT NULL)),
  ADD CONSTRAINT "recordings_expiry" CHECK ("expires_at" > "started_at" AND "consented_at" <= "started_at" + interval '1 minute');
-- Un seul à la fois par salle.
CREATE UNIQUE INDEX "recordings_one_running" ON "recordings" ("room_id") WHERE "state" IN ('RUNNING', 'CLOSING');
-- Le motif accompagne seulement « pas adapté ».
ALTER TABLE "discovery_calls" ADD CONSTRAINT "discovery_calls_note" CHECK ("not_suitable_note" IS NULL OR ("not_suitable_at" IS NOT NULL AND length("not_suitable_note") BETWEEN 1 AND 200));
ALTER TABLE "settings"
  DROP CONSTRAINT "settings_reminders",
  ADD CONSTRAINT "settings_reminders" CHECK ("first_reminder_hours" BETWEEN 3 AND 72 AND "last_reminder_minutes" BETWEEN 15 AND 170 AND "push_reminder_minutes" BETWEEN 5 AND 60),
  ADD CONSTRAINT "settings_recording_days" CHECK ("recording_days" BETWEEN 1 AND 90);
-- L'ancien délai par défaut devient le nouveau : deux heures avant.
UPDATE "settings" SET "last_reminder_minutes" = 120 WHERE "last_reminder_minutes" = 60;
