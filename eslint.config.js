const eslint = require('@eslint/js');
const tseslint = require('@typescript-eslint/eslint-plugin');
const tsparser = require('@typescript-eslint/parser');
const prettier = require('eslint-plugin-prettier');
const prettierConfig = require('eslint-config-prettier');

module.exports = [
  eslint.configs.recommended,
  {
    files: ['**/*.ts'],
    ignores: ['**/*.spec.ts', '**/*.test.ts', 'test/**/*.ts'],
    languageOptions: {
      parser: tsparser,
      parserOptions: {
        project: './tsconfig.json',
      },
      globals: {
        // Jest Globals
        jest: 'readonly',
        describe: 'readonly',
        it: 'readonly',
        expect: 'readonly',
        beforeEach: 'readonly',
        afterEach: 'readonly',
        beforeAll: 'readonly',
        afterAll: 'readonly',
        // Node.js Globals
        Buffer: 'readonly',
        process: 'readonly',
        __dirname: 'readonly',
        __filename: 'readonly',
        module: 'readonly',
        require: 'readonly',
        console: 'readonly',
        global: 'readonly',
        // Express Types
        Express: 'readonly',
        Request: 'readonly',
        Response: 'readonly',
        NextFunction: 'readonly',
        // Node 18+ (u. a. LocationService, HTTP-Clients)
        fetch: 'readonly',
      },
    },
    plugins: {
      '@typescript-eslint': tseslint,
      prettier: prettier,
    },
    rules: {
      ...tseslint.configs.recommended.rules,
      ...prettierConfig.rules,
      'prettier/prettier': 'warn',
      '@typescript-eslint/explicit-function-return-type': 'warn',
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
          ignoreRestSiblings: true,
          vars: 'all',
          args: 'after-used',
          caughtErrors: 'none',
        },
      ],
      '@typescript-eslint/no-require-imports': 'warn',
      // Handled by tsc --noEmit (supports TS global namespaces without false positives)
      'no-undef': 'off',
      'max-lines-per-function': ['warn', { max: 20, skipBlankLines: true, skipComments: true }],
      'no-restricted-syntax': [
        'warn',
        {
          selector:
            "CallExpression[callee.property.name=/^(set|update)$/][callee.object.name=/^(transaction|tx)$/][arguments.1.type='ObjectExpression']",
          message:
            'Wrap Firestore transaction write payloads with toFirestoreData(...) or removeUndefined(...).',
        },
        {
          selector:
            "CallExpression[callee.property.name=/^(set|update)$/][callee.object.type='CallExpression'][callee.object.callee.property.name='doc'][arguments.0.type='ObjectExpression']",
          message:
            'Wrap Firestore document write payloads with toFirestoreData(...) or removeUndefined(...).',
        },
        {
          selector:
            "CallExpression[callee.property.name='add'][callee.object.type='CallExpression'][callee.object.callee.property.name='collection'][arguments.0.type='ObjectExpression']",
          message:
            'Wrap Firestore collection.add payloads with toFirestoreData(...) or removeUndefined(...).',
        },
        {
          selector:
            "CallExpression[callee.property.name=/^(set|update)$/][callee.object.name=/(Ref|Reference)$/][arguments.0.type='ObjectExpression']",
          message:
            'Wrap Firestore document write payloads with toFirestoreData(...) or removeUndefined(...).',
        },
      ],
    },
  },
];
