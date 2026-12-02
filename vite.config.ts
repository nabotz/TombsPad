/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

// `base` stays at the default ('/') for `npm run dev` and local builds.
// The GitHub Pages deploy (.github/workflows/deploy.yml) builds with --base=/TombsPad/.
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
