import { defineConfig } from 'vite';
// KOMSU_DEMO=1 npm run build → static demo (API inside the browser) for GitHub Pages; relative paths.
const demo = process.env.KOMSU_DEMO === '1';
export default defineConfig({ base: demo ? './' : '/', define: { __KOMSU_DEMO__: JSON.stringify(demo), __KOMSU_DEFAULT_SERVER__: JSON.stringify(process.env.KOMSU_SERVER || '') }, server: { proxy: { '/api': 'http://127.0.0.1:3001' } }, build: { outDir: demo ? 'dist-demo' : 'dist' } });
