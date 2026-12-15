export const WWW_OPTIONS = [
  { label: '不处理', value: 'off' },
  { label: '强制去除 www', value: 'remove' },
  { label: '强制添加 www', value: 'add' },
] as const;

export const XFRAME_OPTIONS = [
  { label: '不设置', value: '' },
  { label: 'DENY', value: 'DENY' },
  { label: 'SAMEORIGIN', value: 'SAMEORIGIN' },
] as const;

export const REFERRER_POLICIES = [
  'no-referrer',
  'no-referrer-when-downgrade',
  'origin',
  'origin-when-cross-origin',
  'same-origin',
  'strict-origin',
  'strict-origin-when-cross-origin',
  'unsafe-url',
] as const;

export const COMMON_DENY_FILES = ['.env', '.htaccess', '.git', 'composer.json', 'package.json'];
