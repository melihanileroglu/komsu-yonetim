// Shared server modules (plain JavaScript) imported by the in-browser demo.
declare module '*.mjs';
// true only in the static demo build (GitHub Pages): the API runs inside the browser.
declare const __KOMSU_DEMO__: boolean;
// Server address pre-filled in the mobile app's login form (local test builds), '' otherwise.
declare const __KOMSU_DEFAULT_SERVER__: string;
declare const __KOMSU_TENANT_DOMAIN__: string;
