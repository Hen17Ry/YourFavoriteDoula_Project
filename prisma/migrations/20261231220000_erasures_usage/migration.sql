-- Comptes supprimés : un numéro interne tiré au hasard et une date. Sert à refaire la suppression après la restauration d'une ancienne sauvegarde.
CREATE TABLE "account_erasures" (
    "user_id" UUID NOT NULL,
    "erased_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "account_erasures_pkey" PRIMARY KEY ("user_id")
);

-- Fréquentation : un nombre par jour et par page publique. Aucune ligne par visite.
CREATE TABLE "usage_days" (
    "day" DATE NOT NULL,
    "page" TEXT NOT NULL,
    "views" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "usage_days_pkey" PRIMARY KEY ("day", "page")
);
ALTER TABLE "usage_days" ADD CONSTRAINT "usage_days_views_check" CHECK ("views" >= 0);
