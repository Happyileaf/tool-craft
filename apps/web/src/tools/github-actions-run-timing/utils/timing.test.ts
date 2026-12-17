import { describe, expect, it } from 'vitest';
import { DEFAULT_SAMPLE_INPUT, getConclusionLabel } from '../constants';
import {
  collectSteps,
  filterJobs,
  formatDuration,
  getFailureLocation,
  getSlowestSteps,
  parseActionsJobs,
  timingToCsv,
  timingToJson,
  type JobTiming,
} from './timing';

function parse(input: unknown): JobTiming[] {
  const text = typeof input === 'string' ? input : JSON.stringify(input);
  const result = parseActionsJobs(text);
  if (!result.ok) throw new Error(result.error);
  return result.report.jobs;
}

function parseError(input: string): string {
  const result = parseActionsJobs(input);
  if (result.ok) throw new Error('预期解析失败，但实际成功。');
  return result.error;
}

function rawJob(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    name: 'Build',
    status: 'completed',
    conclusion: 'success',
    started_at: '2026-12-18T02:00:00Z',
    completed_at: '2026-12-18T02:01:00Z',
    steps: [],
    ...overrides,
  };
}

function rawStep(overrides: Record<string, unknown> = {}) {
  return {
    number: 1,
    name: 'Test',
    status: 'completed',
    conclusion: 'success',
    started_at: '2026-12-18T02:00:10Z',
    completed_at: '2026-12-18T02:00:40Z',
    ...overrides,
  };
}

