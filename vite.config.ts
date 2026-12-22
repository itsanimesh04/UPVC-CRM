import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const rootDir = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  root: fileURLToPath(new URL('./frontend', import.meta.url)),
  envDir: rootDir,
  plugins: [react(), tailwindcss()],
  // Warm up the lazy model dependencies so the first 3D visit cannot reload an unsaved draft.
  optimizeDeps: {
    include: ['three', 'three/addons/controls/OrbitControls.js', 'three/addons/geometries/RoundedBoxGeometry.js'],
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./frontend/src', import.meta.url)),
      '@shared': fileURLToPath(new URL('./shared', import.meta.url)),
    },
  },
  build: {
    outDir: fileURLToPath(new URL('./dist', import.meta.url)),
    emptyOutDir: true,
  },
  server: {
    fs: {
      allow: [rootDir],
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/*.mp4'],
    },
  },
})
