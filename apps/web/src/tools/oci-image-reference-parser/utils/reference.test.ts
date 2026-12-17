import { describe, expect, it } from 'vitest';
import { parseImageReference } from './reference';

const DIGEST = `sha256:${'a'.repeat(64)}`;

describe('parseImageReference', () => {
  it('解析 nginx:1.27-alpine 并补全 Docker Hub 与 library', () => {
    expect(parseImageReference('nginx:1.27-alpine')).toEqual({
      registry: 'docker.io',
      repository: 'library/nginx',
      tag: '1.27-alpine',
      normalized: 'docker.io/library/nginx:1.27-alpine',
    });
  });

  it('省略 library 时自动补齐，已显式提供时不重复添加', () => {
    expect(parseImageReference('library/nginx')).toEqual({
      registry: 'docker.io',
      repository: 'library/nginx',
      tag: 'latest',
      normalized: 'docker.io/library/nginx:latest',
    });
    expect(parseImageReference('docker.io/library/nginx:1.27')).toMatchObject({
      registry: 'docker.io',
      repository: 'library/nginx',
      tag: '1.27',
    });
  });

  it('Docker Hub 别名忽略主机名大小写并补全 library', () => {
    for (const input of ['INDEX.DOCKER.IO/nginx', 'Docker.io/nginx']) {
      expect(parseImageReference(input)).toMatchObject({
        repository: 'library/nginx',
      });
    }
  });

  it('补全 library 后仍校验 repository 的 255 字符上限', () => {
    expect(() => parseImageReference('a'.repeat(255))).toThrow(
      /repository 总长度不能超过 255/,
    );
  });

  it('识别 ghcr.io、普通嵌套仓库与带端口的 registry', () => {
    expect(parseImageReference('ghcr.io/acme/team/web:2.0.0')).toEqual({
      registry: 'ghcr.io',
      repository: 'acme/team/web',
      tag: '2.0.0',
      normalized: 'ghcr.io/acme/team/web:2.0.0',
    });
    expect(parseImageReference('registry.example.com:5000/team/web')).toMatchObject({
      registry: 'registry.example.com:5000',
      repository: 'team/web',
      tag: 'latest',
      normalized: 'registry.example.com:5000/team/web:latest',
    });
    expect(parseImageReference('localhost:5000/dev/image')).toMatchObject({
      registry: 'localhost:5000',
      repository: 'dev/image',
    });
  });

  it('支持方括号 IPv6 registry 与端口', () => {
    expect(parseImageReference('[2001:db8::1]:5000/team/web:1.0')).toMatchObject({
      registry: '[2001:db8::1]:5000',
      repository: 'team/web',
      tag: '1.0',
      normalized: '[2001:db8::1]:5000/team/web:1.0',
    });
  });

  it('同时保留 tag 与 digest', () => {
    expect(parseImageReference(`ghcr.io/acme/web:1.27@${DIGEST}`)).toEqual({
      registry: 'ghcr.io',
      repository: 'acme/web',
      tag: '1.27',
      digest: DIGEST,
      normalized: `ghcr.io/acme/web:1.27@${DIGEST}`,
    });
  });

  it('解析纯 digest 时不额外补 latest tag', () => {
    const result = parseImageReference(`nginx@${DIGEST}`);
    expect(result).toEqual({
      registry: 'docker.io',
      repository: 'library/nginx',
      digest: DIGEST,
      normalized: `docker.io/library/nginx@${DIGEST}`,
    });
    expect(result.tag).toBeUndefined();
    expect(result.normalized).not.toContain(':latest');
  });

  it('无 tag 且无 digest 时补 latest，显式 latest 也保留', () => {
    expect(parseImageReference('nginx').tag).toBe('latest');
    expect(parseImageReference('nginx:latest')).toEqual({
      registry: 'docker.io',
      repository: 'library/nginx',
      tag: 'latest',
      normalized: 'docker.io/library/nginx:latest',
    });
  });

  it.each([
    ['空输入', '   ', /请输入/],
    ['多个引用或空白', 'nginx redis', /不能包含空白/],
    ['大写 repository', 'NGINX:latest', /小写字母/],
    ['大写嵌套 repository', 'ghcr.io/acme/Web:latest', /小写字母/],
    ['非法 tag', 'nginx:bad tag', /不能包含空白|tag 不合法/],
    ['tag 以点开头', 'nginx:.bad', /tag 不合法/],
    ['空 tag', 'nginx:', /tag 不能为空/],
    ['过短 digest', 'nginx@sha256:abcd', /digest 必须/],
    ['非十六进制 digest', `nginx@sha256:${'g'.repeat(64)}`, /digest 必须/],
    ['缺少 digest 算法', `nginx@${'a'.repeat(64)}`, /digest 必须/],
    ['空 repository', 'ghcr.io//nginx:latest', /repository 路径段不合法|repository 不能为空/],
    ['非法路径分隔符', 'acme//web:latest', /repository 路径段不合法/],
    ['非法 registry 端口', 'registry.example.com:abc/web:latest', /端口必须是数字/],
    ['IPv6 缺少括号', '2001:db8::1/web:latest', /方括号/],
  ])('拒绝%s并给出明确错误', (_name, input, message) => {
    expect(() => parseImageReference(input)).toThrow(message);
  });
});
