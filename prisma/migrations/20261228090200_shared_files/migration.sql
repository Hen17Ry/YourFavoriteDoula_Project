-- Un même fichier peut servir à plusieurs contenus : c'est déjà le cas des vidéos de test.
DROP INDEX "content_files_asset_id_key";
CREATE INDEX "content_files_asset_id_idx" ON "content_files"("asset_id");
