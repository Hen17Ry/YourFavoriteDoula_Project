#!/usr/bin/env bash
# Ouvre une sauvegarde pour la restaurer. La clé privée arrive par l'entrée, reste en mémoire et disparaît avec ce conteneur.
#   ouvrir.sh nom-du-fichier < clé     écrit la base, la liste et les fichiers envoyés dans /retour
set -euo pipefail
umask 077
cat > /tmp/cle
trap 'rm -f /tmp/cle' EXIT
grep -q '^AGE-SECRET-KEY-' /tmp/cle || { echo 'Ce n'\''est pas une clé de sauvegarde : elle commence par AGE-SECRET-KEY-' >&2; exit 1; }
age --decrypt -i /tmp/cle "/sauvegardes/$1" | tar --extract --file=- -C /retour
cd /retour && sha256sum --quiet --check empreintes.txt
