#!/bin/sh
# Construit toutes les silhouettes. Usage : silhouettes.sh <blender> <sources> <dossier de travail>
set -e
ici=$(dirname "$0")
faire() { nom=$1; shift; "$blender" -b -t 2 -P "$ici/mere.py" -- "$src" "$out/mere-$nom.blend" "$@" > /dev/null; echo "$nom"; }
blender=$1 src=$2 out=$3
faire bras bras & faire epaule epaule & faire table table coiffure=court & wait
# Léa berce : la main monte, image par image
for i in 0 1 2 3; do faire "m$i" bras "meche=$(echo "scale=3; $i/7" | bc)" & done; wait
for i in 4 5 6 7; do faire "m$i" bras "meche=$(echo "scale=3; $i/7" | bc)" & done; wait
# Les autres : l'ordre suit GENS, dans images.py
faire g0 bras coiffure=afro ampleur=1.2 & faire g1 epaule coiffure=voile & faire g2 bras coiffure=court ampleur=1.12 & faire g3 bras coiffure=long & wait
faire g3b cote coiffure=court ampleur=1.1 & faire g4 epaule coiffure=long & faire g5 ventre coiffure=tresses & faire g6 epaule coiffure=afro & wait
faire g7 bras & faire g8 epaule coiffure=court ampleur=1.1 & faire g9 epaule coiffure=long ampleur=1.15 & wait