describe('parseActionsJobs', () => {
  it('解析固定时间差、job/step 顺序和摘要', () => {
    const result = parseActionsJobs(JSON.stringify({
      jobs: [rawJob({
        steps: [
          rawStep(),
          rawStep({ number: 2, name: 'Skip', conclusion: 'skipped', started_at: null, completed_at: null }),
        ],
      })],
    }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const job = result.report.jobs[0]!;
    expect(job.durationSeconds).toBe(60);
    expect(job.steps[0]).toMatchObject({ durationSeconds: 30, startedAt: '2026-12-18T02:00:10Z' });
    expect(job.steps[1]).toMatchObject({ durationSeconds: null, conclusion: 'skipped' });
    expect(result.report.summary).toMatchObject({
      jobs: 1,
      steps: 2,
      successfulJobs: 1,
      failedSteps: 0,
      knownJobDurations: 1,
      totalJobDurationSeconds: 60,
    });
  });

  it('直接接受 jobs 数组，也接受含 total_count 的顶层对象', () => {
    expect(parse([rawJob(), rawJob({ id: 2, name: 'Lint' })])).toHaveLength(2);
    const result = parseActionsJobs(JSON.stringify({ total_count: 1, jobs: [rawJob()] }));
    expect(result.ok).toBe(true);
  });

  it('success、failure、skipped 与缺失 conclusion 均保留原始状态', () => {
    const jobs = parse([
      rawJob(),
      rawJob({ id: 2, conclusion: 'failure' }),
      rawJob({ id: 3, conclusion: 'skipped', started_at: null, completed_at: null }),
      rawJob({ id: 4, conclusion: null, status: 'in_progress', completed_at: null }),
    ]);
    expect(jobs.map((job) => job.conclusion)).toEqual(['success', 'failure', 'skipped', null]);
    expect(jobs[3]?.status).toBe('in_progress');
    expect(jobs[3]?.durationSeconds).toBeNull();
  });

  it('缺失名称、ID、状态或步骤时显示未知所需的 null/占位数据', () => {
    const job = parse([{ steps: null }])[0]!;
    expect(job.name).toBe('未知');
    expect(job.id).toBeNull();
    expect(job.status).toBeNull();
    expect(job.conclusion).toBeNull();
    expect(job.steps).toEqual([]);

    const step = parse([rawJob({ steps: [{}] })])[0]!.steps[0]!;
    expect(step.name).toBe('未知');
    expect(step.number).toBeNull();
    expect(step.startedAt).toBeNull();
    expect(step.completedAt).toBeNull();
    expect(step.durationSeconds).toBeNull();
  });

  it('只有一个时间端点时不猜测耗时', () => {
    const job = parse([rawJob({ completed_at: null })])[0]!;
    expect(job.startedAt).not.toBeNull();
    expect(job.completedAt).toBeNull();
    expect(job.durationSeconds).toBeNull();
  });

  it('非法 JSON、空输入、缺失或错误 jobs 给出可读错误', () => {
    expect(parseError('{')).toContain('不是合法 JSON');
    expect(parseError('  ')).toContain('请粘贴');
    expect(parseError('{}')).toContain('缺少有效的 jobs');
    expect(parseError('{"jobs":{}}')).toContain('jobs');
    expect(parseError('null')).toContain('jobs');
    expect(parseError('{"jobs":[]}')).toContain('为空');
  });

  it('指出错误的 job、step 与 steps 类型路径', () => {
    expect(parseError('[null]')).toContain('jobs[0]');
    const invalidStepsObject = JSON.stringify([rawJob({ steps: {} })]);
    expect(parseError(invalidStepsObject)).toContain('steps');
    const invalidStepEntry = JSON.stringify([rawJob({ steps: [null] })]);
    expect(parseError(invalidStepEntry)).toContain('jobs[0].steps[0]');
  });

  it('无效时间字符串和非字符串时间给出具体字段错误', () => {
    const invalidDate = parseActionsJobs(JSON.stringify([rawJob({ started_at: 'not-a-time' })]));
    expect(invalidDate.ok).toBe(false);
    if (!invalidDate.ok) expect(invalidDate.error).toContain('jobs[0].started_at');

    const invalidStep = parseActionsJobs(JSON.stringify([
      rawJob({ steps: [rawStep({ completed_at: 123 })] }),
    ]));
    expect(invalidStep.ok).toBe(false);
    if (!invalidStep.ok) {
      expect(invalidStep.error).toContain('jobs[0].steps[0].completed_at');
      expect(invalidStep.error).toContain('ISO 时间字符串');
    }
  });

  it('倒置时间被拒绝，不产生负数或 NaN 耗时', () => {
    const result = parseActionsJobs(JSON.stringify([
      rawJob({ steps: [rawStep({ started_at: '2026-12-18T02:01:00Z', completed_at: '2026-12-18T02:00:00Z' })] }),
    ]));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('completed_at 早于 started_at');
  });

  it('支持带时区偏移的 Date.parse 固定时间差', () => {
    const job = parse([rawJob({
      started_at: '2026-12-18T10:00:00+08:00',
      completed_at: '2026-12-18T02:00:42.500Z',
    })])[0]!;
    expect(job.durationSeconds).toBe(42.5);
  });

  it('内置示例可直接解析且包含成功、失败和跳过数据', () => {
    const result = parseActionsJobs(DEFAULT_SAMPLE_INPUT);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.report.jobs).toHaveLength(3);
      expect(result.report.summary.failedJobs).toBe(1);
      expect(result.report.summary.failedSteps).toBe(1);
    }
  });
});

