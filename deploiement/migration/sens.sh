#!/usr/bin/env bash
# Quelles migrations attendent, et l'ancienne version du site marcherait-elle encore après elles ?
#   sens.sh < noms des migrations déjà appliquées
# Écrit une ligne par migration en attente : « retour nom » ou « sans-retour nom ».
# Ajouter une table ou une colonne facultative ne gêne pas l'ancienne version. Retirer, renommer ou durcir la casse.
set -euo pipefail
dossier="${1:-/outils/prisma/migrations}"
faites="$(cat)"
durs='DROP (TABLE|COLUMN|TYPE|CONSTRAINT|VIEW|FUNCTION)|RENAME |SET NOT NULL|TYPE [A-Z"]+.* USING|ALTER COLUMN "?[a-z_]+"? (SET DATA )?TYPE|TRUNCATE|DELETE FROM'
for chemin in "$dossier"/*/migration.sql; do
  nom="$(basename "$(dirname "$chemin")")"
  grep -qxF "$nom" <<<"$faites" && continue
  # Une colonne obligatoire sans valeur de départ : l'ancienne version n'écrirait plus dans cette table
  if grep -qiE "$durs" "$chemin" || grep -iE 'ADD COLUMN.*NOT NULL' "$chemin" | grep -viE 'DEFAULT' >/dev/null; then echo "sans-retour $nom"; else echo "retour $nom"; fi
done
