-- L'autre piste que la doula peut proposer avec son mot, après un appel. Un choix dans une liste : jamais une adresse écrite à la main.
ALTER TABLE "call_notices" ADD COLUMN "lead" TEXT;
ALTER TABLE "call_notices" ADD CONSTRAINT "call_notices_lead" CHECK ("lead" IS NULL OR ("kind" = 'FOLLOW_UP' AND "lead" IN ('ARTICLES', 'DOULAS')));
-- Un seul mot en attente par appel : un double appui n'en envoie pas deux.
CREATE UNIQUE INDEX "call_notices_one_follow_up" ON "call_notices" ("call_id") WHERE "kind" = 'FOLLOW_UP' AND "sent_at" IS NULL AND "cancelled_at" IS NULL;
