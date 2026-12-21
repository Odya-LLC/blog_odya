import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Eski WordPress blogi (2022–2024, "Odya.uz blogi") maqolalari — Google indeksida hamon shu
 * URL'lar bor, yangi saytda esa ular 404 edi (kontent ko'chirilmagan, yangi sayt 2026-09 dan).
 * Har eski maqola — mavzusiga mos kategoriyaga 301 (plugin-redirects, `redirects` kolleksiyasi;
 * sayt `site/redirects.ts` orqali qo'llaydi, `/kr/...` ham o'sha yozuvdan, prefiks saqlanadi).
 *
 * Ro'yxat — Wayback Machine'da saqlangan eski sayt sahifalari (33 ta) + eski kategoriya URL'i.
 * Eski maqolalar to'liq tiklanmaguncha bu — eng yaxshi mavjud mos tushuvchi sahifa. Boshqa eski
 * URL'lar topilsa (Search Console eksporti) — admin → Yo'naltirishlar orqali qo'shiladi.
 *
 * Idempotent: `from` UNIQUE, mavjud yozuvga tegilmaydi (qo'lda to'g'rilangan maqsad saqlanadi).
 */
const LEGACY_REDIRECTS: ReadonlyArray<readonly [from: string, to: string]> = [
  // Dasturlash
  ['/2023-yil-uchun-25-ta-bepul-python-darsliklari', '/dasturlash'],
  ['/api-nima', '/dasturlash'],
  ['/dasturchiga-eng-qiyin-bolgan-narsalar-va-bu-bilan-nima-qilish-kerak-5-amaliy-maslahat', '/dasturlash'],
  ['/dasturlash-tillari-haqida-malumot', '/dasturlash'],
  ['/flask-admin-nima', '/dasturlash'],
  ['/flask-caching-nima-flaskda-keshlash-qanday-ishlaydi', '/dasturlash'],
  ['/flask-html-flask-uchun-page-builder', '/dasturlash'],
  ['/flask-login-nima', '/dasturlash'],
  ['/flask-mail-nima-flaskda-qanday-qilib-elektron-pochtaga-habar-jonatiladi', '/dasturlash'],
  ['/flask-sqlalchemy-nima', '/dasturlash'],
  ['/javascript-haqida', '/dasturlash'],
  ['/laravel-framework-qanday-ishlaydi-va-nima-uchun-kerak', '/dasturlash'],
  ['/loyihangiz-uchun-linux-da-python-ni-qanday-togri-sozlash-kerak', '/dasturlash'],
  ['/nodejs-haqida', '/dasturlash'],
  ['/orzuingizdagi-kompaniyangizni-dasturchi-sifatida-qanday-topish-mumkin', '/dasturlash'],
  ['/postgresql-dagi-triggerlar-asoslar', '/dasturlash'],
  ['/python-3-da-flask-yordamida-qanday-qilib-veb-ilova-yaratish-mumkin-flask-1-qism', '/dasturlash'],
  ['/python-da-google-translator-ni-ishlatish', '/dasturlash'],
  ['/python-da-qanday-noodatiy-diagramma-yaratish-kozni-qamashtiruvchi-malumotlarni-vizualizatsiya-qilish-uchun-5-ta-variant-va-boshqa-narsalar', '/dasturlash'],
  ['/react-nima-va-uni-qanday-organish-mumkin', '/dasturlash'],
  ['/turli-xil-api-turlari-boyicha-keng-qamrovli-qollanma', '/dasturlash'],
  ['/veb-sayt-sinovini-avtomatlashtirish-vositasini-qanday-tanlash-mumkin', '/dasturlash'],
  ['/wordpress-nima-ozidastur-haqida-tushuncha-va-u-bilan-ishlash', '/dasturlash'],
  ['/yangi-loyihangizni-tez-boshlash-uchun-eng-yaxshi-open-source-shablonlar', '/dasturlash'],
  ['/category/maqolalar/python', '/dasturlash'],
  ['/category/maqolalar', '/dasturlash'],
  // Kiberxavfsizlik
  ['/bepul-ssl-sertifikat-olish', '/kiberxavfsizlik'],
  // Sun'iy intellekt
  ['/google-tasodifan-yangi-jarvis-ai-agenti-haqida-malumotni-elon-qildi-bu-kompyuterni-boshqarishi-mumkin', '/suniy-intellekt'],
  ['/stable-diffusion-2-0-chiqarildi', '/suniy-intellekt'],
  // Texnologiyalar
  ['/2023-yilda-eng-yaxshi-bepul-foto-muharrirlari', '/texnologiyalar'],
  ['/blockchain-nima', '/texnologiyalar'],
  ['/figma-nima', '/texnologiyalar'],
  // Gadjetlar
  ['/charachorder-x-qurilmasi-matnlarni-olti-marta-tezroq-yozish-imkonini-beradi', '/gadjetlar'],
  // Startaplar va biznes
  ['/yandex-market-oflayn-dokonlar-agregatori-ustida-ishlamoqda', '/startaplar'],
]

export async function up({ db }: MigrateUpArgs): Promise<void> {
  for (const [from, to] of LEGACY_REDIRECTS) {
    await db.execute(sql`
      INSERT INTO "redirects" ("from", "to_type", "to_url", "type")
      VALUES (${from}, 'custom', ${to}, '301')
      ON CONFLICT ("from") DO NOTHING`)
  }
}

/** Faqat shu migratsiya qo'shgan, hali o'zgartirilmagan yozuvlar olib tashlanadi. */
export async function down({ db }: MigrateDownArgs): Promise<void> {
  for (const [from, to] of LEGACY_REDIRECTS) {
    await db.execute(sql`
      DELETE FROM "redirects"
      WHERE "from" = ${from} AND "to_type" = 'custom' AND "to_url" = ${to} AND "type" = '301'`)
  }
}
