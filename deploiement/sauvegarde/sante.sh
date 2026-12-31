#!/usr/bin/env bash
# La veille tourne-t-elle encore ? Une sauvegarde longue compte aussi. L'âge de la dernière bonne sauvegarde se lit dans le suivi.
[ -n "$(find /tmp/vivant -mmin -5 2>/dev/null)" ] || ls /sauvegardes/*.partiel /tmp/sauvegarde.* >/dev/null 2>&1
