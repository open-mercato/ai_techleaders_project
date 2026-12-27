import { describe, expect, it, vi } from 'vitest';

import { checkFiles, defaultEffects, formatReport, isIsoDate, main, readReviewBy } from './check-agents.mjs';

describe('readReviewBy', () => {
  it('reads plain and quoted values from frontmatter', () => {
    expect(readReviewBy('---\nname: x\nreview_by: 2026-12-01\n---\nbody')).toBe('2026-12-01');
    expect(readReviewBy("---\r\nreview_by: '2026-12-01'\r\n---")).toBe('2026-12-01');
    expect(readReviewBy('---\nreview_by: "2026-12-01"\n---\n')).toBe('2026-12-01');
  });

  it('returns null without frontmatter or without the key', () => {
    expect(readReviewBy('# Title\nreview_by: 2026-12-01')).toBeNull();
    expect(readReviewBy('---\nname: x\n---\nreview_by: 2026-12-01')).toBeNull();
  });
});

describe('isIsoDate', () => {
  it('accepts real dates and rejects malformed or impossible ones', () => {
    expect(isIsoDate('2026-02-28')).toBe(true);
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('2026-13-01')).toBe(false);
    expect(isIsoDate('next week')).toBe(false);
  });
});

describe('checkFiles + formatReport', () => {
  it('classifies stale, invalid, current and untracked files', () => {
    const result = checkFiles(
      [
        { file: 'a.md', content: '---\nreview_by: 2026-11-01\n---' },
        { file: 'b.md', content: '---\nreview_by: soon\n---' },
        { file: 'c.md', content: '---\nreview_by: 2026-11-29\n---' },
        { file: 'd.md', content: '# no frontmatter' },
      ],
      '2026-11-29',
    );
    expect(result).toEqual({
      tracked: 3,
      stale: [{ file: 'a.md', reviewBy: '2026-11-01' }],
      invalid: [{ file: 'b.md', reviewBy: 'soon' }],
    });
    expect(formatReport(result)).toBe(
      [
        'check:agents: 3 file(s) carry review_by frontmatter',
        'warning: a.md review_by 2026-11-01 has passed',
        'error: b.md review_by "soon" is not a YYYY-MM-DD date',
        'check:agents: 1 warning(s), 1 error(s)',
      ].join('\n'),
    );
  });
});

describe('main', () => {
  const effects = (content) => ({
    root: '/repo',
    today: () => '2026-11-29',
    listFiles: () => ['AGENTS.md'],
    readFile: (root, file) => (root === '/repo' && file === 'AGENTS.md' ? content : ''),
    log: vi.fn(),
  });

  it('exits 0 when reviews are only stale', () => {
    const fx = effects('---\nreview_by: 2026-01-01\n---');
    expect(main(fx)).toBe(0);
    expect(fx.log).toHaveBeenCalledWith(expect.stringContaining('warning: AGENTS.md'));
  });

  it('exits 1 when a review_by value is invalid', () => {
    expect(main(effects('---\nreview_by: tbd\n---'))).toBe(1);
  });

  it('runs against this repository with the default effects', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    expect(typeof defaultEffects.today()).toBe('string');
    expect(main()).toBe(0);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('check:agents:'));
    log.mockRestore();
  });
});
