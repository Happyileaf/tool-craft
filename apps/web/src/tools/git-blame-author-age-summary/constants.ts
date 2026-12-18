import type { AgeBucketId } from './utils/types';

export const INPUT_LIMITS = {
  maxCharacters: 12_000_000,
  maxLines: 400_000,
  maxWarnings: 30,
  authorPageSize: 10,
  commitPageSize: 8,
} as const;

export const DEFAULT_ANALYSIS_DATE = '';

export const AGE_BUCKET_ORDER: AgeBucketId[] = [
  '0-30',
  '31-90',
  '91-365',
  '366-1095',
  'over-1095',
  'unknown',
];

export const SAMPLE_BLAME = `^a1b2c3d4e5f60718293a4b5c6d7e8f90123456789 1 2 1
author Alice
author-mail <alice@example.com>
author-time 1704067200
author-tz +0000
committer Alice
committer-mail <alice@example.com>
committer-time 1704067200
committer-tz +0000
summary Initial parser skeleton
filename src/parser.ts
\timport { parse } from './parse';
a1b2c3d4e5f60718293a4b5c6d7e8f90123456789 2 3 1
author Bob
author-mail <bob@example.com>
author-time 1735689600
author-tz +0800
committer Bob
committer-mail <bob@example.com>
committer-time 1735693200
committer-tz +0800
summary Handle empty source lines
filename src/parser.ts
\t
a1b2c3d4e5f60718293a4b5c6d7e8f90123456789 3 4 1
summary Handle empty source lines
filename src/parser.ts
\tconst value = '\twith tabs';
b2c3d4e5f60718293a4b5c6d7e8f901234567890ab 4 5 1
author Alice
author-mail <alice@example.com>
author-time 1767225600
author-tz -0500
committer Alice
committer-mail <alice@example.com>
committer-time 1767225600
committer-tz -0500
summary Add age buckets
filename src/parser.ts
\texport const buckets = [];
`;
