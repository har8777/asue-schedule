#!/usr/bin/env bash
#
# ՀՊՏՀ դասացուցակ — թարմացում նոր տարբերակի
#
#   sudo bash <նախագծի-պանակ>/deploy/update.sh
#
# Օրինակ՝
#   sudo bash /opt/asue-schedule/deploy/update.sh     (առանձին սերվեր)
#   sudo bash ~/asue-schedule/deploy/update.sh        (WSL)
#
# Նախ պահուստավորում է բազան, հետո նոր կոդը, և եթե բան ձախողվի՝
# հին տարբերակը մնում է աշխատող։
set -euo pipefail

# Նախագծի պանակը՝ այս սկրիպտից մեկ մակարդակ վերև։ Այսպես ֆայլը աշխատում է
# ցանկացած տեղ տեղադրված պատճենի համար՝ /opt-ում թե օգտատիրոջ պանակում։
APP_DIR=${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}
# Ում անունից գործարկել npm-ը և git-ը. պանակի տերը
APP_USER=${APP_USER:-$(stat -c '%U' "$APP_DIR")}
SERVICE=${SERVICE:-asue-schedule}

# Պանակի տերն արդեն մենք ենք → sudo պետք չէ
as_app() {
  if [[ "$(id -un)" == "$APP_USER" ]]; then
    "$@"
  else
    as_app "$@"
  fi
}

log() { printf '\n\033[1;36m==> %s\033[0m\n' "$1"; }
die() { printf '\n\033[1;31mՍԽԱԼ. %s\033[0m\n' "$1" >&2; exit 1; }

[[ $EUID -eq 0 ]] || die "Գործարկեք sudo-ով"
cd "$APP_DIR" || die "$APP_DIR չի գտնվել"
[[ -f "$APP_DIR/package.json" ]] || die "$APP_DIR-ը նախագծի պանակը չէ"
echo "Պանակ՝ $APP_DIR | օգտատեր՝ $APP_USER | ծառայություն՝ $SERVICE"

log "1/5 Պահուստավորում (կայքը շարունակում է աշխատել)"
as_app node deploy/backup.mjs \
  "$APP_DIR/server/data/schedule.db" "$APP_DIR/server/data/backups" 14

log "2/5 Նոր կոդը GitHub-ից"
PREVIOUS=$(as_app git rev-parse HEAD)
as_app git pull --ff-only || die "git pull-ը ձախողվեց (տեղային փոփոխություննե՞ր կան)"
echo "$PREVIOUS → $(as_app git rev-parse --short HEAD)"

log "3/5 Կախվածություններ և կառուցում"
# npm ci-ը խիստ է. եթե package-lock.json-ը համաժամ չէ, անցնում ենք npm install-ի
if ! as_app npm ci --no-audit --fund=false; then
  echo "npm ci-ը չանցավ, փորձում ենք npm install"
  as_app npm install --no-audit --fund=false
fi
as_app env NODE_OPTIONS=--max-old-space-size=1536 npm run build
[[ -f "$APP_DIR/dist/index.html" ]] || die "Կառուցումը ձախողվեց — կայքը չի փոխվել"

log "4/5 Վերագործարկում"
systemctl restart "$SERVICE"

log "5/5 Ստուգում"
PORT=$(grep -oP '^PORT=\K[0-9]+' "$APP_DIR/server/.env" 2>/dev/null || echo 4000)
for i in {1..20}; do
  if curl -fsS "http://127.0.0.1:${PORT}/api/v1/health" >/dev/null 2>&1; then
    echo "Կայքը աշխատում է ✓"
    exit 0
  fi
  sleep 1
done

printf '\n\033[1;31mԿայքը չպատասխանեց։ Վերադառնում ենք նախորդ տարբերակին...\033[0m\n'
as_app git reset --hard "$PREVIOUS"
as_app npm install --no-audit --fund=false
as_app env NODE_OPTIONS=--max-old-space-size=1536 npm run build
systemctl restart "$SERVICE"
die "Թարմացումը չեղարկվեց, վերականգնվեց $PREVIOUS։ Տեսեք՝ journalctl -u $SERVICE -n 80"
