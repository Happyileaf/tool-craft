import { UNKNOWN_TEXT } from '../constants';

export type ConclusionFilter = string;

export interface TimingRecord {
  name: string;
  status: string | null;
  conclusion: string | null;
  startedAt: string | null;
  completedAt: string | null;
  durationSeconds: number | null;
}

export interface StepTiming extends TimingRecord {
  stepIndex: number;
  number: number | null;
}

export interface JobTiming extends TimingRecord {
  jobIndex: number;
  id: number | string | null;
  steps: StepTiming[];
}

export interface TimingSummary {
  jobs: number;
  steps: number;
  successfulJobs: number;
  failedJobs: number;
  skippedJobs: number;
  failedSteps: number;
  knownJobDurations: number;
  totalJobDurationSeconds: number | null;
}

export interface TimingReport {
  jobs: JobTiming[];
  summary: TimingSummary;
}

export interface FilteredJob {
  job: JobTiming;
  steps: StepTiming[];
}

export interface TimingFilters {
  query?: string;
  conclusion?: ConclusionFilter;
}

export interface StepWithJob {
  job: JobTiming;
  step: StepTiming;
}

export type ParseTimingResult =
  | { ok: true; report: TimingReport }
  | { ok: false; error: string };

const FAILED_OUTCOMES = new Set(['failure', 'timed_out', 'startup_failure']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function optionalText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed || null;
}

function readName(value: unknown): string {
  return optionalText(value) ?? UNKNOWN_TEXT;
}

function readId(value: unknown): number | string | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) return value;
  return null;
}

function readTimestamp(record: Record<string, unknown>, field: string, path: string): string | null {
  const fieldPath = `${path}.${field}`;
  const value = record[field];
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`${fieldPath} 必须是 ISO 时间字符串或 null。`);
  }
  if (!Number.isFinite(Date.parse(value))) {
    throw new Error(`${fieldPath} 不是有效时间：${JSON.stringify(value)}。`);
  }
  return value;
}

function readTiming(record: Record<string, unknown>, path: string): Pick<TimingRecord, 'startedAt' | 'completedAt' | 'durationSeconds'> {
  const startedAt = readTimestamp(record, 'started_at', path);
  const completedAt = readTimestamp(record, 'completed_at', path);
  let durationSeconds: number | null = null;

  if (startedAt !== null && completedAt !== null) {
    const startMs = Date.parse(startedAt);
    const completedMs = Date.parse(completedAt);
    if (completedMs < startMs) {
      throw new Error(`${path} 的 completed_at 早于 started_at，无法计算非负耗时。`);
    }
    durationSeconds = (completedMs - startMs) / 1000;
    if (!Number.isFinite(durationSeconds) || durationSeconds < 0) {
      throw new Error(`${path} 的时间差无效，请检查 started_at 与 completed_at。`);
    }
  }

  return { startedAt, completedAt, durationSeconds };
}

function readNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function isFailedOutcome(outcome: string | null): boolean {
  return outcome !== null && FAILED_OUTCOMES.has(outcome);
}

/** 结论优先；进行中或排队中的记录回退到 status。 */
export function getOutcome(record: Pick<TimingRecord, 'status' | 'conclusion'>): string | null {
  return record.conclusion ?? record.status;
}

export function getFailureLocation(job: JobTiming): string {
  const failedSteps = job.steps.filter((step) => isFailedOutcome(getOutcome(step)));
  if (failedSteps.length > 0) {
    return failedSteps
      .map((step) => step.number === null ? step.name : `#${step.number} ${step.name}`)
      .join('；');
  }
  if (isFailedOutcome(getOutcome(job))) {
    return job.steps.length > 0
      ? 'Job 级失败，未找到失败 step'
      : 'Job 级失败，未提供 steps 明细';
  }
  return '—';
}

function sumKnownDurations(jobs: readonly JobTiming[]): number | null {
  const known = jobs.filter((job) => job.durationSeconds !== null);
  if (known.length === 0) return null;
  return known.reduce((total, job) => total + (job.durationSeconds ?? 0), 0);
}

export function summarizeJobs(jobs: readonly JobTiming[]): TimingSummary {
  const steps = jobs.flatMap((job) => job.steps);
  return {
    jobs: jobs.length,
    steps: steps.length,
    successfulJobs: jobs.filter((job) => getOutcome(job) === 'success').length,
    failedJobs: jobs.filter((job) => isFailedOutcome(getOutcome(job))).length,
    skippedJobs: jobs.filter((job) => getOutcome(job) === 'skipped').length,
    failedSteps: steps.filter((step) => isFailedOutcome(getOutcome(step))).length,
    knownJobDurations: jobs.filter((job) => job.durationSeconds !== null).length,
    totalJobDurationSeconds: sumKnownDurations(jobs),
  };
}

