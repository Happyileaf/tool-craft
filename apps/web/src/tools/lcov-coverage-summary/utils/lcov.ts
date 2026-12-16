export type CoverageSortMode = 'line-asc' | 'branch-asc' | 'name';

export interface CoverageMetric {
  found: number;
  hit: number;
  /** 0 个覆盖对象时为 null，界面显示“—”。 */
  percent: number | null;
}

export interface UncoveredLine {
  line: number;
  hits: number;
}

export interface UncoveredBranch {
  line: number;
  block: number;
  branch: number;
  taken: string;
}

export interface FunctionCoverageDetail {
  name: string;
  line: number | null;
  hits: number;
  covered: boolean;
}

export interface FileCoverage {
  path: string;
  testName: string | null;
  sourceStartLine: number;
  lines: CoverageMetric;
  branches: CoverageMetric;
  functions: CoverageMetric;
  uncoveredLines: UncoveredLine[];
  uncoveredBranches: UncoveredBranch[];
  functionDetails: FunctionCoverageDetail[];
}

export interface CoverageTotals {
  lines: CoverageMetric;
  branches: CoverageMetric;
  functions: CoverageMetric;
}

export interface CoverageReport extends CoverageTotals {
  testName: string | null;
  testNames: string[];
  files: FileCoverage[];
}

export interface FileCoverageRow extends FileCoverage {
  lowCoverage: boolean;
}

interface DaRecord {
  line: number;
  hits: number;
}

interface BrdaRecord {
  line: number;
  block: number;
  branch: number;
  taken: string;
}

interface FnRecord {
  line: number;
  name: string;
}

interface FndaRecord {
  hits: number;
  name: string;
}

interface RawFile {
  path: string;
  testName: string | null;
  sourceStartLine: number;
  lf?: number;
  lh?: number;
  brf?: number;
  brh?: number;
  fnf?: number;
  fnh?: number;
  da: DaRecord[];
  brda: BrdaRecord[];
  fn: FnRecord[];
  fnda: FndaRecord[];
}

const KNOWN_SINGLE_VALUE_TAGS = new Set([
  'LF',
  'LH',
  'BRF',
  'BRH',
  'FNF',
  'FNH',
]);

function parseCount(value: string, lineNumber: number, tag: string): number {
  if (!/^\d+$/.test(value)) {
    throw new Error(`第 ${lineNumber} 行：${tag} 的计数“${value}”必须是非负整数。`);
  }
  const count = Number(value);
  if (!Number.isSafeInteger(count)) {
    throw new Error(`第 ${lineNumber} 行：${tag} 的计数超出 JavaScript 安全整数范围。`);
  }
  return count;
}

function requireFieldCount(
  fields: string[],
  minimum: number,
  maximum: number | null,
  lineNumber: number,
  tag: string,
): void {
  if (fields.length < minimum || (maximum !== null && fields.length > maximum)) {
    const expected = maximum === minimum ? `${minimum} 个字段` : `至少 ${minimum} 个字段`;
    throw new Error(
      `第 ${lineNumber} 行：已知记录 ${tag} 字段不足或过多，应包含${expected}，实际为 ${fields.length} 个。`,
    );
  }
}

function metric(found: number, hit: number): CoverageMetric {
  return {
    found,
    hit,
    percent: found === 0 ? null : (hit / found) * 100,
  };
}

function sumMetric(files: readonly FileCoverage[], key: keyof CoverageTotals): CoverageMetric {
  let found = 0;
  let hit = 0;
  for (const file of files) {
    found += file[key].found;
    hit += file[key].hit;
  }
  return metric(found, hit);
}

function deriveLines(records: readonly DaRecord[]): {
  found: number;
  hit: number;
  uncovered: UncoveredLine[];
} {
  const byLine = new Map<number, number>();
  for (const record of records) {
    byLine.set(record.line, (byLine.get(record.line) ?? 0) + record.hits);
  }

  const uncovered: UncoveredLine[] = [];
  let hit = 0;
  for (const [line, hits] of byLine) {
    if (hits > 0) hit += 1;
    else uncovered.push({ line, hits });
  }
  uncovered.sort((a, b) => a.line - b.line);
  return { found: byLine.size, hit, uncovered };
}

