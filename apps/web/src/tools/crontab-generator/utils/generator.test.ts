import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TASK,
  generateCrontab,
  validateField,
  validateTasks,
  type CronTask,
} from './generator';

const baseTask = (over: Partial<CronTask> = {}): CronTask => ({
  id: 't1',
  special: '',
  ...DEFAULT_TASK,
  ...over,
});

describe('validateField', () => {
  it('接受合法的星号、数字、列表、范围与步长', () => {
    expect(validateField('minute', '*')).toBeNull();
    expect(validateField('minute', '0,15,30,45')).toBeNull();
    expect(validateField('hour', '9-17')).toBeNull();
    expect(validateField('minute', '*/10')).toBeNull();
    expect(validateField('dayOfMonth', '1-31/2')).toBeNull();
  });

  it('接受月份与星期名称（大小写不敏感）', () => {
    expect(validateField('month', 'JAN,JUL')).toBeNull();
    expect(validateField('dayOfWeek', 'MON-FRI')).toBeNull();
    expect(validateField('dayOfWeek', '0,7')).toBeNull();
  });

  it('拒绝越界、非法步长、未知名称与空值', () => {
    expect(validateField('minute', '60')).not.toBeNull();
    expect(validateField('hour', '24')).not.toBeNull();
    expect(validateField('month', '13')).not.toBeNull();
    expect(validateField('minute', '*/0')).not.toBeNull();
    expect(validateField('month', 'xyz')).not.toBeNull();
    expect(validateField('hour', '5-3')).not.toBeNull();
    expect(validateField('minute', '')).not.toBeNull();
    expect(validateField('minute', '1,,2')).not.toBeNull();
  });
});

describe('validateTasks', () => {
  it('合法任务无问题', () => {
    expect(validateTasks([baseTask()])).toEqual([]);
  });

  it('报告空命令与坏字段，跳过禁用任务', () => {
    const issues = validateTasks([
      baseTask({ id: 'bad', minute: '99', command: '' }),
      baseTask({ id: 'off', enabled: false, minute: '99', command: '' }),
    ]);
    const ids = issues.map((i) => i.taskId);
    expect(ids).toContain('bad');
    expect(ids).not.toContain('off');
  });

  it('特殊字符串模式跳过五字段校验但拒绝未知关键字', () => {
    expect(validateTasks([baseTask({ id: 'ok', special: '@reboot', minute: '99' })])).toEqual([]);
    const issues = validateTasks([baseTask({ id: 'bad', special: '@nope' })]);
    expect(issues.some((i) => i.message.includes('@nope'))).toBe(true);
  });
});

describe('generateCrontab', () => {
  it('空任务输出空字符串', () => {
    expect(generateCrontab([])).toBe('');
  });

  it('拼装环境变量、多任务与注释分区', () => {
    const out = generateCrontab(
      [
        baseTask({ id: 'a', comment: '备份', minute: '0', hour: '9' }),
        baseTask({ id: 'b', special: '@reboot', command: '/opt/start.sh', comment: '开机启动' }),
      ],
      [
        { key: 'SHELL', value: '/bin/bash' },
        { key: 'PATH', value: '/usr/local/bin:/usr/bin' },
      ],
    );
    expect(out).toContain('# ---- 环境变量 ----');
    expect(out).toContain('SHELL=/bin/bash');
    expect(out).toContain('# 备份');
    expect(out).toContain('0 9 * * 1-5 /usr/bin/env bash /opt/jobs/backup.sh');
    expect(out).toContain('@reboot /opt/start.sh');
  });

  it('禁用任务以注释保留，空命令被跳过', () => {
    const out = generateCrontab([
      baseTask({ id: 'off', enabled: false }),
      baseTask({ id: 'empty', command: '   ' }),
    ]);
    expect(out).toContain('# [已禁用]');
    expect(out).not.toContain('empty');
  });
});
