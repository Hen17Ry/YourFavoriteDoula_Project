-- Tout ou rien : sans cette transaction, une erreur au milieu laisserait la base à moitié changée.
BEGIN;

-- Aucun vrai paiement n'existe avant cette étape. Si une colonne retirée contient quelque chose, tout s'arrête ici.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM users WHERE stripe_customer_id IS NOT NULL)
    OR EXISTS (SELECT 1 FROM orders WHERE stripe_checkout_session_id IS NOT NULL OR stripe_subscription_id IS NOT NULL)
    OR EXISTS (SELECT 1 FROM payments WHERE stripe_invoice_id IS NOT NULL)
    OR EXISTS (SELECT 1 FROM stripe_events) THEN
    RAISE EXCEPTION 'Des identifiants Stripe existent déjà : rien n''est changé.';
  END IF;
END $$;

-- Des noms neutres : le code ne dépend d'aucun prestataire
ALTER TABLE "users" DROP COLUMN "stripe_customer_id";
ALTER TABLE "orders" DROP COLUMN "stripe_checkout_session_id", DROP COLUMN "stripe_subscription_id";
ALTER TABLE "payments" DROP COLUMN "stripe_invoice_id";
ALTER TABLE "payments" RENAME COLUMN "stripe_payment_intent_id" TO "provider_payment_id";
ALTER INDEX "payments_stripe_payment_intent_id_key" RENAME TO "payments_provider_payment_id_key";
ALTER TABLE "refunds" RENAME COLUMN "stripe_refund_id" TO "provider_refund_id";
ALTER INDEX "refunds_stripe_refund_id_key" RENAME TO "refunds_provider_refund_id_key";
ALTER TABLE "stripe_events" DROP COLUMN "processed_at", DROP COLUMN "updated_at";
ALTER TABLE "stripe_events" RENAME TO "provider_events";
ALTER TABLE "provider_events" RENAME CONSTRAINT "stripe_events_pkey" TO "provider_events_pkey";

-- La valeur ajoutée ne sert pas dans cette migration : PostgreSQL l'accepte donc dans la même transaction
ALTER TYPE "account_notice_kind" ADD VALUE 'WORK_TAKEN';
ALTER TYPE "account_notice_kind" ADD VALUE 'SALE_ATTENTION';
ALTER TYPE "payment_status" ADD VALUE 'CANCELLED';

