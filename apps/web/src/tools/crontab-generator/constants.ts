/**
 * crontab-generator 工具内常量
 */
import type { SpecialSchedule } from './utils/crontab';

/** 五个标准时间字段的键与中文标签 */
export const CRON_FIELDS: { key: string; label: string; hint: string }[] = [
  { key: 'minute', label: '分钟', hint: '0-59' },
  { key: 'hour', label: '小时', hint: '0-23' },
  { key: 'dayOfMonth', label: '日', hint: '1-31' },
  { key: 'month', label: '月', hint: '1-12 / JAN-DEC' },
  { key: 'dayOfWeek', label: '周', hint: '0-7 / MON-SUN' },
];

/** 常用时间粒度快捷填充，命中后写入五个标准字段 */
export const QUICK_SCHEDULES: { label: string; fields: string[] }[] = [
  { label: '每分钟', fields: ['*', '*', '*', '*', '*'] },
  { label: '每 5 分钟', fields: ['*/5', '*', '*', '*', '*'] },
  { label: '每小时整点', fields: ['0', '*', '*', '*', '*'] },
  { label: '每天 0 点', fields: ['0', '0', '*', '*', '*'] },
  { label: '每天 02:30', fields: ['30', '2', '*', '*', '*'] },
  { label: '每周一 9 点', fields: ['0', '9', '*', '*', 'MON'] },
  { label: '每月 1 日 8 点', fields: ['0', '8', '1', '*', '*'] },
  { label: '工作日 9-18 点', fields: ['0', '9-18', '*', '*', 'MON-FRI'] },
];

/** 特殊时间语法选项 */
export const SPECIAL_OPTIONS: { label: string; value: SpecialSchedule | '' }[] = [
  { label: '标准 5 段', value: '' },
  { label: '@reboot（开机）', value: '@reboot' },
  { label: '@yearly（每年）', value: '@yearly' },
  { label: '@annually（每年）', value: '@annually' },
  { label: '@monthly（每月）', value: '@monthly' },
  { label: '@weekly（每周）', value: '@weekly' },
  { label: '@daily（每天）', value: '@daily' },
  { label: '@midnight（午夜）', value: '@midnight' },
  { label: '@hourly（每小时）', value: '@hourly' },
];

/** 工具首次载入时展示的示例 crontab */
export const DEFAULT_CRONTAB = `SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

# 每天凌晨 2:30 执行备份
30 2 * * * /usr/bin/backup.sh
# 每周一 9 点清理临时目录
0 9 * * MON /usr/bin/cleanup.sh
@reboot /sbin/start-service.sh
`;
