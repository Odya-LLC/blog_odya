type RawEnv = Record<string, string | undefined>

/**
 * Joriy build'ning git commit SHA'si. `GIT_SHA` — o'z VPS'imizda (Docker build-arg, `Dockerfile`),
 * `VERCEL_GIT_COMMIT_SHA` — Vercel'da. Hech biri bo'lmasa (lokal) — `undefined`.
 */
export function gitSha(source: RawEnv = process.env): string | undefined {
  return source.GIT_SHA?.trim() || source.VERCEL_GIT_COMMIT_SHA?.trim() || undefined
}
