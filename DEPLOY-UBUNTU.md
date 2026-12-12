# Տեղադրում Ubuntu-ում՝ որպես աշխատող կայք

Այս ուղեցույցը ձեր **Lenovo V15 (4 ԳԲ RAM, Ubuntu)** համակարգչի համար է։
Արդյունքը՝ կայք, որը ինքնաբերաբար բարձրանում է միացումից հետո, ամեն գիշեր
պահուստավորվում է և աշխատում է HTTPS-ով։

Ամեն ինչ արվում է **5 քայլով**։ Մոտավոր ժամանակը՝ 30–40 րոպե։

---

## Քայլ 0. Նախապատրաստում (մեկ անգամ)

```bash
# Համակարգի թարմացում
sudo apt update && sudo apt upgrade -y

# Node.js 24 (պարտադիր՝ 22-ից ոչ ցածր, քանի որ օգտագործում ենք node:sqlite)
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs git nginx certbot python3-certbot-nginx curl

node -v     # պետք է ցույց տա v24.x
```

### Swap — պարտադիր 4 ԳԲ հիշողության դեպքում

Կայքի կառուցումը (`npm run build`) 4 ԳԲ-ի վրա կարող է ընդհատվել հիշողության
պակասից։ Ստեղծեք 4 ԳԲ swap՝

```bash
sudo fallocate -l 4G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
free -h     # Swap տողում պետք է երևա 4,0Gi
```

---

## Քայլ 1. Կոդը սերվերում

```bash
sudo mkdir -p /opt/asue-schedule
sudo chown $USER:$USER /opt/asue-schedule
git clone https://github.com/har8777/asue-schedule.git /opt/asue-schedule
cd /opt/asue-schedule
```

> **Ուշադրություն։** Նախ համոզվեք, որ ձեր համակարգչի վերջին փոփոխությունները
> **push արված են GitHub**։ Հակառակ դեպքում սերվերում կհայտնվի հին տարբերակը։
> Ստուգում՝ `git log --oneline -1` երկու տեղում՝ պետք է նույնը լինի։

---

## Քայլ 2. Ինքնաշխատ տեղադրում

```bash
sudo bash deploy/install.sh
```

Script-ը ինքն է անում՝

| | Ինչ է անում |
|---|---|
| 1 | Ստուգում է Node.js-ի տարբերակը |
| 2 | Ստեղծում է `asue` համակարգային օգտատեր (կայքը ձեր անունից չի աշխատի) |
| 3 | Ստեղծում է `server/.env`՝ պատահական `JWT_SECRET`-ով և ադմինի գաղտնաբառով |
| 4 | `npm ci` + `npm run build` |
| 5 | Միացնում է `asue-schedule` ծառայությունը և գիշերային պահուստավորումը |
| 6 | Ստուգում է `/api/v1/health`-ը |
| 7 | **Անջատում է քնելը և կափարիչի ռեակցիան** (նոութբուքի համար պարտադիր) |

> Script-ը էկրանին **մեկ անգամ** ցույց կտա գլխավոր ադմինի գաղտնաբառը։ Գրեք այն։
> Մուտք գործելուց հետո փոխեք։

Կրկնելը վտանգավոր չէ՝ եղած `server/.env`-ին և բազային ձեռք չի տալիս։

---

## Քայլ 3. Դոմեն և HTTPS

```bash
sudo cp /opt/asue-schedule/deploy/nginx.conf /etc/nginx/sites-available/asue-schedule
sudo nano /etc/nginx/sites-available/asue-schedule      # ԴՈՄԵՆ → ձեր հասցեն (2 տեղ)
sudo ln -sf /etc/nginx/sites-available/asue-schedule /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx

sudo certbot --nginx -d dasacucak.example.am           # անվճար սերտիֆիկատ
```

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

### Եթե տնային ինտերնետ է (ստատիկ IP չկա)

Տնային կապի դեպքում արտաքին IP-ն փոխվում է, և պրովայդերը հաճախ փակում է 80/443
պորտերը։ Այդ դեպքում **Cloudflare Tunnel**-ը ավելի պարզ է, քան պորտերի բացումը՝

```bash
curl -L https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb -o /tmp/cf.deb
sudo dpkg -i /tmp/cf.deb
cloudflared tunnel login
cloudflared tunnel create asue
cloudflared tunnel route dns asue dasacucak.example.am
sudo cloudflared service install        # ինքնաբերաբար բարձրանում է
```

Tunnel-ի կոնֆիգում ուղղությունը դրեք `http://127.0.0.1:4000`։
Այս դեպքում nginx-ն ու certbot-ը պետք չեն — HTTPS-ը տալիս է Cloudflare-ը։
`server/.env`-ում `TRUST_PROXY=true`-ն պետք է մնա։

---

## Քայլ 4. Ձեր տվյալները Windows-ից

**Ամբողջ կայքը՝ մեկ ֆայլով (խորհուրդ է տրվում).**

«Պահուստավորում» էջում սա առանձին բաժին է՝ **«Կայքի տեղափոխում»**, իր ֆայլով
(`.asuedb`), որ չշփոթվի սովորական `.json` պահուստի հետ։

1. Հին կայքում (գլխավոր ադմինով)՝ **Կառավարում → Պահուստավորում → Կայքի տեղափոխում → Ներբեռնել ամբողջական պատճենը**
2. Նոր կայքում՝ նույն բաժնում **Վերականգնել ամբողջական պատճենից**
3. Մուտք գործեք **հին կայքի** մուտքանունով և գաղտնաբառով

