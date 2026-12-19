export const DEFAULT_SAMPLE_INPUT = `{
  "name": "release-pipeline-demo",
  "private": true,
  "scripts": {
    "clean": "rimraf dist coverage",
    "prebuild": "npm run clean",
    "build": "tsc -p tsconfig.json",
    "postbuild": "node scripts/report-build.js",
    "pretest": "npm run build",
    "test": "vitest run",
    "test:unit": "vitest run --project unit",
    "test:e2e": "playwright test",
    "lint": "eslint src",
    "check": "npm run lint && npm test",
    "release": "npm run build && npm run changeset && npm publish",
    "deploy": "npm run release && npm run smoke-test",
    "smoke-test": "npm run health-check",
    "health-check": "npm run smoke-test",
    "prepare": "npm run build",
    "self-check": "npm run self-check",
    "dynamic": "npm run $TARGET",
    "notes": "echo \\"npm run not-a-script\\" && npx eslint ."
  }
}`;
