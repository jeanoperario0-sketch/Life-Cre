/** The app's version (package.json `version`, via Vite `define`). The fallback covers any runner without the define. */
export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0-dev'
