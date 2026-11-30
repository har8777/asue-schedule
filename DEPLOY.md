# Տեղադրում սերվերում (GitHub → ինտերնետ)

## Նախ՝ ինչու ոչ GitHub Pages

Այս կայքը **միայն ստատիկ էջեր չեն**. Այն ունի Node.js սերվեր և SQLite բազա
(դասացուցակ, քննագրաֆիկ, օգտատերեր, պահուստներ)։ GitHub Pages-ը մատուցում է
միայն ֆայլեր և չի կարող աշխատեցնել սերվեր, ուստի՝

- **GitHub-ը** → կոդի պահոց (որտեղից տեղադրվում է կայքը),
- **սերվերը** → այն տեղը, որտեղ կայքը իրականում աշխատում է (Render, VPS, կամ ձեր
  համակարգիչը՝ Cloudflare Tunnel-ով)։

Ամենապարզ տարբերակները ներքևում են՝ Ա (ամենաարագ), Բ (ամենակայուն), Գ (եթե
սերվեր չկա)։

---

## Քայլ 1. կոդը GitHub-ում

Ձեր համակարգչում (որտեղ գտնվում է նախագիծը, Node.js-ը պարտադիր չէ, բայց git-ը՝
այո)՝

```bash
cd D:\asue-schedule\asue-schedule

git init                     # եթե դեռ պահոց չկա
git add -A
git commit -m "Դասացուցակ և քննագրաֆիկ"

# GitHub-ում ստեղծեք դատարկ repository (առանց README), ապա՝
git remote add origin https://github.com/<ձեր-անունը>/asue-schedule.git
git branch -M main
git push -u origin main
```

`.gitignore`-ն արդեն բացառում է այն, ինչ չպետք է գնա պահոց.

`node_modules/`, `dist/`, `server/data/` (ձեր բազան), `server/.env` (գաղտնիքները),
`runtime/` (89 ՄԲ Node-ը), `.ui/`, `.tmp/`։

> **Ուշադրություն.** եթե նախկինում արդեն push արել եք, նախ `git add -A && git
> commit` արեք, որ բոլոր ուղղումները գնան պահոց։

---

## Տարբերակ Ա. Render (ամենաարագ, GitHub-ից ուղիղ)

