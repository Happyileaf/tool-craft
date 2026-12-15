/**
 * crontab 文件拼装与五字段校验（纯字符串/规则，不解析表达式运行时间）。
 */

export type CronFieldName = 'minute' | 'hour' | 'dayOfMonth' | 'month' | 'dayOfWeek';

export interface CronTask {
  id: string;
  /** 特殊字符串（@reboot 等）；非空时覆盖五个时间字段 */
  special?: string;
  minute: string;
  hour: string;
  dayOfMonth: string;
  month: string;
  dayOfWeek: string;
  command: string;
  comment?: string;
  enabled: boolean;
}

export interface EnvVar {
  key: string;
  value: string;
}

export interface FieldIssue {
  taskId: string;
  field: CronFieldName | 'command';
  message: string;
}

export const SPECIAL_STRINGS = [
  '@reboot',
  '@yearly',
  '@annually',
  '@monthly',
  '@weekly',
  '@daily',
  '@midnight',
  '@hourly',
] as const;

const FIELD_RANGES: Record<CronFieldName, { min: number; max: number; names?: Record<string, number> }> = {
  minute: { min: 0, max: 59 },
  hour: { min: 0, max: 23 },
  dayOfMonth: { min: 1, max: 31 },
  month: {
    min: 1,
    max: 12,
    names: {
      jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
      jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
    },
  },
  dayOfWeek: {
    min: 0,
    max: 7,
    names: {
      sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6,
    },
  },
};

/** 校验单个时间字段，返回错误信息（null 表示合法） */
export function validateField(field: CronFieldName, raw: string): string | null {
  const value = raw.trim();
  if (!value) return '字段不能为空';
  const { min, max, names } = FIELD_RANGES[field];

  for (const part of value.split(',')) {
    const token = part.trim().toLowerCase();
    if (!token) return '逗号列表中存在空片段';

    // 步长 */n 或 a-b/n
    const stepMatch = /^(.+)\/(\d+)$/.exec(token);
    const base = stepMatch && stepMatch[1] ? stepMatch[1] : token;
    const step = stepMatch && stepMatch[2] ? parseInt(stepMatch[2], 10) : null;
    if (step !== null && step <= 0) return '步长必须是正整数';

    const err = validateBase(base, min, max, names ?? {});
    if (err) return err;
  }
  return null;
}

function validateBase(base: string, min: number, max: number, names: Record<string, number>): string | null {
  if (base === '*') return null;
  // 范围 a-b
  const rangeMatch = /^([\w*]+)-([\w*]+)$/.exec(base);
  if (rangeMatch && rangeMatch[1] && rangeMatch[2]) {
    const start = resolveNumber(rangeMatch[1], names);
    const end = resolveNumber(rangeMatch[2], names);
    if (start === null || end === null) return '范围端点不是合法数字或名称';
    if (start < min || start > max || end < min || end > max) return `数值超出范围 ${min}–${max}`;
    if (start > end) return '范围起点不能大于终点';
    return null;
  }
  const num = resolveNumber(base, names);
  if (num === null) return '不是合法的数字或名称';
  if (num < min || num > max) return `数值超出范围 ${min}–${max}`;
  return null;
}

function resolveNumber(token: string, names: Record<string, number>): number | null {
  if (/^\d+$/.test(token)) return parseInt(token, 10);
  return names[token.toLowerCase()] ?? null;
}

/** 校验全部任务，返回字段级问题列表 */
export function validateTasks(tasks: CronTask[]): FieldIssue[] {
  const issues: FieldIssue[] = [];
  for (const task of tasks) {
    if (!task.enabled) continue;
    if (task.special) {
      if (!SPECIAL_STRINGS.includes(task.special as (typeof SPECIAL_STRINGS)[number])) {
        issues.push({ taskId: task.id, field: 'command', message: `未知特殊字符串：${task.special}` });
      }
    } else {
      const fields: Array<[CronFieldName, string]> = [
        ['minute', task.minute],
        ['hour', task.hour],
        ['dayOfMonth', task.dayOfMonth],
        ['month', task.month],
        ['dayOfWeek', task.dayOfWeek],
      ];
      for (const [name, val] of fields) {
        const err = validateField(name, val);
        if (err) issues.push({ taskId: task.id, field: name, message: err });
      }
    }
    if (!task.command.trim()) {
      issues.push({ taskId: task.id, field: 'command', message: '命令不能为空' });
    }
  }
  return issues;
}

/** 生成完整 crontab 文本；禁用任务以注释形式保留 */
export function generateCrontab(tasks: CronTask[], envVars: EnvVar[] = []): string {
  const blocks: string[] = [];

  const validEnv = envVars.filter((e) => e.key.trim());
  if (validEnv.length) {
    blocks.push(
      ['# ---- 环境变量 ----', ...validEnv.map((e) => `${e.key.trim()}=${e.value}`)].join('\n'),
    );
  }

  const validTasks = tasks.filter((t) => t.command.trim());
  for (const task of validTasks) {
    const lines: string[] = [];
    if (task.comment?.trim()) lines.push(`# ${task.comment.trim()}`);
    const schedule = task.special
      ? task.special
      : [task.minute, task.hour, task.dayOfMonth, task.month, task.dayOfWeek]
          .map((s) => s.trim())
          .join(' ');
    const line = `${schedule} ${task.command.trim()}`;
    lines.push(task.enabled ? line : `# [已禁用] ${line}`);
    blocks.push(lines.join('\n'));
  }

  return blocks.length ? blocks.join('\n\n') + '\n' : '';
}

export const DEFAULT_TASK: Omit<CronTask, 'id'> = {
  minute: '0',
  hour: '9',
  dayOfMonth: '*',
  month: '*',
  dayOfWeek: '1-5',
  command: '/usr/bin/env bash /opt/jobs/backup.sh',
  comment: '工作日 09:00 执行备份',
  enabled: true,
};
