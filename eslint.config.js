// ESLint: npm run lint (in CI). Rules that need no type information, so typescript-eslint only parses (with the
// TypeScript 6 API: see README.md, "Develop").
import js from '@eslint/js'
import prettier from 'eslint-config-prettier'
import { defineConfig, globalIgnores } from 'eslint/config'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import { doubleCast, doubleCastExemptions } from './eslint-exemptions.ts'

export default defineConfig(
  globalIgnores(['dist/', 'dist-standalone/', '.scratch/', 'data/', '.cache/', '.claude/']),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    rules: {
      // A name starting with _ is unused on purpose (an argument an interface asks for); a property destructured next to
      // ...rest is left out of rest.
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true }],
    },
  },
  {
    files: ['client/**/*.{ts,tsx}', 'standalone/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended],
    languageOptions: { globals: globals.browser },
    rules: {
      // Effects list what they should run again on, not every function they call: adding those would change when they run.
      'react-hooks/exhaustive-deps': 'off',
      // Pages load their data from effects and reset their fields there when a prop changes (React Compiler advice; the
      // app isn't compiled with it).
      'react-hooks/set-state-in-effect': 'off',
      // The latest-value ref (ref.current = props during render, read by effects and timers) is how callbacks stay current.
      'react-hooks/refs': 'off',
    },
  },
  {
    files: ['client/sw.js'],
    // __PRECACHE__, __LAZY__ and __BASE__ are replaced at build time (sw-plugin.ts).
    languageOptions: { globals: { ...globals.serviceworker, __PRECACHE__: 'readonly', __LAZY__: 'readonly', __OWN_NAMES__: 'readonly', __BASE__: 'readonly' } },
  },
  { files: ['server/**', 'scripts/**', 'mcp/**', 'e2e/**', '*.{ts,js}'], languageOptions: { globals: globals.node } },
  // Vitest runs with globals: true (vite.config.ts).
  { files: ['**/*.test.{ts,tsx}', '**/test-setup.ts'], languageOptions: { globals: globals.vitest } },
  {
    // Test code may: a stand-in has only the part of a type its test needs (the patterns are scripts/is-test-code.ts's).
    files: ['**/*.{ts,tsx}'],
    ignores: [
      ...Object.keys(doubleCastExemptions),
      '**/*.test.{ts,tsx}',
      '**/{test,fake}-*.{ts,tsx}',
      '**/fixture-zip.ts',
      '**/testing/**',
      'e2e/**',
      'standalone/e2e/**',
    ],
    rules: { 'no-restricted-syntax': ['error', doubleCast] },
  },
  {
    files: ['e2e/**', 'standalone/e2e/**'],
    rules: {
      'no-restricted-properties': [
        'error',
        { property: 'waitForTimeout', message: "Wait on what the page shows or on the server's answer, never a fixed time (docs/reference/develop.md)." },
      ],
    },
  },
  // Last: turns off the rules Prettier's formatting would fight.
  prettier,
)
