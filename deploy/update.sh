#!/usr/bin/env bash
#
# ՀՊՏՀ դասացուցակ — թարմացում նոր տարբերակի
#
#   sudo bash /opt/asue-schedule/deploy/update.sh
#
# Նախ պահուստավորում է բազան, հետո նոր կոդը, և եթե բան ձախողվի՝
# հին տարբերակը մնում է աշխատող։
set -euo pipefail

APP_DIR=/opt/asue-schedule
APP_USER=asue

log() { printf '\n\033[1;36m==> %s\033[0m\n' "$1"; }
die() { printf '\n\033[1;31mՍԽԱԼ. %s\033[0m\n' "$1" >&2; exit 1; }

[[ $EUID -eq 0 ]] || die "Գործարկեք sudo-ով"
cd "$APP_DIR" || die "$APP_DIR չի գտնվել"

log "1/5 Պահուստավորում (կայքը շարունակում է աշխատել)"
sudo -u "$APP_USER" node deploy/backup.mjs \
  "$APP_DIR/server/data/schedule.db" "$APP_DIR/server/data/backups" 14

log "2/5 Նոր կոդը GitHub-ից"
PREVIOUS=$(sudo -u "$APP_USER" git rev-parse HEAD)
sudo -u "$APP_USER" git pull --ff-only || die "git pull-ը ձախողվեց (տեղային փոփոխություննե՞ր կան)"
echo "$PREVIOUS → $(sudo -u "$APP_USER" git rev-parse --short HEAD)"

log "3/5 Կախվածություններ և կառուցում"
sudo -u "$APP_USER" npm ci --no-audit --fund=false
sudo -u "$APP_USER" NODE_OPTIONS=--max-old-space-size=1536 npm run build
[[ -f "$APP_DIR/dist/index.html" ]] || die "Կառուցումը ձախողվեց — կայքը չի փոխվել"

log "4/5 Վերագործարկում"
systemctl restart asue-schedule

log "5/5 Ստուգում"
for i in {1..15}; do
  if curl -fsS http://127.0.0.1:4000/api/v1/health >/dev/null 2>&1; then
    echo "Կայքը աշխատում է ✓"
    exit 0
  fi
  sleep 1
done

printf '\n\033[1;31mԿայքը չպատասխանեց։ Վերադառնում ենք նախորդ տարբերակին...\033[0m\n'
sudo -u "$APP_USER" git reset --hard "$PREVIOUS"
sudo -u "$APP_USER" npm ci --no-audit --fund=false
sudo -u "$APP_USER" NODE_OPTIONS=--max-old-space-size=1536 npm run build
systemctl restart asue-schedule
die "Թարմացումը չեղարկվեց, վերականգնվեց $PREVIOUS։ Տեսեք՝ journalctl -u asue-schedule -n 80"
