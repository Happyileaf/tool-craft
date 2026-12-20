export const MAX_INPUT_CHARACTERS = 1_000_000
export const MAX_INPUT_LINES = 10_000

export const SAMPLE_INPUT = [
  'M  src/index.ts',
  ' M src/styles.css',
  'A  src/new-module.ts',
  'D  src/old-config.ts',
  'R  "src/old name.ts" -> "src/new -> name.ts"',
  'C  "src/copy source.ts" -> "src/copy \\"quoted\\".ts"',
  '?? "docs/\\344\\270\\255\\346\\226\\207.md"',
  'UU src/conflict.ts',
].join('\n')
