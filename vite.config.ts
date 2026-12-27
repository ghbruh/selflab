import {defineConfig, loadEnv} from 'vite'
import react from '@vitejs/plugin-react'
import {assistant} from './server/assistant.ts'

export default defineConfig(({mode}) => {
  const handler = assistant(loadEnv(mode, process.cwd(), 'SELFLAB_'))
  return {
    plugins: [react(), {
      name: 'selflab-assistant',
      configureServer(server) {server.middlewares.use('/api/assistant', handler)},
      configurePreviewServer(server) {server.middlewares.use('/api/assistant', handler)},
    }],
    server: {host: '127.0.0.1', port: 4317, strictPort: true},
    preview: {host: '127.0.0.1', port: 4318, strictPort: true},
  }
})