Ֆայլի մեջ ամբողջ բազան է, ուստի տեղափոխվում է ամեն ինչ՝ առանց բացառության.
դասացուցակներ, պլաններ, քննագրաֆիկ, տեղեկատու, կարգավորումներ և նկարներ,
**օգտատերեր իրենց գաղտնաբառերով և թույլտվություններով**, պատմություններ։

- Նոր կայքի կոդը պետք է լինի նույն կամ ավելի նոր տարբերակի. ավելի հին բազան
  վերականգնելիս ինքն է թարմացվում, իսկ ավելի նոր կայքի ֆայլը մերժվում է
- Վերականգնումից առաջ նոր կայքի նախկին բազան պահվում է կողքին՝
  `server/data/schedule.db.<ամսաթիվ>.bak`
- Ֆայլը պահեք ապահով տեղում. այն պարունակում է օգտատերերի տվյալները

**Միայն բովանդակությունը** (առանց օգտատերերի և պատմության)՝ նույն էջի
«Ներբեռնել» կոճակով։ Այդ դեպքում նոր կայքում մնում են նրա սեփական օգտատերերը։

**Ձեռքով՝ բազայի ֆայլով** (երկու կայքն էլ պետք է կանգնեցված լինեն).

```bash
sudo systemctl stop asue-schedule
# Windows-ից պատճենեք server\data\ պանակի schedule.db, schedule.db-wal և
# schedule.db-shm ֆայլերը (որոնք կան)՝ միասին, նույն պանակի մեջ
sudo chown asue:asue /opt/asue-schedule/server/data/schedule.db*
sudo systemctl start asue-schedule
```

---

## Քայլ 5. Ստուգում

```bash
systemctl status asue-schedule              # active (running)
curl -s localhost:4000/api/v1/health         # {"status":"ok",...}
systemctl list-timers asue-backup.timer      # հաջորդ պահուստավորումը
```

Բացեք բրաուզերում՝ `https://ձեր-դոմենը`։

---

## Ամենօրյա սպասարկում

| Խնդիր | Հրաման |
|---|---|
| Վիճակը | `systemctl status asue-schedule` |
| Ուղիղ մատյան | `journalctl -u asue-schedule -f` |
| Վերջին սխալները | `journalctl -u asue-schedule -p err -n 50` |
| Վերագործարկում | `sudo systemctl restart asue-schedule` |
| **Թարմացում** | `sudo bash /opt/asue-schedule/deploy/update.sh` |
| Պահուստներ | `ls -lh /opt/asue-schedule/server/data/backups/` |
| Ձեռքով պահուստ | `sudo -u asue node /opt/asue-schedule/deploy/backup.mjs` |

### Թարմացումը անվտանգ է

`update.sh`-ը նախ պահուստավորում է բազան, հետո բերում նոր կոդը։ Եթե կառուցումը
կամ գործարկումը ձախողվի, **ինքնաբերաբար վերադառնում է նախորդ տարբերակին**։

### Պահուստից վերականգնում

```bash
sudo systemctl stop asue-schedule
sudo -u asue cp /opt/asue-schedule/server/data/backups/schedule-2026-12-01-03-30-00.db \
                /opt/asue-schedule/server/data/schedule.db
sudo rm -f /opt/asue-schedule/server/data/schedule.db-wal \
           /opt/asue-schedule/server/data/schedule.db-shm
sudo systemctl start asue-schedule
```

> Պահուստները նույն սկավառակի վրա են։ **Ամիսը մեկ պատճենեք դրանք այլ տեղ**
> (ֆլեշ, ամպ)՝ սկավառակի խափանման դեպքի համար։

---

## Նոութբուք-սերվերի առանձնահատկությունները

| Ռիսկ | Լուծում |
|---|---|
| Կափարիչը փակելիս քնում է | `install.sh`-ը դա անջատում է (`HandleLidSwitch=ignore`) |
| Հոսանքի անջատում | Մարտկոցն ինքը UPS է — պահեք միացված |
| Ավտոմատ թարմացումից վերագործարկում | `sudo systemctl status unattended-upgrades` — կարող եք թողնել, ծառայությունը ինքը կբարձրանա |
| Հիշողության սպառում | Ծառայությունը սահմանափակված է 900 ՄԲ-ով |
| Գերտաքացում | Տեղը թող օդափոխվի, կափարիչը բաց թողեք |

---

## Անվտանգության ստուգաթերթ

- [ ] `server/.env`-ը `chmod 600` է և միայն `asue`-ին է պատկանում
- [ ] `JWT_SECRET`-ը պատահական է (ոչ դատարկ, ոչ պարզ)
- [ ] Գլխավոր ադմինի գաղտնաբառը փոխված է առաջին մուտքից հետո
- [ ] `TRUST_PROXY=true` (nginx-ի կամ Cloudflare-ի հետևում)
- [ ] `ufw`-ն միացված է, բաց են միայն SSH, 80, 443
- [ ] HTTPS-ն աշխատում է, certbot-ի ավտոմատ երկարաձգումը՝ `systemctl status certbot.timer`
- [ ] Ամիսը մեկ՝ պահուստների պատճենը այլ կրիչի վրա