-- CreateEnum
CREATE TYPE "proposal_status" AS ENUM ('SENT', 'ACCEPTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "order_attention" AS ENUM ('COHORT_FULL', 'OFFER_CANCELLED', 'NOT_ELIGIBLE', 'PAID_TWICE', 'MISMATCH', 'ACCOUNT_DELETED', 'REFUND_FAILED');

-- CreateEnum
CREATE TYPE "attempt_kind" AS ENUM ('CHECKOUT', 'CHARGE');

-- CreateEnum
CREATE TYPE "attempt_status" AS ENUM ('OPEN', 'PAID', 'FAILED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "refund_reason" AS ENUM ('REQUESTED', 'COHORT_FULL', 'PAYMENT_ERROR', 'GOODWILL', 'OTHER');

-- CreateEnum
CREATE TYPE "sale_actor" AS ENUM ('MOTHER', 'DOULA', 'ADMIN', 'SYSTEM');

-- CreateEnum
CREATE TYPE "sale_notice_kind" AS ENUM ('PROPOSAL', 'WELCOME', 'RECEIPT', 'INSTALLMENT_SOON', 'INSTALLMENT_FAILED', 'REMINDER_ONE', 'REMINDER_TWO', 'SUSPENDED', 'REFUNDED', 'PROBLEM');

-- AlterTable
ALTER TABLE "settings" ADD COLUMN     "retention_enabled_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "access_months" INTEGER NOT NULL DEFAULT 12,
ADD COLUMN     "attention" "order_attention",
ADD COLUMN     "call_doula_id" UUID,
ADD COLUMN     "charter_version" TEXT,
ADD COLUMN     "doula_id" UUID,
ADD COLUMN     "held_until" TIMESTAMPTZ(3),
ADD COLUMN     "included_appointments" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "proposal_id" UUID,
ADD COLUMN     "provider_method_id" TEXT;

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "failed_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "refunds" ADD COLUMN     "reason" "refund_reason" NOT NULL DEFAULT 'OTHER',
ADD COLUMN     "request_id" UUID NOT NULL;

-- CreateTable
CREATE TABLE "proposals" (
    "id" UUID NOT NULL,
    "call_id" UUID,
    "call_doula_id" UUID NOT NULL,
    "offer_id" UUID NOT NULL,
    "cohort_id" UUID,
    "price_cents" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "included_appointments" INTEGER NOT NULL,
    "access_months" INTEGER NOT NULL,
    "installment_count" INTEGER NOT NULL,
    "status" "proposal_status" NOT NULL DEFAULT 'SENT',
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "renewals" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "proposals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proposal_links" (
    "token_hash" TEXT NOT NULL,
    "proposal_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "proposal_links_pkey" PRIMARY KEY ("token_hash")
);

-- CreateTable
CREATE TABLE "payment_attempts" (
    "id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "kind" "attempt_kind" NOT NULL,
    "status" "attempt_status" NOT NULL DEFAULT 'OPEN',
    "provider_id" TEXT,
    "url" TEXT,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payment_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sale_events" (
    "id" UUID NOT NULL,
    "proposal_id" UUID,
    "order_id" UUID,
    "actor" "sale_actor" NOT NULL,
    "actor_id" UUID,
    "action" TEXT NOT NULL,
    "amount_cents" INTEGER,
    "installment" INTEGER,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sale_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sale_notices" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "kind" "sale_notice_kind" NOT NULL,
    "proposal_id" UUID,
    "order_id" UUID,
    "payment_id" UUID,
    "amount_cents" INTEGER,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "claimed_at" TIMESTAMPTZ(3),
    "tries" INTEGER NOT NULL DEFAULT 0,
    "sent_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sale_notices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "proposals_call_id_idx" ON "proposals"("call_id");

-- CreateIndex
CREATE INDEX "proposals_call_doula_id_created_at_idx" ON "proposals"("call_doula_id", "created_at");

-- CreateIndex
CREATE INDEX "proposals_cohort_id_idx" ON "proposals"("cohort_id");

-- CreateIndex
CREATE INDEX "proposal_links_proposal_id_idx" ON "proposal_links"("proposal_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_attempts_provider_id_key" ON "payment_attempts"("provider_id");

-- CreateIndex
CREATE INDEX "payment_attempts_payment_id_idx" ON "payment_attempts"("payment_id");

-- CreateIndex
CREATE INDEX "payment_attempts_status_created_at_idx" ON "payment_attempts"("status", "created_at");

-- CreateIndex
CREATE INDEX "sale_events_proposal_id_idx" ON "sale_events"("proposal_id");

-- CreateIndex
CREATE INDEX "sale_events_order_id_idx" ON "sale_events"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "sale_notices_key_key" ON "sale_notices"("key");

-- CreateIndex
CREATE INDEX "sale_notices_order_id_idx" ON "sale_notices"("order_id");

-- CreateIndex
CREATE INDEX "orders_proposal_id_idx" ON "orders"("proposal_id");

-- CreateIndex
CREATE INDEX "orders_cohort_id_idx" ON "orders"("cohort_id");

-- AddForeignKey
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_call_id_fkey" FOREIGN KEY ("call_id") REFERENCES "discovery_calls"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_call_doula_id_fkey" FOREIGN KEY ("call_doula_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "offers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_cohort_id_fkey" FOREIGN KEY ("cohort_id") REFERENCES "cohorts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposal_links" ADD CONSTRAINT "proposal_links_proposal_id_fkey" FOREIGN KEY ("proposal_id") REFERENCES "proposals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_proposal_id_fkey" FOREIGN KEY ("proposal_id") REFERENCES "proposals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_call_doula_id_fkey" FOREIGN KEY ("call_doula_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_doula_id_fkey" FOREIGN KEY ("doula_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_notices" ADD CONSTRAINT "sale_notices_proposal_id_fkey" FOREIGN KEY ("proposal_id") REFERENCES "proposals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_notices" ADD CONSTRAINT "sale_notices_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_notices" ADD CONSTRAINT "sale_notices_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ===========================================================================
-- Règles écrites à la main : Prisma ne sait pas les décrire dans schema.prisma.
-- ===========================================================================

ALTER TABLE "proposals"
  ADD CONSTRAINT "proposals_price_positive" CHECK ("price_cents" > 0),
  ADD CONSTRAINT "proposals_currency_format" CHECK ("currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "proposals_installment_count_allowed" CHECK ("installment_count" IN (1, 3)),
  ADD CONSTRAINT "proposals_quantities" CHECK ("included_appointments" >= 0 AND "access_months" > 0 AND "renewals" >= 0);
-- Un appel ne mène qu'à une proposition à la fois, et à une seule vente.
CREATE UNIQUE INDEX "proposals_one_per_call" ON "proposals" ("call_id") WHERE "status" <> 'CANCELLED';
-- Une seule commande vivante par proposition : deux onglets ne créent pas deux achats.
CREATE UNIQUE INDEX "orders_one_per_proposal" ON "orders" ("proposal_id") WHERE "status" <> 'CANCELLED';

ALTER TABLE "proposal_links"
  ADD CONSTRAINT "proposal_links_hash_format" CHECK ("token_hash" ~ '^[0-9a-f]{64}$');

ALTER TABLE "orders"
  ADD CONSTRAINT "orders_quantities" CHECK ("included_appointments" >= 0 AND "access_months" > 0);

ALTER TABLE "payments"
  ADD CONSTRAINT "payments_failed_has_date" CHECK ("status" <> 'FAILED' OR "failed_at" IS NOT NULL);
-- Un seul essai ouvert par échéance : une carte et un prélèvement ne partent pas ensemble.
CREATE UNIQUE INDEX "payment_attempts_one_open" ON "payment_attempts" ("payment_id") WHERE "status" = 'OPEN';

ALTER TABLE "settings"
  ADD CONSTRAINT "settings_retention_enabled" CHECK ("retention_enabled_at" IS NULL OR "retention_reviewed_by" IS NOT NULL);

CREATE INDEX "sale_notices_pending" ON "sale_notices" ("created_at") WHERE "sent_at" IS NULL AND "cancelled_at" IS NULL;

-- La somme des échéances est le total de la commande, dans la même devise. Vérifié à la fin de chaque transaction.
CREATE FUNCTION "check_order_total"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target uuid;
BEGIN
  IF TG_TABLE_NAME = 'orders' THEN target := NEW.id;
  ELSIF TG_OP = 'DELETE' THEN target := OLD.order_id;
  ELSE target := NEW.order_id;
  END IF;
  IF EXISTS (
    SELECT 1 FROM orders o JOIN payments p ON p.order_id = o.id WHERE o.id = target
    GROUP BY o.id HAVING sum(p.amount_cents) <> o.total_cents OR bool_or(p.currency <> o.currency) OR count(*) <> o.installment_count
  ) THEN
    RAISE EXCEPTION 'order_total_mismatch' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER "payments_match_order" AFTER INSERT OR UPDATE OR DELETE ON "payments"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "check_order_total"();
CREATE CONSTRAINT TRIGGER "orders_match_payments" AFTER UPDATE OF "total_cents", "currency", "installment_count" ON "orders"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "check_order_total"();

-- Un remboursement ne dépasse jamais le montant payé. Le verrou met deux demandes simultanées l'une après l'autre.
CREATE FUNCTION "refuse_excess_refund"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE paid integer; money char(3); state payment_status; given bigint;
BEGIN
  SELECT amount_cents, currency, status INTO paid, money, state FROM payments WHERE id = NEW.payment_id FOR UPDATE;
  SELECT COALESCE(sum(amount_cents), 0) INTO given FROM refunds WHERE payment_id = NEW.payment_id AND status <> 'FAILED' AND id <> NEW.id;
  IF NEW.status <> 'FAILED' AND (state <> 'PAID' OR money <> NEW.currency OR given + NEW.amount_cents > paid) THEN
    RAISE EXCEPTION 'refund_too_high' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "refunds_within_payment" BEFORE INSERT OR UPDATE ON "refunds"
  FOR EACH ROW EXECUTE FUNCTION "refuse_excess_refund"();

-- Le journal des ventes ne se modifie pas et ne s'efface pas, même par une erreur dans le code.
CREATE FUNCTION "refuse_sale_journal_change"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'sale_events_append_only' USING ERRCODE = 'restrict_violation';
END $$;
CREATE TRIGGER "sale_events_append_only" BEFORE UPDATE OR DELETE ON "sale_events"
  FOR EACH ROW EXECUTE FUNCTION "refuse_sale_journal_change"();
CREATE TRIGGER "sale_events_no_truncate" BEFORE TRUNCATE ON "sale_events"
  FOR EACH STATEMENT EXECUTE FUNCTION "refuse_sale_journal_change"();

COMMIT;
