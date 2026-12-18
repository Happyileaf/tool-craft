import { describe, expect, it } from 'vitest';
import {
  getAgeBucketId,
  getAgeDays,
  parseReferenceDate,
} from './age';
import { aggregateBlame, summarizeBlameInput } from './aggregate';
import { authorsToCsv, commitsToCsv } from './csv';
import { parseBlame } from './parser';

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const DAY = 86_400;
const REF_DATE = '2026-12-19';

interface RecordOptions {
  original?: number;
  final?: number;
  boundary?: boolean;
  metadata?: 'full' | 'minimal' | 'none';
  author?: string | null;
  mail?: string | null;
  time?: string | number | null;
  timezone?: string | null;
  summary?: string | null;
  filename?: string | null;
  source?: string;
}

function record(sha: string, options: RecordOptions = {}): string {
  const {
    original = 1,
    final = 1,
    boundary = false,
    metadata = 'full',
    author = 'Alice',
    mail = '<alice@example.com>',
    time = 1704067200,
    timezone = '+0000',
    summary = 'Initial change',
    filename = 'src/a.ts',
    source = 'const answer = 42;',
  } = options;
  const rows = [`${boundary ? '^' : ''}${sha} ${original} ${final} 1`];

  if (metadata === 'minimal') {
    if (summary !== null) rows.push(`summary ${summary}`);
    if (filename !== null) rows.push(`filename ${filename}`);
  } else if (metadata === 'full') {
    if (author !== null) rows.push(`author ${author}`);
    if (mail !== null) rows.push(`author-mail ${mail}`);
    if (time !== null) rows.push(`author-time ${time}`);
    if (timezone !== null) rows.push(`author-tz ${timezone}`);
    rows.push('committer Alice');
    rows.push('committer-mail <alice@example.com>');
    rows.push(`committer-time ${time ?? 1704067200}`);
    rows.push('committer-tz +0000');
    if (summary !== null) rows.push(`summary ${summary}`);
    if (filename !== null) rows.push(`filename ${filename}`);
  }
  rows.push(`\t${source}`);
  return rows.join('\n');
}

function ageTimestamp(days: number): number {
  return parseReferenceDate(REF_DATE)! * DAY - days * DAY;
}

