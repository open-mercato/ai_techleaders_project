// Checks the agent task router: every `AGENTS.md` stays within its line budget, every
// repo path it names exists, and each one has a sibling `CLAUDE.md` that only imports it.
// Pure decisions here; all I/O comes in through `effects` so the rules are unit-testable.

export const BUDGETS = { root: 150, unit: 120 };

const REPO_PREFIXES = ['packages/', 'scripts/', 'tests/', 'prototypes/', 'docs/', '.ai/', '.github/', '.claude/'];
const PLACEHOLDER = /[<>*{}()\s]|YYYY|slug/;
const BACKTICKED = /`([^`]+)`/g;

function backticked(text) {
  return [...text.matchAll(BACKTICKED)].map((match) => match[1]);
}

/**
 * Paths an instruction file promises exist: any backticked token that starts at a known repo
 * directory, plus every backticked file in the last cell of a table row (the routing table's
 * `Read` column, where bare root files such as `SDLC.md` appear). Placeholders are skipped.
 */
export function referencedPaths(markdown) {
  const paths = new Set();
  for (const line of markdown.split('\n')) {
    for (const token of backticked(line)) {
      if (REPO_PREFIXES.some((prefix) => token.startsWith(prefix))) paths.add(token);
    }
    if (line.startsWith('|')) {
      const cells = line.split('|').slice(1, -1);
      for (const token of backticked(cells.at(-1) ?? '')) {
        if (/\.[a-z]+$/.test(token)) paths.add(token);
      }
    }
  }
  return [...paths].filter((path) => !PLACEHOLDER.test(path));
}

/**
 * @param {{ path: string, text: string, claude: string | null }[]} docs `path` is repo-relative;
 *   `claude` is the sibling CLAUDE.md content, or null when there is none.
 * @param {(path: string) => boolean} exists
 * @returns {string[]} one message per problem; empty when the router is healthy.
 */
export function findProblems(docs, exists) {
  const problems = [];
  for (const { path, text, claude } of docs) {
    const budget = path === 'AGENTS.md' ? BUDGETS.root : BUDGETS.unit;
    const lines = text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
    if (lines > budget) problems.push(`${path}: ${lines} lines exceeds the budget of ${budget}`);
    if (claude?.trim() !== '@AGENTS.md') {
      problems.push(`${path}: sibling CLAUDE.md must contain only @AGENTS.md`);
    }
    for (const ref of referencedPaths(text)) {
      if (!exists(ref)) problems.push(`${path}: routed path does not exist: ${ref}`);
    }
  }
  return problems;
}

/**
 * @param {{ listAgentFiles: () => string[], read: (path: string) => string | null,
 *   exists: (path: string) => boolean, log: (line: string) => void }} effects
 * @returns {number} the process exit code.
 */
export function runCheck(effects) {
  const docs = effects.listAgentFiles().map((path) => ({
    path,
    text: effects.read(path) ?? '',
    claude: effects.read(path.replace(/AGENTS\.md$/, 'CLAUDE.md')),
  }));
  const problems = findProblems(docs, effects.exists);
  for (const problem of problems) effects.log(problem);
  effects.log(problems.length ? `${problems.length} problem(s)` : `${docs.length} AGENTS.md file(s) OK`);
  return problems.length ? 1 : 0;
}