function branchKey(record: Pick<BrdaRecord, 'line' | 'block' | 'branch'>): string {
  return `${record.line}:${record.block}:${record.branch}`;
}

function deriveBranches(records: readonly BrdaRecord[]): {
  found: number;
  hit: number;
  uncovered: UncoveredBranch[];
} {
  const byBranch = new Map<string, BrdaRecord & { covered: boolean }>();
  for (const record of records) {
    const key = branchKey(record);
    const covered = record.taken !== '-' && Number(record.taken) > 0;
    const previous = byBranch.get(key);
    if (previous) {
      previous.covered = previous.covered || covered;
      if (covered) previous.taken = record.taken;
    } else {
      byBranch.set(key, { ...record, covered });
    }
  }

  const uncovered: UncoveredBranch[] = [];
  let hit = 0;
  for (const record of byBranch.values()) {
    if (record.covered) hit += 1;
    else {
      uncovered.push({
        line: record.line,
        block: record.block,
        branch: record.branch,
        taken: record.taken,
      });
    }
  }
  uncovered.sort(
    (a, b) => a.line - b.line || a.block - b.block || a.branch - b.branch,
  );
  return { found: byBranch.size, hit, uncovered };
}

function deriveFunctions(fn: readonly FnRecord[], fnda: readonly FndaRecord[]): {
  found: number;
  hit: number;
  details: FunctionCoverageDetail[];
} {
  const definitions = new Map<string, number | null>();
  const order: string[] = [];
  for (const record of fn) {
    if (!definitions.has(record.name)) {
      definitions.set(record.name, record.line);
      order.push(record.name);
    }
  }

  const hitsByName = new Map<string, number>();
  for (const record of fnda) {
    hitsByName.set(record.name, (hitsByName.get(record.name) ?? 0) + record.hits);
    if (!definitions.has(record.name)) {
      definitions.set(record.name, null);
      order.push(record.name);
    }
  }

  let hit = 0;
  const details = order.map((name) => {
    const hits = hitsByName.get(name) ?? 0;
    const covered = hits > 0;
    if (covered) hit += 1;
    return { name, line: definitions.get(name) ?? null, hits, covered };
  });
  details.sort((a, b) => {
    if (a.line === null && b.line !== null) return 1;
    if (a.line !== null && b.line === null) return -1;
    if (a.line !== null && b.line !== null && a.line !== b.line) return a.line - b.line;
    return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
  });

  const found = fn.length > 0 ? new Set(fn.map((record) => record.name)).size : order.length;
  const definedNames = new Set(fn.map((record) => record.name));
  const coveredFound = fn.length > 0
    ? details.filter((detail) => definedNames.has(detail.name) && detail.covered).length
    : hit;

  return { found, hit: coveredFound, details };
}

function finalizeFile(raw: RawFile): FileCoverage {
  const derivedLines = deriveLines(raw.da);
  const derivedBranches = deriveBranches(raw.brda);
  const derivedFunctions = deriveFunctions(raw.fn, raw.fnda);

  const linesFound = raw.lf ?? derivedLines.found;
  const linesHit = raw.lh ?? derivedLines.hit;
  const branchesFound = raw.brf ?? derivedBranches.found;
  const branchesHit = raw.brh ?? derivedBranches.hit;
  const functionsFound = raw.fnf ?? derivedFunctions.found;
  const functionsHit = raw.fnh ?? derivedFunctions.hit;

  return {
    path: raw.path,
    testName: raw.testName,
    sourceStartLine: raw.sourceStartLine,
    lines: metric(linesFound, linesHit),
    branches: metric(branchesFound, branchesHit),
    functions: metric(functionsFound, functionsHit),
    uncoveredLines: derivedLines.uncovered,
    uncoveredBranches: derivedBranches.uncovered,
    functionDetails: derivedFunctions.details,
  };
}

function missingSfError(startLine: number): Error {
  return new Error(`第 ${startLine} 行开始的记录段缺少 SF（源文件路径），无法生成文件覆盖率。`);
}

/**
 * 解析单个 LCOV info 文本。任一已知记录格式错误时抛出带行号的错误；
 * 未知标签忽略，没有有效 SF 时不返回空报告。
 */
