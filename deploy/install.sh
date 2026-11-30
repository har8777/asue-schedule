#!/usr/bin/env bash
#
# ՀՊՏՀ դասացուցակ — տեղադրում Ubuntu-ում (մեկ անգամ)
#
#   sudo bash deploy/install.sh
#
# Script-ը չի ջնջում տվյալներ և կարելի է կրկնել։
set -euo pipefail

APP_DIR=/opt/asue-schedule
APP_USER=asue

log() { printf '\n\033[1;36m==> %s\033[0m\n' "$1"; }
die() { printf '\n\033[1;31mՍԽԱԼ. %s\033[0m\n' "$1" >&2; exit 1; }

[[ $EUID -eq 0 ]] || die "Գործարկեք sudo-ով՝ sudo bash deploy/install.sh"
[[ -f "$APP_DIR/server/src/main.ts" ]] || die "$APP_DIR-ում նախագիծը չի գտնվել։ Նախ՝ git clone <repo> $APP_DIR"

log "1/7 Node.js-ի ստուգում"
if ! command -v node >/dev/null 2>&1; then
  die "Node.js-ը տեղադրված չէ։ Կատարեք՝
  curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
  sudo apt install -y nodejs"
fi
NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]')
[[ "$NODE_MAJOR" -ge 22 ]] || die "Պետք է Node.js 22 կամ նորը (այժմ՝ $(node -v))"
echo "Node.js $(node -v) ✓"

log "2/7 Համակարգային օգտատեր՝ $APP_USER"
id -u "$APP_USER" >/dev/null 2>&1 || useradd --system --home "$APP_DIR" --shell /usr/sbin/nologin "$APP_USER"
mkdir -p "$APP_DIR/server/data"
chown -R "$APP_USER:$APP_USER" "$APP_DIR"
echo "պատրաստ ✓"

log "3/7 Գաղտնիքներ (server/.env)"
if [[ -f "$APP_DIR/server/.env" ]]; then
  echo "server/.env-ն արդեն կա — ձեռք չենք տալիս ✓"
else
  SECRET=$(node -e 'console.log(require("node:crypto").randomBytes(48).toString("base64url"))')
  ADMIN_PASSWORD=$(node -e 'console.log(require("node:crypto").randomBytes(9).toString("base64url"))')
  cat > "$APP_DIR/server/.env" <<EOF
NODE_ENV=production
HOST=127.0.0.1
PORT=4000
DATABASE_FILE=$APP_DIR/server/data/schedule.db
CLIENT_DIST_DIR=$APP_DIR/dist
JWT_SECRET=$SECRET
TRUST_PROXY=true
SUPER_ADMIN_USERNAME=superadmin
SUPER_ADMIN_PASSWORD=$ADMIN_PASSWORD
EOF
  chown "$APP_USER:$APP_USER" "$APP_DIR/server/.env"
  chmod 600 "$APP_DIR/server/.env"
  echo "Ստեղծվեց server/.env"
  printf '\n\033[1;33mԳԼԽԱՎՈՐ ԱԴՄԻՆԻ ԳԱՂՏՆԱԲԱՌԸ. %s\033[0m\n' "$ADMIN_PASSWORD"
  printf '\033[1;33mԳրեք այն հիմա՝ այլ տեղ չի պահվի։ Մուտքից հետո փոխեք։\033[0m\n'
fi

log "4/7 Կախվածություններ և կայքի կառուցում"
sudo -u "$APP_USER" bash -c "cd '$APP_DIR' && npm ci --no-audit --fund=false"
# 4 ԳԲ հիշողությամբ մեքենայում Vite-ի կառուցումը կարող է չբավարարել հիշողությունը
sudo -u "$APP_USER" NODE_OPTIONS=--max-old-space-size=1536 bash -c "cd '$APP_DIR' && npm run build"
[[ -f "$APP_DIR/dist/index.html" ]] || die "dist/index.html չստեղծվեց — կառուցումը ձախողվեց"
echo "dist/ պատրաստ ✓"

log "5/7 systemd ծառայություններ"
install -m 644 "$APP_DIR/deploy/asue-schedule.service" /etc/systemd/system/
install -m 644 "$APP_DIR/deploy/asue-backup.service" /etc/systemd/system/
install -m 644 "$APP_DIR/deploy/asue-backup.timer" /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now asue-schedule
systemctl enable --now asue-backup.timer
sleep 2
systemctl is-active --quiet asue-schedule || die "Ծառայությունը չբարձրացավ։ Տեսեք՝ journalctl -u asue-schedule -n 50"
echo "asue-schedule՝ աշխատում է ✓"

log "6/7 Առողջության ստուգում"
for i in {1..10}; do
  if curl -fsS http://127.0.0.1:4000/api/v1/health >/dev/null 2>&1; then
    curl -s http://127.0.0.1:4000/api/v1/health; echo; break
  fi
  [[ $i -eq 10 ]] && die "API-ն չի պատասխանում"
  sleep 1
done

log "7/7 Նոութբուքի կարգավորումներ"
# Կափարիչը փակելիս համակարգիչը չպետք է քնի — հակառակ դեպքում կայքը կանջատվի
if [[ -f /etc/systemd/logind.conf ]]; then
  sed -i 's/^#\?HandleLidSwitch=.*/HandleLidSwitch=ignore/' /etc/systemd/logind.conf
  sed -i 's/^#\?HandleLidSwitchExternalPower=.*/HandleLidSwitchExternalPower=ignore/' /etc/systemd/logind.conf
  grep -q '^HandleLidSwitch=' /etc/systemd/logind.conf || echo 'HandleLidSwitch=ignore' >> /etc/systemd/logind.conf
  systemctl restart systemd-logind || true
  echo "Կափարիչը փակելիս այլևս չի քնի ✓"
fi
systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target >/dev/null 2>&1 || true
echo "Քնելու ռեժիմներն անջատված են ✓"

cat <<'DONE'

────────────────────────────────────────────────────
Սերվերը պատրաստ է։ Մնաց՝

1) nginx և HTTPS
   sudo cp /opt/asue-schedule/deploy/nginx.conf /etc/nginx/sites-available/asue-schedule
   sudo nano /etc/nginx/sites-available/asue-schedule     # ԴՈՄԵՆ-ը փոխեք
   sudo ln -sf /etc/nginx/sites-available/asue-schedule /etc/nginx/sites-enabled/
   sudo rm -f /etc/nginx/sites-enabled/default
   sudo nginx -t && sudo systemctl reload nginx
   sudo certbot --nginx -d ձեր-դոմենը

2) Firewall
   sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw enable

Օգտակար հրամաններ՝
   systemctl status asue-schedule          վիճակը
   journalctl -u asue-schedule -f          ուղիղ մատյան
   systemctl list-timers asue-backup.timer հաջորդ պահուստավորումը
   bash /opt/asue-schedule/deploy/update.sh թարմացում
────────────────────────────────────────────────────
DONE
