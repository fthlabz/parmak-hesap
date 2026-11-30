import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [{ find: /^onnxruntime-web$/, replacement: 'onnxruntime-web/wasm' }]
  },
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  worker: { format: 'es' }
})