export function parseLcov(input: string): CoverageReport {
  const lines = input.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  const files: FileCoverage[] = [];
  const testNames: string[] = [];
  let current: RawFile | null = null;
  let segmentStart = 1;
  let segmentTouched = false;

  const finishSegment = (): void => {
    if (!current) throw missingSfError(segmentStart);
    files.push(finalizeFile(current));
    current = null;
    segmentTouched = false;
    segmentStart = 1;
  };

  for (let index = 0; index < lines.length; index += 1) {
    const lineNumber = index + 1;
    const line = lines[index]!.trim();
    if (!line) continue;

    const colonIndex = line.indexOf(':');
    const tag = colonIndex === -1 ? line : line.slice(0, colonIndex);
    const payload = colonIndex === -1 ? '' : line.slice(colonIndex + 1);
    const fields = payload.split(',');
    const knownRecordTag =
      tag === 'TN' ||
      tag === 'SF' ||
      KNOWN_SINGLE_VALUE_TAGS.has(tag) ||
      ['DA', 'BRDA', 'FN', 'FNDA'].includes(tag);

    // 段外未知标签直接忽略；只有已知记录或孤立结束标记才构成异常段。
    if (!segmentTouched && (knownRecordTag || line === 'end_of_record')) {
      segmentStart = lineNumber;
      segmentTouched = true;
    }

    if (line === 'end_of_record') {
      if (!segmentTouched) segmentStart = lineNumber;
      finishSegment();
      continue;
    }

    if (tag === 'TN') {
      if (!testNames.includes(payload)) testNames.push(payload);
      if (current && current.testName === null && payload !== '') current.testName = payload;
      continue;
    }

    if (tag === 'SF') {
      if (current) {
        throw new Error(`第 ${lineNumber} 行：同一记录段出现多个 SF；请用 end_of_record 分隔文件记录。`);
      }
      if (payload.trim() === '') {
        throw new Error(`第 ${lineNumber} 行：SF 缺少源文件路径。`);
      }
      current = {
        path: payload.trim(),
        testName: testNames.at(-1) || null,
        sourceStartLine: lineNumber,
        da: [],
        brda: [],
        fn: [],
        fnda: [],
      };
      continue;
    }

    if (!current) {
      if (KNOWN_SINGLE_VALUE_TAGS.has(tag) || ['DA', 'BRDA', 'FN', 'FNDA'].includes(tag)) {
        throw new Error(`第 ${lineNumber} 行：已知记录 ${tag} 出现在 SF 之前，无法归属源文件。`);
      }
      // 未知标签保持前向兼容，包括记录段外的厂商扩展。
      continue;
    }

    if (KNOWN_SINGLE_VALUE_TAGS.has(tag)) {
      requireFieldCount(fields, 1, 1, lineNumber, tag);
      const value = parseCount(fields[0]!.trim(), lineNumber, tag);
      const key = tag.toLowerCase() as 'lf' | 'lh' | 'brf' | 'brh' | 'fnf' | 'fnh';
      if (current[key] !== undefined) {
        throw new Error(`第 ${lineNumber} 行：同一文件记录中 ${tag} 重复。`);
      }
      current[key] = value;
      continue;
    }

    if (tag === 'DA') {
      requireFieldCount(fields, 2, 3, lineNumber, tag);
      const lineValue = parseCount(fields[0]!.trim(), lineNumber, 'DA 行号');
      const hits = parseCount(fields[1]!.trim(), lineNumber, 'DA 执行次数');
      current.da.push({ line: lineValue, hits });
      continue;
    }

    if (tag === 'BRDA') {
      requireFieldCount(fields, 4, 4, lineNumber, tag);
      const lineValue = parseCount(fields[0]!.trim(), lineNumber, 'BRDA 行号');
      const block = parseCount(fields[1]!.trim(), lineNumber, 'BRDA block');
      const branch = parseCount(fields[2]!.trim(), lineNumber, 'BRDA branch');
      const takenText = fields[3]!.trim();
      if (takenText !== '-' && !/^\d+$/.test(takenText)) {
        throw new Error(
          `第 ${lineNumber} 行：BRDA taken 必须是非负整数或“-”，实际为“${takenText}”。`,
        );
      }
      if (takenText !== '-') parseCount(takenText, lineNumber, 'BRDA taken');
      current.brda.push({ line: lineValue, block, branch, taken: takenText });
      continue;
    }

    if (tag === 'FN') {
      requireFieldCount(fields, 2, null, lineNumber, tag);
      const lineValue = parseCount(fields[0]!.trim(), lineNumber, 'FN 行号');
      const name = fields.slice(1).join(',').trim();
      if (!name) throw new Error(`第 ${lineNumber} 行：FN 缺少函数名。`);
      current.fn.push({ line: lineValue, name });
      continue;
    }

    if (tag === 'FNDA') {
      requireFieldCount(fields, 2, null, lineNumber, tag);
      const hits = parseCount(fields[0]!.trim(), lineNumber, 'FNDA 执行次数');
      const name = fields.slice(1).join(',').trim();
      if (!name) throw new Error(`第 ${lineNumber} 行：FNDA 缺少函数名。`);
      current.fnda.push({ hits, name });
    }

    // 未知标签（包括未来 LCOV 扩展）忽略。
  }

  if (current) files.push(finalizeFile(current));
  else if (segmentTouched) throw missingSfError(segmentStart);

  if (files.length === 0) {
    throw new Error('未找到任何有效 SF 记录；请粘贴至少包含一个 SF 和 end_of_record 的 LCOV .info 内容。');
  }

  return {
    testName: testNames[0] || null,
    testNames,
    files,
    lines: sumMetric(files, 'lines'),
    branches: sumMetric(files, 'branches'),
    functions: sumMetric(files, 'functions'),
  };
}

