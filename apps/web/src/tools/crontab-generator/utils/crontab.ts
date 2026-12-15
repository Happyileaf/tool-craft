/**
 * crontab 文件生成 / 解析 / 校验纯函数集合。
 * 支持标准 5 段表达式（分 时 日 月 周）、@ 特殊时间语法、环境变量段与注释，
 * 全部为本地字符串规则处理，不触碰 DOM / React，也不发起任何网络请求。
 */

/** 特殊时间语法（@reboot 等）到说明的映射 */
export const SPECIAL_SCHEDULES = [
  '@reboot',
  '@yearly',
  '@annually',
  '@monthly',
  '@weekly',
  '@daily',
  '@midnight',
  '@hourly',
] as const;

/** 特殊时间语法类型 */
export type SpecialSchedule = (typeof SPECIAL_SCHEDULES)[number];

/** 单条 crontab 计划任务 */
export interface CrontabTask {
  /** 行内唯一标识，便于 UI 增删与排序 */
  id: string;
  /** 特殊时间语法；非空时忽略下面五个标准字段 */
  special: SpecialSchedule | '';
  /** 分钟字段原始文本（0-59） */
  minute: string;
  /** 小时字段原始文本（0-23） */
  hour: string;
  /** 日字段原始文本（1-31） */
  dayOfMonth: string;
  /** 月字段原始文本（1-12，支持 JAN-DEC 别名） */
  month: string;
  /** 周字段原始文本（0-7，支持 MON-SUN 别名） */
  dayOfWeek: string;
  /** 要执行的命令 */
  command: string;
  /** 可选注释，输出为任务上方的 # 行 */
  comment: string;
}

/** 环境变量键值对（输出为 NAME=value） */
export interface EnvVar {
  /** 行内唯一标识 */
  id: string;
  /** 变量名 */
  key: string;
  /** 变量值 */
  value: string;
}

/** 单字段校验结果 */
export interface FieldValidation {
  /** 是否合法 */
  valid: boolean;
  /** 不合法时的错误说明 */
  message?: string;
}

/** 五个标准字段的取值范围与别名定义 */
interface FieldSpec {
  label: string;
  min: number;
  max: number;
  aliases?: Record<string, number>;
}

/** 标准字段顺序与取值范围 */
const FIELD_SPECS: Record<
  Exclude<keyof CrontabTask, 'id' | 'special' | 'command' | 'comment'>,
  FieldSpec
> = {
  minute: { label: '分钟', min: 0, max: 59 },
  hour: { label: '小时', min: 0, max: 23 },
  dayOfMonth: { label: '日', min: 1, max: 31 },
  month: {
    label: '月',
    min: 1,
    max: 12,
    aliases: {
      JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6,
      JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12,
    },
  },
  dayOfWeek: {
    label: '周',
    min: 0,
    max: 7,
    aliases: {
      SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6,
    },
  },
};

let idSequence = 0;

/**
 * 生成一个进程内递增的短 ID（仅用于 UI key）
 *
 * @returns 形如 `t-1` 的唯一标识
 */
export function createId(prefix = 't'): string {
  idSequence += 1;
  return `${prefix}-${idSequence}`;
}

/**
 * 创建一条默认计划任务（默认每天 0 点）
 *
 * @returns 带默认值的新任务
 */
export function createDefaultTask(): CrontabTask {
  return {
    id: createId(),
    special: '',
    minute: '0',
    hour: '0',
    dayOfMonth: '*',
    month: '*',
    dayOfWeek: '*',
    command: '',
    comment: '',
  };
}

/**
 * 创建一条默认环境变量
 *
 * @returns 带空值的新环境变量
 */
export function createDefaultEnvVar(): EnvVar {
  return { id: createId('e'), key: '', value: '' };
}

