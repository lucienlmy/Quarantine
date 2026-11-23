import { defineConfig } from 'vite';
export default defineConfig({ base: './', build: { target: 'esnext', assetsInlineLimit: 0, chunkSizeWarningLimit: 5000, license: { fileName: 'THIRD-PARTY-NOTICES.md' } } });