export function validateThreshold(threshold: number): number {
  if (typeof threshold !== 'number' || !Number.isFinite(threshold) || threshold < 0 || threshold > 100) {
    throw new Error('行覆盖率阈值必须是 0 到 100 之间的数字。');
  }
  return threshold;
}

export function isLowCoverage(file: FileCoverage, threshold: number): boolean {
  validateThreshold(threshold);
  return file.lines.percent !== null && file.lines.percent < threshold;
}

function comparePaths(a: FileCoverage, b: FileCoverage): number {
  return a.path < b.path ? -1 : a.path > b.path ? 1 : a.sourceStartLine - b.sourceStartLine;
}

function comparePercent(a: number | null, b: number | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a - b;
}

export function filterFiles(files: readonly FileCoverage[], query = ''): FileCoverage[] {
  const keyword = query.trim().toLocaleLowerCase();
  if (!keyword) return [...files];
  return files.filter((file) => file.path.toLocaleLowerCase().includes(keyword));
}

export function sortFiles(
  files: readonly FileCoverage[],
  mode: CoverageSortMode = 'line-asc',
): FileCoverage[] {
  const sorted = [...files];
  if (mode === 'name') return sorted.sort(comparePaths);
  return sorted.sort((a, b) => {
    const metricKey = mode === 'branch-asc' ? 'branches' : 'lines';
    return comparePercent(a[metricKey].percent, b[metricKey].percent) || comparePaths(a, b);
  });
}

/** 按文件名筛选、排序，并附加实时阈值低覆盖标记。 */
export function buildFileRows(
  files: readonly FileCoverage[],
  threshold: number,
  query = '',
  sortMode: CoverageSortMode = 'line-asc',
): FileCoverageRow[] {
  validateThreshold(threshold);
  return sortFiles(filterFiles(files, query), sortMode).map((file) => ({
    ...file,
    lowCoverage: isLowCoverage(file, threshold),
  }));
}

export function formatPercent(percent: number | null, digits = 2): string {
  return percent === null ? '—' : `${percent.toFixed(digits)}%`;
}

export function formatMetric(metric: CoverageMetric): string {
  return `${metric.hit} / ${metric.found}`;
}

function serializeFile(file: FileCoverage, threshold: number): Record<string, unknown> {
  return {
    path: file.path,
    testName: file.testName,
    lowCoverage: isLowCoverage(file, threshold),
    lines: file.lines,
    branches: file.branches,
    functions: file.functions,
    uncoveredLines: file.uncoveredLines,
    uncoveredBranches: file.uncoveredBranches,
    functionDetails: file.functionDetails,
  };
}