/**
 * 解析单个逗号分隔项，支持星号、数字、a-b 范围、星号斜杠 n 与范围斜杠 n 步长
 *
 * @param token - 逗号分隔后的单项
 * @param spec - 字段取值范围与别名
 * @returns 该项展开后的取值数组
 * @throws 语法或范围非法时抛出带字段名的错误
 */
function resolveToken(token: string, spec: FieldSpec): number[] {
  const upper = token.toUpperCase();
  const stepMatch = upper.match(/^(.+)\/(\d+)$/);
  let rangePart = upper;
  let step = 1;

  if (stepMatch) {
    rangePart = stepMatch[1] ?? upper;
    step = Number(stepMatch[2]);
    if (!Number.isInteger(step) || step <= 0) {
      throw new Error(`${spec.label}字段步长必须为正整数`);
    }
  }

  let start: number;
  let end: number;

  if (rangePart === '*') {
    start = spec.min;
    end = spec.max;
  } else if (rangePart.includes('-')) {
    const [rawStart, rawEnd] = rangePart.split('-');
    start = resolveValue(rawStart ?? '', spec);
    end = resolveValue(rawEnd ?? '', spec);
    if (start > end) {
      throw new Error(`${spec.label}字段范围起点不能大于终点：${token}`);
    }
  } else {
    const value = resolveValue(rangePart, spec);
    if (stepMatch) {
      // 单值带步长（如 5/10）按从该值到字段上限处理
      start = value;
      end = spec.max;
    } else {
      return [value];
    }
  }

  const values: number[] = [];
  for (let current = start; current <= end; current += step) {
    values.push(current);
  }
  return values;
}

/**
 * 解析单个数值或别名，校验是否落在字段范围内
 *
 * @param raw - 原始文本
 * @param spec - 字段定义
 * @returns 归一化后的数值
 * @throws 非数字、未知别名或越界时抛出错误
 */
function resolveValue(raw: string, spec: FieldSpec): number {
  const trimmed = raw.trim();
  if (trimmed === '') {
    throw new Error(`${spec.label}字段存在空值`);
  }
  const aliasValue = spec.aliases?.[trimmed];
  const value = aliasValue ?? Number(trimmed);
  if (!Number.isInteger(value)) {
    throw new Error(`${spec.label}字段含非法取值：${raw}`);
  }
  if (value < spec.min || value > spec.max) {
    throw new Error(`${spec.label}字段取值 ${value} 超出范围 ${spec.min}-${spec.max}`);
  }
  return value;
}

/**
 * 校验一个标准时间字段
 *
 * @param raw - 字段原始文本
 * @param field - 字段键名
 * @returns 校验结果
 */
export function validateField(
  raw: string,
  field: keyof typeof FIELD_SPECS,
): FieldValidation {
  const spec = FIELD_SPECS[field];
  if (raw.trim() === '') {
    return { valid: false, message: `${spec.label}字段不能为空` };
  }
  try {
    const tokens = raw.split(',');
    tokens.forEach((token) => resolveToken(token.trim(), spec));
    return { valid: true };
  } catch (caught) {
    return {
      valid: false,
      message: caught instanceof Error ? caught.message : `${spec.label}字段非法`,
    };
  }
}

/**
 * 校验单条任务的时间表达式与命令
 *
 * @param task - 待校验任务
 * @returns 错误信息数组，空数组表示合法
 */
export function validateTask(task: CrontabTask): string[] {
  const errors: string[] = [];

  if (task.special) {
    if (!SPECIAL_SCHEDULES.includes(task.special)) {
      errors.push(`不支持的特殊时间语法：${task.special}`);
    }
  } else {
    (['minute', 'hour', 'dayOfMonth', 'month', 'dayOfWeek'] as const).forEach(
      (field) => {
        const result = validateField(task[field], field);
        if (!result.valid && result.message) {
          errors.push(result.message);
        }
      },
    );
  }

  if (task.command.trim() === '') {
    errors.push('命令不能为空');
  }
  return errors;
}

