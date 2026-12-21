import { COMMIT_MARKER } from './utils/parser'

export const DEFAULT_SAMPLE_INPUT = [
  `${COMMIT_MARKER} a1b2c3d 2026-12-18T09:30:00+08:00`,
  '12\t3\tsrc/components/CommitGraph.tsx',
  '8\t5\tsrc/components/CommitGraph.module.css',
  '2\t1\tsrc/utils/parseNumstat.ts',
  `${COMMIT_MARKER} e4f5a6b 2026-12-19T14:10:00+08:00`,
  '20\t4\tsrc/components/CommitGraph.tsx',
  '6\t6\tsrc/utils/parseNumstat.ts',
  '-\t-\tassets/commit-graph.png',
  `${COMMIT_MARKER} c7d8e9f 2026-12-20T10:00:00+08:00`,
  '3\t9\tsrc/components/CommitGraph.tsx',
  '0\t4\t"src/old => src/new"',
  '1\t1\t"docs/\\346\\217\\220\\472\\344\\272\\244\\345\\233\\276.md"',
  `${COMMIT_MARKER} 0a1b2c3 2026-12-21T08:45:00+08:00`,
  '4\t2\tsrc/utils/parseNumstat.ts',
  '7\t0\tsrc/components/CommitGraph.module.css',
  '',
].join('\n')

export const RECOMMENDED_COMMAND = [
  "git -c core.quotePath=false log --no-merges --date=iso-strict",
  `  --format='${COMMIT_MARKER} %H %ad' --numstat`,
].join(' \\\n')
