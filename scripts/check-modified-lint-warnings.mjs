import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { relative } from 'node:path';

const rawArgs = process.argv.slice(2);
let changedMode = false;
let explicitBase = null;
const cliFiles = [];

for (let index = 0; index < rawArgs.length; index++) {
  const arg = rawArgs[index];
  if (arg === '--changed') {
    changedMode = true;
  } else if (arg === '--base') {
    explicitBase = rawArgs[index + 1] ?? null;
    index++;
  } else {
    cliFiles.push(arg);
  }
}

function gitOutput(args) {
  try {
    return execFileSync('git', args, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    }).trim();
  } catch {
    return null;
  }
}

function resolveBaseRef() {
  if (explicitBase) {
    return gitOutput(['merge-base', explicitBase, 'HEAD']) ?? explicitBase;
  }
  if (!changedMode) {
    return 'HEAD';
  }
  const headSha = gitOutput(['rev-parse', 'HEAD']);
  const originMainSha = gitOutput(['rev-parse', '--verify', 'origin/main']);
  if (originMainSha && headSha && originMainSha !== headSha) {
    return gitOutput(['merge-base', 'origin/main', 'HEAD']) ?? 'origin/main';
  }
  return 'HEAD';
}

function isLintableTsFile(filePath) {
  if (!filePath.endsWith('.ts')) {
    return false;
  }
  if (filePath.endsWith('.spec.ts') || filePath.endsWith('.test.ts') || filePath.startsWith('test/')) {
    return false;
  }
  return existsSync(filePath);
}

function collectChangedFiles(baseRef) {
  const diffFiles = (gitOutput(['diff', '--name-only', '--diff-filter=ACMR', baseRef, '--', '*.ts']) ?? '')
    .split('\n')
    .filter(Boolean);
  const untrackedFiles = (gitOutput(['ls-files', '--others', '--exclude-standard', '--', '*.ts']) ?? '')
    .split('\n')
    .filter(Boolean);
  return [...new Set([...diffFiles, ...untrackedFiles])].filter(isLintableTsFile);
}

const baseRef = resolveBaseRef();
const files = changedMode ? collectChangedFiles(baseRef) : cliFiles.filter(isLintableTsFile);
if (files.length === 0) {
  process.exit(0);
}

function runEslintJson(args, input, envOverrides = {}) {
  try {
    const stdout = execFileSync('npx', ['eslint', '--format', 'json', '--no-warn-ignored', ...args], {
      encoding: 'utf8',
      input,
      env: { ...process.env, ...envOverrides },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    return JSON.parse(stdout || '[]');
  } catch (error) {
    if (error.stdout) {
      return JSON.parse(error.stdout);
    }
    throw error;
  }
}

function getBaseWarningCount(filePath) {
  const relativePath = relative(process.cwd(), filePath).replaceAll('\\', '/');
  let baseSource;
  try {
    baseSource = execFileSync('git', ['show', `${baseRef}:${relativePath}`], {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  } catch {
    return 0;
  }
  const results = runEslintJson(['--stdin', '--stdin-filename', filePath], baseSource, {
    ESLINT_STDIN_NO_PROJECT: '1',
  });
  return results[0]?.warningCount ?? 0;
}

function printMessages(messages, severity) {
  for (const message of messages.filter(item => item.severity === severity)) {
    console.error(`  ${message.line}:${message.column} ${message.message} (${message.ruleId})`);
  }
}

const currentResults = runEslintJson(files);
let failed = false;

for (const result of currentResults) {
  const relativePath = relative(process.cwd(), result.filePath);
  if (result.errorCount > 0) {
    failed = true;
    console.error(`ESLint errors in ${relativePath}:`);
    printMessages(result.messages, 2);
  }
  if (result.warningCount > 0) {
    const baselineWarnings = getBaseWarningCount(result.filePath);
    if (result.warningCount > baselineWarnings) {
      failed = true;
      console.error(
        `ESLint warning ratchet failed for ${relativePath}: ` +
          `${result.warningCount} warnings (was ${baselineWarnings} at ${baseRef})`,
      );
      printMessages(result.messages, 1);
    }
  }
}

process.exit(failed ? 1 : 0);
