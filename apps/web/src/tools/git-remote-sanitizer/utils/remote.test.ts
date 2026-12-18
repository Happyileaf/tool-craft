import { describe, expect, it } from 'vitest';
import {
  buildSanitizedText,
  buildWebUrlsText,
  parseGitRemote,
  parseRemoteLines,
} from './remote';

describe('parseGitRemote HTTP(S) credentials', () => {
  it('移除单独位于 username 的 token', () => {
    const remote = parseGitRemote('https://token-only-value@github.com/acme/widgets.git');

    expect(remote.protocol).toBe('https');
    expect(remote.login).toBeNull();
    expect(remote.sanitized).toBe('https://github.com/acme/widgets.git');
    expect(remote.webUrl).toBe('https://github.com/acme/widgets');
    expect(JSON.stringify(remote)).not.toContain('token-only-value');
  });

  it.each([
    ['oauth2:oauth-token-value', 'oauth-token-value'],
    ['username:password-value', 'password-value'],
    ['user:p%40ss%3Aword-value', 'p%40ss%3Aword-value'],
    ['x-access-token:ghs_installation-token-value', 'ghs_installation-token-value'],
  ])('整体移除 HTTP(S) userinfo：%s', (userinfo, secret) => {
    const remote = parseGitRemote(`https://${userinfo}@github.com/acme/widgets.git`);

    expect(remote.login).toBeNull();
    expect(remote.sanitized).not.toContain('@');
    expect(remote.sanitized).toBe('https://github.com/acme/widgets.git');
    expect(JSON.stringify(remote)).not.toContain(secret);
    expect(JSON.stringify(remote)).not.toContain(userinfo);
  });

  it('保留 HTTP 主机、自定义端口和多级路径，但不保留认证', () => {
    const remote = parseGitRemote(
      'http://user:secret@git.example.com:8080/acme/team/widgets.git',
    );

    expect(remote).toMatchObject({
      protocol: 'http',
      login: null,
      host: 'git.example.com',
      port: 8080,
      owner: 'acme',
      group: 'team',
      repo: 'widgets',
      gitSuffix: true,
      path: 'acme/team/widgets.git',
      sanitized: 'http://git.example.com:8080/acme/team/widgets.git',
      webUrl: 'http://git.example.com:8080/acme/team/widgets',
    });
  });
});

describe('parseGitRemote SSH and git protocols', () => {
  it('默认保留 ssh:// 的 git 登录名、端口和路径，并丢弃密码', () => {
    const remote = parseGitRemote(
      'ssh://git:ssh-password-value@git.example.com:2222/acme/widgets.git',
    );

    expect(remote).toMatchObject({
      protocol: 'ssh',
      login: 'git',
      host: 'git.example.com',
      port: 2222,
      sanitized: 'ssh://git@git.example.com:2222/acme/widgets.git',
      webUrl: null,
      webUrlReasonCode: 'unknown-ssh-host',
    });
    expect(JSON.stringify(remote)).not.toContain('ssh-password-value');
  });

  it('开启选项后省略 ssh:// 的 user', () => {
    const remote = parseGitRemote('ssh://git@github.com/acme/widgets.git', {
      removeSshLogin: true,
    });

    expect(remote.login).toBeNull();
    expect(remote.sanitized).toBe('ssh://github.com/acme/widgets.git');
    expect(remote.webUrl).toBe('https://github.com/acme/widgets');
  });

  it('解析 SCP-like 并默认保留 git 登录名', () => {
    const remote = parseGitRemote('git@github.com:acme/widgets.git');

    expect(remote).toMatchObject({
      protocol: 'scp-like',
      login: 'git',
      host: 'github.com',
      port: null,
      owner: 'acme',
      group: null,
      repo: 'widgets',
      gitSuffix: true,
      sanitized: 'git@github.com:acme/widgets.git',
      webUrl: 'https://github.com/acme/widgets',
    });
  });

  it('SCP-like 移除登录名后明确输出 host:path', () => {
    const remote = parseGitRemote('git@gitlab.com:acme/widgets.git', {
      removeSshLogin: true,
    });

    expect(remote.login).toBeNull();
    expect(remote.sanitized).toBe('gitlab.com:acme/widgets.git');
    expect(remote.sanitized).not.toContain('@');
  });

  it('支持可选 git+ssh:// 及其登录名移除', () => {
    expect(parseGitRemote('git+ssh://git@gitlab.com/acme/widgets.git')).toMatchObject({
      protocol: 'git+ssh',
      login: 'git',
      sanitized: 'git+ssh://git@gitlab.com/acme/widgets.git',
      webUrl: 'https://gitlab.com/acme/widgets',
    });
    expect(
      parseGitRemote('git+ssh://git@gitlab.com/acme/widgets.git', {
        removeSshLogin: true,
      }).sanitized,
    ).toBe('git+ssh://gitlab.com/acme/widgets.git');
  });

  it('解析 git://，不添加 userinfo，也不臆造 Web URL', () => {
    const remote = parseGitRemote('git://github.com:9418/acme/widgets.git');

    expect(remote).toMatchObject({
      protocol: 'git',
      login: null,
      host: 'github.com',
      port: 9418,
      sanitized: 'git://github.com:9418/acme/widgets.git',
      webUrl: null,
      webUrlReasonCode: 'unsupported-protocol',
    });
  });

  it('支持方括号 IPv6 与端口', () => {
    const remote = parseGitRemote('ssh://git@[2001:db8::1]:2200/acme/widgets.git');

    expect(remote.host).toBe('2001:db8::1');
    expect(remote.port).toBe(2200);
    expect(remote.sanitized).toBe(
      'ssh://git@[2001:db8::1]:2200/acme/widgets.git',
    );
  });
});

