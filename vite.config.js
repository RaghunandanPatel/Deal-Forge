import { defineConfig } from 'vite'
import tailwind from '@tailwindcss/vite'
import 'dotenv/config'
export default defineConfig({
  root: 'client',
  plugins: [tailwind()],
  server: { host: '0.0.0.0', proxy: { '/api': 'http://localhost:' + (process.env.PORT || 4000) } }
})
