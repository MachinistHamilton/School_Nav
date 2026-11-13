import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    exclude: ['.tsupgrader/**', 'node_modules/**', 'dist/**'],
  },
})
