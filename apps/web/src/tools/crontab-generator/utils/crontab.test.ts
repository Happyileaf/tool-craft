import { describe, it, expect } from 'vitest';
import {
  createDefaultTask,
  generateCrontab,
  parseCrontab,
  renderTask,
  validateField,
  validateTask,
  type CrontabTask,
  type EnvVar,
} from './crontab';

/** 构造任务的便捷函数，覆盖默认每天 0 点 */
function makeTask(overrides: Partial<CrontabTask> = {}): CrontabTask {
  return { ...createDefaultTask(), id: 't-x', ...overrides };
}

describe('validateField 字段校验', () => {
  it('接受通配符、列表、范围与步长', () => {
    expect(validateField('*/15', 'minute').valid).toBe(true);
    expect(validateField('0,15,30,45', 'minute').valid).toBe(true);
    expect(validateField('9-17', 'hour').valid).toBe(true);
    expect(validateField('MON-FRI', 'dayOfWeek').valid).toBe(true);
    expect(validateField('JAN,JUL', 'month').valid).toBe(true);
  });

  it('拒绝越界取值', () => {
    expect(validateField('60', 'minute').valid).toBe(false);
    expect(validateField('24', 'hour').valid).toBe(false);
    expect(validateField('13', 'month').valid).toBe(false);
    expect(validateField('32', 'dayOfMonth').valid).toBe(false);
  });

  it('拒绝非法步长与反向范围', () => {
    expect(validateField('*/0', 'minute').valid).toBe(false);
    expect(validateField('10-2', 'hour').valid).toBe(false);
    expect(validateField('', 'minute').valid).toBe(false);
  });
});

describe('renderTask / generateCrontab 生成', () => {
  it('每天 02:30 执行备份脚本', () => {
    const task = makeTask({
      minute: '30',
      hour: '2',
      command: '/usr/bin/backup.sh',
    });
    expect(renderTask(task)).toBe('30 2 * * * /usr/bin/backup.sh');
  });

  it('特殊语法与注释正确输出', () => {
    const task = makeTask({
      special: '@reboot',
      command: '/sbin/run.sh',
      comment: '开机启动',
    });
    expect(renderTask(task)).toBe('# 开机启动\n@reboot /sbin/run.sh');
  });

  it('命令为空的任务不输出', () => {
    expect(renderTask(makeTask({ command: '   ' }))).toBe('');
  });

  it('环境变量输出在任务段之前', () => {
    const envVars: EnvVar[] = [
      { id: 'e1', key: 'SHELL', value: '/bin/bash' },
      { id: 'e2', key: 'PATH', value: '/usr/bin:/bin' },
      { id: 'e3', key: '', value: 'ignored' },
    ];
    const tasks = [makeTask({ minute: '0', command: 'echo hi' })];
    const output = generateCrontab(envVars, tasks);
    const lines = output.split('\n');
    expect(lines[0]).toBe('SHELL=/bin/bash');
    expect(lines[1]).toBe('PATH=/usr/bin:/bin');
    expect(output).toContain('0 0 * * * echo hi');
    expect(output).not.toContain('ignored');
  });
});

describe('validateTask 任务校验', () => {
  it('合法任务无错误', () => {
    expect(validateTask(makeTask({ command: 'ls' }))).toEqual([]);
  });

  it('命令为空报错', () => {
    const errors = validateTask(makeTask({ command: '' }));
    expect(errors).toContain('命令不能为空');
  });

  it('特殊语法跳过标准字段校验', () => {
    const errors = validateTask(
      makeTask({ special: '@daily', minute: '99', command: 'ls' }),
    );
    expect(errors).toEqual([]);
  });
});

describe('parseCrontab 解析往返', () => {
  it('解析环境变量、注释与多条任务', () => {
    const text = [
      'SHELL=/bin/bash',
      '',
      '# 备份任务',
      '30 2 * * * /usr/bin/backup.sh',
      '@reboot /sbin/run.sh',
    ].join('\n');
    const { envVars, tasks } = parseCrontab(text);
    expect(envVars).toHaveLength(1);
    expect(envVars[0]?.key).toBe('SHELL');
    expect(tasks).toHaveLength(2);
    expect(tasks[0]?.minute).toBe('30');
    expect(tasks[0]?.comment).toBe('备份任务');
    expect(tasks[1]?.special).toBe('@reboot');
  });

  it('解析后再生成语义等价', () => {
    const original = 'SHELL=/bin/bash\n\n30 2 * * * /usr/bin/backup.sh\n';
    const { envVars, tasks } = parseCrontab(original);
    expect(generateCrontab(envVars, tasks)).toBe(original);
  });

  it('无法识别的行抛出带行号错误', () => {
    expect(() => parseCrontab('not a cron line')).toThrow(/第 1 行/);
  });
});