/**
 * 把单条任务渲染为 crontab 文本行（可能含注释行）
 *
 * @param task - 任务
 * @returns 文本行；命令为空时返回空字符串
 */
export function renderTask(task: CrontabTask): string {
  if (task.command.trim() === '') {
    return '';
  }
  const lines: string[] = [];
  if (task.comment.trim()) {
    task.comment
      .split('\n')
      .forEach((line) => lines.push(`# ${line.trim()}`));
  }
  const schedule = task.special
    ? task.special
    : [
        task.minute.trim(),
        task.hour.trim(),
        task.dayOfMonth.trim(),
        task.month.trim(),
        task.dayOfWeek.trim(),
      ].join(' ');
  lines.push(`${schedule} ${task.command.trim()}`);
  return lines.join('\n');
}

/**
 * 生成完整 crontab 文件文本
 *
 * @param envVars - 环境变量列表（key 非空者输出）
 * @param tasks - 计划任务列表（命令非空者输出）
 * @returns 可直接安装的 crontab 文本
 */
export function generateCrontab(envVars: EnvVar[], tasks: CrontabTask[]): string {
  const sections: string[] = [];

  const envLines = envVars
    .filter((item) => item.key.trim() !== '')
    .map((item) => `${item.key.trim()}=${item.value}`);
  if (envLines.length > 0) {
    sections.push(envLines.join('\n'));
  }

  const taskLines = tasks
    .map(renderTask)
    .filter((line) => line !== '');
  if (taskLines.length > 0) {
    sections.push(taskLines.join('\n'));
  }

  return sections.length > 0 ? `${sections.join('\n\n')}\n` : '';
}

/**
 * 判断一行是否为特殊时间语法
 *
 * @param token - 行首 token
 * @returns 是否为受支持的 @ 语法
 */
function isSpecial(token: string): token is SpecialSchedule {
  return (SPECIAL_SCHEDULES as readonly string[]).includes(token);
}

/**
 * 解析 crontab 文本，拆回环境变量与任务列表
 *
 * @param text - 完整 crontab 文本
 * @returns 结构化的环境变量与任务
 * @throws 遇到无法识别的 5 段 / 特殊语法行时抛出错误并带行号
 */
export function parseCrontab(text: string): { envVars: EnvVar[]; tasks: CrontabTask[] } {
  const envVars: EnvVar[] = [];
  const tasks: CrontabTask[] = [];
  let pendingComment = '';

  const lines = text.split('\n');
  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (line === '') {
      return;
    }
    if (line.startsWith('#')) {
      pendingComment = pendingComment
        ? `${pendingComment}\n${line.slice(1).trim()}`
        : line.slice(1).trim();
      return;
    }

    const envMatch = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (envMatch && !line.startsWith('@')) {
      envVars.push({
        id: createId('e'),
        key: envMatch[1] ?? '',
        value: envMatch[2] ?? '',
      });
      return;
    }

    const parts = line.split(/\s+/);
    if (isSpecial(parts[0] ?? '')) {
      const command = parts.slice(1).join(' ');
      tasks.push({
        id: createId(),
        special: parts[0] as SpecialSchedule,
        minute: '*',
        hour: '*',
        dayOfMonth: '*',
        month: '*',
        dayOfWeek: '*',
        command,
        comment: pendingComment,
      });
      pendingComment = '';
      return;
    }

    if (parts.length < 6) {
      throw new Error(`第 ${index + 1} 行无法识别：${line}`);
    }
    const [minute, hour, dayOfMonth, month, dayOfWeek, ...commandParts] = parts;
    tasks.push({
      id: createId(),
      special: '',
      minute: minute ?? '*',
      hour: hour ?? '*',
      dayOfMonth: dayOfMonth ?? '*',
      month: month ?? '*',
      dayOfWeek: dayOfWeek ?? '*',
      command: commandParts.join(' '),
      comment: pendingComment,
    });
    pendingComment = '';
  });

  return { envVars, tasks };
}