/** JSON 导出包含总体、逐文件计数/百分比、阈值和全部未覆盖明细。 */
export function buildJsonExport(
  report: CoverageReport,
  threshold: number,
  files: readonly FileCoverage[] = report.files,
): string {
  validateThreshold(threshold);
  const payload = {
    format: 'lcov-coverage-summary',
    version: 1,
    testName: report.testName,
    testNames: report.testNames,
    threshold: { line: threshold },
    totals: {
      lines: report.lines,
      branches: report.branches,
      functions: report.functions,
    },
    files: files.map((file) => serializeFile(file, threshold)),
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

function markdownCell(value: unknown): string {
  return String(value).replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');
}

function markdownFileTable(files: readonly FileCoverage[], threshold: number): string[] {
  const lines = [
    '| 文件 | 行覆盖 | 行覆盖率 | 分支覆盖 | 分支覆盖率 | 函数覆盖 | 函数覆盖率 | 状态 |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
  ];
  for (const file of files) {
    const status = isLowCoverage(file, threshold) ? '低于阈值' : '达标/无行对象';
    lines.push(
      `| ${markdownCell(file.path)} | ${file.lines.hit}/${file.lines.found} | ${formatPercent(file.lines.percent)}` +
        ` | ${file.branches.hit}/${file.branches.found} | ${formatPercent(file.branches.percent)}` +
        ` | ${file.functions.hit}/${file.functions.found} | ${formatPercent(file.functions.percent)} | ${status} |`,
    );
  }
  return lines;
}

/** Markdown 导出总体与逐文件摘要，并列出未覆盖行、分支和函数明细。 */
export function buildMarkdownExport(
  report: CoverageReport,
  threshold: number,
  files: readonly FileCoverage[] = report.files,
): string {
  validateThreshold(threshold);
  const lines = [
    '# LCOV 覆盖率摘要',
    '',
    `- 报告名：${report.testName ?? '—'}`,
    `- 行覆盖率阈值：${formatPercent(threshold)}`,
    `- 源文件数：${report.files.length}`,
    '',
    '## 总体覆盖率',
    '',
    '| 指标 | 已覆盖 / 总数 | 覆盖率 |',
    '| --- | ---: | ---: |',
    `| 行 | ${formatMetric(report.lines)} | ${formatPercent(report.lines.percent)} |`,
    `| 分支 | ${formatMetric(report.branches)} | ${formatPercent(report.branches.percent)} |`,
    `| 函数 | ${formatMetric(report.functions)} | ${formatPercent(report.functions.percent)} |`,
    '',
    '## 逐文件摘要',
    '',
    ...markdownFileTable(files, threshold),
    '',
    '## 未覆盖明细',
    '',
  ];

  if (files.length === 0) lines.push('当前筛选范围内没有文件。', '');

  for (const file of files) {
    lines.push(`### ${file.path}`, '');
    lines.push(
      `- 未覆盖行（${file.uncoveredLines.length}）：${
        file.uncoveredLines.length > 0
          ? file.uncoveredLines.map((item) => item.line).join(', ')
          : '无'
      }`,
    );
    lines.push(
      `- 未覆盖分支（${file.uncoveredBranches.length}）：${
        file.uncoveredBranches.length > 0
          ? file.uncoveredBranches
              .map((item) => `行 ${item.line} / block ${item.block} / branch ${item.branch}（taken ${item.taken}）`)
              .join('；')
          : '无'
      }`,
    );
    if (file.functionDetails.length > 0) {
      lines.push('', '| 函数 | 定义行 | 执行次数 | 状态 |', '| --- | ---: | ---: | --- |');
      for (const detail of file.functionDetails) {
        lines.push(
          `| ${markdownCell(detail.name)} | ${detail.line ?? '—'} | ${detail.hits} | ${detail.covered ? '已覆盖' : '未覆盖'} |`,
        );
      }
    }
    lines.push('');
  }

  return `${lines.join('\n').trimEnd()}\n`;
}
