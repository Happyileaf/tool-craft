import { describe, expect, it } from 'vitest';
import { EMPTY_HOST, generateSshConfig, parseSshConfig, type SshHost } from './codec';

const expectOk = <T,>(r: { ok: true; value: T } | { ok: false; error: string }): T => {
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

describe('generateSshConfig', () => {
  it('生成多 Host 块并保持两空格缩进与块间空行', () => {
    const hosts: SshHost[] = [
      {
        ...EMPTY_HOST('a'),
        host: 'prod',
        hostName: '10.0.0.8',
        user: 'deploy',
        port: 2222,
        identityFile: '~/.ssh/id_ed25519',
        comments: ['生产环境跳板机'],
      },
      {
        ...EMPTY_HOST('b'),
        host: '*.internal',
        user: 'ops',
        strictHostKeyChecking: 'accept-new',
      },
    ];
    const text = expectOk(generateSshConfig(hosts));
    expect(text).toBe(
      [
        '# 生产环境跳板机',
        'Host prod',
        '  HostName 10.0.0.8',
        '  User deploy',
        '  Port 2222',
        '  IdentityFile ~/.ssh/id_ed25519',
        '',
        'Host *.internal',
        '  User ops',
        '  Port 22',
        '  IdentityFile ~/.ssh/id_ed25519',
        '  StrictHostKeyChecking accept-new',
        '',
      ].join('\n'),
    );
  });

  it('空数组返回空字符串，空值字段不输出', () => {
    expect(expectOk(generateSshConfig([]))).toBe('');
    const text = expectOk(generateSshConfig([{ ...EMPTY_HOST('x'), host: 'h' }]));
    expect(text).toBe('Host h\n  Port 22\n  IdentityFile ~/.ssh/id_ed25519\n');
    expect(text).not.toContain('User ');
  });

  it('extra 未知指令原样追加', () => {
    const text = expectOk(
      generateSshConfig([
        { ...EMPTY_HOST('x'), host: 'h', extra: [{ key: 'ForwardAgent', value: 'yes' }] },
      ]),
    );
    expect(text).toContain('  ForwardAgent yes');
  });

  it('拒绝缺少 Host 模式、非整数端口与非整数 ServerAliveInterval', () => {
    expect(generateSshConfig([{ ...EMPTY_HOST('x'), host: '   ' }]).ok).toBe(false);
    expect(
      generateSshConfig([{ ...EMPTY_HOST('x'), host: 'h', port: '22/abc' }]).ok,
    ).toBe(false);
    expect(
      generateSshConfig([{ ...EMPTY_HOST('x'), host: 'h', serverAliveInterval: 12.5 }]).ok,
    ).toBe(false);
  });
});

describe('parseSshConfig', () => {
  it('解析多块并还原常用字段（关键字大小写不敏感）', () => {
    const text = [
      '# 生产环境',
      'Host prod',
      '  hostname 10.0.0.8',
      '  User deploy',
      '  Port 2222',
      '  IdentitiesOnly yes',
      '',
      'Host *.internal',
      '  user ops',
    ].join('\n');
    const hosts = expectOk(parseSshConfig(text));
    expect(hosts).toHaveLength(2);
    const [prod, wildcard] = hosts;
    if (!prod || !wildcard) throw new Error('解析块数量不符');
    expect(prod.host).toBe('prod');
    expect(prod.hostName).toBe('10.0.0.8');
    expect(prod.user).toBe('deploy');
    expect(prod.port).toBe('2222');
    expect(prod.identitiesOnly).toBe('yes');
    expect(prod.comments).toEqual(['生产环境']);
    expect(wildcard.user).toBe('ops');
  });

  it('同时支持 key=value 与 key value 两种分隔', () => {
    const hosts = expectOk(
      parseSshConfig('Host eq\nUser=alice\nHostName=host.example\nPort=2200'),
    );
    const host = hosts[0];
    if (!host) throw new Error('应解析出一个 Host 块');
    expect(host.user).toBe('alice');
    expect(host.hostName).toBe('host.example');
    expect(host.port).toBe('2200');
  });

  it('未知指令进入 extra 且不丢失', () => {
    const hosts = expectOk(
      parseSshConfig('Host h\n  ForwardAgent yes\n  LocalForward 8080 localhost:80'),
    );
    const host = hosts[0];
    if (!host) throw new Error('应解析出一个 Host 块');
    expect(host.extra).toEqual([
      { key: 'ForwardAgent', value: 'yes' },
      { key: 'LocalForward', value: '8080 localhost:80' },
    ]);
  });

  it('Host 块前出现指令时报错，Host 缺少模式时报错', () => {
    expect(parseSshConfig('User bob\nHost h').ok).toBe(false);
    expect(parseSshConfig('Host').ok).toBe(false);
    expect(parseSshConfig('novaluekey').ok).toBe(false);
  });

  it('块前注释保留到 comments，块内注释不保留', () => {
    const hosts = expectOk(
      parseSshConfig(['# 块前注释', 'Host h', '  # 块内注释', '  User alice'].join('\n')),
    );
    const host = hosts[0];
    if (!host) throw new Error('应解析出一个 Host 块');
    expect(host.comments).toEqual(['块前注释']);
    expect(host.user).toBe('alice');
  });

  it('round-trip：生成的文本可解析回等价字段', () => {
    const original: SshHost = {
      ...EMPTY_HOST('r'),
      host: 'bastion',
      hostName: 'bastion.example.com',
      user: 'jump',
      port: 2200,
      proxyJump: 'gateway',
      identitiesOnly: 'yes',
      strictHostKeyChecking: 'accept-new',
      serverAliveInterval: 60,
      extra: [{ key: 'ForwardAgent', value: 'yes' }],
    };
    const text = expectOk(generateSshConfig([original]));
    const parsed = expectOk(parseSshConfig(text));
    const host = parsed[0];
    if (!host) throw new Error('round-trip 后应存在一个 Host 块');
    expect(host.host).toBe(original.host);
    expect(host.hostName).toBe(original.hostName);
    expect(host.user).toBe(original.user);
    expect(host.port).toBe(String(original.port));
    expect(host.proxyJump).toBe(original.proxyJump);
    expect(host.identitiesOnly).toBe('yes');
    expect(host.strictHostKeyChecking).toBe('accept-new');
    expect(host.serverAliveInterval).toBe(String(original.serverAliveInterval));
    expect(host.extra).toEqual(original.extra);
  });
});
