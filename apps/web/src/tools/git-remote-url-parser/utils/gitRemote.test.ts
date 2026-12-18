import { describe, expect, it } from 'vitest';
import {
  parseGitRemote,
  serializeGitRemoteReport,
  type GitRemoteReport,
} from './gitRemote';

function expectNoSecret(report: GitRemoteReport, secrets: string[], raw: string): void {
  const serialized = serializeGitRemoteReport(report);
  const values = JSON.stringify(report);

  expect(serialized).not.toContain(raw);
  expect(values).not.toContain(raw);
  expect(serialized).not.toMatch(/"(?:credentials?|token|password|secret|rawInput|originalInput)"\s*:/i);

  for (const secret of secrets) {
    expect(secret.length).toBeGreaterThan(0);
    expect(serialized).not.toContain(secret);
    expect(values).not.toContain(secret);
    expect(report.redactedRemote).not.toContain(secret);
    expect(report.webUrl ?? '').not.toContain(secret);
  }
}

describe('parseGitRemote · HTTP(S)', () => {
  it.each([
    [
      'https://git.example.com/acme/backend.git',
      {
        protocol: 'https',
        username: null,
        host: 'git.example.com',
        port: null,
        owner: 'acme',
        namespace: 'acme',
        subgroups: [],
        repository: 'backend',
        hasGitSuffix: true,
        webUrl: 'https://git.example.com/acme/backend',
        redactedRemote: 'https://git.example.com/acme/backend.git',
      },
    ],
    [
      'http://gitlab.local:8080/group/sub/team/repo',
      {
        protocol: 'http',
        username: null,
        host: 'gitlab.local',
        port: 8080,
        owner: 'group',
        namespace: 'group/sub/team',
        subgroups: ['sub', 'team'],
        repository: 'repo',
        hasGitSuffix: false,
        webUrl: 'http://gitlab.local:8080/group/sub/team/repo',
      },
    ],
    [
      'https://git.example.com/acme/repo/',
      {
        repository: 'repo',
        hasGitSuffix: false,
        webUrl: 'https://git.example.com/acme/repo',
      },
    ],
  ])('解析 %s', (input, expected) => {
    expect(parseGitRemote(input)).toMatchObject(expected);
  });

  it('保留 self-hosted 端口并生成不含凭据的 Web URL', () => {
    const raw = 'https://alice:unique-password@Git.Example.COM:8443/owner/sub/repo.git';
    const report = parseGitRemote(raw);
    expect(report).toMatchObject({
      host: 'git.example.com',
      port: 8443,
      username: '***',
      usernameMasked: true,
      hasUserinfo: true,
      redactionApplied: true,
      webUrl: 'https://git.example.com:8443/owner/sub/repo',
      redactedRemote: 'https://***:***@git.example.com:8443/owner/sub/repo.git',
    });
    expectNoSecret(report, ['alice', 'unique-password'], raw);
  });

  it('HTTP 仅带用户名时也按可能为 token 处理，默认屏蔽', () => {
    const raw = 'https://ghp_onlyAToken@github.com/acme/repo.git';
    const report = parseGitRemote(raw);
    expect(report.username).toBe('***');
    expect(report.redactedRemote).toBe('https://***@github.com/acme/repo.git');
    expect(report.webUrl).toBe('https://github.com/acme/repo');
    expectNoSecret(report, ['ghp_onlyAToken'], raw);
  });

  it('处理编码后的用户名和密码，但不解码暴露密码', () => {
    const raw = 'https://p%40ss.user:p%40ss%3Aword%2F123@git.example.com/acme/repo.git';
    const report = parseGitRemote(raw);
    expect(report.redactedRemote).toBe('https://***:***@git.example.com/acme/repo.git');
    expect(report.username).toBe('***');
    expectNoSecret(report, ['p%40ss.user', 'p%40ss%3Aword%2F123', 'p@ss.user', 'p@ss:word/123'], raw);
  });

  it('接受空用户名形式的 token 或密码并屏蔽整段 userinfo', () => {
    const raw = 'https://:token-secret@git.example.com/acme/repo.git';
    const report = parseGitRemote(raw);
    expect(report.username).toBe('***');
    expect(report.redactedRemote).toBe('https://***:***@git.example.com/acme/repo.git');
    expectNoSecret(report, ['token-secret'], raw);
  });
});

