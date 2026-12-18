/** 仅使用虚构占位凭据的批量示例，不包含真实秘密。 */
export const SAMPLE_REMOTE_INPUT = [
  'https://oauth2:demo-token@github.com/acme/widgets.git',
  'ssh://git@gitlab.com/acme/platform/api/widgets.git',
  'git@bitbucket.org:acme/widgets.git',
  'ssh://git@git.example.com:2222/team/widgets.git',
  'git://github.com/acme/widgets.git',
  'not a remote',
].join('\n');
