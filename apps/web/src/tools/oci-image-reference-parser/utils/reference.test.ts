import { describe, expect, it } from 'vitest';
import { parseImageReference } from './reference';

const digest = `sha256:${'a'.repeat(64)}`;

describe('parseImageReference', () => {
  it('补全 Docker Hub 官方镜像和 latest', () => {
    const result = parseImageReference('nginx').valid
      ? parseImageReference('nginx')
      : undefined;
    expect(result?.valid).toBe(true);
    if (result?.valid) {
      expect(result.reference.registry).toBe('docker.io');
      expect(result.reference.repository).toBe('library/nginx');
      expect(result.reference.image).toBe('nginx');
      expect(result.reference.tag).toBe('latest');
      expect(result.reference.normalized).toBe('docker.io/library/nginx:latest');
      expect(result.warnings).toHaveLength(2);
    }
  });

  it('保留 Docker Hub 用户命名空间', () => {
    const result = parseImageReference('user/app:1.2.3');
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.reference.namespace).toBe('user');
      expect(result.reference.normalized).toBe('docker.io/user/app:1.2.3');
    }
  });

  it('识别带端口的 Registry 与多级仓库', () => {
    const result = parseImageReference('Registry.Example.com:5000/team/service/api:v1');
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.reference.registry).toBe('Registry.Example.com:5000');
      expect(result.reference.repository).toBe('team/service/api');
      expect(result.reference.tag).toBe('v1');
    }
  });

  it('解析 localhost 与 IPv6 Registry', () => {
    expect(parseImageReference('localhost:5000/demo:dev').valid).toBe(true);
    expect(parseImageReference('[::1]:5000/demo:dev').valid).toBe(true);
  });

  it('解析 tag 与 digest 并存并规范化大写摘要', () => {
    const upper = `sha256:${'A'.repeat(64)}`;
    const result = parseImageReference(`ghcr.io/org/app:v1@${upper}`);
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.reference.tag).toBe('v1');
      expect(result.reference.digest).toBe(digest);
      expect(result.reference.normalized).toBe(`ghcr.io/org/app:v1@${digest}`);
    }
  });

  it('digest 引用不补 latest', () => {
    const result = parseImageReference(`alpine@${digest}`);
    expect(result.valid).toBe(true);
    if (result.valid) expect(result.reference.tag).toBeUndefined();
  });

  it.each([
    ['', '请输入'],
    ['https://ghcr.io/org/app', '协议'],
    ['ghcr.io/', '路径段'],
    ['Docker.io/Team/App', '小写'],
    ['app:', 'Tag'],
    ['app:bad tag', '空白'],
    ['app@sha256:abc', '64'],
    ['app@sha256:***', '字符'],
    ['registry.example.com:99999/team/app', '端口'],
    ['reg..example.com/team/app', 'Registry'],
  ])('拒绝非法引用 %s', (input, message) => {
    const result = parseImageReference(input);
    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.error).toContain(message);
  });
});
