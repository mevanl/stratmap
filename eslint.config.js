import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';
import sonarjs from 'eslint-plugin-sonarjs';
import unicorn from 'eslint-plugin-unicorn';
import reactHooks from 'eslint-plugin-react-hooks';

export default defineConfig(
  { ignores: ['dist/**', 'node_modules/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  sonarjs.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: {
      'react-hooks': reactHooks,
      unicorn,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,

      // SonarQube core complexity & maintainability rules
      'sonarjs/cognitive-complexity': ['error', 15],
      'sonarjs/no-duplicate-string': ['warn', { threshold: 4 }],
      'sonarjs/todo-tag': 'warn',

      // SonarQube TypeScript rules (S2933, S4325, S6544, S6582, S6606, S1874, etc.)
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/prefer-readonly': 'error',
      '@typescript-eslint/prefer-nullish-coalescing': 'error',
      '@typescript-eslint/prefer-optional-chain': 'error',
      '@typescript-eslint/no-unnecessary-type-assertion': 'error',
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: { attributes: false } }],
      '@typescript-eslint/prefer-for-of': 'error',
      '@typescript-eslint/prefer-includes': 'error',
      '@typescript-eslint/prefer-string-starts-ends-with': 'error',
      '@typescript-eslint/no-deprecated': 'error',

      // SonarQube S77xx rules (backed by eslint-plugin-unicorn inside SonarJS)
      'unicorn/prefer-number-properties': 'error', // S7773: Number.parseInt / Number.parseFloat / Number.isNaN
      'unicorn/prefer-string-replace-all': 'error', // S7781: replaceAll over /g regex
      'unicorn/prefer-global-this': 'error', // S7764: globalThis over window
      'unicorn/no-for-each': 'error', // S7728: for...of over forEach
      'unicorn/no-array-reverse': 'error', // S4043: toReversed() over mutating reverse()
      'unicorn/no-array-sort': 'error', // S4043: toSorted() over mutating sort()
      'unicorn/no-negated-condition': 'error', // S7735: avoid negated if/else
      'unicorn/prefer-at': 'error', // S7755: .at(-1)
      'unicorn/prefer-spread': 'error', // S7741: spread over Array.from where appropriate
      'unicorn/prefer-modern-math-apis': 'error', // S7748: ** over Math.pow, Math.hypot, etc.
      'unicorn/prefer-math-trunc': 'error',
      'unicorn/prefer-code-point': 'error',
      'unicorn/prefer-dom-node-remove': 'error',
      'unicorn/prefer-regexp-test': 'error',
      'unicorn/prefer-string-slice': 'error',
      'unicorn/prefer-structured-clone': 'error',
      'unicorn/no-useless-undefined': 'error',
      'unicorn/no-lonely-if': 'error',
      'unicorn/prefer-logical-operator-over-ternary': 'error',
      'unicorn/prefer-optional-catch-binding': 'error',
      'unicorn/numeric-separators-style': 'off',
      'prefer-exponentiation-operator': 'error', // S7748: a ** b over Math.pow(a, b)
      'no-var': 'error', // S3504
      'prefer-const': 'error',
    },
  },
  {
    files: ['eslint.config.js', 'vite.config.ts'],
    ...tseslint.configs.disableTypeChecked,
  }
);
