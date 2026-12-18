export interface GitRemoteSample {
  label: string;
  value: string;
}

/** 所有样例均使用保留的示例域名；凭据样例使用虚构值。 */
export const GIT_REMOTE_SAMPLES: GitRemoteSample[] = [
  {
    label: 'HTTPS + token',
    value: 'https://oauth2:ghp_exampleToken123456@git.example.com:8443/acme/platform/backend.git',
  },
  {
    label: 'SSH + 端口',
    value: 'ssh://git@git.example.com:2222/acme/platform/backend.git',
  },
  {
    label: 'SCP-like',
    value: 'git@github.com:acme/platform/backend.git',
  },
  {
    label: '无 .git',
    value: 'https://gitlab.example.com/acme/group/subgroup/backend',
  },
  {
    label: 'git://',
    value: 'git://git.example.com/acme/backend.git',
  },
];

export const DEFAULT_GIT_REMOTE = GIT_REMOTE_SAMPLES[2]!.value;

export const LOCAL_PRIVACY_NOTE =
  '仅在当前浏览器页面解析，不执行 git、不连接远端，也不会验证仓库或凭据。原始输入只保留在上方输入框；报告与复制结果均使用脱敏数据。';
