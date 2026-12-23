-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "user_role" AS ENUM ('MOTHER', 'DOULA', 'ADMIN');

-- CreateEnum
CREATE TYPE "locale" AS ENUM ('FR', 'EN');

-- CreateEnum
CREATE TYPE "consent_type" AS ENUM ('HEALTH_DATA', 'MARKETING');

-- CreateEnum
CREATE TYPE "discovery_call_status" AS ENUM ('BOOKED', 'COMPLETED', 'CANCELLED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "offer_type" AS ENUM ('GROUP', 'INDIVIDUAL');

-- CreateEnum
CREATE TYPE "cohort_status" AS ENUM ('DRAFT', 'OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "order_status" AS ENUM ('PENDING', 'PARTIALLY_PAID', 'PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "payment_status" AS ENUM ('PENDING', 'PAID', 'FAILED');

-- CreateEnum
CREATE TYPE "refund_status" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "enrollment_status" AS ENUM ('ACTIVE', 'SUSPENDED', 'ENDED');

-- CreateEnum
CREATE TYPE "appointment_status" AS ENUM ('SCHEDULED', 'COMPLETED', 'CANCELLED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "weekly_message_stage" AS ENUM ('PREGNANCY', 'POSTPARTUM');

-- CreateEnum
CREATE TYPE "delivery_channel" AS ENUM ('EMAIL', 'WEB_PUSH');

-- CreateEnum
CREATE TYPE "delivery_status" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- CreateEnum
CREATE TYPE "plan_type" AS ENUM ('BIRTH', 'POSTPARTUM');

-- CreateEnum
CREATE TYPE "medical_note_kind" AS ENUM ('QUESTION', 'NOTE');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "first_name" TEXT NOT NULL,
    "role" "user_role" NOT NULL DEFAULT 'MOTHER',
    "locale" "locale" NOT NULL DEFAULT 'FR',
    "country" CHAR(2) NOT NULL,
    "timezone" TEXT NOT NULL,
    "stripe_customer_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consents" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "type" "consent_type" NOT NULL,
    "text_version" TEXT NOT NULL,
    "granted_at" TIMESTAMPTZ(3) NOT NULL,
    "withdrawn_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "consents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journeys" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "due_date" DATE,
    "birth_date" DATE,
    "paused_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "journeys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "discovery_calls" (
    "id" UUID NOT NULL,
    "first_name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "timezone" TEXT NOT NULL,
    "doula_id" UUID NOT NULL,
    "user_id" UUID,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "status" "discovery_call_status" NOT NULL DEFAULT 'BOOKED',
    "meeting_url" TEXT,
    "cal_booking_uid" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "discovery_calls_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "offers" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "type" "offer_type" NOT NULL,
    "price_cents" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'EUR',
    "included_appointments" INTEGER NOT NULL DEFAULT 0,
    "access_months" INTEGER NOT NULL DEFAULT 12,
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "offer_translations" (
    "id" UUID NOT NULL,
    "offer_id" UUID NOT NULL,
    "locale" "locale" NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "offer_translations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cohorts" (
    "id" UUID NOT NULL,
    "offer_id" UUID NOT NULL,
    "doula_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "capacity" INTEGER NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "status" "cohort_status" NOT NULL DEFAULT 'DRAFT',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "cohorts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cohort_sessions" (
    "id" UUID NOT NULL,
    "cohort_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "meeting_url" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "cohort_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "offer_id" UUID NOT NULL,
    "cohort_id" UUID,
    "total_cents" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "installment_count" INTEGER NOT NULL DEFAULT 1,
    "status" "order_status" NOT NULL DEFAULT 'PENDING',
    "terms_version" TEXT NOT NULL,
    "terms_accepted_at" TIMESTAMPTZ(3) NOT NULL,
    "billing_country" CHAR(2),
    "stripe_checkout_session_id" TEXT,
    "stripe_subscription_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "installment_number" INTEGER NOT NULL DEFAULT 1,
    "amount_cents" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "status" "payment_status" NOT NULL DEFAULT 'PENDING',
    "due_at" TIMESTAMPTZ(3) NOT NULL,
    "paid_at" TIMESTAMPTZ(3),
    "stripe_payment_intent_id" TEXT,
    "stripe_invoice_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refunds" (
    "id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "status" "refund_status" NOT NULL DEFAULT 'PENDING',
    "stripe_refund_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stripe_events" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stripe_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "enrollments" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "offer_id" UUID NOT NULL,
    "cohort_id" UUID,
    "order_id" UUID,
    "included_appointments" INTEGER NOT NULL DEFAULT 0,
    "status" "enrollment_status" NOT NULL DEFAULT 'ACTIVE',
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "enrollments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "modules" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "modules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "module_translations" (
    "id" UUID NOT NULL,
    "module_id" UUID NOT NULL,
    "locale" "locale" NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "video_asset_id" TEXT,
    "audio_asset_id" TEXT,
    "worksheet_url" TEXT,
    "is_health_content" BOOLEAN NOT NULL DEFAULT true,
    "reviewer_name" TEXT,
    "reviewed_at" TIMESTAMPTZ(3),
    "published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "module_translations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "module_progress" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "module_id" UUID NOT NULL,
    "video_position_seconds" INTEGER NOT NULL DEFAULT 0,
    "audio_position_seconds" INTEGER NOT NULL DEFAULT 0,
    "completed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "module_progress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointments" (
    "id" UUID NOT NULL,
    "enrollment_id" UUID NOT NULL,
    "doula_id" UUID NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "status" "appointment_status" NOT NULL DEFAULT 'SCHEDULED',
    "meeting_url" TEXT,
    "cal_booking_uid" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "appointments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "messages" (
    "id" UUID NOT NULL,
    "mother_id" UUID NOT NULL,
    "sender_id" UUID,
    "body" TEXT NOT NULL,
    "read_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "weekly_messages" (
    "id" UUID NOT NULL,
    "stage" "weekly_message_stage" NOT NULL,
    "week" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "weekly_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "weekly_message_translations" (
    "id" UUID NOT NULL,
    "weekly_message_id" UUID NOT NULL,
    "locale" "locale" NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "is_health_content" BOOLEAN NOT NULL DEFAULT true,
    "reviewer_name" TEXT,
    "reviewed_at" TIMESTAMPTZ(3),
    "published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "weekly_message_translations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "weekly_message_deliveries" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "weekly_message_id" UUID NOT NULL,
    "channel" "delivery_channel" NOT NULL,
    "status" "delivery_status" NOT NULL DEFAULT 'PENDING',
    "sent_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "weekly_message_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plans" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "type" "plan_type" NOT NULL,
    "content" JSONB NOT NULL,
    "shared_with_doula" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "medical_notes" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" "medical_note_kind" NOT NULL,
    "body" TEXT NOT NULL,
    "visit_at" TIMESTAMPTZ(3),
    "is_done" BOOLEAN NOT NULL DEFAULT false,
    "shared_with_doula" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "medical_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "articles" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "articles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "article_translations" (
    "id" UUID NOT NULL,
    "article_id" UUID NOT NULL,
    "locale" "locale" NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "excerpt" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "is_health_content" BOOLEAN NOT NULL DEFAULT true,
    "reviewer_name" TEXT,
    "reviewed_at" TIMESTAMPTZ(3),
    "published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "article_translations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_stripe_customer_id_key" ON "users"("stripe_customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "journeys_user_id_key" ON "journeys"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "discovery_calls_cal_booking_uid_key" ON "discovery_calls"("cal_booking_uid");

-- CreateIndex
CREATE INDEX "discovery_calls_email_idx" ON "discovery_calls"("email");

-- CreateIndex
CREATE INDEX "discovery_calls_doula_id_starts_at_idx" ON "discovery_calls"("doula_id", "starts_at");

-- CreateIndex
CREATE UNIQUE INDEX "offers_slug_key" ON "offers"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "offer_translations_offer_id_locale_key" ON "offer_translations"("offer_id", "locale");

-- CreateIndex
CREATE UNIQUE INDEX "cohort_sessions_cohort_id_starts_at_key" ON "cohort_sessions"("cohort_id", "starts_at");

-- CreateIndex
CREATE UNIQUE INDEX "orders_stripe_checkout_session_id_key" ON "orders"("stripe_checkout_session_id");

-- CreateIndex
CREATE UNIQUE INDEX "orders_stripe_subscription_id_key" ON "orders"("stripe_subscription_id");

-- CreateIndex
CREATE INDEX "orders_user_id_idx" ON "orders"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "payments_stripe_payment_intent_id_key" ON "payments"("stripe_payment_intent_id");

-- CreateIndex
CREATE UNIQUE INDEX "payments_stripe_invoice_id_key" ON "payments"("stripe_invoice_id");

-- CreateIndex
CREATE INDEX "payments_status_due_at_idx" ON "payments"("status", "due_at");

-- CreateIndex
CREATE UNIQUE INDEX "payments_order_id_installment_number_key" ON "payments"("order_id", "installment_number");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_stripe_refund_id_key" ON "refunds"("stripe_refund_id");

-- CreateIndex
CREATE INDEX "refunds_payment_id_idx" ON "refunds"("payment_id");

-- CreateIndex
CREATE UNIQUE INDEX "enrollments_order_id_key" ON "enrollments"("order_id");

-- CreateIndex
CREATE INDEX "enrollments_cohort_id_idx" ON "enrollments"("cohort_id");

-- CreateIndex
CREATE UNIQUE INDEX "enrollments_user_id_cohort_id_key" ON "enrollments"("user_id", "cohort_id");

-- CreateIndex
CREATE UNIQUE INDEX "modules_slug_key" ON "modules"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "modules_position_key" ON "modules"("position");

-- CreateIndex
CREATE UNIQUE INDEX "module_translations_module_id_locale_key" ON "module_translations"("module_id", "locale");

-- CreateIndex
CREATE UNIQUE INDEX "module_progress_user_id_module_id_key" ON "module_progress"("user_id", "module_id");

-- CreateIndex
CREATE UNIQUE INDEX "appointments_cal_booking_uid_key" ON "appointments"("cal_booking_uid");

-- CreateIndex
CREATE INDEX "appointments_enrollment_id_idx" ON "appointments"("enrollment_id");

-- CreateIndex
CREATE INDEX "appointments_doula_id_starts_at_idx" ON "appointments"("doula_id", "starts_at");

-- CreateIndex
CREATE INDEX "messages_mother_id_created_at_idx" ON "messages"("mother_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "weekly_messages_stage_week_key" ON "weekly_messages"("stage", "week");

-- CreateIndex
CREATE UNIQUE INDEX "weekly_message_translations_weekly_message_id_locale_key" ON "weekly_message_translations"("weekly_message_id", "locale");

-- CreateIndex
CREATE INDEX "weekly_message_deliveries_status_idx" ON "weekly_message_deliveries"("status");

-- CreateIndex
CREATE UNIQUE INDEX "weekly_message_deliveries_user_id_weekly_message_id_key" ON "weekly_message_deliveries"("user_id", "weekly_message_id");

-- CreateIndex
CREATE UNIQUE INDEX "plans_user_id_type_key" ON "plans"("user_id", "type");

-- CreateIndex
CREATE INDEX "medical_notes_user_id_idx" ON "medical_notes"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "article_translations_article_id_locale_key" ON "article_translations"("article_id", "locale");

-- CreateIndex
CREATE UNIQUE INDEX "article_translations_locale_slug_key" ON "article_translations"("locale", "slug");

-- AddForeignKey
ALTER TABLE "consents" ADD CONSTRAINT "consents_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journeys" ADD CONSTRAINT "journeys_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discovery_calls" ADD CONSTRAINT "discovery_calls_doula_id_fkey" FOREIGN KEY ("doula_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discovery_calls" ADD CONSTRAINT "discovery_calls_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offer_translations" ADD CONSTRAINT "offer_translations_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "offers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cohorts" ADD CONSTRAINT "cohorts_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "offers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cohorts" ADD CONSTRAINT "cohorts_doula_id_fkey" FOREIGN KEY ("doula_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cohort_sessions" ADD CONSTRAINT "cohort_sessions_cohort_id_fkey" FOREIGN KEY ("cohort_id") REFERENCES "cohorts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "offers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_cohort_id_fkey" FOREIGN KEY ("cohort_id") REFERENCES "cohorts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "offers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_cohort_id_fkey" FOREIGN KEY ("cohort_id") REFERENCES "cohorts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "module_translations" ADD CONSTRAINT "module_translations_module_id_fkey" FOREIGN KEY ("module_id") REFERENCES "modules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "module_progress" ADD CONSTRAINT "module_progress_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "module_progress" ADD CONSTRAINT "module_progress_module_id_fkey" FOREIGN KEY ("module_id") REFERENCES "modules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_enrollment_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "enrollments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_doula_id_fkey" FOREIGN KEY ("doula_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_mother_id_fkey" FOREIGN KEY ("mother_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weekly_message_translations" ADD CONSTRAINT "weekly_message_translations_weekly_message_id_fkey" FOREIGN KEY ("weekly_message_id") REFERENCES "weekly_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weekly_message_deliveries" ADD CONSTRAINT "weekly_message_deliveries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weekly_message_deliveries" ADD CONSTRAINT "weekly_message_deliveries_weekly_message_id_fkey" FOREIGN KEY ("weekly_message_id") REFERENCES "weekly_messages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plans" ADD CONSTRAINT "plans_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medical_notes" ADD CONSTRAINT "medical_notes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_translations" ADD CONSTRAINT "article_translations_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ===========================================================================
-- Règles écrites à la main : Prisma ne sait pas les décrire dans schema.prisma.
-- ===========================================================================

-- Compte
ALTER TABLE "users"
  ADD CONSTRAINT "users_email_lowercase" CHECK ("email" = lower("email")),
  ADD CONSTRAINT "users_country_format" CHECK ("country" ~ '^[A-Z]{2}$');

ALTER TABLE "consents"
  ADD CONSTRAINT "consents_withdrawn_after_granted" CHECK ("withdrawn_at" >= "granted_at");

-- Un seul consentement actif par type ; l'historique des retraits est conservé.
CREATE UNIQUE INDEX "consents_one_active_per_type" ON "consents" ("user_id", "type") WHERE "withdrawn_at" IS NULL;

-- Offres et groupes
ALTER TABLE "offers"
  ADD CONSTRAINT "offers_price_not_negative" CHECK ("price_cents" >= 0),
  ADD CONSTRAINT "offers_currency_format" CHECK ("currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "offers_appointments_not_negative" CHECK ("included_appointments" >= 0),
  ADD CONSTRAINT "offers_access_months_positive" CHECK ("access_months" > 0);

ALTER TABLE "cohorts"
  ADD CONSTRAINT "cohorts_capacity_positive" CHECK ("capacity" > 0),
  ADD CONSTRAINT "cohorts_end_after_start" CHECK ("ends_at" > "starts_at");

ALTER TABLE "cohort_sessions"
  ADD CONSTRAINT "cohort_sessions_end_after_start" CHECK ("ends_at" > "starts_at");

-- Commandes, paiements, remboursements
ALTER TABLE "orders"
  ADD CONSTRAINT "orders_total_not_negative" CHECK ("total_cents" >= 0),
  ADD CONSTRAINT "orders_currency_format" CHECK ("currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "orders_installment_count_allowed" CHECK ("installment_count" IN (1, 3)),
  ADD CONSTRAINT "orders_billing_country_format" CHECK ("billing_country" ~ '^[A-Z]{2}$');

ALTER TABLE "payments"
  ADD CONSTRAINT "payments_amount_positive" CHECK ("amount_cents" > 0),
  ADD CONSTRAINT "payments_currency_format" CHECK ("currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "payments_installment_number_range" CHECK ("installment_number" BETWEEN 1 AND 3),
  ADD CONSTRAINT "payments_paid_has_date" CHECK ("status" <> 'PAID' OR "paid_at" IS NOT NULL);

ALTER TABLE "refunds"
  ADD CONSTRAINT "refunds_amount_positive" CHECK ("amount_cents" > 0),
  ADD CONSTRAINT "refunds_currency_format" CHECK ("currency" ~ '^[A-Z]{3}$');

-- Inscriptions et progression
ALTER TABLE "enrollments"
  ADD CONSTRAINT "enrollments_appointments_not_negative" CHECK ("included_appointments" >= 0),
  ADD CONSTRAINT "enrollments_end_after_start" CHECK ("ends_at" > "starts_at");

ALTER TABLE "module_progress"
  ADD CONSTRAINT "module_progress_positions_not_negative"
    CHECK ("video_position_seconds" >= 0 AND "audio_position_seconds" >= 0);

ALTER TABLE "weekly_messages"
  ADD CONSTRAINT "weekly_messages_week_range" CHECK (
    ("stage" = 'PREGNANCY' AND "week" BETWEEN 1 AND 42)
    OR ("stage" = 'POSTPARTUM' AND "week" BETWEEN 0 AND 13)
  );

-- Un contenu de santé publié a toujours un relecteur et une date de relecture.
-- Les IS NOT NULL sont nécessaires : un CHECK accepte un résultat NULL.
ALTER TABLE "module_translations"
  ADD CONSTRAINT "module_translations_health_review" CHECK (
    "published_at" IS NULL OR NOT "is_health_content"
    OR ("reviewer_name" IS NOT NULL AND btrim("reviewer_name") <> '' AND "reviewed_at" IS NOT NULL)
  );

ALTER TABLE "weekly_message_translations"
  ADD CONSTRAINT "weekly_message_translations_health_review" CHECK (
    "published_at" IS NULL OR NOT "is_health_content"
    OR ("reviewer_name" IS NOT NULL AND btrim("reviewer_name") <> '' AND "reviewed_at" IS NOT NULL)
  );

ALTER TABLE "article_translations"
  ADD CONSTRAINT "article_translations_health_review" CHECK (
    "published_at" IS NULL OR NOT "is_health_content"
    OR ("reviewer_name" IS NOT NULL AND btrim("reviewer_name") <> '' AND "reviewed_at" IS NOT NULL)
  );

-- Pas de chevauchement pour une même doula, sauf avec un rendez-vous annulé.
-- tstzrange exclut la fin : deux rendez-vous qui se suivent exactement sont permis.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "appointments"
  ADD CONSTRAINT "appointments_end_after_start" CHECK ("ends_at" > "starts_at"),
  ADD CONSTRAINT "appointments_no_overlap" EXCLUDE USING gist (
    "doula_id" WITH =, tstzrange("starts_at", "ends_at") WITH &&
  ) WHERE ("status" <> 'CANCELLED');

ALTER TABLE "discovery_calls"
  ADD CONSTRAINT "discovery_calls_email_lowercase" CHECK ("email" = lower("email")),
  ADD CONSTRAINT "discovery_calls_end_after_start" CHECK ("ends_at" > "starts_at"),
  ADD CONSTRAINT "discovery_calls_no_overlap" EXCLUDE USING gist (
    "doula_id" WITH =, tstzrange("starts_at", "ends_at") WITH &&
  ) WHERE ("status" <> 'CANCELLED');