describe('筛选、失败位置与排行', () => {
  function fixture(): JobTiming[] {
    return parse([
      rawJob({
        name: 'Build & Test',
        steps: [
          rawStep({ name: 'Install', completed_at: '2026-12-18T02:00:35Z' }),
          rawStep({ number: 2, name: 'Test', started_at: '2026-12-18T02:01:10Z', completed_at: '2026-12-18T02:02:10Z' }),
          rawStep({ number: 3, name: 'Upload', conclusion: 'skipped', started_at: null, completed_at: null }),
        ],
      }),
      rawJob({
        id: 2,
        name: 'Lint',
        conclusion: 'failure',
        started_at: '2026-12-18T02:00:10Z',
        completed_at: '2026-12-18T02:00:40Z',
        steps: [
          rawStep({ name: 'Checkout', started_at: '2026-12-18T02:00:10Z', completed_at: '2026-12-18T02:00:15Z' }),
          rawStep({ number: 2, name: 'Run linter', conclusion: 'failure', started_at: '2026-12-18T02:00:15Z', completed_at: '2026-12-18T02:00:40Z' }),
        ],
      }),
    ]);
  }

  it('按 job 或 step 名称搜索，step 命中时保留所属 job 上下文', () => {
    const jobs = fixture();
    const byJob = filterJobs(jobs, { query: 'lint' });
    expect(byJob).toHaveLength(1);
    expect(byJob[0]!.steps).toHaveLength(2);

    const byStep = filterJobs(jobs, { query: 'run linter' });
    expect(byStep).toHaveLength(1);
    expect(byStep[0]!.job.name).toBe('Lint');
    expect(byStep[0]!.steps.map((step) => step.name)).toEqual(['Run linter']);
  });

  it('按结论筛选 step，并保留只有 job 级失败的记录', () => {
    const jobs = fixture();
    const failed = filterJobs(jobs, { conclusion: 'failure' });
    expect(collectSteps(failed).map(({ step }) => step.name)).toEqual(['Run linter']);

    const skipped = filterJobs(jobs, { conclusion: 'skipped' });
    expect(collectSteps(skipped).map(({ step }) => step.name)).toEqual(['Upload']);

    const jobOnly = parse([rawJob({ conclusion: 'failure', steps: [rawStep({ conclusion: 'success' })] })]);
    const filtered = filterJobs(jobOnly, { conclusion: 'failure' });
    expect(filtered).toHaveLength(1);
    expect(filtered[0]!.steps).toEqual([]);
  });

  it('搜索与结论组合，无匹配时返回空数组', () => {
    const filtered = filterJobs(fixture(), { query: 'test', conclusion: 'success' });
    expect(collectSteps(filtered).map(({ step }) => step.name)).toEqual(['Test']);
    expect(filterJobs(fixture(), { query: '不存在' })).toEqual([]);
    expect(filterJobs(fixture(), { query: 'test', conclusion: 'failure' })).toEqual([]);
  });

  it('失败位置指出 step 编号和名称；无失败 step 时说明 Job 级失败', () => {
    const jobs = fixture();
    expect(getFailureLocation(jobs[1]!)).toBe('#2 Run linter');
    const jobOnly = parse([rawJob({ conclusion: 'failure', steps: [rawStep()] })])[0]!;
    expect(getFailureLocation(jobOnly)).toBe('Job 级失败，未找到失败 step');
    expect(getFailureLocation(jobs[0]!)).toBe('—');
  });

  it('最慢 step 按耗时降序，同耗时按原始顺序，未知耗时不按 0 参与', () => {
    const jobs = fixture();
    const rows = collectSteps(filterJobs(jobs));
    const slowest = getSlowestSteps(rows, 3);
    expect(slowest.map(({ step }) => step.name)).toEqual(['Test', 'Install', 'Run linter']);
    expect(slowest[0]!.step.durationSeconds).toBe(60);
    expect(slowest[1]!.step.durationSeconds).toBe(slowest[2]!.step.durationSeconds);
    expect(getSlowestSteps(rows, 100).some(({ step }) => step.name === 'Upload')).toBe(false);
    expect(getSlowestSteps(rows, 0)).toEqual([]);
  });
});

