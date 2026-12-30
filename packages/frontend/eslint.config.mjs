import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { FlatCompat } from '@eslint/eslintrc';
import js from '@eslint/js';
import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
  recommendedConfig: js.configs.recommended,
});

const eslintConfig = [
  ...compat.config({
    parser: '@typescript-eslint/parser',
    parserOptions: {
      ecmaVersion: 2020,
      sourceType: 'module',
      ecmaFeatures: {
        jsx: true,
      },
      project: 'tsconfig.json',
      tsconfigRootDir: __dirname,
    },
    plugins: [
      '@typescript-eslint',
      'react',
      'react-hooks',
      'prettier',
      'import',
      'unused-imports',
      'sonarjs',
      '@nx',
    ],
    extends: [
      'eslint:recommended',
      'plugin:@typescript-eslint/recommended',
      'plugin:@typescript-eslint/recommended-requiring-type-checking',
      'plugin:react/recommended',
      'plugin:react-hooks/recommended',
      'plugin:prettier/recommended',
      'plugin:import/recommended',
      'plugin:import/typescript',
      'plugin:sonarjs/recommended-legacy',
    ],
    env: {
      browser: true,
      es2020: true,
      node: true,
    },
    settings: {
      react: {
        version: 'detect',
      },
      'import/resolver': {
        typescript: {
          alwaysTryTypes: true,
          project: 'tsconfig.json',
        },
        node: {
          paths: ['src'],
          extensions: ['.js', '.jsx', '.ts', '.tsx'],
        },
      },
    },
    rules: {
      'react/react-in-jsx-scope': 'off',
      'react/prop-types': 'off',
      'react/display-name': 'warn',
      'react/jsx-uses-react': 'off',
      'react/jsx-key': 'error',
      'react/no-unescaped-entities': 'warn',
      'react/self-closing-comp': 'error',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'react/no-array-index-key': 'warn',
      // HTML cru só nos dois arquivos liberados no override abaixo (#812).
      'react/no-danger': 'error',
      'react/no-deprecated': 'error',
      'react/no-string-refs': 'error',
      '@typescript-eslint/explicit-function-return-type': [
        'warn',
        {
          allowExpressions: true,
          allowTypedFunctionExpressions: true,
          allowHigherOrderFunctions: true,
        },
      ],
      '@typescript-eslint/explicit-module-boundary-types': 'warn',
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': 'off',
      '@typescript-eslint/naming-convention': [
        'error',
        {
          selector: 'variable',
          format: ['camelCase', 'UPPER_CASE', 'PascalCase'],
          leadingUnderscore: 'allow',
        },
        {
          selector: 'parameter',
          format: ['camelCase', 'PascalCase'],
          leadingUnderscore: 'allow',
        },
        {
          selector: 'memberLike',
          modifiers: ['private'],
          format: ['camelCase'],
          leadingUnderscore: 'allow',
        },
        {
          selector: 'typeLike',
          format: ['PascalCase'],
        },
        {
          selector: 'enumMember',
          format: ['UPPER_CASE'],
        },
        // Object literal keys and import bindings routinely mirror external
        // formats (API/Prisma fields, status enums, CSS custom properties,
        // re-exported module names) that camelCase can't be imposed on.
        {
          selector: ['objectLiteralProperty', 'typeProperty', 'import'],
          format: null,
        },
      ],
      '@typescript-eslint/no-unnecessary-type-assertion': 'error',
      '@typescript-eslint/prefer-nullish-coalescing': 'error',
      '@typescript-eslint/prefer-optional-chain': 'error',
      '@typescript-eslint/no-shadow': [
        'error',
        {
          hoist: 'all',
        },
      ],
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/unbound-method': 'error',
      '@typescript-eslint/return-await': 'error',
      '@typescript-eslint/restrict-template-expressions': [
        'error',
        {
          allowNumber: true,
          allowBoolean: true,
          allowAny: false,
          allowNullish: false,
        },
      ],
      'unused-imports/no-unused-imports': 'error',
      'unused-imports/no-unused-vars': [
        'warn',
        {
          vars: 'all',
          varsIgnorePattern: '^_',
          args: 'after-used',
          argsIgnorePattern: '^_',
        },
      ],
      'import/order': [
        'error',
        {
          groups: ['builtin', 'external', 'internal', 'parent', 'sibling', 'index'],
          pathGroups: [
            {
              pattern: 'react',
              group: 'external',
              position: 'before',
            },
            {
              pattern: '@/**',
              group: 'internal',
              position: 'after',
            },
          ],
          pathGroupsExcludedImportTypes: ['builtin'],
          'newlines-between': 'always',
          alphabetize: {
            order: 'asc',
            caseInsensitive: true,
          },
        },
      ],
      'import/no-unresolved': 'error',
      'import/no-cycle': 'error',
      'import/newline-after-import': 'error',
      'import/no-default-export': 'off',
      'no-console': [
        'warn',
        {
          allow: ['warn', 'error'],
        },
      ],
      'no-debugger': 'error',
      'no-duplicate-imports': 'error',
      'no-empty-function': 'warn',
      'no-var': 'error',
      'prefer-const': 'error',
      'prefer-arrow-callback': 'error',
      curly: ['error', 'all'],
      'brace-style': ['error', '1tbs'],
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-new': 'error',
      'no-throw-literal': 'error',
      'no-unneeded-ternary': 'error',
      'object-shorthand': ['error', 'always'],
      'operator-assignment': ['error', 'always'],
      'prefer-template': 'error',
      'prefer-exponentiation-operator': 'error',
      'no-nested-ternary': 'error',
      'array-callback-return': 'error',
      'sonarjs/cognitive-complexity': ['warn', 20],
      'sonarjs/no-duplicate-string': ['warn', { threshold: 3 }],
      'sonarjs/no-identical-functions': 'warn',
      '@next/next/no-html-link-for-pages': 'off',
      'prettier/prettier': [
        'error',
        {
          semi: true,
          singleQuote: false,
          trailingComma: 'es5',
          bracketSpacing: true,
          arrowParens: 'always',
          endOfLine: 'lf',
          printWidth: 100,
          tabWidth: 2,
          jsxBracketSameLine: false,
          jsxSingleQuote: false,
        },
      ],
    },
    overrides: [
      {
        files: ['*.test.tsx', '*.test.ts', '*.spec.tsx', '*.spec.ts'],
        rules: {
          '@typescript-eslint/no-explicit-any': 'off',
          // `expect(api.get).toHaveBeenCalled()` é falso positivo com mock do Jest.
          '@typescript-eslint/unbound-method': 'off',
          'no-console': 'off',
          // Crashes (TypeError) on some TS import patterns in this
          // eslint-plugin-sonarjs version; disable rather than let it take
          // down the whole lint run.
          'sonarjs/assertions-in-tests': 'off',
        },
      },
      {
        // Únicos usos de dangerouslySetInnerHTML: JSON-LD escapado por
        // `jsonLdScript` e o CSS de cores internas do gráfico (#812).
        files: ['src/components/seo/json-ld-script.tsx', 'src/components/ui/chart.tsx'],
        rules: {
          'react/no-danger': 'off',
        },
      },
      {
        files: ['next.config.js', 'next.config.ts'],
        rules: {
          'import/no-default-export': 'off',
        },
      },
      {
        files: ['src/app/**/*.tsx', 'pages/**/*.tsx'],
        rules: {
          'import/no-default-export': 'off',
        },
      },
      {
        files: ['*.ts', '*.tsx', '*.js', '*.jsx'],
        rules: {
          '@nx/enforce-module-boundaries': [
            'error',
            {
              enforceBuildableLibDependency: true,
              allow: [],
              depConstraints: [
                {
                  sourceTag: 'scope:frontend',
                  onlyDependOnLibsWithTags: ['scope:frontend'],
                },
                {
                  sourceTag: 'scope:backend',
                  onlyDependOnLibsWithTags: ['scope:backend'],
                },
              ],
            },
          ],
        },
      },
    ],
  }),
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    // These four rules are new in this eslint-plugin-react-hooks major
    // (React Compiler readiness checks) and fire broadly across the existing
    // codebase, including on well-established, correct patterns like
    // fetch-on-mount effects that update state after an awaited call. They're
    // useful signal but rewriting every flagged component is a dedicated,
    // behavior-sensitive follow-up, not something to force through as part
    // of a lint-tooling migration — kept as warnings so they stay visible.
    rules: {
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/purity': 'warn',
      'react-hooks/immutability': 'warn',
      'react-hooks/incompatible-library': 'warn',
    },
  },
  {
    ignores: [
      '.next/**',
      // Saída de build do OpenNext/Wrangler (gitignored): sem isso o `eslint .` lê o bundle (~600 erros de parsing).
      '.open-next/**',
      '.wrangler/**',
      'out/**',
      'build/**',
      'next-env.d.ts',
      'node_modules/**',
      // Root-level tooling configs aren't part of tsconfig.json's program,
      // so type-aware rules can't run on them.
      'eslint.config.mjs',
      'jest.config.js',
      // JS fora do programa do tsconfig (entrada do Worker e script de auditoria).
      'worker.js',
      'scripts/a11y-audit.js',
      'postcss.config.mjs',
    ],
  },
];

export default eslintConfig;
