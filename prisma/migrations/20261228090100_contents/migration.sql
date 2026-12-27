-- CreateEnum
CREATE TYPE "content_kind" AS ENUM ('MODULE', 'WEEKLY', 'ARTICLE', 'SITE', 'LEGAL', 'ALERT', 'LISTENING', 'PROFILE', 'FIXED');

-- CreateEnum
CREATE TYPE "review_domain" AS ENUM ('HEALTH', 'LEGAL', 'TEAM');

-- CreateEnum
CREATE TYPE "content_state" AS ENUM ('DRAFT', 'TO_REVIEW', 'CHANGES', 'APPROVED');

-- CreateEnum
CREATE TYPE "review_decision" AS ENUM ('CHANGES', 'APPROVED');

-- CreateEnum
CREATE TYPE "file_kind" AS ENUM ('IMAGE', 'VIDEO', 'AUDIO', 'SHEET');

-- CreateEnum
CREATE TYPE "file_state" AS ENUM ('UPLOADING', 'READY');

-- Tables d'articles de la première version, jamais utilisées : un article est maintenant un contenu comme les autres.
-- S'il s'y trouve une seule ligne, tout s'arrête et rien n'est perdu.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "articles") OR EXISTS (SELECT 1 FROM "article_translations") THEN
    RAISE EXCEPTION 'articles : des lignes existent, reprenez-les avant cette migration';
  END IF;
END $$;

-- DropForeignKey
ALTER TABLE "article_translations" DROP CONSTRAINT "article_translations_article_id_fkey";

-- AlterTable
ALTER TABLE "journeys" ADD COLUMN     "extended_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "module_translations" ADD COLUMN     "sources" JSONB NOT NULL DEFAULT '[]';

-- DropTable
DROP TABLE "article_translations";

-- DropTable
DROP TABLE "articles";