describe('parseGitRemote · SSH、SCP-like 与 git 协议', () => {
  it('解析 ssh://user@host:port 并保留普通 SSH 用户名，不臆造 Web 协议', () => {
    const report = parseGitRemote('ssh://git@git.example.com:2222/acme/group/repo.git');
    expect(report).toMatchObject({
      protocol: 'ssh',
      username: 'git',
      usernameMasked: false,
      host: 'git.example.com',
      port: 2222,
      owner: 'acme',
      namespace: 'acme/group',
      subgroups: ['group'],
      repository: 'repo',
      hasGitSuffix: true,
      webUrl: null,
      redactedRemote: 'ssh://git@git.example.com:2222/acme/group/repo.git',
    });
  });

  it('解析不带用户名和端口的 ssh:// 地址', () => {
    expect(parseGitRemote('ssh://git.example.com/acme/repo.git')).toMatchObject({
      protocol: 'ssh',
      username: null,
      port: null,
      webUrl: null,
      redactedRemote: 'ssh://git.example.com/acme/repo.git',
    });
  });

  it('SSH URL 中的密码同样必须脱敏且不进入报告', () => {
    const raw = 'ssh://deploy:ssh-password@git.example.com/acme/repo.git';
    const report = parseGitRemote(raw);
    expect(report).toMatchObject({
      username: 'deploy',
      redactionApplied: true,
      redactedRemote: 'ssh://deploy:***@git.example.com/acme/repo.git',
      webUrl: null,
    });
    expectNoSecret(report, ['ssh-password'], raw);
  });

  it.each([
    ['git@github.com:acme/repo.git', 'git', 'github.com', 'acme/repo.git'],
    ['github.com:acme/group/sub/repo', null, 'github.com', 'acme/group/sub/repo'],
    ['deploy@git.example.com:acme/repo.git', 'deploy', 'git.example.com', 'acme/repo.git'],
  ])('解析 SCP-like：%s', (raw, username, host, path) => {
    const report = parseGitRemote(raw);
    expect(report).toMatchObject({
      protocol: 'scp-like',
      username,
      host,
      port: null,
      repository: 'repo',
      webUrl: null,
      redactedRemote: `${username === null ? '' : `${username}@`}${host}:${path}`,
    });
  });

  it('解析 git://，但不生成 Web URL', () => {
    const report = parseGitRemote('git://git.example.com:9418/acme/repo.git');
    expect(report).toMatchObject({
      protocol: 'git',
      host: 'git.example.com',
      port: 9418,
      username: null,
      repository: 'repo',
      webUrl: null,
      redactedRemote: 'git://git.example.com:9418/acme/repo.git',
    });
  });

  it('git:// 即使带 userinfo 也默认屏蔽用户名和密码', () => {
    const raw = 'git://alice:git-secret@git.example.com/acme/repo.git';
    const report = parseGitRemote(raw);
    expect(report.username).toBe('***');
    expect(report.redactedRemote).toBe('git://***:***@git.example.com/acme/repo.git');
    expectNoSecret(report, ['alice', 'git-secret'], raw);
  });
});

describe('parseGitRemote · namespace、仓库名与编码', () => {
  it('支持多级 subgroup，并区分 owner、namespace 与 subgroups', () => {
    const report = parseGitRemote('https://git.example.com/owner/team-a/team-b/project.git');
    expect(report.owner).toBe('owner');
    expect(report.namespace).toBe('owner/team-a/team-b');
    expect(report.subgroups).toEqual(['team-a', 'team-b']);
    expect(report.repository).toBe('project');
  });

  it('允许单段仓库路径，并将 owner/namespace 标为 null', () => {
    expect(parseGitRemote('https://git.example.com/repo.git')).toMatchObject({
      owner: null,
      namespace: null,
      subgroups: [],
      repository: 'repo',
    });
  });

  it('解码合法路径字符，同时避免编码斜杠改变层级', () => {
    const report = parseGitRemote('https://git.example.com/team%20a/repo%2Egit');
    expect(report.namespace).toBe('team a');
    expect(report.repository).toBe('repo');
    expect(report.hasGitSuffix).toBe(true);
    expect(report.webUrl).toBe('https://git.example.com/team%20a/repo');
  });

  it('保留非 ASCII 路径并在 Web URL 中重新编码', () => {
    const report = parseGitRemote('https://git.example.com/团队/项目.git');
    expect(report.namespace).toBe('团队');
    expect(report.repository).toBe('项目');
    expect(report.webUrl).toBe(
      'https://git.example.com/%E5%9B%A2%E9%98%9F/%E9%A1%B9%E7%9B%AE',
    );
  });

  it('支持方括号 IPv6 与端口', () => {
    const report = parseGitRemote('ssh://git@[2001:DB8::1]:2222/owner/repo.git');
    expect(report.host).toBe('[2001:db8::1]');
    expect(report.port).toBe(2222);
    expect(report.redactedRemote).toContain('ssh://git@[2001:db8::1]:2222/');
  });
});