/** 解析 { jobs: [...] } 或 jobs 数组，只读取已导出的数据。 */
export function parseActionsJobs(input: string): ParseTimingResult {
  if (!input.trim()) {
    return { ok: false, error: '请粘贴 GitHub Actions jobs API JSON。' };
  }

  let raw: unknown;
  try {
    raw = JSON.parse(input.replace(/^\uFEFF/, ''));
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, error: `不是合法 JSON：${detail}` };
  }

  const rawJobs = Array.isArray(raw)
    ? raw
    : isRecord(raw)
      ? raw.jobs
      : undefined;

  if (!Array.isArray(rawJobs)) {
    return {
      ok: false,
      error: '缺少有效的 jobs：顶层必须是 jobs 数组，或包含 jobs 数组的对象。',
    };
  }
  if (rawJobs.length === 0) {
    return { ok: false, error: 'jobs 数组为空，没有可分析的 job。' };
  }

  try {
    const jobs: JobTiming[] = rawJobs.map((rawJob, jobIndex) => {
      const jobPath = `jobs[${jobIndex}]`;
      if (!isRecord(rawJob)) throw new Error(`${jobPath} 必须是对象。`);

      const timing = readTiming(rawJob, jobPath);
      let rawSteps: unknown[] = [];
      if (rawJob.steps !== undefined && rawJob.steps !== null) {
        if (!Array.isArray(rawJob.steps)) {
          throw new Error(`${jobPath}.steps 必须是数组或 null。`);
        }
        rawSteps = rawJob.steps;
      }

      const steps = rawSteps.map((rawStep, stepIndex): StepTiming => {
        const stepPath = `${jobPath}.steps[${stepIndex}]`;
        if (!isRecord(rawStep)) throw new Error(`${stepPath} 必须是对象。`);
        return {
          stepIndex,
          number: readNumber(rawStep.number),
          name: readName(rawStep.name),
          status: optionalText(rawStep.status),
          conclusion: optionalText(rawStep.conclusion),
          ...readTiming(rawStep, stepPath),
        };
      });

      return {
        jobIndex,
        id: readId(rawJob.id),
        name: readName(rawJob.name),
        status: optionalText(rawJob.status),
        conclusion: optionalText(rawJob.conclusion),
        ...timing,
        steps,
      };
    });

    return { ok: true, report: { jobs, summary: summarizeJobs(jobs) } };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'jobs 数据结构无效。',
    };
  }
}

/**
 * 名称搜索同时匹配 job 与 step；结论筛选同时作用于 step。
 * 仅搜索名称且 job 名称命中时保留其全部 step；组合结论条件后，step 必须同时匹配名称和结论。
 * 没有可见 step 时，匹配结论的 job 本身仍保留，以呈现 Job 级失败或空 steps。
 */
export function filterJobs(jobs: readonly JobTiming[], filters: TimingFilters = {}): FilteredJob[] {
  const query = (filters.query ?? '').trim().toLocaleLowerCase();
  const conclusion = filters.conclusion ?? 'all';

  return jobs.flatMap((job) => {
    const jobNameMatches = !query || job.name.toLocaleLowerCase().includes(query);
    const steps = job.steps.filter((step) => {
      const nameMatches = !query
        || (jobNameMatches && conclusion === 'all')
        || step.name.toLocaleLowerCase().includes(query)
        || (step.number !== null && String(step.number) === query);
      const conclusionMatches = conclusion === 'all' || getOutcome(step) === conclusion;
      return nameMatches && conclusionMatches;
    });

    const jobMatches = jobNameMatches
      && (conclusion === 'all' || getOutcome(job) === conclusion);

    if (steps.length > 0 || jobMatches || (job.steps.length === 0 && jobNameMatches)) {
      return [{ job, steps }];
    }
    return [];
  });
}

export function collectSteps(filteredJobs: readonly FilteredJob[]): StepWithJob[] {
  return filteredJobs.flatMap(({ job, steps }) => steps.map((step) => ({ job, step })));
}

/** 最慢排行只包含起止时间完整且可计算的 step，缺失耗时不会按 0 参与排序。 */
export function getSlowestSteps(rows: readonly StepWithJob[], limit = 10): StepWithJob[] {
  if (limit <= 0) return [];
  return rows
    .filter((row): row is StepWithJob & { step: StepTiming & { durationSeconds: number } } =>
      row.step.durationSeconds !== null
      && Number.isFinite(row.step.durationSeconds)
      && row.step.durationSeconds >= 0)
    .sort((a, b) =>
      b.step.durationSeconds - a.step.durationSeconds
      || a.job.jobIndex - b.job.jobIndex
      || a.step.stepIndex - b.step.stepIndex)
    .slice(0, limit);
}

