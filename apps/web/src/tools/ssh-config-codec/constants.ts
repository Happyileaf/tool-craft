import { EMPTY_HOST, type SshHost } from './utils/codec';

let seq = 1;
export const newHostId = () => `host-${seq++}`;

export const SAMPLE_HOSTS: SshHost[] = [
  {
    ...EMPTY_HOST('sample-1'),
    comments: ['生产环境跳板机，经堡垒机登录'],
    host: 'prod-bastion',
    hostName: 'bastion.example.com',
    user: 'deploy',
    port: 2222,
    identityFile: '~/.ssh/id_ed25519',
    identitiesOnly: 'yes',
    proxyJump: 'gateway',
    strictHostKeyChecking: 'accept-new',
    serverAliveInterval: 60,
  },
  {
    ...EMPTY_HOST('sample-2'),
    host: '*.internal',
    user: 'ops',
    strictHostKeyChecking: 'no',
  },
];

export const SAMPLE_CONFIG_TEXT = `# 开发机
Host dev
  HostName 192.168.1.20
  User dev
  Port 22
  IdentityFile ~/.ssh/id_ed25519

Host git.example.com
  User git
  IdentitiesOnly yes
  ForwardAgent yes`;

export const IDENTITIES_OPTIONS = [
  { label: '不设置', value: '' },
  { label: 'yes', value: 'yes' },
  { label: 'no', value: 'no' },
];

export const STRICT_HOST_KEY_OPTIONS = [
  { label: '不设置', value: '' },
  { label: 'accept-new', value: 'accept-new' },
  { label: 'yes', value: 'yes' },
  { label: 'no', value: 'no' },
];
