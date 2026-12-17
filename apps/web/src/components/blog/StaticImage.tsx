import type { ImageProps } from 'next/image'
// `next/image` emas: u `Image` client komponentini ham import qiladi — server komponentdan import
// qilinganda ham client reference sifatida bundle'ga tushadi. `getImageProps` ichida ishlatiladigan
// ikki modul to'g'ridan-to'g'ri olinadi (Next.js `image-external.js` bilan bir xil).
import { getImgProps } from 'next/dist/shared/lib/get-img-props'
import { type ImageConfigForRendering, prepareImageConfig } from 'next/dist/shared/lib/image-config'
// Next `images.loaderFile` (`src/lib/image-loader.ts`) shu modulga alias qiladi.
import defaultLoader from 'next/dist/shared/lib/image-loader'
import { preload } from 'react-dom'

// Next.js define plugin'i `process.env.__NEXT_IMAGE_OPTS` ni `next.config.ts` → `images` bilan almashtiradi;
// `prepareImageConfig` (Next ≥ 16.4) — `getImageProps()` ishlatadigan bir xil tayyorlangan konfiguratsiya.
const imageConfig = prepareImageConfig(
  process.env.__NEXT_IMAGE_OPTS as unknown as ImageConfigForRendering,
)

type StaticImageProps = Omit<ImageProps, 'loader' | 'onLoad' | 'onError' | 'onLoadingComplete'>

/**
 * `next/image` o'rnini bosuvchi server komponent: `getImageProps()` bilan xuddi shu `srcset`/`sizes`
 * (custom loader — tayyor WebP variantlar, `src/lib/image-loader.ts`) oddiy `<img>` sifatida
 * chiziladi — client JS'siz (M1-07: `next/image` client komponenti ≈ 6 KB gzip edi, birinchi
 * yuklash JS ≤ 150 KB, TZ §8.4). `priority` — `loading="eager"`, `fetchpriority="high"` va
 * `<link rel="preload" as="image" fetchpriority="high">` (LCP rasmi).
 *
 * OBLOG-113: Next 16 `getImgProps` `priority` uchun `fetchPriority`/`loading` qo'ymaydi — ular shu
 * yerda aniq beriladi. `<img fetchpriority="high">` preload uchun ham muhim: React SSR (Fizz)
 * `<img>` uchun o'zi `<link rel="preload">` yaratadi va kalit (srcset + sizes) bo'yicha takrorni
 * tashlaydi; RSC'dagi `preload()` hint'i undan keyin yetib kelsa, `<link>` `fetchpriority`siz
 * qolardi (prod HTML'da shunday edi). Endi qaysi biri birinchi bo'lmasin — `fetchpriority="high"`.
 */
export function StaticImage({ alt, priority, ...rest }: StaticImageProps) {
  const { props } = getImgProps(
    {
      alt,
      priority,
      ...(priority ? { loading: 'eager' as const, fetchPriority: 'high' as const } : {}),
      ...rest,
    },
    {
      defaultLoader,
      imgConf: imageConfig,
    },
  )
  if (priority && props.src) {
    preload(props.src, {
      as: 'image',
      imageSrcSet: props.srcSet,
      imageSizes: props.sizes,
      fetchPriority: 'high',
    })
  }
  // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- `alt` props ichida
  return <img {...props} />
}
