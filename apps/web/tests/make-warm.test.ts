import { describe, expect, it } from 'vitest'

import { warmImages } from '@/social/make/warm'

const ORIGIN = 'https://blog.test'
const url = (n: number) => `${ORIGIN}/og/latn/social/${n}/portrait.jpg?v=abc`

function fakeFetch(statuses: Record<string, number[]> = {}) {
  const calls: string[] = []
  const fetchImpl: typeof fetch = async (input) => {
    const target = String(input)
    calls.push(target)
    const status = statuses[target]?.shift() ?? 200
    return new Response('x', { status })
  }
  return { calls, fetchImpl }
}

describe('warmImages', () => {
  it('har bir URL’ni bir marta so‘raydi, begona host va bo‘sh qiymatni o‘tkazadi', async () => {
    const { calls, fetchImpl } = fakeFetch()
    const result = await warmImages(
      [url(1), url(2), url(1), null, undefined, 'https://boshqa.test/og/a.jpg'],
      { fetch: fetchImpl, origin: ORIGIN },
    )
    expect(calls.sort()).toEqual([url(1), url(2)])
    expect(result).toEqual({ warmed: 2, failed: [] })
  })

  it('5xx — qayta urinadi, 4xx — yo‘q; xato tashlamaydi', async () => {
    const { calls, fetchImpl } = fakeFetch({ [url(1)]: [502, 200], [url(2)]: [404] })
    const result = await warmImages([url(1), url(2)], { fetch: fetchImpl, origin: ORIGIN })
    expect(calls.filter((call) => call === url(1))).toHaveLength(2)
    expect(calls.filter((call) => call === url(2))).toHaveLength(1)
    expect(result).toEqual({ warmed: 1, failed: [url(2)] })
  })

  it('vaqt byudjeti tugasa — kutmaydi', async () => {
    const hanging: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
      })
    const result = await warmImages([url(1), url(2), url(3), url(4)], {
      fetch: hanging,
      origin: ORIGIN,
      budgetMs: 50,
    })
    expect(result.warmed).toBe(0)
    expect(result.failed).toHaveLength(4)
  })
})
