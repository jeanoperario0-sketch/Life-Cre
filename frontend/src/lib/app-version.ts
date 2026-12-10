/** The app's version (package.json `version`, via Vite `define`). The fallback covers any runner without the define. */
export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0-dev'

/** The short git commit the build was made from (Vite `define`), or "dev" when git was not available. */
export const APP_BUILD: string = typeof __APP_BUILD__ === 'string' ? __APP_BUILD__ : 'dev'
