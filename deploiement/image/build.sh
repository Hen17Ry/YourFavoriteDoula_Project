#!/usr/bin/env bash
# Répétition seulement : construit les deux images sur cette machine. Les vraies viennent de GitHub Actions, jamais d'ici.
#   deploiement/image/build.sh yfd-repetition version
set -euo pipefail
cd "$(dirname "$0")/../.."
for cible in site outils; do
  docker build --file deploiement/image/Dockerfile --target "$cible" --build-arg "VERSION=$2" --tag "$1/$cible:$2" .
done
