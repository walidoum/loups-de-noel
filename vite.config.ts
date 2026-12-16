import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
// base relative : fonctionne sur https://pseudo.github.io/nom-du-depot/ sans réglage
export default defineConfig({
  base: './', plugins: [react()],
  server: { proxy: { '/local': 'http://localhost:4181' } },
  build: { target: 'es2020', chunkSizeWarningLimit: 900 },
})