function formatSecondsValue(seconds: number): string {
  const rounded = Math.round(seconds * 1000) / 1000;
  return String(rounded);
}

export function formatDurationSeconds(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return UNKNOWN_TEXT;
  return `${formatSecondsValue(seconds)} 秒`;
}

export function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return UNKNOWN_TEXT;
  if (seconds < 60) return formatDurationSeconds(seconds);

  const totalMilliseconds = Math.round(seconds * 1000);
  const hours = Math.floor(totalMilliseconds / 3_600_000);
  const minutes = Math.floor((totalMilliseconds % 3_600_000) / 60_000);
  const remainingSeconds = (totalMilliseconds % 60_000) / 1000;
  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} 小时`);
  if (minutes > 0) parts.push(`${minutes} 分`);
  if (remainingSeconds > 0 || parts.length === 0) {
    parts.push(`${formatSecondsValue(remainingSeconds)} 秒`);
  }
  return parts.join(' ');
}

export function formatTimestamp(value: string | null): string {
  return value ?? UNKNOWN_TEXT;
}

export function formatConclusion(record: Pick<TimingRecord, 'status' | 'conclusion'>): string {
  if (record.conclusion) return record.conclusion;
  if (record.status && record.status !== 'completed') return record.status;
  return UNKNOWN_TEXT;
}

function csvCell(value: string | number | null): string {
  let string = value === null ? UNKNOWN_TEXT : String(value);
  if (typeof value === 'string' && /^\s*[=+\-@]/.test(value)) {
    string = `'${string}`;
  }
  return /[",\r\n]/.test(string) ? `"${string.replaceAll('"', '""')}"` : string;
}

function csvDuration(seconds: number | null): number | null {
  return seconds !== null && Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

const CSV_HEADERS = [
  'record_type',
  'job_index',
  'job_id',
  'job_name',
  'job_status',
  'job_conclusion',
  'job_started_at',
  'job_completed_at',
  'job_duration_seconds',
  'step_index',
  'step_number',
  'step_name',
  'step_status',
  'step_conclusion',
  'step_started_at',
  'step_completed_at',
  'step_duration_seconds',
];

function jobCsvCells(job: JobTiming): Array<string | number | null> {
  return [
    job.jobIndex + 1,
    job.id,
    job.name,
    job.status,
    job.conclusion,
    job.startedAt,
    job.completedAt,
    csvDuration(job.durationSeconds),
  ];
}

function stepCsvCells(step: StepTiming): Array<string | number | null> {
  return [
    step.stepIndex + 1,
    step.number,
    step.name,
    step.status,
    step.conclusion,
    step.startedAt,
    step.completedAt,
    csvDuration(step.durationSeconds),
  ];
}

/** 当前筛选结果的扁平 CSV；每个可见 step 一行，无可见 step 的 job 保留一行。 */
export function timingToCsv(filteredJobs: readonly FilteredJob[]): string {
  const rows: Array<Array<string | number | null>> = [CSV_HEADERS];

  for (const { job, steps } of filteredJobs) {
    if (steps.length === 0) {
      rows.push(['job', ...jobCsvCells(job), null, null, null, null, null, null, null, null]);
      continue;
    }
    for (const step of steps) {
      rows.push(['step', ...jobCsvCells(job), ...stepCsvCells(step)]);
    }
  }

  return `${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

function serializeTiming(record: TimingRecord) {
  return {
    name: record.name,
    status: record.status,
    conclusion: record.conclusion,
    startedAt: record.startedAt,
    completedAt: record.completedAt,
    durationSeconds: record.durationSeconds,
  };
}

export function timingToJson(filteredJobs: readonly FilteredJob[], filters: TimingFilters = {}): string {
  const jobs = filteredJobs.map(({ job, steps }) => ({
    ...serializeTiming(job),
    jobIndex: job.jobIndex + 1,
    id: job.id,
    failureLocation: getFailureLocation(job),
    steps: steps.map((step) => ({
      ...serializeTiming(step),
      stepIndex: step.stepIndex + 1,
      number: step.number,
    })),
  }));
  const allJobs = filteredJobs.map(({ job }) => job);
  const rows = collectSteps(filteredJobs);

  return `${JSON.stringify({
    format: 'github-actions-run-timing',
    version: 1,
    filters: {
      query: filters.query ?? '',
      conclusion: filters.conclusion ?? 'all',
    },
    summary: {
      jobs: allJobs.length,
      steps: rows.length,
      failedJobs: allJobs.filter((job) => isFailedOutcome(getOutcome(job))).length,
      failedSteps: rows.filter(({ step }) => isFailedOutcome(getOutcome(step))).length,
    },
    jobs,
  }, null, 2)}\n`;
}