describe('repository fields and web URL rules', () => {
  it('拆分 owner 与多个 subgroup，并不从 repo 字段重复 .git', () => {
    const remote = parseGitRemote(
      'git@gitlab.com:acme/platform/backend/api/widgets.git',
    );

    expect(remote.owner).toBe('acme');
    expect(remote.group).toBe('platform/backend/api');
    expect(remote.repo).toBe('widgets');
    expect(remote.path).toBe('acme/platform/backend/api/widgets.git');
    expect(remote.webUrl).toBe(
      'https://gitlab.com/acme/platform/backend/api/widgets',
    );
  });

  it('去除 Web URL 的 .git 与尾斜杠，但保留 sanitized path 原样', () => {
    const withSlash = parseGitRemote('https://github.com/acme/widgets.git/');
    expect(withSlash.gitSuffix).toBe(true);
    expect(withSlash.repo).toBe('widgets');
    expect(withSlash.sanitized).toBe('https://github.com/acme/widgets.git/');
    expect(withSlash.webUrl).toBe('https://github.com/acme/widgets');

    const plainSlash = parseGitRemote('https://github.com/acme/widgets/');
    expect(plainSlash.gitSuffix).toBe(false);
    expect(plainSlash.webUrl).toBe('https://github.com/acme/widgets');
  });

  it('大小写不敏感地识别协议和 .GIT 后缀', () => {
    const remote = parseGitRemote('HTTPS://GitHub.com/acme/widgets.GIT');
    expect(remote.protocol).toBe('https');
    expect(remote.gitSuffix).toBe(true);
    expect(remote.repo).toBe('widgets');
    expect(remote.webUrl).toBe('https://GitHub.com/acme/widgets');
  });

  it('Web URL 不携带 SSH 端口，并将 ssh.github.com 规范化为 github.com', () => {
    const gitlab = parseGitRemote('ssh://git@gitlab.com:2222/acme/widgets.git');
    expect(gitlab.sanitized).toBe('ssh://git@gitlab.com:2222/acme/widgets.git');
    expect(gitlab.webUrl).toBe('https://gitlab.com/acme/widgets');

    const github = parseGitRemote('ssh://git@ssh.github.com:443/acme/widgets.git');
    expect(github.host).toBe('ssh.github.com');
    expect(github.port).toBe(443);
    expect(github.sanitized).toBe('ssh://git@ssh.github.com:443/acme/widgets.git');
    expect(github.webUrl).toBe('https://github.com/acme/widgets');
  });

  it('未知 SSH 主机和缺少命名空间时返回 null 与原因', () => {
    const unknown = parseGitRemote('git@git.internal:team/widgets.git');
    expect(unknown.webUrl).toBeNull();
    expect(unknown.webUrlReasonCode).toBe('unknown-ssh-host');
    expect(unknown.webUrlReason).toContain('Web');

    const noNamespace = parseGitRemote('https://github.com/widgets.git');
    expect(noNamespace.owner).toBeNull();
    expect(noNamespace.webUrl).toBeNull();
    expect(noNamespace.webUrlReasonCode).toBe('incomplete-namespace');
  });

  it('不把 ~/path 推断成普通 Web owner/group', () => {
    const remote = parseGitRemote('ssh://git@example.com/~/widgets.git');
    expect(remote.webUrl).toBeNull();
    expect(remote.webUrlReasonCode).toBe('unsupported-path');
  });
});

