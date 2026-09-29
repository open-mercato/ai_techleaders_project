import { describe, expect, it, vi } from 'vitest';
import { BUDGETS, findProblems, referencedPaths, runCheck } from './check.mjs';

const lines = (count) => 'x\n'.repeat(count);

describe('referencedPaths', () => {
  it('collects repo paths anywhere and bare files only from the last table cell', () => {
    const markdown = [
      'See `packages/core/src/http/errors.ts` and `vitest.config.mts` in prose.',
      '| Task | Read |',
      '| Review | `CODE_REVIEW.md`, `.ai/specs/` |',
      '| Run | `npm run lint` |',
      '|',
    ].join('\n');

    expect(referencedPaths(markdown).sort()).toEqual(['.ai/specs/', 'CODE_REVIEW.md', 'packages/core/src/http/errors.ts']);
  });

  it('skips placeholders and globs', () => {
    const markdown = '`packages/db/src/entities/<concept>/x.ts` `.ai/specs/YYYY-MM-DD-slug.md` `packages/*` `.ai/lessons/slug.md`';

    expect(referencedPaths(markdown)).toEqual([]);
  });
});

describe('findProblems', () => {
  const ok = { claude: '@AGENTS.md\n' };

  it('accepts files within budget whose paths exist', () => {
    const docs = [
      { path: 'AGENTS.md', text: lines(BUDGETS.root), ...ok },
      { path: 'packages/ui/AGENTS.md', text: `${lines(BUDGETS.unit - 1)}\`packages/ui/src/\``, ...ok },
    ];

    expect(findProblems(docs, () => true)).toEqual([]);
  });

  it('reports over-budget files, missing paths and a wrong or missing CLAUDE.md', () => {
    const docs = [
      { path: 'AGENTS.md', text: lines(BUDGETS.root + 1), ...ok },
      { path: 'packages/db/AGENTS.md', text: '`packages/db/gone.ts`', claude: null },
      { path: 'packages/ui/AGENTS.md', text: lines(BUDGETS.unit + 1), claude: '# CLAUDE.md' },
    ];

    expect(findProblems(docs, () => false)).toEqual([
      `AGENTS.md: ${BUDGETS.root + 1} lines exceeds the budget of ${BUDGETS.root}`,
      'packages/db/AGENTS.md: sibling CLAUDE.md must contain only @AGENTS.md',
      'packages/db/AGENTS.md: routed path does not exist: packages/db/gone.ts',
      `packages/ui/AGENTS.md: ${BUDGETS.unit + 1} lines exceeds the budget of ${BUDGETS.unit}`,
      'packages/ui/AGENTS.md: sibling CLAUDE.md must contain only @AGENTS.md',
    ]);
  });
});

describe('runCheck', () => {
  const files = { 'AGENTS.md': '`docs/DEVELOPMENT.md`', 'CLAUDE.md': '@AGENTS.md' };

  it('returns 0 and says so when the router is healthy', () => {
    const log = vi.fn();
    const code = runCheck({
      listAgentFiles: () => ['AGENTS.md'],
      read: (path) => files[path] ?? null,
      exists: () => true,
      log,
    });

    expect(code).toBe(0);
    expect(log).toHaveBeenCalledWith('1 AGENTS.md file(s) OK');
  });

  it('logs every problem and returns 1, treating an unreadable file as empty', () => {
    const log = vi.fn();
    const code = runCheck({
      listAgentFiles: () => ['AGENTS.md', 'packages/app/AGENTS.md'],
      read: (path) => files[path] ?? null,
      exists: () => false,
      log,
    });

    expect(code).toBe(1);
    expect(log.mock.calls.map(([line]) => line)).toEqual([
      'AGENTS.md: routed path does not exist: docs/DEVELOPMENT.md',
      'packages/app/AGENTS.md: sibling CLAUDE.md must contain only @AGENTS.md',
      '2 problem(s)',
    ]);
  });
});
