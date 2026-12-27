// `npm run check:agents` — warn about agent instruction and knowledge files whose
// `review_by: YYYY-MM-DD` frontmatter date has passed. A stale review is a warning
// (exit 0); a `review_by` value that is not a real calendar date is an error (exit 1),
// because a typo there silently disables the reminder. Plain Node ESM, `node:*` only.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;
const REVIEW_BY_LINE = /^review_by:\s*(.*?)\s*$/m;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Returns the raw `review_by` value from a markdown file's frontmatter, or null. */
export function readReviewBy(content) {
  const frontmatter = FRONTMATTER.exec(content);
  if (!frontmatter) return null;
  const line = REVIEW_BY_LINE.exec(frontmatter[1]);
  if (!line) return null;
  return line[1].replace(/^(['"])(.*)\1$/, '$2');
}

/** True when `value` is a real `YYYY-MM-DD` calendar date. */
export function isIsoDate(value) {
  const match = ISO_DATE.exec(value);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** Classifies each `{ file, content }` against `today` (`YYYY-MM-DD`). */
export function checkFiles(files, today) {
  const stale = [];
  const invalid = [];
  let tracked = 0;
  for (const { file, content } of files) {
    const reviewBy = readReviewBy(content);
    if (reviewBy === null) continue;
    tracked += 1;
    if (!isIsoDate(reviewBy)) invalid.push({ file, reviewBy });
    else if (reviewBy < today) stale.push({ file, reviewBy });
  }
  return { tracked, stale, invalid };
}

export function formatReport({ tracked, stale, invalid }) {
  const lines = [`check:agents: ${tracked} file(s) carry review_by frontmatter`];
  for (const { file, reviewBy } of stale) lines.push(`warning: ${file} review_by ${reviewBy} has passed`);
  for (const { file, reviewBy } of invalid) lines.push(`error: ${file} review_by "${reviewBy}" is not a YYYY-MM-DD date`);
  lines.push(`check:agents: ${stale.length} warning(s), ${invalid.length} error(s)`);
  return lines.join('\n');
}

function listMarkdownFiles(root) {
  const output = execFileSync('git', ['ls-files', '-z', '--', '*.md'], { cwd: root, encoding: 'utf8' });
  return output.split('\0').filter(Boolean);
}

export const defaultEffects = {
  root: process.cwd(),
  today: () => new Date().toISOString().slice(0, 10),
  listFiles: listMarkdownFiles,
  readFile: (root, file) => readFileSync(path.join(root, file), 'utf8'),
  log: (message) => console.log(message),
};

/** Runs the check and returns the process exit code. */
export function main(effects = defaultEffects) {
  const files = effects.listFiles(effects.root).map((file) => ({ file, content: effects.readFile(effects.root, file) }));
  const result = checkFiles(files, effects.today());
  effects.log(formatReport(result));
  return result.invalid.length > 0 ? 1 : 0;
}
