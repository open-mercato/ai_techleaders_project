# tests/integration — `npm run test:integration`

The suite creates an ephemeral PostgreSQL with Testcontainers, builds and starts the app, and
runs the agent-browser scenarios (`*.integration.test.ts`). Install the browser runtime once
with `npm run test:browser:install` (`test:browser:install:ci` on Linux CI).

- Tests own their data and infrastructure. That means Testcontainers with random ports,
  applied migrations, and seeded prerequisites. Clean up browser sessions, app processes and
  containers on success and on failure. Never depend on the developer database, fixed
  ports, or shared/demo state.
- Use the pinned local `agent-browser` executable (`tests/integration/agent-browser.ts`).
  Observe the live accessibility tree first, assert semantic roles and text rather than
  guessed CSS, capture screenshots at key assertions, and close each isolated session in
  `finally`.
- Harness helpers with their own logic (e.g. `tests/integration/mail.ts`) are plain
  `*.test.ts` files under the unit coverage gate.
- **`process.env` exception.** `tests/integration/environment.ts` inherits the parent
  environment to pass ephemeral test configuration to the migration, build and app child
  processes.
