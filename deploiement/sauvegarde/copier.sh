#!/usr/bin/env bash
# Copie vers un stockage compatible S3, en Europe. Les fichiers sont déjà chiffrés : le stockage ne peut rien lire.
set -euo pipefail
export RCLONE_CONFIG=/dev/null RCLONE_CONFIG_LOIN_TYPE=s3 RCLONE_CONFIG_LOIN_PROVIDER=Other
export RCLONE_CONFIG_LOIN_ENDPOINT="$S3_ENDPOINT" RCLONE_CONFIG_LOIN_REGION="${S3_REGION:-}" RCLONE_CONFIG_LOIN_ACCESS_KEY_ID="$S3_ACCESS_KEY" RCLONE_CONFIG_LOIN_SECRET_ACCESS_KEY="$S3_SECRET_KEY"
# Un stockage en panne échoue vite, au lieu de tout faire attendre
export RCLONE_CONTIMEOUT=15s RCLONE_TIMEOUT=1m RCLONE_RETRIES=2 RCLONE_LOW_LEVEL_RETRIES=2
[[ "$S3_ENDPOINT" == https://* || "${S3_ESSAI:-}" == oui ]] || { echo '[sauvegarde] adresse du stockage sans https : refusée' >&2; exit 1; }
[ -z "${1:-}" ] || rclone copyto --s3-no-check-bucket "/sauvegardes/$1" "loin:$S3_BUCKET/$PHASE/$1"
rclone copyto --s3-no-check-bucket /sauvegardes/suppressions.txt "loin:$S3_BUCKET/$PHASE/suppressions.txt"
if [ -n "${1:-}" ]; then
  # Relu là-bas : même taille, sinon la copie ne compte pas
  [ "$(rclone size --json "loin:$S3_BUCKET/$PHASE/$1" | sed -n 's/.*"bytes":\([0-9]*\).*/\1/p')" = "$(stat -c %s "/sauvegardes/$1")" ]
  rclone delete --min-age "${GARDE_JOURS}d" --include "yfd-$PHASE-*.tar.age" "loin:$S3_BUCKET/$PHASE"
fi