describe('invalid remotes', () => {
  it.each([
    ['空白', '   ', 'empty'],
    ['行内空白', 'https://github.com/acme/widgets.git extra', 'whitespace'],
    ['不支持的协议', 'ftp://github.com/acme/widgets.git', 'unsupported-protocol'],
    ['本地绝对路径', '/srv/git/widgets.git', 'unsupported-local-path'],
    ['缺少主机', 'https:///acme/widgets.git', 'missing-host'],
    ['非法主机', 'https://bad host/acme/widgets.git', 'whitespace'],
    ['非法端口', 'https://github.com:not-a-port/acme/widgets.git', 'invalid-port'],
    ['越界端口', 'https://github.com:70000/acme/widgets.git', 'invalid-port'],
    ['缺少路径', 'https://github.com', 'missing-path'],
    ['空路径段', 'https://github.com/acme//widgets.git', 'invalid-path'],
    ['路径穿越', 'https://github.com/acme/../widgets.git', 'invalid-path'],
    ['非法 IPv6', 'ssh://git@[2001:db8::1/acme/widgets.git', 'invalid-ipv6'],
    ['git userinfo', 'git://secret-token@github.com/acme/widgets.git', 'git-userinfo'],
    ['查询串', 'https://github.com/acme/widgets.git?token=query-secret', 'query-or-fragment'],
    ['片段', 'https://github.com/acme/widgets.git#fragment-secret', 'query-or-fragment'],
  ])('拒绝%s并给出错误码', (_name, input, code) => {
    expect(() => parseGitRemote(input)).toThrowError(
      expect.objectContaining({ code }),
    );
  });

  it('错误消息不回显可能含秘密的原始地址', () => {
    let thrown: unknown;
    try {
      parseGitRemote('https://oauth2:never-echo-this-token@github.com:bad/acme/repo');
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).message).not.toContain('never-echo-this-token');
    expect((thrown as Error).message).not.toContain('oauth2');
  });
});

describe('batch parsing and copy content', () => {
  const input = [
    'https://oauth2:batch-secret@github.com/acme/one.git',
    '',
    'not valid',
    'git@gitlab.com:acme/two.git',
    'git://github.com/acme/three.git',
  ].join('\n');

  it('保留物理行号，跳过空行且错误不中断后续解析', () => {
    const result = parseRemoteLines(input);

    expect(result.rows.map((row) => row.lineNumber)).toEqual([1, 3, 4, 5]);
    expect(result.validCount).toBe(3);
    expect(result.errorCount).toBe(1);
    expect(result.blankLineCount).toBe(1);
    expect(result.rows[1]).toMatchObject({ lineNumber: 3, ok: false });
    expect(result.rows[2]).toMatchObject({
      lineNumber: 4,
      ok: true,
      remote: { repo: 'two' },
    });
  });

  it('批量复制只包含脱敏 remote，不包含原始秘密或错误原文', () => {
    const result = parseRemoteLines(input);
    const text = buildSanitizedText(result);

    expect(text).toBe(
      [
        'https://github.com/acme/one.git',
        'git@gitlab.com:acme/two.git',
        'git://github.com/acme/three.git',
      ].join('\n'),
    );
    expect(text).not.toContain('batch-secret');
    expect(text).not.toContain('oauth2');
    expect(JSON.stringify(result)).not.toContain('batch-secret');
    expect(JSON.stringify(result)).not.toContain('not valid');
  });

  it('批量 Web URL 复制自动跳过 null，并遵循 SSH 登录名选项', () => {
    const result = parseRemoteLines(input, { removeSshLogin: true });

    expect(buildWebUrlsText(result)).toBe(
      ['https://github.com/acme/one', 'https://gitlab.com/acme/two'].join('\n'),
    );
    expect(buildSanitizedText(result)).toContain('gitlab.com:acme/two.git');
  });

  it('空批量输入返回空结果而不抛错', () => {
    expect(parseRemoteLines(' \n\t\r\n')).toEqual({
      rows: [],
      validCount: 0,
      errorCount: 0,
      blankLineCount: 3,
    });
  });
});
