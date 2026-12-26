-- Étape 7 : le programme. Rien n'est effacé ; « worksheet_url » n'a jamais servi et change seulement de nom.
BEGIN;

ALTER TABLE "offers" ADD COLUMN "includes_program" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "module_translations" RENAME COLUMN "worksheet_url" TO "sheet_asset_id";
ALTER TABLE "module_translations"
  ADD COLUMN "transcript" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "captions" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "weekly_action" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "video_seconds" INTEGER,
  ADD COLUMN "audio_seconds" INTEGER;

ALTER TABLE "module_progress"
  ADD COLUMN "text_part" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "video_position_at" TIMESTAMPTZ(3),
  ADD COLUMN "audio_position_at" TIMESTAMPTZ(3),
  ADD COLUMN "text_part_at" TIMESTAMPTZ(3);

CREATE TABLE "module_leads" (
    "since" TIMESTAMPTZ(3) NOT NULL,
    "days" INTEGER NOT NULL,

    CONSTRAINT "module_leads_pkey" PRIMARY KEY ("since")
);

-- Règles que Prisma ne sait pas décrire
ALTER TABLE "module_leads" ADD CONSTRAINT "module_leads_days_range" CHECK ("days" BETWEEN 0 AND 30);
ALTER TABLE "module_progress" ADD CONSTRAINT "module_progress_text_part_not_negative" CHECK ("text_part" >= 0);

-- Un numéro de média ne peut pas être une adresse ni un chemin
ALTER TABLE "module_translations"
  ADD CONSTRAINT "module_translations_asset_ids" CHECK (
    COALESCE("video_asset_id", 'x') ~ '^[A-Za-z0-9_-]{1,100}$'
    AND COALESCE("audio_asset_id", 'x') ~ '^[A-Za-z0-9_-]{1,100}$'
    AND COALESCE("sheet_asset_id", 'x') ~ '^[A-Za-z0-9_-]{1,100}$'
  ),
  ADD CONSTRAINT "module_translations_seconds" CHECK (COALESCE("video_seconds", 1) > 0 AND COALESCE("audio_seconds", 1) > 0),
-- Un texte provisoire ne se publie jamais
  ADD CONSTRAINT "module_translations_no_draft_text" CHECK (
    "published_at" IS NULL
    OR concat_ws(' ', "title", "summary", "body", "transcript", "captions", "weekly_action", "reviewer_name") !~* 'à (valider|compléter|relire)'
  );

COMMIT;
