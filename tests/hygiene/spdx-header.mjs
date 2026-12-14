#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Partwise contributors
// Check source headers without printing their contents or following links.
// Run: node tests/hygiene/spdx-header.mjs [root] or --self-test.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { walk } from './no-old-name.mjs';

const SELF = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(SELF), '..', '..');
const EXTENSIONS = new Set(['.mjs', '.js', '.cjs', '.ts', '.tsx', '.css', '.html', '.ps1']);
const LICENSE = 'SPDX-License-Identifier: AGPL-3.0-only';
const HEADERS = new Set([`// ${LICENSE}`, `# ${LICENSE}`, `/* ${LICENSE} */`, `<!-- ${LICENSE} -->`]);

export function hasHeader(text) {
  const lines = String(text).replace(/^\uFEFF/, '').split(/\r?\n/, 3);
  const offset = lines[0].startsWith('#!') || /^<!doctype\b/i.test(lines[0]) ? 1 : 0;
  return HEADERS.has((lines[offset] || '').trim());
}

export function scan(root = REPO_ROOT) {
  const files = walk(root).filter((rel) => EXTENSIONS.has(path.extname(rel)));
  const hits = [];
  for (const rel of files) {
    try {
      if (!hasHeader(fs.readFileSync(path.join(root, rel), 'utf8'))) hits.push(rel);
    } catch {
      hits.push(rel);
    }
  }
  return { files: files.length, hits };
}

export function selfTest({ log = console.log } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'partwise-spdx-'));
  let pass = 0, fail = 0;
  const check = (name, ok) => { ok ? pass++ : fail++; log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); };
  try {
    const plants = [
      ['good.js', `// ${LICENSE}\n// Copyright (C) 2026 Project A\n`, true],
      ['missing.ts', 'const madeUp = 1;\n', false],
      ['late.cjs', `// Project A\n// ${LICENSE}\n`, false],
      ['script.mjs', `#!/usr/bin/env node\n// ${LICENSE}\n`, true],
      ['page.html', `<!doctype html>\n<!-- ${LICENSE} -->\n`, true],
      ['style.css', `/* ${LICENSE} */\n`, true],
      ['reader.ps1', `# ${LICENSE}\n`, true],
      ['component.tsx', `// ${LICENSE}\r\n`, true],
      ['wrong.js', '// SPDX-License-Identifier: MIT\n', false],
      ['suffix.js', `// ${LICENSE}-extra\n`, false],
      ['empty.js', '', false],
      ['script-late.mjs', `#!/usr/bin/env node\n// Project A\n// ${LICENSE}\n`, false],
      ['page-late.html', `<!DOCTYPE html>\n<!-- Project A -->\n<!-- ${LICENSE} -->\n`, false],
      ['plain.txt', 'Project A\n', true],
    ];
    for (const [name, text] of plants) fs.writeFileSync(path.join(base, name), text);
    fs.writeFileSync(path.join(base, '.gitignore'), 'ignored/\n');
    for (const dir of ['.git', 'node_modules', 'build', 'ignored']) {
      fs.mkdirSync(path.join(base, dir));
      fs.writeFileSync(path.join(base, dir, 'skipped.js'), 'Project A\n');
    }
    fs.symlinkSync('missing.ts', path.join(base, 'linked.js'));
    const result = scan(base);
    for (const [name, , good] of plants) check(`${name}: ${good ? 'accepted or outside source types' : 'rejected'}`, result.hits.includes(name) === !good);
    check('all eight source extensions checked', result.files === plants.length - 1);
    check('only the expected file paths are reported', JSON.stringify(result.hits) === JSON.stringify(plants.filter(([, , good]) => !good).map(([name]) => name).sort()));
    check('a first-line header needs no preamble', hasHeader(`// ${LICENSE}\n`));
    check('doctype matching is case-insensitive', hasHeader(`<!DOCTYPE html>\n<!-- ${LICENSE} -->\n`));
    check('a byte-order mark does not hide a header', hasHeader(`\uFEFF// ${LICENSE}\n`));
  } catch {
    check('self-test completed', false);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
  check('temporary files removed', !fs.existsSync(base));
  log(`self-test: ${pass} passed, ${fail} failed`);
  return fail === 0;
}

function main(args) {
  if (args.includes('--self-test')) return selfTest() ? 0 : 1;
  const result = scan(args[0] ? path.resolve(args[0]) : REPO_ROOT);
  for (const rel of result.hits) console.log(rel);
  console.log(`spdx-header: ${result.hits.length ? 'FAIL' : 'PASS'} - ${result.hits.length} missing header(s) in ${result.files} source file(s)`);
  return Math.min(result.hits.length, 255);
}

if (process.argv[1] && path.resolve(process.argv[1]) === SELF) process.exitCode = main(process.argv.slice(2));
