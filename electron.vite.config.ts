import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

// Build the Electron main process, preload bridge and React interface as separate entry points.
export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    define: {
      __DESKBASE_GOOGLE_CLIENT_ID__: JSON.stringify(process.env.DESKBASE_GOOGLE_CLIENT_ID ?? ''),
      __DESKBASE_MICROSOFT_CLIENT_ID__: JSON.stringify(process.env.DESKBASE_MICROSOFT_CLIENT_ID ?? '')
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()]
  },
  renderer: {
    resolve: {
      alias: { '@': resolve('src/renderer/src') }
    },
    plugins: [react()]
  }
})
