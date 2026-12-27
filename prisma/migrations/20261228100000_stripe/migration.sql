-- Étape 6B : Stripe. Ajoute seulement : aucune colonne ni aucune ligne n'est retirée.
-- CreateEnum
CREATE TYPE "payment_failure" AS ENUM ('AUTHENTICATION', 'EXPIRED_CARD', 'DECLINED');

-- CreateEnum
CREATE TYPE "dispute_status" AS ENUM ('INQUIRY', 'NEEDS_RESPONSE', 'UNDER_REVIEW', 'WON', 'LOST', 'CLOSED');

-- AlterEnum
ALTER TYPE "account_notice_kind" ADD VALUE 'SALE_DISPUTED';

-- AlterEnum


ALTER TYPE "order_attention" ADD VALUE 'DISPUTED';
ALTER TYPE "order_attention" ADD VALUE 'REFUNDED_OUTSIDE';

-- AlterEnum
ALTER TYPE "sale_notice_kind" ADD VALUE 'INSTALLMENT_CONFIRM';

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "card_accepted_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "failure" "payment_failure";

-- AlterTable
ALTER TABLE "provider_events" ADD COLUMN     "done_at" TIMESTAMPTZ(3),
ADD COLUMN     "subject" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "card_changes" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "status" "attempt_status" NOT NULL DEFAULT 'OPEN',
    "provider_id" TEXT,
    "url" TEXT,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "card_changes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "forgotten_cards" (
    "method_ref" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "forgotten_cards_pkey" PRIMARY KEY ("method_ref")
);

-- CreateTable
CREATE TABLE "disputes" (
    "id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "provider_dispute_id" TEXT NOT NULL,
    "status" "dispute_status" NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "due_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "disputes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "card_changes_provider_id_key" ON "card_changes"("provider_id");

-- CreateIndex
CREATE INDEX "card_changes_order_id_idx" ON "card_changes"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "disputes_provider_dispute_id_key" ON "disputes"("provider_dispute_id");

-- CreateIndex
CREATE INDEX "disputes_payment_id_idx" ON "disputes"("payment_id");

-- AddForeignKey
ALTER TABLE "card_changes" ADD CONSTRAINT "card_changes_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Écrites à la main : Prisma ne les voit pas.
-- Les événements déjà reçus sont tous traités.
UPDATE "provider_events" SET "done_at" = "received_at";
CREATE INDEX "provider_events_waiting" ON "provider_events" ("received_at") WHERE "done_at" IS NULL;
ALTER TABLE "provider_events" ADD CONSTRAINT "provider_events_subject" CHECK ("subject" ~ '^(?:(?:payment|card|refund|dispute):[A-Za-z0-9_-]{1,200})?$');
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_amount" CHECK ("amount_cents" >= 0);
-- Une seule page de changement de carte à la fois.
CREATE UNIQUE INDEX "card_changes_one_open" ON "card_changes" ("order_id") WHERE "status" = 'OPEN';
