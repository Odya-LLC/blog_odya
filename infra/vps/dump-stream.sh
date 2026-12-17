#!/usr/bin/env bash
# Supabase (yoki istalgan Postgres) → stdout: oddiy SQL dump (`blog-odya-ctl db-import` uchun).
# `infra/backup/backup.sh` bilan bir xil mantiq (faqat `public` sxema + pg_trgm), lekin shifrlamasdan,
# faylga yozmasdan — oqim to'g'ridan-to'g'ri `| gzip | ssh ... db-import` ga ketadi.
#
#   DATABASE_URL=postgresql://... infra/vps/dump-stream.sh | gzip | ssh vps db-import
#
# Env: DATABASE_URL [majburiy] (Supabase session pooler, port 5432);
#      DUMP_SCHEMAS (default: public); DUMP_EXTENSIONS (default: pg_trgm).
# Diagnostika — stderr'ga. Hech qachon `set -x` qo'ymang: ulanish satri parol bilan logga tushadi.
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL berilmagan}"
schemas="${DUMP_SCHEMAS:-public}"
extensions="${DUMP_EXTENSIONS-pg_trgm}"

for bin in pg_dump psql; do
  command -v "$bin" >/dev/null || { echo "xato: '$bin' topilmadi" >&2; exit 1; }
done

q() { psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -At -c "$1"; }

server_num="$(q 'show server_version_num')"
server_major=$((server_num / 10000))
dump_major="$(pg_dump --version | sed -E 's/^[^0-9]*([0-9]+).*/\1/')"
if [ "$dump_major" -lt "$server_major" ]; then
  echo "xato: pg_dump $dump_major < server $server_major — postgresql-client-$server_major o'rnating" >&2
  exit 1
fi

schema_args=()
for s in $schemas; do schema_args+=(--schema="$s"); done

# Indekslar kengaytmalarga bog'liq (gin_trgm_ops): `--extension` bilan qo'shamiz; kengaytma dump
# qilinmaydigan sxemada bo'lsa (Supabase: `extensions`), o'sha sxema boshida yaratiladi.
ext_args=()
preamble=""
for ext in $extensions; do
  ext_schema="$(q "select n.nspname from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = '$ext'")"
  [ -n "$ext_schema" ] || continue
  ext_args+=(--extension="$ext")
  case " $schemas " in
    *" $ext_schema "*) ;;
    *) preamble+="CREATE SCHEMA IF NOT EXISTS \"$ext_schema\";"$'\n' ;;
  esac
done

echo "dump: server=$server_num pg_dump=$dump_major schemas=$schemas" >&2
printf '%s' "$preamble"
pg_dump --dbname="$DATABASE_URL" --format=plain --no-owner --no-privileges \
  "${schema_args[@]}" "${ext_args[@]}"
