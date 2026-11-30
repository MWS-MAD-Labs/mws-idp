import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const configuredBasePath = env.VITE_APP_BASE_PATH?.trim() || '/idp'
  const basePath = configuredBasePath === '/'
    ? ''
    : `/${configuredBasePath.replace(/^\/+|\/+$/g, '')}`

  return {
    base: `${basePath}/`,
    plugins: [
      tailwindcss(),
      react(),
      babel({ presets: [reactCompilerPreset()] }),
    ],
    server: {
      port: 5179,
      proxy: {
        [`${basePath}/api`]: {
          target: env.VITE_API_PROXY_TARGET || 'http://localhost:48117',
          changeOrigin: true,
        },
        [`${basePath}/auth`]: {
          target: env.VITE_API_PROXY_TARGET || 'http://localhost:48117',
          changeOrigin: true,
        },
      },
    },
  }
})
