export const FIELD_META: Array<{
  name: 'minute' | 'hour' | 'dayOfMonth' | 'month' | 'dayOfWeek';
  label: string;
  hint: string;
}> = [
  { name: 'minute', label: '分', hint: '0–59' },
  { name: 'hour', label: '时', hint: '0–23' },
  { name: 'dayOfMonth', label: '日', hint: '1–31' },
  { name: 'month', label: '月', hint: '1–12 或 JAN–DEC' },
  { name: 'dayOfWeek', label: '周', hint: '0–7 或 SUN–SAT' },
];

export const SPECIAL_OPTIONS = [
  { label: '标准五字段', value: '' },
  { label: '@reboot（开机一次）', value: '@reboot' },
  { label: '@yearly / @annually', value: '@yearly' },
  { label: '@monthly', value: '@monthly' },
  { label: '@weekly', value: '@weekly' },
  { label: '@daily / @midnight', value: '@daily' },
  { label: '@hourly', value: '@hourly' },
];

export const COMMON_ENV: Array<{ key: string; value: string }> = [
  { key: 'SHELL', value: '/bin/bash' },
  { key: 'PATH', value: '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin' },
  { key: 'MAILTO', value: 'root' },
];
