-- Adresse de réponse, alerte avant la limite d'envoi, et adresses qui refusent les e-mails.
ALTER TYPE "account_notice_kind" ADD VALUE 'MAIL_LIMIT';

ALTER TABLE "settings" ADD COLUMN "reply_email" TEXT;

CREATE TYPE "mail_refusal_kind" AS ENUM ('BOUNCED', 'COMPLAINED', 'FAILED');

CREATE TABLE "mail_refusals" (
    "event_id" TEXT NOT NULL,
    "user_id" UUID,
    "kind" "mail_refusal_kind" NOT NULL,
    "is_permanent" BOOLEAN NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "mail_refusals_pkey" PRIMARY KEY ("event_id")
);
CREATE INDEX "mail_refusals_user_id_idx" ON "mail_refusals"("user_id");
CREATE INDEX "mail_refusals_at_idx" ON "mail_refusals"("at");
ALTER TABLE "mail_refusals" ADD CONSTRAINT "mail_refusals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "mail_days" (
    "day" DATE NOT NULL,
    "sent" INTEGER NOT NULL DEFAULT 0,
    "alerted_at" TIMESTAMPTZ(3),

    CONSTRAINT "mail_days_pkey" PRIMARY KEY ("day"),
    CONSTRAINT "mail_days_sent_check" CHECK ("sent" >= 0)
);
