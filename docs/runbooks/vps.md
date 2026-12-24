# Runbook: o'z VPS'ida ishga tushirish (Vercel'dan chiqish)

Stek: Docker Compose — `web` (Next.js + Payload) va `postgres` (17); domen va HTTPS — serverdagi **nginx**
(boshqa loyiha bilan umumiy, 80/443 u egallagan), oldida Cloudflare. Fayllar: [`Dockerfile`](../../Dockerfile),
[`infra/vps/`](../../infra/vps/) (`docker-compose.yml`, `nginx/blog-odya.conf`, `.env.example`).
Media va raw arxiv — Cloudflare R2 (o'zgarmaydi). Sxema: TZ §3.7.3.

> Bu hujjat **stek**ni ko'taradi. Avtomatik deploy, prod migratsiyalar va backup'ni VPS'ga o'tkazish —
> keyingi PR'lar (oxirgi bo'lim).

## 1. Server

Hozirgi server: Ubuntu 24.04, x86_64, 4 vCPU, ~8 GB RAM, Docker + Compose va nginx o'rnatilgan; **boshqa loyiha
(Quiel) shu yerda ishlaydi** — uning konteynerlari, `/opt/quiel` va nginx konfiguratsiyasiga tegmaymiz.

- Bizning joyimiz: `/opt/blog-odya` (compose + `.env`), compose loyiha nomi `blog-odya` (alohida tarmoq va volume'lar).
- Port: `web` faqat `127.0.0.1:3200` (3100, 3101, 4600, 4701, 4702, 9100 — band). Postgres tashqariga chiqmaydi.
- Image'ni serverda **qurmaymiz**: `next build` ~8 GB heap talab qiladi, serverda umumiy RAM ~6 GB bo'sh.
  Image'ni CI quradi (amd64) va GHCR'ga yuboradi (keyingi PR).
- Diskni kuzating (`df -h /`): loglar `json-file` 10 MB × 3 bilan cheklangan.

## 2. Sozlash

```bash
sudo mkdir -p /opt/blog-odya && cd /opt/blog-odya
# docker-compose.yml va .env.example ni infra/vps/ dan nusxalang
cp .env.example .env && chmod 600 .env
# POSTGRES_PASSWORD, PAYLOAD_SECRET, JOBS_SECRET — openssl rand -hex 24 / 32
# DATABASE_URL(_DIRECT) ichiga POSTGRES_PASSWORD ni qo'lda qo'ying
# S3_*, TELEGRAM_*, SENTRY_DSN ... — Vercel Environment Variables'dagi qiymatlar
```

`PAYLOAD_SECRET` ni **Vercel'dagi bilan bir xil** qoldiring — aks holda mavjud sessiyalar va API kalitlari
ishlamaydi. `.env` ni faqat server egasi to'ldiradi; repo'ga yoki chatga yozilmaydi.

## 3. Image

Image'ni CI quradi. Qo'lda (faqat favqulodda): kompyuteringizda `docker buildx build --platform linux/amd64 ...`,
so'ng `docker save | ssh ... docker load`. `NEXT_PUBLIC_SITE_URL`, `MEDIA_PUBLIC_URL`, `S3_ENDPOINT`, `SENTRY_DSN`
build vaqtida bundle va CSP sarlavhalariga yoziladi — ular o'zgarsa image qayta quriladi.

## 4. Bazani ko'chirish (Supabase → VPS)

1. Eng yangi dump: R2'dagi kunlik backup (`docs/runbooks/restore.md`) yoki Supabase'dan to'g'ridan-to'g'ri
   `pg_dump --schema=public --no-owner --no-privileges` (session pooler, port 5432).
2. Postgres'ni ko'taring: `docker compose up -d postgres`.
3. Tiklang (bo'sh bazaga). Port tashqariga ochilmagani uchun — konteyner ichidan:
   ```bash
   docker compose exec -T postgres psql -U blog_odya -d blog_odya -v ON_ERROR_STOP=1 --single-transaction < dump.sql
   ```
4. Migratsiyalar: `docker compose --profile tools run --rm tools` (default buyruq — `payload migrate`).
5. Qatorlar sonini solishtiring: `infra/backup/row-counts.sql`.

## 5. nginx va domen

Namuna: [`infra/vps/nginx/blog-odya.conf`](../../infra/vps/nginx/blog-odya.conf) — alohida fayl, boshqa saytlarga ta'sir qilmaydi.
Cloudflare real IP serverda global sozlangan (`conf.d/cloudflare-real-ip.conf`), shuning uchun `$remote_addr` — haqiqiy mijoz.

1. Cloudflare SSL/TLS rejimini vaqtincha **Full** qiling; DNS'da `blog.odya.uz` yozuvini server IP'ga (A, proxy yoqilgan)
   yo'naltiring. Hozirgi Vercel yozuvi (CNAME) o'chiriladi.
2. Faqat 80-port blokini o'rnating (vaqtincha, sertifikatgacha) va darhol sertifikat oling:
   `certbot certonly --webroot -w /var/www/html -d blog.odya.uz --agree-tos`
3. To'liq faylni `sites-available`'ga qo'ying, `ln -s` bilan yoqing, `nginx -t && systemctl reload nginx`.
4. Tekshiruv: `curl -sS https://blog.odya.uz/api/health`; keyin Cloudflare rejimini **Full (strict)** ga o'tkazing.
5. Eslatma: DNS o'zgargach ilova ishga tushguncha sayt 502 beradi (Vercel allaqachon o'chirilgan, yo'qotish yo'q).
6. Cloudflare Cache Rules: `/_next/static/*`, `/og/*`, `/feeds/*`, `/sitemap*` — keshlash; HTML, `/admin`, `/api/*` — keshlamaslik.
   Serverning o'zida `/og/` nginx'da ham keshlanadi (`proxy_cache blog_odya_og`, `/var/cache/nginx/blog-odya-og`,
   ko'pi bilan 500 MB; holat — `X-Odya-Cache` sarlavhasi). Instagram rasmni kutmay qaytmasligi uchun kerak —
   config'ni o'zgartirsangiz serverga qo'lda ko'chiring (deploy nginx faylini yangilamaydi).
7. Fon vazifalar: `JOBS_MODE=endpoint` bo'lsa, `/api/jobs/run?mode=publish` (har 10 daqiqa) va `?mode=scrape`
   (har 5 daqiqa) ni chaqiruvchi scheduler kerak — bu systemd timer'lar (§7).

## 6. CI/CD (GitHub Actions → VPS)

- `deploy.yml` (push `main` va qo'lda): image (amd64) → GHCR; VPS'da `blog-odya-ctl deploy <sha>` — pull, migratsiya
  (`tools` image), `web` yangilash, sog'liq tekshiruvi; muvaffaqiyatsiz bo'lsa oldingi tag'ga qaytadi. Baza hali bo'sh
  bo'lsa (chiqish kodi 10) deploy to'xtaydi — avval `db-import`.
- `vps-admin.yml` (qo'lda): `status`, `sync-r2-env` (GitHub'dagi R2 sirlari → VPS `.env`; qiymatlar stdin orqali,
  logga tushmaydi), `db-import` (Supabase → VPS, faqat **bo'sh** bazaga; `confirm=IMPORT`), `migrate`, `seed`.
- GHCR'dan pull uchun alohida token kerak emas: deploy paytida workflow'ning vaqtinchalik `GITHUB_TOKEN`'i beriladi,
  VPS pull'dan keyin `docker logout` qiladi.

### Bir martalik sozlash (egasi/root)

```bash
# 1. VPS: dispatcher (root egasi — blogdeploy o'zgartira olmasin)
install -m 755 -o root -g root infra/vps/bin/blog-odya-ctl /usr/local/sbin/blog-odya-ctl
# 2. CI kaliti: faqat shu buyruqni ishga tushiradi
ssh-keygen -t ed25519 -N '' -C blog-odya-ci -f ./blog_odya_ci
install -d -m 700 -o blogdeploy -g blogdeploy /home/blogdeploy/.ssh
echo "restrict,command=\"/usr/local/sbin/blog-odya-ctl\" $(cat ./blog_odya_ci.pub)" \
  >> /home/blogdeploy/.ssh/authorized_keys
chown blogdeploy:blogdeploy /home/blogdeploy/.ssh/authorized_keys && chmod 600 /home/blogdeploy/.ssh/authorized_keys
# 3. GitHub: secret VPS_SSH_KEY = ./blog_odya_ci (yopiq kalit), variables VPS_HOST (IP) va
#    VPS_HOST_KEY (known_hosts qatori: `ssh-keyscan -t ed25519 <IP>`; serverdagi
#    /etc/ssh/ssh_host_ed25519_key.pub bilan solishtiring). Keyin lokal nusxani o'chiring.
```

### Birinchi ishga tushirish tartibi

1. `vps-admin` → `sync-r2-env` (R2 kalitlari `.env` ga).
2. `vps-admin` → `db-import`, `confirm=IMPORT` (Supabase pauzada bo'lsa avval uni uyg'oting).
3. `deploy` workflow'ini qo'lda ishga tushiring (yoki main'ga push) — image build, migratsiya, ishga tushirish.
4. Cloudflare SSL/TLS → **Full (strict)**.

## 7. Fon vazifalar va backup (systemd timer'lar)

Supabase `pg_cron` o'rniga VPS'dagi timer'lar (`infra/vps/systemd/`, skriptlar — `infra/vps/bin/`):

| Timer | Jadval | Nima qiladi |
|---|---|---|
| `blog-odya-jobs-publish` | har 10 daqiqa | `POST /api/jobs/run?mode=publish` (nashr, Telegram/Make/IndexNow, dayjestlar) |
| `blog-odya-jobs-scrape` | har 5 daqiqa (:02, :07, …) | `POST /api/jobs/run?mode=scrape` (yangiliklar) |
| `blog-odya-backup` | har kuni 02:30 UTC | `pg_dump | gzip` → `/opt/blog-odya/backups/db-<sana>.sql.gz`, 7 kun |

O'rnatish (root): `blog-odya-job`, `blog-odya-dump` va `blog-odya-backup` ni `/usr/local/sbin/` ga (root egasi, 755), `*.service`/`*.timer` ni
`/etc/systemd/system/` ga qo'ying, `systemctl daemon-reload && systemctl enable --now blog-odya-jobs-publish.timer
blog-odya-jobs-scrape.timer blog-odya-backup.timer`. Tekshiruv: `systemctl list-timers 'blog-odya-*'`,
`journalctl -u 'blog-odya-jobs@*' -n 20`. `JOBS_SECRET` — `/opt/blog-odya/.env` dan (Supabase Vault'dagi eski sir endi kerak emas).

Lokal backup serverning o'zida (7 kun). **Tashqi nusxa:** `backup.yml` har kuni VPS'dan SSH orqali (`blog-odya-ctl db-dump`)
dump oladi, `age` bilan shifrlab R2 `blog-odya-backups`'ga yuklaydi (docs/runbooks/restore.md). Bir martalik buyruqlar
(`seed-prod`, `cyrl-resync`, `media-regenerate` workflow'lari) ham VPS'da `tools` konteynerida ishlaydi.

## Keyingi qadamlar (alohida PR'lar)

1. Supabase loyihasini va `vps-admin` dagi `db-import` amalini o'chirish (zaxira muddati o'tgach); `lighthouserc.cjs`/`VERCEL_*` kod mosligini tozalash.
