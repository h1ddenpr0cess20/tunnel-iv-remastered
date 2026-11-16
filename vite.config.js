import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  // The engine may be linked from a sibling checkout (npm link, or a symlink in node_modules).
  server: { fs: { allow: ['..'] } },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
});
