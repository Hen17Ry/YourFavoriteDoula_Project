#!/usr/bin/env bash
# La liste des comptes supprimés, tenue hors de la base : une ancienne sauvegarde restaurée ferait sinon revenir ces personnes.
# Des numéros internes tirés au hasard et un jour, rien d'autre. La liste ne perd jamais une ligne avant la dernière sauvegarde qui la contient.
set -euo pipefail
umask 077
liste=/sauvegardes/suppressions.txt
touch "$liste"
limite="$(date -u -d "@$(( $(date +%s) - (GARDE_JOURS + 30) * 86400 ))" +%Y-%m-%d)"
{
  cat "$liste"
  psql -qAtX -F ' ' -d site -c "SELECT user_id, to_char(erased_at, 'YYYY-MM-DD') FROM account_erasures"
} | grep -E '^[0-9a-f-]{36} [0-9-]{10}$' | sort -u -k1,1 | awk -v limite="$limite" '$2 >= limite' > "$liste.tmp" || true
mv "$liste.tmp" "$liste"
