#!/usr/bin/env bash
# Postgres backup: SQL dump (stdin) | gzip | age → shifrlangan fayl (TZ §9.3, OBLOG-24).
# Manba — VPS: `blog-odya-ctl db-dump` (infra/vps/bin/blog-odya-dump): birinchi qator
# `-- ...: server_version_num=N`, oxirgi — `-- blog-odya dump end` (pg_dump muvaffaqiyatli tugagan belgisi).
# Ochiq SQL diskka YOZILMAYDI — oqim to'g'ridan-to'g'ri shifrlanadi. R2 ga yuklash —
# .github/workflows/backup.yml (bu skript faqat faylni tayyorlaydi; lokal sinov ham shu skript).
#
#   ssh vps db-dump | BACKUP_AGE_PUBLIC_KEY=age1... infra/backup/backup.sh /tmp/2026-10-08.sql.gz.age
#
# Env:
#   BACKUP_AGE_PUBLIC_KEY  [majburiy] age ochiq kaliti(lari), `age1...`; bir nechta — bo'shliq bilan
#
# Stdout: `key=value` qatorlari (server_version_num, pg_dump_version, bytes, sha256) — sir yo'q.
# Yuqoridagi `ssh | backup.sh` zanjirida `set -o pipefail` bo'lishi shart (ssh uzilsa — xato).
set -euo pipefail

out="${1:?Foydalanish: backup.sh <chiqish-fayli.sql.gz.age>}"
: "${BACKUP_AGE_PUBLIC_KEY:?BACKUP_AGE_PUBLIC_KEY berilmagan}"

for bin in gzip age awk; do
  command -v "$bin" >/dev/null || { echo "xato: '$bin' topilmadi" >&2; exit 1; }
done

# age ochiq kalitlari: faqat `age1...` (yopiq kalit `AGE-SECRET-KEY-...` bu yerga tushmasin).
recipients=()
for key in $BACKUP_AGE_PUBLIC_KEY; do
  case "$key" in
    age1*) recipients+=(-r "$key") ;;
    *) echo "xato: BACKUP_AGE_PUBLIC_KEY 'age1...' ochiq kalit bo'lishi kerak (yopiq kalit emas!)" >&2; exit 1 ;;
  esac
done
[ "${#recipients[@]}" -gt 0 ] || { echo "xato: BACKUP_AGE_PUBLIC_KEY bo'sh" >&2; exit 1; }

IFS= read -r header || { echo "xato: dump oqimi bo'sh" >&2; exit 1; }
server_num="$(printf '%s' "$header" | sed -nE 's/.*server_version_num=([0-9]+).*/\1/p')"
[[ "$server_num" =~ ^[0-9]+$ ]] || { echo "xato: dump sarlavhasi noto'g'ri (server_version_num yo'q)" >&2; exit 1; }
dump_major=$((server_num / 10000))

mkdir -p "$(dirname "$out")"
tmp="$out.partial"
trap 'rm -f "$tmp"' EXIT

{
  printf -- '-- blog-odya backup (infra/backup/backup.sh), %s UTC\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  printf -- '-- server_version_num=%s, pg_dump=%s, schemas=public\n' "$server_num" "$dump_major"
  # Oxirgi qator tugallanish belgisi bo'lishi shart — aks holda oqim chala uzilgan.
  awk '{ print } { last = $0 } END { if (last != "-- blog-odya dump end") exit 3 }'
} | gzip -6 | age "${recipients[@]}" -o "$tmp"

mv "$tmp" "$out"
trap - EXIT

bytes="$(wc -c <"$out" | tr -d ' ')"
[ "$bytes" -gt 0 ] || { echo "xato: chiqish fayli bo'sh" >&2; exit 1; }
sha="$(sha256sum "$out" | cut -d' ' -f1)"

echo "server_version_num=$server_num"
echo "pg_dump_version=$dump_major"
echo "bytes=$bytes"
echo "sha256=$sha"
