export const NETRC_DEFAULT_SAMPLE_INPUT = [
  '# .netrc 示例，所有主机、账号和密码均为虚构值',
  'machine api.example.test',
  '  login demo-user',
  '  password example-password',
  '  account demo-account',
  '',
  'default',
  '  login fallback-user',
  '  password fallback-password',
  '',
  'machine api.example.test login second-user password another-example-password',
  '',
  'macdef upload-docs',
  '  cd /docs',
  '  put report.html',
  '  quit',
  '',
  'machine legacy.example.test login old-user',
  '  password "p@ss#word\\"demo"',
].join('\n');

export type NetrcFilter = 'all' | 'issues' | 'error' | 'warning';

export const NETRC_FILTER_OPTIONS: Array<{ value: NetrcFilter; label: string }> = [
  { value: 'all', label: '全部记录' },
  { value: 'issues', label: '仅看有问题的记录' },
  { value: 'error', label: '仅看错误' },
  { value: 'warning', label: '仅看警告' },
];
