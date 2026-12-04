/** @type {import('tailwindcss').Config} */
export default {
  // Both workspace families render inside either app, so both apps' sources and
  // the shared core (IntentBar) are scanned. Paths are relative to this file.
  content: {
    relative: true,
    files: [
      './index.html',
      '../morph-retail/src/**/*.{ts,tsx}',
      '../morph-command/src/**/*.{ts,tsx}',
      '../../packages/morphos-core/src/**/*.{ts,tsx}',
    ],
  },
  theme: { extend: {} },
  plugins: [],
}
