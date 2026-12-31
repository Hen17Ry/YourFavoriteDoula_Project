#!/usr/bin/env bash
# Une sauvegarde complète, chiffrée puis vraiment restaurée dans une base à part, avant d'être déclarée bonne.
#   sauvegarder.sh nuit | deploiement | main
#
# Le serveur ne garde que la clé publique (CLE_PUBLIQUE) : volé, il ne donne pas les anciennes sauvegardes. Pour essayer quand même le fichier
# chiffré, une seconde clé est créée en mémoire, sert une fois, puis disparaît avec ce passage.
set -euo pipefail
umask 077
motif="${1:?motif}"
moment="$(date -u +%Y%m%d-%H%M%S)"
nom="yfd-$PHASE-$moment-$motif.tar.age"
travail="$(mktemp -d /tmp/sauvegarde.XXXXXX)"
etape='préparation'

# Une seule à la fois
exec 9>/sauvegardes/.verrou
flock -w 1800 9

etat() { # bon|mauvais, étape
  local dernier; dernier="$(sed -n 's/.*"derniereBonne":\([0-9]*\).*/\1/p' /etat/sauvegarde.json 2>/dev/null || true)"
  [ "$1" = bon ] && dernier="$(date +%s)"
  printf '{"resultat":"%s","etape":"%s","motif":"%s","fin":%s,"derniereBonne":%s,"octets":%s,"lignes":%s,"copie":"%s"}\n' \
    "$1" "$2" "$motif" "$(date +%s)" "${dernier:-0}" "${octets:-0}" "${lignes:-0}" "${copie:-aucune}" > /etat/sauvegarde.json.tmp
  chmod 644 /etat/sauvegarde.json.tmp
  mv /etat/sauvegarde.json.tmp /etat/sauvegarde.json
}
fin() {
  local code=$?
  psql -q -d postgres -c 'DROP DATABASE IF EXISTS verification' >/dev/null 2>&1 || true
  rm -rf "$travail" "/sauvegardes/$nom.partiel"
  if [ "$code" -ne 0 ]; then etat mauvais "$etape"; echo "[sauvegarde] ÉCHEC pendant : $etape" >&2; fi
}
trap fin EXIT
[[ "${CLE_PUBLIQUE:-}" =~ ^age1[a-z0-9]{50,}$ ]] || { etape='clé publique absente : yfd cle CLE_PUBLIQUE'; exit 1; }

# 1. La base et le nombre de lignes de chaque table, pris exactement au même instant
etape='lecture de la base'
coproc BASE { psql -qAtX -v ON_ERROR_STOP=1 -d site; }
echo 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SELECT pg_export_snapshot();' >&"${BASE[1]}"
read -r -t 20 instant <&"${BASE[0]}"
pg_dump -d site --snapshot="$instant" --format=custom --compress=zstd:6 --file="$travail/base.dump"
compter="SELECT coalesce(string_agg(format('SELECT %L, count(*) FROM %I', tablename, tablename), ' UNION ALL ' ORDER BY tablename), 'SELECT 1, 1') || ' ORDER BY 1' FROM pg_tables WHERE schemaname = 'public'"
requete="$(psql -qAtX -d site -c "$compter")"
{ echo "$requete;"; echo "SELECT 'fin';"; } >&"${BASE[1]}"
while read -r -t 60 ligne <&"${BASE[0]}" && [ "$ligne" != fin ]; do echo "$ligne"; done > "$travail/lignes.txt"
echo '\q' >&"${BASE[1]}"
[ -s "$travail/lignes.txt" ] || { etape='comptage des lignes'; exit 1; }
bash /outils/sauvegarde/suppressions.sh
cp /sauvegardes/suppressions.txt "$travail/suppressions.txt"
echo "${YFD_VERSION:-inconnue}" > "$travail/version.txt"

# 2. Tout dans un seul fichier, chiffré au fil de l'eau : rien n'est écrit en clair sur le disque
etape='chiffrement'
age-keygen -o "$travail/passage.key" 2>/dev/null
passage="$(age-keygen -y "$travail/passage.key")"
( cd "$travail" && sha256sum base.dump lignes.txt suppressions.txt version.txt > empreintes.txt )
tar --create --file=- --exclude='*.part' -C "$travail" base.dump lignes.txt suppressions.txt version.txt empreintes.txt -C / fichiers \
  | age --encrypt -r "$CLE_PUBLIQUE" -r "$passage" -o "/sauvegardes/$nom.partiel"

# 3. Le fichier chiffré est rouvert, et la base restaurée à part
etape='vérification du fichier'
mkdir "$travail/relu"
age --decrypt -i "$travail/passage.key" "/sauvegardes/$nom.partiel" | tar --extract --file=- -C "$travail/relu" base.dump lignes.txt suppressions.txt version.txt empreintes.txt
( cd "$travail/relu" && sha256sum --quiet --check empreintes.txt )
# Jusqu'au bout de l'archive : un fichier coupé échoue ici
age --decrypt -i "$travail/passage.key" "/sauvegardes/$nom.partiel" | tar --list --file=- > "$travail/contenu.txt"
grep -q '^fichiers/' "$travail/contenu.txt"
etape='restauration dans une base séparée'
psql -q -d postgres -c 'DROP DATABASE IF EXISTS verification' 2>/dev/null
psql -q -d postgres -c 'CREATE DATABASE verification'
pg_restore --dbname=verification --no-owner --no-privileges --exit-on-error "$travail/relu/base.dump"
psql -qAtX -d verification -c "$requete" > "$travail/restaurees.txt"
etape='comparaison des lignes'
cmp -s "$travail/lignes.txt" "$travail/restaurees.txt"
lignes="$(awk -F'|' '{ n += $2 } END { print n + 0 }' "$travail/lignes.txt")"
mv "/sauvegardes/$nom.partiel" "/sauvegardes/$nom"
octets="$(stat -c %s "/sauvegardes/$nom")"

# 4. Les anciennes s'effacent, jamais les trois dernières
etape='effacement des anciennes'
mapfile -t anciennes < <(find /sauvegardes -maxdepth 1 -name "yfd-$PHASE-*.tar.age" -printf '%f\n' | sort -r | tail -n +4)
for ancienne in "${anciennes[@]}"; do
  if [ -n "$(find "/sauvegardes/$ancienne" -mtime "+$GARDE_JOURS")" ]; then rm -f "/sauvegardes/$ancienne"; fi
done

# 5. La copie hors du serveur, si un stockage est réglé
if [ -n "${S3_BUCKET:-}" ]; then
  etape='copie hors du serveur'
  copie='en échec'
  if bash /outils/sauvegarde/copier.sh "$nom"; then copie='faite'
  # La copie du serveur est bonne : une mise à jour urgente n'attend pas le stockage. L'alerte part quand même.
  elif [ "$motif" != deploiement ]; then false; fi
fi
etat bon terminée
echo "[sauvegarde] bonne : $nom, $octets octets, $lignes lignes restaurées et comparées, copie extérieure : ${copie:-aucune}"
