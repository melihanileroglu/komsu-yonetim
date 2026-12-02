import { defineConfig } from 'vite';
// KOMSU_DEMO=1 npm run build → static demo (API inside the browser) for GitHub Pages; relative paths.
const demo = process.env.KOMSU_DEMO === '1';
// GitHub Pages yanıt başlığı ayarlatmaz; demo derlemesinde güvenlik politikası <meta> ile eklenir.
// Sunucu sürümünde aynı politika server/index.mjs içinde HTTP başlığı olarak gönderilir.
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https://tile.openstreetmap.org; connect-src 'self' https://overpass-api.de https://router.project-osrm.org; base-uri 'none'; form-action 'self'; object-src 'none'";
export default defineConfig({
  base: demo ? './' : '/',
  define: { __KOMSU_DEMO__: JSON.stringify(demo), __KOMSU_DEFAULT_SERVER__: JSON.stringify(process.env.KOMSU_SERVER || ''), __KOMSU_TENANT_DOMAIN__: JSON.stringify(process.env.KOMSU_TENANT_DOMAIN || '') },
  server: { proxy: { '/api': 'http://127.0.0.1:3001' } },
  build: { outDir: demo ? 'dist-demo' : 'dist' },
  plugins: demo ? [{ name: 'komsu-csp', transformIndexHtml: (html: string) => html.replace('<head>', `<head><meta http-equiv="Content-Security-Policy" content="${CSP}"/><meta name="referrer" content="strict-origin-when-cross-origin"/>`) }] : [],
});
