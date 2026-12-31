#!/usr/bin/env bash
# Tourne en permanence : la liste des suppressions chaque heure, une sauvegarde chaque nuit. Une nuit ratée est retentée une heure plus tard.
set -uo pipefail
echo "[sauvegarde] chaque nuit à $HEURE, gardée $GARDE_JOURS jours"
attente=''
trap 'kill "$attente" 2>/dev/null; exit 0' TERM INT
faite="$(cat /etat/nuit.txt 2>/dev/null || true)"
essaye=0
while true; do
  touch /tmp/vivant
  jour="$(date +%F)"
  if [ "$faite" != "$jour" ] && [[ ! "$(date +%H:%M)" < "$HEURE" ]] && [ $(( $(date +%s) - essaye )) -ge 3600 ]; then
    essaye="$(date +%s)"
    if bash /outils/sauvegarde/sauvegarder.sh nuit; then faite="$jour"; echo "$jour" > /etat/nuit.txt; fi
  fi
  if [ $(( $(date +%s) - $(stat -c %Y /tmp/liste 2>/dev/null || echo 0) )) -ge 3600 ]; then
    if bash /outils/sauvegarde/suppressions.sh; then
      touch /tmp/liste
      [ -z "${S3_BUCKET:-}" ] || bash /outils/sauvegarde/copier.sh || echo '[sauvegarde] liste des suppressions : copie extérieure en échec' >&2
    fi
  fi
  sleep 60 & attente=$!
  wait "$attente"
done
