# MWS IDP client

Frontend berjalan di subpath `/idp` secara default. Build production akan
menghasilkan URL asset seperti `/idp/assets/...`, dan React Router memakai
`/idp` sebagai basename.

Salin `.env.example` menjadi `.env` untuk development bila perlu. Konfigurasi:

- `VITE_APP_BASE_PATH` menentukan subpath aplikasi, default `/idp`.
- `VITE_API_BASE_URL` opsional untuk origin backend yang berbeda. Jangan
  tambahkan `/api`; base path aplikasi akan ditambahkan otomatis.
- `VITE_API_PROXY_TARGET` hanya dipakai Vite dev server.

URL utama lokal adalah `http://localhost:5179/idp/`. Route publik production:

- Dashboard: `https://app.millenniaws.sch.id/idp/`
- History: `https://app.millenniaws.sch.id/idp/history`
- API: `https://app.millenniaws.sch.id/idp/api/*`
- SSO entry: `https://app.millenniaws.sch.id/idp/auth/sso`

Reverse proxy wajib mengembalikan `index.html` untuk deep link frontend seperti
`/idp/history`, tetapi meneruskan `/idp/api/*` dan `/idp/auth/*` ke backend.

## Development template notes

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is enabled on this template. See [this documentation](https://react.dev/learn/react-compiler) for more information.

Note: This will impact Vite dev & build performances.
You can also try [the experimental native React Compiler support in plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react/README.md#rust-react-compiler) by using `compiler: true` in the plugin options instead of using the Babel plugin.

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...

      // Remove tseslint.configs.recommended and replace with this
      tseslint.configs.recommendedTypeChecked,
      // Alternatively, use this for stricter rules
      tseslint.configs.strictTypeChecked,
      // Optionally, add this for stylistic rules
      tseslint.configs.stylisticTypeChecked,

      // Other configs...
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])

```

You can also install [eslint-plugin-react-x](https://npmx.dev/package/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://npmx.dev/package/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from 'eslint-plugin-react-x'
import reactDom from 'eslint-plugin-react-dom'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...
      // Enable lint rules for React
      reactX.configs['recommended-typescript'],
      // Enable lint rules for React DOM
      reactDom.configs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])

```
