#!/usr/bin/env bash
# Prépare un serveur Ubuntu neuf. À lancer en root, autant de fois que nécessaire : ce qui est déjà fait n'est pas refait.
#
#   preparer.sh                 mises à jour, utilisateur, clé, pare-feu, Docker, heure. Le mot de passe SSH marche encore.
#   preparer.sh fermer          coupe le mot de passe, SEULEMENT si vous êtes entré·e avec la clé, depuis une seconde connexion.
#   preparer.sh rouvrir         remet le mot de passe. À taper dans la console de Hostinger si la clé ne marche plus.
#
# Avant de le lancer : docs/mise-en-ligne.md, partie « Serveur ».
set -euo pipefail

COMPTE=deploiement
SSH_CONF=/etc/ssh/sshd_config.d/10-yfd.conf
dire() { printf '%s\n' "$@"; }
rater() { printf '\nARRÊT : %s\n' "$*" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || rater 'lancez cette commande avec sudo'
# shellcheck disable=SC1091
. /etc/os-release
[ "${ID:-}" = ubuntu ] || rater 'ce script est écrit pour Ubuntu'

# Écrit un fichier seulement s'il change. Rend 0 s'il a changé.
poser() { # chemin droits, contenu à l'entrée
  local neuf; neuf="$(mktemp)"; cat > "$neuf"
  if cmp -s "$neuf" "$1"; then rm -f "$neuf"; return 1; fi
  install -D -m "$2" -o root -g root "$neuf" "$1"; rm -f "$neuf"
}

preparer() {
  dire '1. Mises à jour'
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -q
  apt-get upgrade -yq
  apt-get install -yq ca-certificates curl ufw fail2ban unattended-upgrades chrony openssl
  # Les correctifs de sécurité s'installent seuls. Un redémarrage nécessaire se fait à 4 h 30, après la sauvegarde
  poser /etc/apt/apt.conf.d/52-yfd 644 <<'F' || true
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:30";
F

  dire '2. Heure'
  timedatectl set-timezone Europe/Paris
  systemctl enable --now chrony >/dev/null 2>&1

  dire '3. Utilisateur et clé'
  id "$COMPTE" >/dev/null 2>&1 || adduser --disabled-password --gecos '' "$COMPTE"
  install -d -m 700 -o "$COMPTE" -g "$COMPTE" "/home/$COMPTE/.ssh"
  if [ ! -s "/home/$COMPTE/.ssh/authorized_keys" ]; then
    local cle=''
    [ -s /root/.ssh/authorized_keys ] && cle="$(grep -m1 -E '^(ssh-ed25519|sk-ssh-ed25519|ecdsa|ssh-rsa) ' /root/.ssh/authorized_keys || true)"
    if [ -z "$cle" ]; then dire 'Collez votre clé PUBLIQUE (une ligne qui commence par ssh-ed25519), puis Entrée :'; read -r cle; fi
    [[ "$cle" =~ ^(ssh-ed25519|sk-ssh-ed25519@openssh.com|ssh-rsa|ecdsa-sha2-nistp256)\ [A-Za-z0-9+/=]+ ]] || rater 'ce n'\''est pas une clé publique. Rien n'\''a changé pour SSH.'
    printf '%s\n' "$cle" > "/home/$COMPTE/.ssh/authorized_keys"
  fi
  chown "$COMPTE:$COMPTE" "/home/$COMPTE/.ssh/authorized_keys"; chmod 600 "/home/$COMPTE/.ssh/authorized_keys"
  # Le compte administre la machine sans mot de passe : la clé, protégée par sa phrase, en tient lieu
  printf '%s ALL=(ALL) NOPASSWD: ALL\n' "$COMPTE" | poser "/etc/sudoers.d/90-$COMPTE" 440 || true
  visudo -cq || { rm -f "/etc/sudoers.d/90-$COMPTE"; rater 'réglage de sudo refusé'; }

  dire '4. SSH : ce qui ne peut enfermer personne dehors'
  if [ ! -f "$SSH_CONF" ]; then
    poser "$SSH_CONF" 644 <<'F' || true
# Posé par preparer.sh. Le mot de passe marche encore : « preparer.sh fermer » le coupera après vérification.
PubkeyAuthentication yes
PermitEmptyPasswords no
MaxAuthTries 4
LoginGraceTime 30
X11Forwarding no
F
    recharger_ssh
  fi

  dire '5. Pare-feu'
  # SSH d'abord : activer le pare-feu avant couperait la connexion en cours
  ufw allow 22/tcp comment 'SSH, surveillé par fail2ban' >/dev/null
  ufw allow 80/tcp comment 'Certificats et redirection' >/dev/null
  ufw allow 443/tcp comment 'Site et connexion aux appels' >/dev/null
  ufw allow 7882/udp comment 'Appels : son et image' >/dev/null
  ufw allow 7881/tcp comment 'Appels : secours TCP' >/dev/null
  ufw allow 3478/udp comment 'Appels : TURN et STUN' >/dev/null
  # Nos conteneurs joignent LiveKit et les mesures, sur l'adresse interne seulement
  ufw allow in on yfd0 to 10.77.0.1 port 7880,6789,9100,2020 proto tcp comment 'Conteneurs du site' >/dev/null
  ufw default deny incoming >/dev/null; ufw default allow outgoing >/dev/null
  ufw --force enable >/dev/null

  dire '6. Essais répétés sur SSH'
  if poser /etc/fail2ban/jail.d/yfd.conf 644 <<'F'
[sshd]
enabled = true
backend = systemd
maxretry = 5
findtime = 10m
bantime = 1h
bantime.increment = true
F
  then systemctl restart fail2ban; fi
  systemctl enable --now fail2ban >/dev/null 2>&1

  dire '7. Docker'
  if ! command -v docker >/dev/null; then
    install -m 0755 -d /etc/apt/keyrings
    curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
    chmod a+r /etc/apt/keyrings/docker.asc
    printf 'Types: deb\nURIs: https://download.docker.com/linux/ubuntu\nSuites: %s\nComponents: stable\nArchitectures: %s\nSigned-By: /etc/apt/keyrings/docker.asc\n' "${UBUNTU_CODENAME:-$VERSION_CODENAME}" "$(dpkg --print-architecture)" > /etc/apt/sources.list.d/docker.sources
    apt-get update -q
    apt-get install -yq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  fi
  # Un port publié par erreur resterait sur la machine : Docker passerait sinon par-dessus le pare-feu
  if poser /etc/docker/daemon.json 644 <<'F'
{
  "ip": "127.0.0.1",
  "log-driver": "local",
  "log-opts": { "max-size": "10m", "max-file": "5" },
  "live-restore": true,
  "no-new-privileges": true
}
F
  then systemctl restart docker; fi
  systemctl enable docker >/dev/null 2>&1
  usermod -aG docker "$COMPTE"

  dire '8. Dossier du site et tâche de la nuit'
  install -d -m 750 -o "$COMPTE" -g "$COMPTE" /srv/yfd
  # Le dossier « deploiement » de votre ordinateur ira dans /srv/yfd/outil : docs/mise-en-ligne.md
  ln -sfn /srv/yfd/outil/yfd /usr/local/bin/yfd
  poser /etc/systemd/system/yfd-nuit.service 644 <<F || true
[Unit]
Description=YourFavoriteDoula : copies devenues inutiles
[Service]
Type=oneshot
User=$COMPTE
ExecStart=/usr/local/bin/yfd nuit
F
  poser /etc/systemd/system/yfd-nuit.timer 644 <<'F' || true
[Unit]
Description=Chaque nuit
[Timer]
OnCalendar=*-*-* 04:00:00
Persistent=true
[Install]
WantedBy=timers.target
F
  systemctl daemon-reload
  systemctl enable --now yfd-nuit.timer >/dev/null 2>&1
  # Assez de mémoire de réserve pour un moment difficile
  if ! swapon --show | grep . >/dev/null; then
    fallocate -l 2G /swap-yfd; chmod 600 /swap-yfd; mkswap /swap-yfd >/dev/null; swapon /swap-yfd
    grep -q '^/swap-yfd ' /etc/fstab || echo '/swap-yfd none swap sw 0 0' >> /etc/fstab
  fi
  echo 'vm.swappiness=10' | poser /etc/sysctl.d/90-yfd.conf 644 && sysctl -q --system || true

  if grep -q '^PasswordAuthentication no' "$SSH_CONF"; then dire '' 'Terminé. Le mot de passe SSH reste coupé.'; return; fi
  dire '' 'Terminé. Le mot de passe SSH marche encore, exprès.' '' \
    'Maintenant, SANS fermer cette fenêtre, ouvrez un second terminal sur votre ordinateur :' "    ssh $COMPTE@$(hostname -I | awk '{ print $1 }')" \
    'Si vous entrez, tapez dans ce second terminal :' '    sudo bash preparer.sh fermer'
}

recharger_ssh() {
  sshd -t || { rm -f "$SSH_CONF"; rater 'SSH refuse ce réglage : il est retiré, rien n'\''a changé.'; }
  systemctl reload ssh
}

# La preuve que la clé marche : cette connexion-ci, ouverte par « deploiement », a été acceptée par sa clé.
entre_par_cle() {
  [ "${SUDO_USER:-}" = "$COMPTE" ] || return 1
  # Pas de « grep -q » : il ferme le journal trop tôt, et pipefail en ferait un échec
  journalctl -u ssh -u ssh.socket --since '-12 hours' --no-pager -o cat 2>/dev/null | grep "Accepted publickey for $COMPTE from " >/dev/null
}
fermer() {
  [ -s "/home/$COMPTE/.ssh/authorized_keys" ] || rater 'aucune clé n'\''est enregistrée. Le mot de passe reste ouvert.'
  entre_par_cle || rater "je n'ai pas la preuve que votre clé marche. Ouvrez une seconde connexion avec « ssh $COMPTE@… », puis relancez depuis celle-ci. Le mot de passe reste ouvert."
  poser "$SSH_CONF" 644 <<F || true
# Posé par preparer.sh. Connexion par clé seulement, et jamais en root.
PubkeyAuthentication yes
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
PermitEmptyPasswords no
AllowUsers $COMPTE
MaxAuthTries 4
LoginGraceTime 30
X11Forwarding no
F
  recharger_ssh
  # Hostinger ou cloud-init peuvent garder leur propre réglage, lu avant le nôtre
  if sshd -T 2>/dev/null | grep -i '^passwordauthentication yes' >/dev/null; then dire 'ATTENTION : un autre fichier de /etc/ssh/sshd_config.d garde le mot de passe ouvert. Regardez : grep -ri password /etc/ssh/sshd_config.d'; exit 1; fi
  dire 'Le mot de passe SSH est coupé. Gardez cette fenêtre ouverte et vérifiez une dernière fois, dans une autre, que votre clé entre.' \
    'Clé perdue un jour ? Console de Hostinger (hPanel, VPS, « Terminal »), puis : bash preparer.sh rouvrir'
}
rouvrir() {
  poser "$SSH_CONF" 644 <<'F' || true
# Posé par preparer.sh rouvrir : le mot de passe marche de nouveau, le temps de remettre une clé.
PubkeyAuthentication yes
PasswordAuthentication yes
PermitRootLogin yes
PermitEmptyPasswords no
MaxAuthTries 4
F
  recharger_ssh
  dire 'Le mot de passe marche de nouveau. Remettez une clé dans /home/deploiement/.ssh/authorized_keys, entrez avec elle, puis : sudo bash preparer.sh fermer'
}

case "${1:-}" in
  '') preparer;;
  fermer) fermer;;
  rouvrir) rouvrir;;
  *) rater 'usage : preparer.sh [fermer|rouvrir]';;
esac