describe('parseBlame', () => {
  it('汇总两个提交及作者元数据', () => {
    const input = [
      record(A, { time: 1704067200 }),
      record(B, {
        original: 2,
        final: 2,
        author: 'Bob',
        mail: '<bob@example.com>',
        time: 1735689600,
        summary: 'Second change',
        filename: 'src/b.ts',
      }),
    ].join('\n');
    const parsed = parseBlame(input);

    expect(parsed.status).toBe('ok');
    expect(parsed.error).toBeNull();
    expect(parsed.lines).toHaveLength(2);
    expect(parsed.commits).toHaveLength(2);
    expect(parsed.warnings).toEqual([]);
    expect(parsed.lines[0]?.commit.author).toBe('Alice');
    expect(parsed.lines[1]?.commit.authorMail).toBe('bob@example.com');
    expect(parsed.filenames).toEqual(['src/a.ts', 'src/b.ts']);
  });

  it('同一提交的重复头可以只有部分元数据或完全没有元数据', () => {
    const input = [
      record(A, { original: 1, final: 1 }),
      record(A, {
        original: 2,
        final: 2,
        metadata: 'minimal',
        summary: null,
        filename: null,
        source: 'second',
      }),
      record(A, { original: 3, final: 3, metadata: 'none', source: 'third' }),
    ].join('\n');
    const parsed = parseBlame(input);

    expect(parsed.headerCount).toBe(3);
    expect(parsed.commits).toHaveLength(1);
    expect(parsed.lines).toHaveLength(3);
    expect(parsed.warnings).toEqual([]);
    expect(parsed.lines[2]?.commit.authorMail).toBe('alice@example.com');
    expect(parsed.lines[2]?.commit.summary).toBe('Initial change');
  });

  it('识别 boundary 提交开头的 ^', () => {
    const parsed = parseBlame(record(A, { boundary: true }));
    expect(parsed.lines[0]?.sha).toBe(A);
    expect(parsed.lines[0]?.commit.boundary).toBe(true);
    expect(parsed.warnings).toEqual([]);
  });

  it('保留源码中的额外 tab，并接受空源码行', () => {
    const input = [
      record(A, { original: 1, final: 1, source: '' }),
      record(A, {
        original: 2,
        final: 2,
        metadata: 'none',
        source: '\t\tvalue\twith tabs',
      }),
    ].join('\n\n');
    const parsed = parseBlame(input);

    expect(parsed.lines).toHaveLength(2);
    expect(parsed.warnings).toEqual([]);
    expect(parsed.lines[0]?.finalLine).toBe(1);
    expect(parsed.lines[1]?.finalLine).toBe(2);
  });

  it('兼容 CRLF，且不把结尾换行后的虚拟行计入限制或源码', () => {
    const input = `${record(A)}\r\n${record(B, {
      original: 2,
      final: 2,
      author: 'Bob',
      mail: '<bob@example.com>',
    })}\r\n`;
    const parsed = parseBlame(input);
    expect(parsed.lines).toHaveLength(2);
    expect(parsed.warnings).toEqual([]);
  });

  it('缺少 author 时产生 warning，但仍按 email 聚合且不崩溃', () => {
    const parsed = parseBlame(record(A, { author: null }));
    expect(parsed.status).toBe('ok');
    expect(parsed.lines).toHaveLength(1);
    expect(parsed.warnings.some((warning) => warning.code === 'missing-metadata')).toBe(true);
    expect(parsed.warnings[0]?.fields).toContain('author');

    const analysis = aggregateBlame(parsed, { referenceDate: REF_DATE });
    expect(analysis.authors).toHaveLength(1);
    expect(analysis.authors[0]?.name).toBeNull();
    expect(analysis.authors[0]?.email).toBe('alice@example.com');
  });

  it('畸形头和孤儿源码产生警告，有效行仍保留', () => {
    const input = `${record(A)}\n${A} not-a-line 1\n\torphan`;
    const parsed = parseBlame(input);
    expect(parsed.lines).toHaveLength(1);
    expect(parsed.warnings.some((warning) => warning.code === 'malformed-header')).toBe(true);
    expect(parsed.warnings.some((warning) => warning.code === 'orphan-source')).toBe(true);
  });

  it('普通非 porcelain 文本给出明确格式错误', () => {
    const parsed = parseBlame('just some ordinary text\nanother line\n');
    expect(parsed.status).toBe('invalid');
    expect(parsed.error).toBe('invalid-format');
    expect(parsed.lines).toEqual([]);
  });

  it('空输入和纯空白输入不报错', () => {
    expect(parseBlame('').status).toBe('empty');
    expect(parseBlame('  \n\r\n').status).toBe('empty');
  });

  it('限制输入字符数和行数', () => {
    expect(parseBlame('x'.repeat(30), { maxInputCharacters: 20 }).error).toBe('input-too-large');
    expect(parseBlame('a\nb\nc', { maxInputLines: 2 }).error).toBe('too-many-lines');
  });
});