1. [render.com](https://render.com) → գրանցվեք GitHub-ով։
2. **New → Blueprint** → ընտրեք ձեր repository-ն։ Render-ը կկարդա `render.yaml`-ը։
3. **Apply** → սպասեք build-ին (մոտ 3–5 րոպե)։
4. Ստացած հասցեն կլինի `https://asue-schedule.onrender.com` (կամ ձեր անունով)։

Կարգավորումներ, որ արդեն ինքնաշխատ են (`render.yaml`).

| Բանալի | Արժեք |
|---|---|
| `NODE_ENV` | `production` |
| `JWT_SECRET` | ինքնաշխատ պատահական |
| `DATABASE_FILE` | `/var/data/schedule.db` |
| `TRUST_PROXY` | `true` |
| `SUPER_ADMIN_PASSWORD` | դուք կլրացնեք Render-ի էկրանին |

> **Կարևոր.** SQLite-ը պահանջում է **մշտական սկավառակ**։ `render.yaml`-ում
> նշված է `disk: 1GB`, որը հասանելի է **վճարովի** plan-ով (Starter)։ Անվճար
> plan-ի դեպքում սկավառակ չի լինի, և **ամեն վերաբեռնելիս տվյալները կկորչեն**։

---

## Տարբերակ Բ. Սեփական VPS (խորհուրդ է տրվում համալսարանի համար)

Պահանջ. Ubuntu 22.04/24.04, 1 ԳԲ RAM, դոմեն (օր.՝ `dasacucak.asue.am`)։

```bash
# 1) Node.js 24
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs git nginx
sudo apt install -y certbot python3-certbot-nginx

# 2) Կոդը
sudo mkdir -p /opt/asue-schedule && sudo chown $USER /opt/asue-schedule
git clone https://github.com/<ձեր-անունը>/asue-schedule.git /opt/asue-schedule
cd /opt/asue-schedule

# 3) Կախվածություններ և կայքի կառուցում
npm install
npm run build            # ստեղծում է dist/

# 4) Գաղտնիքները
cp server/.env.example server/.env
nano server/.env
#   JWT_SECRET=<առնվազն 32 պատահական նիշ>   ← պարտադիր
#   SUPER_ADMIN_PASSWORD=<ուժեղ գաղտնաբառ>   ← միայն առաջին գործարկման համար
#   NODE_ENV=production
#   TRUST_PROXY=true

# պատահական բանալի՝
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"

# 5) Սերվերը որպես ծառայություն
sudo cp deploy/asue-schedule.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now asue-schedule
sudo systemctl status asue-schedule     # պետք է լինի «active (running)»
curl -s localhost:4000/api/v1/health    # {"status":"ok",...}

# 6) nginx + HTTPS
sudo cp deploy/nginx.conf /etc/nginx/sites-available/asue-schedule
sudo nano /etc/nginx/sites-available/asue-schedule   # փոխեք server_name-ը
sudo ln -s /etc/nginx/sites-available/asue-schedule /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d dasacucak.asue.am            # անվճար HTTPS
```

Արդյունքը՝ `https://dasacucak.asue.am` — հասանելի բոլորին, HTTPS-ով (PWA-ն էլ
կտեղադրվի հեռախոսում)։

**Թարմացում** (երբ նոր փոփոխություն եք push անում).

```bash
cd /opt/asue-schedule
git pull
npm install
npm run build
sudo systemctl restart asue-schedule
```

---

## Տարբերակ Գ. Առանց սերվերի՝ Cloudflare Tunnel (ձեր համակարգչից)

Եթե սերվեր չկա, կայքը կարող եք ցույց տալ ուրիշներին անմիջապես ձեր համակարգչից՝
անվճար և առանց ստատիկ IP-ի։

1. Ներբեռնեք `cloudflared`-ը՝ https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
2. Միացրեք կայքը ձեր համակարգչում (`start.cmd`)։
3. Բացեք նոր պատուհան և գործարկեք.

```bash
cloudflared tunnel --url http://localhost:4000
```

4. Կոնսոլում կստանաք հասցե, օր.՝ `https://random-words.trycloudflare.com` —
   այն կաշխատի ամբողջ աշխարհից, HTTPS-ով։

**Մշտական դոմենով** (եթե ունեք Cloudflare-ում գրանցված դոմեն).

```bash
cloudflared tunnel login
cloudflared tunnel create asue
cloudflared tunnel route dns asue dasacucak.asue.am
cloudflared tunnel run --url http://localhost:4000 asue
```

> Թերություն. ձեր համակարգիչը պետք է **միշտ միացված** լինի։ Փակելիս կայքը
> հասանելի չի լինի։

---

## Ձեր տվյալների տեղափոխումը սերվեր

Տարբերակ 1 (խորհուրդ է տրվում). հին կայքում՝ **Կառավարում → Պահուստավորում →
Ներբեռնել**, նորում՝ նույն էջում **Վերականգնել**։ Այսպես տեղափոխվում են
ֆակուլտետները, կուրսերը, դասերը, պլանները, քննագրաֆիկը, տեղեկատուն և նկարները։

Տարբերակ 2. պատճենեք `server/data/schedule.db` ֆայլը սերվերի նույն տեղը
(սերվերը պետք է կանգնեցված լինի պատճենելիս)։

---

## Ընդհանուր կանոններ

- **Գաղտնաբառեր.** նոր սերվերում առաջին գործարկման ժամանակ ստեղծվում են
  օգտատերերը։ `SUPER_ADMIN_PASSWORD`-ը դրեք նախապես, մնացածներինը կտպվեն
  մատյանում **մեկ անգամ**։ Առաջին մուտքից հետո փոխեք դրանք։
- **Երբեք** մի հրապարակեք `server/.env`-ը և `server/data/`-ն (դրանք արդեն
  `.gitignore`-ում են)։
- **HTTPS-ը պարտադիր է** PWA-ի (հեռախոսում «տեղադրել հավելված») համար։ Render-ը
  և Cloudflare Tunnel-ը տալիս են ինքնաշխատ, VPS-ում՝ `certbot`։
- **`TRUST_PROXY=true`** դրեք միայն nginx-ի/Cloudflare-ի հետևում, որ մուտքի
  սահմանափակումը ճիշտ աշխատի։
- **Պահուստավորում.** պարբերաբար ներբեռնեք պահուստը կամ պատճենեք
  `server/data/schedule.db`-ն (WAL ֆայլերի հետ միասին)։ Docker-ում տվյալները
  `asue-data` volume-ում են։
- **Docker-ով տեղական փորձարկում.**

  ```bash
  cp .env.example .env        # լրացրեք JWT_SECRET
  docker compose up -d --build
  # → http://localhost:4000
  ```
