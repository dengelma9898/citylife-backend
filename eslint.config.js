const eslint = require('@eslint/js');
const tseslint = require('@typescript-eslint/eslint-plugin');
const tsparser = require('@typescript-eslint/parser');
const prettier = require('eslint-plugin-prettier');
const prettierConfig = require('eslint-config-prettier');

const noBlankLinesInFunctionsRule = {
  meta: {
    type: 'layout',
    docs: {
      description: 'Disallow blank lines inside function and method bodies',
    },
    schema: [],
    messages: {
      noBlankLine: 'Do not leave blank lines inside function bodies.',
    },
  },
  create(context) {
    const sourceCode = context.sourceCode;
    const reportedLines = new Set();
    const templateRanges = [];
    return {
      TemplateLiteral(node) {
        if (node.loc) {
          templateRanges.push([node.loc.start.line, node.loc.end.line]);
        }
      },
      'Program:exit'() {
        const visit = node => {
          if (!node || typeof node !== 'object') {
            return;
          }
          if (
            (node.type === 'FunctionDeclaration' ||
              node.type === 'FunctionExpression' ||
              node.type === 'ArrowFunctionExpression') &&
            node.body &&
            node.body.type === 'BlockStatement' &&
            node.body.loc
          ) {
            for (let line = node.body.loc.start.line + 1; line < node.body.loc.end.line; line++) {
              if (reportedLines.has(line)) {
                continue;
              }
              const insideTemplate = templateRanges.some(([start, end]) => line > start && line < end);
              const rawLine = sourceCode.lines[line - 1];
              if (rawLine !== undefined && !insideTemplate && rawLine.trim() === '') {
                reportedLines.add(line);
                context.report({
                  loc: { start: { line, column: 0 }, end: { line, column: 0 } },
                  messageId: 'noBlankLine',
                });
              }
            }
          }
          for (const key of Object.keys(node)) {
            if (key === 'parent') {
              continue;
            }
            const value = node[key];
            if (Array.isArray(value)) {
              for (const child of value) {
                visit(child);
              }
            } else if (value && typeof value.type === 'string') {
              visit(value);
            }
          }
        };
        visit(sourceCode.ast);
      },
    };
  },
};

module.exports = [
  eslint.configs.recommended,
  {
    files: ['**/*.ts'],
    ignores: ['**/*.spec.ts', '**/*.test.ts', 'test/**/*.ts'],
    languageOptions: {
      parser: tsparser,
      parserOptions: process.env.ESLINT_STDIN_NO_PROJECT
        ? {}
        : {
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
      local: {
        rules: {
          'no-blank-lines-in-functions': noBlankLinesInFunctionsRule,
        },
      },
    },
    rules: {
      ...tseslint.configs.recommended.rules,
      ...prettierConfig.rules,
      'prettier/prettier': 'warn',
      'local/no-blank-lines-in-functions': 'warn',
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
        {
          selector:
            "Decorator > CallExpression[callee.name='OnEvent'][arguments.0.type='ArrayExpression']",
          message:
            'Stack separate @OnEvent(DomainEvent.X, { suppressErrors: false }) decorators instead of passing an array (eventemitter2 treats arrays as a dotted namespace).',
        },
        {
          selector:
            "Decorator > CallExpression[callee.name='OnEvent']:not(:has(ObjectExpression > Property[key.name='suppressErrors'][value.value=false]))",
          message:
            'Pass { suppressErrors: false } to @OnEvent(...) so DomainEventBus owns error isolation and structured logging.',
        },
      ],
    },
  },
  {
    files: ['src/**/*.ts'],
    ignores: ['src/core/events/**/*.ts', '**/*.spec.ts', '**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@nestjs/event-emitter',
              importNames: ['EventEmitter2'],
              message:
                'Publish domain events through DomainEventBus (src/core/events/) instead of injecting EventEmitter2 directly.',
            },
          ],
        },
      ],
    },
  },
];
