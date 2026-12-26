-- Étape 9 : pause du parcours, message de la semaine, notifications.

CREATE TYPE "message_choice" AS ENUM ('EMAIL', 'WEB_PUSH', 'NONE');
CREATE TYPE "day_moment" AS ENUM ('MORNING', 'NOON', 'EVENING');
ALTER TYPE "account_notice_kind" ADD VALUE 'CLIENT_PAUSED';

ALTER TABLE "settings" ADD COLUMN "absence_limit" INTEGER NOT NULL DEFAULT 2;
ALTER TABLE "settings" ADD CONSTRAINT "settings_absence_limit" CHECK ("absence_limit" BETWEEN 1 AND 10);

-- Jamais de raison ici : ni colonne, ni texte libre.
ALTER TABLE "journeys"
  ADD COLUMN "contact_wanted" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "resumed_at" TIMESTAMPTZ(3);

CREATE TABLE "message_preferences" (
  "user_id" UUID NOT NULL,
  "choice" "message_choice" NOT NULL DEFAULT 'EMAIL',
  "weekday" INTEGER NOT NULL DEFAULT 2,
  "moment" "day_moment" NOT NULL DEFAULT 'MORNING',
  "last_week_of" DATE,
  "last_sent_at" TIMESTAMPTZ(3),
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "message_preferences_pkey" PRIMARY KEY ("user_id"),
  CONSTRAINT "message_preferences_weekday" CHECK ("weekday" BETWEEN 1 AND 7),
  -- Toujours un lundi : une semaine ne peut pas s'écrire de deux façons
  CONSTRAINT "message_preferences_monday" CHECK ("last_week_of" IS NULL OR EXTRACT(ISODOW FROM "last_week_of") = 1)
);
CREATE INDEX "message_preferences_weekday_moment_idx" ON "message_preferences"("weekday", "moment");
ALTER TABLE "message_preferences" ADD CONSTRAINT "message_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "push_subscriptions" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "endpoint" TEXT NOT NULL,
  "session_id" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "push_subscriptions_https" CHECK ("endpoint" LIKE 'https://%' AND length("endpoint") <= 1000)
);
CREATE UNIQUE INDEX "push_subscriptions_endpoint_key" ON "push_subscriptions"("endpoint");
CREATE INDEX "push_subscriptions_user_id_idx" ON "push_subscriptions"("user_id");
CREATE INDEX "push_subscriptions_session_id_idx" ON "push_subscriptions"("session_id");
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- L'objet de l'e-mail est toujours le même, neutre : ce champ porte l'idée du message.
ALTER TABLE "weekly_message_translations" RENAME COLUMN "subject" TO "title";
ALTER TABLE "weekly_message_translations"
  ADD COLUMN "action" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "link" TEXT,
  ADD CONSTRAINT "weekly_message_translations_link" CHECK ("link" IS NULL OR "link" ~ '^/[a-z0-9/-]*$'),
  ADD CONSTRAINT "weekly_message_translations_no_draft" CHECK (
    "published_at" IS NULL OR concat_ws(' ', "title", "body", "action", "reviewer_name") !~* 'à (valider|compléter|relire)'
  );

-- Vide : l'invitation, une seule fois, à mettre à jour sa situation après la date prévue.
ALTER TABLE "weekly_message_deliveries"
  ALTER COLUMN "weekly_message_id" DROP NOT NULL,
  ADD COLUMN "token_hash" TEXT;
CREATE UNIQUE INDEX "weekly_message_deliveries_token_hash_key" ON "weekly_message_deliveries"("token_hash");
CREATE UNIQUE INDEX "weekly_message_deliveries_one_invitation" ON "weekly_message_deliveries"("user_id") WHERE "weekly_message_id" IS NULL;
