import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * Հանրային API հարցումներ, որոնք պահվում են քեշում՝ offline դիտման համար։
 * Քեշվում են միայն առանց մուտքի (Authorization չունեցող) հարցումները, որ
 * ադմինի տեսած սևագրերն ու ներքին տվյալները չմնան ընդհանուր համակարգչի քեշում։
 */
const PUBLIC_API_PATTERN = /\/api\/v1\/(faculties|cohorts\/[^/]+\/schedule|settings|catalog\/lecturers|reports\/lecturer-schedule)/

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    // Կայքի հիմնական ճանապարհը։ Եթե կայքը տեղադրված է ենթաթղթապանակում, նշեք VITE_BASE_PATH-ում։
    base: env.VITE_BASE_PATH || '/',

    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: 'auto',
        includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
        // manifest-ի պատկերակները ինքնաշխատ չեն ավելացվում offline քեշին (տե՛ս globIgnores)
        includeManifestIcons: false,
        manifest: {
          id: './',
          name: 'Ակադեմիական դասացուցակ',
          short_name: 'Դասացուցակ',
          description: 'Համալսարանի ֆակուլտետների դասացուցակի կազմման և դիտման համակարգ',
          lang: 'hy',
          start_url: './',
          scope: './',
          display: 'standalone',
          orientation: 'any',
          theme_color: '#82181a',
          background_color: '#f8fafc',
          icons: [
            { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
            { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
            { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
          // 512px պատկերակները պետք են միայն տեղադրման պահին. offline քեշում ավելորդ ~400 ԿԲ են
          globIgnores: ['**/pwa-512x512.png', '**/maskable-512x512.png'],
          navigateFallback: 'index.html',
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [
            {
              urlPattern: ({ url, request }) =>
                request.method === 'GET' &&
                !request.headers.has('Authorization') &&
                PUBLIC_API_PATTERN.test(url.pathname),
              handler: 'NetworkFirst',
              options: {
                // Նոր անուն. հին «public-api» քեշը (կարող էր պարունակել մուտքով տվյալներ) ջնջվում է main.tsx-ում
                cacheName: 'public-api-v2',
                networkTimeoutSeconds: 5,
                expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 14 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
          ],
        },
      }),
    ],

    server: {
      // Մշակման սերվերը (npm run dev) բացվում է միայն այս համակարգչում. ցանցին բաց
      // Vite dev սերվերը հարձակման թիրախ է (CVE-2026-140097)։ Հեռախոսից փորձարկելու
      // համար ժամանակավոր դրեք VITE_DEV_HOST=true (.env.local), հետո հանեք։
      // Աշխատող կայքը (npm start) Vite-ով չի մատուցվում, սա նրա վրա չի ազդում։
      host: env.VITE_DEV_HOST === 'true' ? true : 'localhost',
      port: 5173,
      // Մշակման ժամանակ API հարցումները ուղարկվում են տեղային սերվերին (server/ թղթապանակ)
      proxy: {
        '/api': {
          target: env.VITE_DEV_API_TARGET || 'http://localhost:4000',
          changeOrigin: true,
        },
      },
    },
  }
})
