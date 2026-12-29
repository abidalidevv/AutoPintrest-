import path from "node:path";
// The Windows sandbox can put '#' in TEMP. Vite treats it as a URL fragment.
// Load modules from the checkout and keep all test writes in PP_SCRATCH.
const fixtures = path.join(process.env.PP_CODE, 'scripts', 'test-fixture');
export default {
  root: process.env.PP_CODE,
  resolve: { alias: { bullmq: path.join(fixtures, 'fake-queue.mjs') } },
  test: {
    globals: true, environment: 'node', include: ['tests/**/*.test.ts'], pool: 'forks',
    setupFiles: [path.join(fixtures, 'cwd.mjs')],
  },
};
