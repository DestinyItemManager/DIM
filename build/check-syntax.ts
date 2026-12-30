/**
 * Check that every JavaScript file in the built app parses.
 *
 *   node build/check-syntax.ts [dir]
 *
 * `node --check` only checks the first file it's given, so each file gets its
 * own run.
 */
import { execFileSync } from 'node:child_process';
import { globSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2] ?? 'dist';
const files = globSync('**/*.js', { cwd: dir });

let failed = 0;
for (const file of files) {
  try {
    execFileSync(process.execPath, ['--check', join(dir, file)], { stdio: 'inherit' });
  } catch {
    failed++;
  }
}

if (failed) {
  console.error(`${failed} of ${files.length} files in ${dir} have syntax errors`);
  process.exit(1);
}
console.log(`Checked ${files.length} files in ${dir}`);
