import { describe, expect, it } from 'vitest'

import { LEGACY_CATEGORY_REDIRECTS } from '@/site/seo/rewrites'

describe('LEGACY_CATEGORY_REDIRECTS', () => {
  it('eski /category/maqolalar/... (lotin va kirill) doimiy ravishda /dasturlash ga yo‘naltiriladi', () => {
    expect(LEGACY_CATEGORY_REDIRECTS).toEqual([
      { source: '/category/maqolalar/:path*', destination: '/dasturlash', permanent: true },
      { source: '/kr/category/maqolalar/:path*', destination: '/kr/dasturlash', permanent: true },
    ])
  })

  it('maqsad yo‘li o‘zi ham manba qoidasiga tushmaydi (redirect sikli yo‘q)', () => {
    for (const rule of LEGACY_CATEGORY_REDIRECTS) {
      expect(rule.destination.startsWith('/category')).toBe(false)
      expect(rule.destination.startsWith('/kr/category')).toBe(false)
    }
  })
})