describe('展示与导出', () => {
  it('格式化秒、分钟和小时，未知或非法耗时不显示 NaN/负数', () => {
    expect(formatDuration(5)).toBe('5 秒');
    expect(formatDuration(60)).toBe('1 分');
    expect(formatDuration(125)).toBe('2 分 5 秒');
    expect(formatDuration(3661)).toBe('1 小时 1 分 1 秒');
    expect(formatDuration(null)).toBe('未知');
    expect(formatDuration(Number.NaN)).toBe('未知');
    expect(formatDuration(-1)).toBe('未知');
  });

  it('未知结论及原型链键原样展示，不读取继承属性', () => {
    expect(getConclusionLabel('__proto__')).toBe('__proto__');
    expect(getConclusionLabel('constructor')).toBe('constructor');
    expect(getConclusionLabel('success')).toBe('成功');
  });

  it('CSV 转义逗号、双引号和换行，并使用 CRLF 与固定表头', () => {
    const jobs = parse([rawJob({
      name: 'Build, "main"',
      steps: [rawStep({ name: 'Test\nunit', conclusion: 'failure' })],
    })]);
    const csv = timingToCsv(filterJobs(jobs));
    expect(csv.startsWith('record_type,job_index,job_id,job_name')).toBe(true);
    expect(csv).toContain('"Build, ""main"""');
    expect(csv).toContain('"Test\nunit"');
    expect(csv).toContain('\r\n');
    expect(csv).not.toContain('NaN');
  });

  it('CSV 防公式注入且只处理字符串，负数 ID 不加文本前缀', () => {
    const cases = [
      { id: -1, name: '=2+2', expectedId: '-1', expectedName: "'=2+2" },
      { id: -2, name: '+cmd', expectedId: '-2', expectedName: "'+cmd" },
      { id: -3, name: '-cmd', expectedId: '-3', expectedName: "'-cmd" },
      { id: -4, name: '@cmd', expectedId: '-4', expectedName: "'@cmd" },
      { id: '  =2+2', name: 'Leading', expectedId: "'  =2+2", expectedName: 'Leading' },
      {
        id: -6,
        name: '=2+2,"quoted"',
        expectedId: '-6',
        expectedName: '"\'=2+2,""quoted"""',
      },
    ];
    const jobs = parse(cases.map(({ id, name }) => rawJob({ id, name, steps: [] })));
    const lines = timingToCsv(filterJobs(jobs)).trimEnd().split('\r\n');

    expect(lines).toHaveLength(cases.length + 1);
    cases.forEach(({ expectedId, expectedName }, index) => {
      expect(lines[index + 1]).toContain(`job,${index + 1},${expectedId},${expectedName},`);
    });
  });

  it('CSV 为没有可见 step 的 job 保留一行，未知时间和耗时明确标记', () => {
    const jobs = parse([rawJob({ name: 'Skipped', conclusion: 'skipped', started_at: null, completed_at: null })]);
    const csv = timingToCsv(filterJobs(jobs, { conclusion: 'skipped' }));
    const lines = csv.trimEnd().split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[1]!.startsWith('job,1,1,Skipped')).toBe(true);
    expect(lines[1]).toContain('未知');
  });

  it('JSON 导出包含筛选条件、摘要、原始时间和 step 明细，且可重新解析', () => {
    const jobs = parse([rawJob({
      steps: [rawStep({ name: 'Keep' }), rawStep({ name: 'Drop', conclusion: 'skipped' })],
    })]);
    const filtered = filterJobs(jobs, { query: 'keep', conclusion: 'success' });
    const json = timingToJson(filtered, { query: 'keep', conclusion: 'success' });
    const exported = JSON.parse(json) as {
      filters: Record<string, string>;
      summary: { jobs: number; steps: number };
      jobs: Array<{ name: string; steps: Array<{ name: string; durationSeconds: number }> }>;
    };
    expect(exported.filters).toEqual({ query: 'keep', conclusion: 'success' });
    expect(exported.summary).toMatchObject({ jobs: 1, steps: 1 });
    expect(exported.jobs[0]!.steps).toHaveLength(1);
    expect(exported.jobs[0]!.steps[0]).toMatchObject({ name: 'Keep', durationSeconds: 30 });
    expect(json).toContain('startedAt');
    expect(json).not.toContain('jobIndex":0');
  });
});