describe('aggregateBlame', () => {
  it('author-mail 相同即聚合，提交去重并计算首末 author-time', () => {
    const input = [
      record(A, { author: 'Alice One', time: 1704067200 }),
      record(A, {
        original: 2,
        final: 2,
        metadata: 'none',
        source: 'second line',
      }),
      record(B, { author: 'Alice Two', time: 1735689600 }),
    ].join('\n');
    const { analysis, parse } = summarizeBlameInput(input, {
      referenceDate: '2025-01-31',
    });

    expect(parse.headerCount).toBe(3);
    expect(analysis.totalLines).toBe(3);
    expect(analysis.authorCount).toBe(1);
    expect(analysis.commitCount).toBe(2);
    expect(analysis.authors[0]).toMatchObject({
      key: 'mail:alice@example.com',
      name: 'Alice One',
      email: 'alice@example.com',
      lineCount: 3,
      commitCount: 2,
      firstAuthorTime: 1704067200,
      lastAuthorTime: 1735689600,
    });
    expect(analysis.authors[0]?.commits.map((commit) => commit.sha).sort()).toEqual([A, B]);
    expect(analysis.authors[0]?.percent).toBe(100);
  });

  it('同名但不同邮箱不自动合并', () => {
    const input = [
      record(A),
      record(B, { mail: '<other@example.com>' }),
    ].join('\n');
    const analysis = aggregateBlame(parseBlame(input), { referenceDate: REF_DATE });
    expect(analysis.authorCount).toBe(2);
  });

  it('年龄桶 30/90/365/1095 边界互斥且完整', () => {
    expect(getAgeBucketId(0)).toBe('0-30');
    expect(getAgeBucketId(30)).toBe('0-30');
    expect(getAgeBucketId(31)).toBe('31-90');
    expect(getAgeBucketId(90)).toBe('31-90');
    expect(getAgeBucketId(91)).toBe('91-365');
    expect(getAgeBucketId(365)).toBe('91-365');
    expect(getAgeBucketId(366)).toBe('366-1095');
    expect(getAgeBucketId(1094)).toBe('366-1095');
    expect(getAgeBucketId(1095)).toBe('over-1095');
    expect(getAgeBucketId(null)).toBe('unknown');

    const cases = [
      [0, '0-30'],
      [30, '0-30'],
      [31, '31-90'],
      [90, '31-90'],
      [91, '91-365'],
      [365, '91-365'],
      [366, '366-1095'],
      [1094, '366-1095'],
      [1095, 'over-1095'],
    ] as const;
    const input = cases
      .map(([days], index) =>
        record((index + 1).toString(16).padStart(40, '0'), {
          original: index + 1,
          final: index + 1,
          time: ageTimestamp(days),
        }),
      )
      .join('\n');
    const analysis = aggregateBlame(parseBlame(input), { referenceDate: REF_DATE });
    for (const [days, bucket] of cases) {
      const commit = analysis.commits.find((item) => item.authorTime === ageTimestamp(days));
      expect(commit?.ageDays, `${days} days`).toBe(days);
      expect(commit?.bucketId, `${days} days`).toBe(bucket);
    }
    expect(analysis.ageBuckets.reduce((sum, bucket) => sum + bucket.lineCount, 0)).toBe(
      cases.length,
    );
  });

  it('年龄只使用 epoch 秒与 UTC 日历日，不受本地时区影响', () => {
    const referenceDay = parseReferenceDate('2026-01-02')!;
    const lateNight = Date.UTC(2026, 0, 1, 23, 59) / 1000;
    expect(getAgeDays(lateNight, referenceDay)).toBe(1);

    const analysis = aggregateBlame(parseBlame(record(A, { time: lateNight })), {
      referenceDate: '2026-01-02',
    });
    expect(analysis.commits[0]?.ageDays).toBe(1);
    expect(analysis.referenceDate).toBe('2026-01-02');
  });

  it('无效日期回退到显式 nowMs 并标记 invalidReferenceDate', () => {
    const analysis = aggregateBlame(parseBlame(record(A)), {
      referenceDate: '2026-02-31',
      nowMs: Date.UTC(2026, 11, 19, 12),
    });
    expect(analysis.invalidReferenceDate).toBe(true);
    expect(analysis.referenceDate).toBe(REF_DATE);
  });

  it('缺 author-time 的行进入 unknown 年龄桶', () => {
    const analysis = aggregateBlame(parseBlame(record(A, { time: null })), {
      referenceDate: REF_DATE,
    });
    expect(analysis.unknownAgeLines).toBe(1);
    expect(analysis.ageBuckets.find((bucket) => bucket.id === 'unknown')?.lineCount).toBe(1);
    expect(analysis.commits[0]?.authorTime).toBeNull();
  });
});

describe('CSV export', () => {
  it('转义逗号、引号、换行与公式前缀', () => {
    const analysis = aggregateBlame(
      parseBlame(
        record(A, {
          author: '=Alice',
          summary: 'fix "quotes", comma',
        }),
      ),
      { referenceDate: REF_DATE },
    );
    const authors = authorsToCsv(analysis.authors);
    const commits = commitsToCsv(analysis.commits);
    expect(authors).toContain("'=Alice");
    expect(commits).toContain('"fix ""quotes"", comma"');
    expect(commits.split('\r\n')).toHaveLength(2);
  });
});
