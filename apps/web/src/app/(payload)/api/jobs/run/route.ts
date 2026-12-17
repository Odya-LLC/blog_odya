import config from '@payload-config'
import { getPayload } from 'payload'

import { env } from '@/env'
import { handleJobsRunRequest } from '@/jobs/runner'

/**
 * `POST /api/jobs/run` — Payload Jobs'ni tashqi scheduler ishga tushiradi (TZ §3.5):
 * VPS'dagi systemd timer'lar (`infra/vps/systemd/`, `infra/vps/bin/blog-odya-job`).
 * Auth: `Authorization: Bearer <JOBS_SECRET>`. Mantiq — `src/jobs/runner.ts`. `?mode=publish`
 * (har 10 daqiqa, nashr) | `scrape` (har 30 daqiqa, yangiliklar) | `all` (default) — OBLOG-110.
 *
 * Byudjet so'rov boshidan (`src/jobs/constants.ts`): yangi batch ≤ 35 s, task'lar + 10 s grace,
 * javob ≤ 50 s — `maxDuration` (60 s; Vercel'da) gacha sovuq start uchun zaxira. VPS'da baza va
 * ilova bir mashinada (so'rov kechikishi ~1 ms), `maxDuration` e'tiborga olinmaydi.
 */
export const maxDuration = 60
export const dynamic = 'force-dynamic'

export async function POST(request: Request): Promise<Response> {
  return handleJobsRunRequest(request, {
    getPayload: () => getPayload({ config }),
    secret: env.JOBS_SECRET,
  })
}
