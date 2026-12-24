/**
 * Make'ga yuborishdan oldin ijtimoiy rasmlarni "isitish": har bir `/og/...` URL'ini bir marta
 * o'zimiz so'raymiz, nginx natijani keshlaydi (`infra/vps/nginx/blog-odya.conf`). Aks holda Meta
 * rasmni so'raganda u endi chiziladi (1–20 s), Meta kutmay `9004` qaytaradi va Make ssenariyni
 * o'chirib qo'yadi.
 *
 * Isitish — yaxshilash, shart emas: xato yoki vaqt tugashi yuborishni to'xtatmaydi. Umumiy vaqt
 * byudjeti bor — `make.webhook` / dayjest tick'i jobs so'rovi ichida ishlaydi (curl `-m 75`).
 */
export const WARM_CONCURRENCY = 3
export const WARM_REQUEST_TIMEOUT_MS = 20_000
export const WARM_BUDGET_MS = 30_000
/** Tarmoq xatosi / 5xx da bitta URL uchun urinishlar soni. */
const WARM_ATTEMPTS = 2

export interface WarmResult {
  warmed: number
  failed: string[]
}

export async function warmImages(
  urls: readonly (string | null | undefined)[],
  options: { fetch: typeof fetch; origin: string; budgetMs?: number },
): Promise<WarmResult> {
  // Faqat o'z saytimiz: boshqa host'ni keshlab bo'lmaydi.
  const prefix = `${options.origin.replace(/\/+$/, '')}/`
  const queue = [...new Set(urls)].filter((url): url is string => Boolean(url?.startsWith(prefix)))
  const budget = AbortSignal.timeout(options.budgetMs ?? WARM_BUDGET_MS)
  const result: WarmResult = { warmed: 0, failed: [] }

  const warm = async (url: string): Promise<boolean> => {
    for (let attempt = 0; attempt < WARM_ATTEMPTS && !budget.aborted; attempt++) {
      try {
        const response = await options.fetch(url, {
          signal: AbortSignal.any([budget, AbortSignal.timeout(WARM_REQUEST_TIMEOUT_MS)]),
        })
        // Tana oxirigacha o'qilmasa, proxy javobni to'liq keshlamasligi mumkin.
        await response.arrayBuffer()
        if (response.ok) return true
        if (response.status < 500) return false
      } catch {
        // tarmoq / timeout — qayta urinish
      }
    }
    return false
  }

  const worker = async () => {
    for (let url = queue.shift(); url !== undefined; url = queue.shift()) {
      if (await warm(url)) result.warmed++
      else result.failed.push(url)
    }
  }
  await Promise.all(Array.from({ length: WARM_CONCURRENCY }, worker))
  return result
}