-- CreateTable
CREATE TABLE "contents" (
    "id" UUID NOT NULL,
    "kind" "content_kind" NOT NULL,
    "key" TEXT NOT NULL,
    "domain" "review_domain" NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "owner_id" UUID,
    "slug" TEXT,
    "state" "content_state" NOT NULL DEFAULT 'DRAFT',
    "draft" JSONB NOT NULL DEFAULT '{}',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "saved_by" UUID,
    "saved_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "author_ids" UUID[],
    "submitted_id" UUID,
    "published_id" UUID,
    "published_at" TIMESTAMPTZ(3),
    "first_online_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_versions" (
    "id" UUID NOT NULL,
    "content_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "body" JSONB NOT NULL,
    "hash" TEXT NOT NULL,
    "author_ids" UUID[],
    "saved_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "content_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_reviews" (
    "id" UUID NOT NULL,
    "version_id" UUID NOT NULL,
    "reviewer_id" UUID NOT NULL,
    "decision" "review_decision" NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "reviewer_name" TEXT NOT NULL,
    "reviewer_title" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "content_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_comments" (
    "id" UUID NOT NULL,
    "version_id" UUID NOT NULL,
    "field" TEXT NOT NULL,
    "quote" TEXT NOT NULL DEFAULT '',
    "text" TEXT NOT NULL,
    "author_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ(3),

    CONSTRAINT "content_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reviewers" (
    "user_id" UUID NOT NULL,
    "domains" "review_domain"[],
    "public_name" TEXT NOT NULL DEFAULT '',
    "title" TEXT NOT NULL DEFAULT '',
    "show_name_at" TIMESTAMPTZ(3),
    "joined_at" TIMESTAMPTZ(3),

    CONSTRAINT "reviewers_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "doula_profiles" (
    "doula_id" UUID NOT NULL,
    "photo_agreed_at" TIMESTAMPTZ(3),
    "training_seen_at" TIMESTAMPTZ(3),
    "training_seen_by" UUID,
    "training_hash" TEXT,

    CONSTRAINT "doula_profiles_pkey" PRIMARY KEY ("doula_id")
);

-- CreateTable
CREATE TABLE "content_files" (
    "id" UUID NOT NULL,
    "content_id" UUID NOT NULL,
    "kind" "file_kind" NOT NULL,
    "state" "file_state" NOT NULL DEFAULT 'UPLOADING',
    "asset_id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "received" INTEGER NOT NULL DEFAULT 0,
    "type" TEXT NOT NULL DEFAULT '',
    "width" INTEGER,
    "height" INTEGER,
    "uploaded_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "content_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "testimonials" (
    "id" UUID NOT NULL,
    "author" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "agreed_on" DATE NOT NULL,
    "published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "testimonials_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "contents_key_key" ON "contents"("key");

-- CreateIndex
CREATE UNIQUE INDEX "contents_slug_key" ON "contents"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "contents_submitted_id_key" ON "contents"("submitted_id");

-- CreateIndex
CREATE UNIQUE INDEX "contents_published_id_key" ON "contents"("published_id");

-- CreateIndex
CREATE INDEX "contents_owner_id_idx" ON "contents"("owner_id");

-- CreateIndex
CREATE UNIQUE INDEX "content_versions_content_id_number_key" ON "content_versions"("content_id", "number");

-- CreateIndex
CREATE INDEX "content_reviews_version_id_idx" ON "content_reviews"("version_id");

-- CreateIndex
CREATE INDEX "content_reviews_reviewer_id_idx" ON "content_reviews"("reviewer_id");

-- CreateIndex
CREATE INDEX "content_comments_version_id_idx" ON "content_comments"("version_id");

-- CreateIndex
CREATE UNIQUE INDEX "content_files_asset_id_key" ON "content_files"("asset_id");

-- CreateIndex
CREATE INDEX "content_files_content_id_idx" ON "content_files"("content_id");

-- AddForeignKey
ALTER TABLE "contents" ADD CONSTRAINT "contents_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contents" ADD CONSTRAINT "contents_submitted_id_fkey" FOREIGN KEY ("submitted_id") REFERENCES "content_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contents" ADD CONSTRAINT "contents_published_id_fkey" FOREIGN KEY ("published_id") REFERENCES "content_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_versions" ADD CONSTRAINT "content_versions_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_reviews" ADD CONSTRAINT "content_reviews_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "content_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_comments" ADD CONSTRAINT "content_comments_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "content_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviewers" ADD CONSTRAINT "reviewers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doula_profiles" ADD CONSTRAINT "doula_profiles_doula_id_fkey" FOREIGN KEY ("doula_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Écrit à la main : Prisma ne voit pas ce qui suit.

-- Une version et une décision ne changent jamais
CREATE FUNCTION "refuse_change"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'immutable_%', TG_TABLE_NAME;
END $$;
CREATE TRIGGER "content_versions_frozen" BEFORE UPDATE ON "content_versions" FOR EACH ROW EXECUTE FUNCTION "refuse_change"();
CREATE TRIGGER "content_reviews_frozen" BEFORE UPDATE ON "content_reviews" FOR EACH ROW EXECUTE FUNCTION "refuse_change"();

-- Un contenu de santé ou de droit ne va en ligne qu'avec l'approbation de cette version exacte, par un relecteur du
-- domaine qui ne l'a pas écrite. Même un compte administrateur volé, ou une erreur dans le code, s'arrête ici.
CREATE FUNCTION "check_publication"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW."domain" <> OLD."domain" OR NEW."kind" <> OLD."kind" OR NEW."key" <> OLD."key") THEN
    RAISE EXCEPTION 'content_identity';
  END IF;
  IF NEW."published_id" IS NULL OR (TG_OP = 'UPDATE' AND NEW."published_id" IS NOT DISTINCT FROM OLD."published_id") THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM "content_versions" v WHERE v."id" = NEW."published_id" AND v."content_id" = NEW."id") THEN
    RAISE EXCEPTION 'content_version_unknown';
  END IF;
  IF NEW."domain" <> 'TEAM' AND NOT EXISTS (
    SELECT 1 FROM "content_reviews" r
    JOIN "content_versions" v ON v."id" = r."version_id"
    JOIN "reviewers" p ON p."user_id" = r."reviewer_id"
    JOIN "users" u ON u."id" = r."reviewer_id"
    WHERE r."version_id" = NEW."published_id" AND r."decision" = 'APPROVED'
      AND u."role" = 'REVIEWER' AND NEW."domain" = ANY (p."domains")
      AND NOT r."reviewer_id" = ANY (v."author_ids")
  ) THEN
    RAISE EXCEPTION 'content_not_approved';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "contents_publication" BEFORE INSERT OR UPDATE ON "contents" FOR EACH ROW EXECUTE FUNCTION "check_publication"();

ALTER TABLE "contents"
  ADD CONSTRAINT "contents_domain_by_kind" CHECK (("kind" = 'PROFILE') = ("domain" = 'TEAM')),
  ADD CONSTRAINT "contents_owner_by_kind" CHECK (("kind" = 'PROFILE') = ("owner_id" IS NOT NULL)),
  ADD CONSTRAINT "contents_slug_by_kind" CHECK (("kind" = 'ARTICLE') = ("slug" IS NOT NULL)),
  ADD CONSTRAINT "contents_online" CHECK (("published_id" IS NULL) = ("published_at" IS NULL)),
  ADD CONSTRAINT "contents_state" CHECK ("state" = 'DRAFT' OR "submitted_id" IS NOT NULL);
ALTER TABLE "reviewers" ADD CONSTRAINT "reviewers_domains" CHECK (cardinality("domains") > 0 AND NOT 'TEAM' = ANY ("domains"));
ALTER TABLE "content_files" ADD CONSTRAINT "content_files_received" CHECK ("received" BETWEEN 0 AND "size" AND "size" > 0);
-- Un avis en ligne a toujours un auteur, un texte et un accord écrit déjà donné
ALTER TABLE "testimonials" ADD CONSTRAINT "testimonials_online" CHECK (
  "published_at" IS NULL OR (btrim("author") <> '' AND btrim("text") <> '' AND concat_ws(' ', "author", "text") !~* 'à (valider|compléter|relire)')
);
