import { execFileSync } from 'node:child_process';
import { relative } from 'node:path';

const files = process.argv.slice(2);
if (files.length === 0) {
  process.exit(0);
}

function runEslintJson(args, input) {
  try {
    const stdout = execFileSync('npx', ['eslint', '--format', 'json', '--no-warn-ignored', ...args], {
      encoding: 'utf8',
      input,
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

function getHeadWarningCount(filePath) {
  const relativePath = relative(process.cwd(), filePath).replaceAll('\\', '/');
  let headSource;
  try {
    headSource = execFileSync('git', ['show', `HEAD:${relativePath}`], {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  } catch {
    return 0;
  }
  const results = runEslintJson(['--stdin', '--stdin-filename', filePath], headSource);
  return results[0]?.warningCount ?? 0;
}

function printMessages(messages, severity) {
  for (const message of messages.filter((item) => item.severity === severity)) {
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
    const baselineWarnings = getHeadWarningCount(result.filePath);
    if (result.warningCount > baselineWarnings) {
      failed = true;
      console.error(
        `ESLint warning ratchet failed for ${relativePath}: ` +
          `${result.warningCount} warnings (was ${baselineWarnings} at HEAD)`,
      );
      printMessages(result.messages, 1);
    }
  }
}

process.exit(failed ? 1 : 0);