describe('parseGitRemote · 非法与歧义输入', () => {
  it.each([
    ['空输入', '   ', /请输入/],
    ['多个 remote', 'https://git.example.com/a/repo.git git@github.com:b/repo.git', /空白/],
    ['缺少仓库路径', 'https://git.example.com', /仓库路径/],
    ['只有斜杠', 'ssh://git.example.com/', /仓库路径/],
    ['空主机', 'https:///owner/repo.git', /主机/],
    ['空用户信息', 'https://@git.example.com/owner/repo.git', /用户信息/],
    ['端口非数字', 'https://git.example.com:https/owner/repo.git', /端口必须是十进制数字/],
    ['端口为零', 'https://git.example.com:0/owner/repo.git', /1–65535/],
    ['端口过大', 'https://git.example.com:65536/owner/repo.git', /1–65535/],
    ['重复路径斜杠', 'https://git.example.com/owner//repo.git', /空路径段/],
    ['末尾重复斜杠', 'https://git.example.com/owner/repo.git//', /空路径段/],
    ['只有 .git', 'https://git.example.com/owner/.git', /仓库名不能为空/],
    ['路径点段', 'https://git.example.com/owner/../repo.git', /\.\./],
    ['查询字符串', 'https://git.example.com/owner/repo.git?token=secret', /查询字符串/],
    ['fragment', 'ssh://git.example.com/owner/repo.git#fragment', /fragment/],
    ['不支持的协议', 'ftp://git.example.com/owner/repo.git', /不支持该协议/],
    ['协议缺少双斜杠', 'https:git.example.com/owner/repo.git', /必须在冒号后包含/],
    ['Windows 本地路径', 'C:\\repos\\demo.git', /Windows 驱动器路径/],
    ['本地绝对路径', '/srv/git/demo.git', /无法识别|不支持/],
    ['裸仓库名', 'demo.git', /无法识别/],
    ['SCP-like 端口歧义', 'git@git.example.com:2222:owner/repo.git', /额外冒号/],
    ['SCP-like 疑似端口路径', 'git@git.example.com:2222/owner/repo.git', /数字开头/],
    ['Windows 相对驱动器路径', 'C:repos/demo.git', /Windows 驱动器路径/],
    ['裸 IPv6 歧义', 'ssh://2001:db8::1/owner/repo.git', /裸 IPv6|端口/],
    ['IPv6 缺右括号', 'ssh://git@[2001:db8::1/owner/repo.git', /方括号|主机/],
    ['非法 IPv4', 'https://999.1.1.1/owner/repo.git', /IPv4/],
    ['非法主机字符', 'https://git host.example/owner/repo.git', /空白/],
    ['编码斜杠', 'https://git.example.com/owner%2Fteam/repo.git', /编码斜杠/],
    ['非法路径编码', 'https://git.example.com/owner/%E0%A4%A/repo.git', /百分号编码/],
    ['非法用户名编码', 'https://user%ZZ@git.example.com/owner/repo.git', /用户名.*编码/],
    ['非法密码编码', 'https://user:pass%ZZ@git.example.com/owner/repo.git', /密码或 token.*编码/],
  ])('拒绝%s', (_name, input, message) => {
    expect(() => parseGitRemote(input)).toThrow(message);
  });

  it('解析失败的错误消息不回显原始秘密', () => {
    const raw = 'https://user:super-secret-token@git.example.com/%ZZ/repo.git';
    expect.assertions(3);
    try {
      parseGitRemote(raw);
    } catch (error) {
      expect((error as Error).message).not.toContain(raw);
      expect((error as Error).message).not.toContain('super-secret-token');
      expect((error as Error).message).not.toContain('user');
    }
  });
});

describe('安全序列化', () => {
  it('安全报告可直接 JSON 序列化且不包含原始带密 URL', () => {
    const raw = 'https://oauth2:ghp_superSecret123@git.example.com:8443/acme/sub/repo.git';
    const report = parseGitRemote(raw);
    const json = serializeGitRemoteReport(report);
    const parsed = JSON.parse(json) as Record<string, unknown>;

    expect(Object.keys(parsed).sort()).toEqual(
      [
        'hasGitSuffix',
        'hasUserinfo',
        'host',
        'namespace',
        'owner',
        'port',
        'protocol',
        'redactedRemote',
        'redactionApplied',
        'repository',
        'subgroups',
        'username',
        'usernameMasked',
        'webUrl',
      ].sort(),
    );
    expectNoSecret(report, ['ghp_superSecret123', 'oauth2'], raw);
  });
});
