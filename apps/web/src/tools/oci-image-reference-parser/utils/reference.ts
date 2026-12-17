/** Docker Hub 使用的默认 registry。 */
export const DEFAULT_REGISTRY = 'docker.io';

const DOCKER_HUB_REGISTRIES = new Set(['docker.io', 'index.docker.io', 'registry-1.docker.io']);
const REPOSITORY_COMPONENT = /^[a-z0-9]+(?:(?:[._]|__|[-]+)[a-z0-9]+)*$/;
const TAG_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;
const DIGEST_PATTERN = /^sha256:[a-fA-F0-9]{64}$/;
const HOST_LABEL = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;

/** 拆解后的镜像引用；未显式提供 tag 且存在 digest 时不补 latest。 */
export interface ImageReference {
  registry: string;
  repository: string;
  tag?: string;
  digest?: string;
  normalized: string;
}

function parseRegistryHost(firstSegment: string): string | null {
  if (firstSegment.startsWith('[')) {
    const closingIndex = firstSegment.indexOf(']');
    if (closingIndex === -1) {
      throw new Error('IPv6 registry 缺少右方括号 ]');
    }
    if (closingIndex === 1) {
      throw new Error('IPv6 registry 不能为空');
    }

    const host = firstSegment.slice(0, closingIndex + 1);
    if (!isValidIPv6(firstSegment.slice(1, closingIndex))) {
      throw new Error(`IPv6 registry 地址不合法：${firstSegment.slice(1, closingIndex)}`);
    }

    const remainder = firstSegment.slice(closingIndex + 1);
    if (remainder === '') return host;
    if (!remainder.startsWith(':')) {
      throw new Error('IPv6 registry 的方括号后只能跟端口');
    }
    validatePort(remainder.slice(1));
    return `${host}${remainder}`;
  }

  const colonCount = (firstSegment.match(/:/g) ?? []).length;
  if (colonCount > 1) {
    throw new Error('IPv6 registry 必须使用方括号，例如 [::1]:5000');
  }

  const colonIndex = firstSegment.lastIndexOf(':');
  const host = colonIndex === -1 ? firstSegment : firstSegment.slice(0, colonIndex);
  const port = colonIndex === -1 ? undefined : firstSegment.slice(colonIndex + 1);

  if (port !== undefined) validatePort(port);
  if (host.toLowerCase() !== 'localhost' && !host.includes('.') && port === undefined) {
    return null;
  }
  if (!isValidHostname(host)) {
    throw new Error(`registry 主机名不合法：${host || '（空）'}`);
  }

  return firstSegment;
}

function validatePort(port: string): void {
  if (!/^\d+$/.test(port)) {
    throw new Error(`registry 端口必须是数字：${port || '（空）'}`);
  }
  const value = Number(port);
  if (port.length > 5 || value < 1 || value > 65535) {
    throw new Error(`registry 端口超出 1–65535 范围：${port}`);
  }
}

function isValidHostname(host: string): boolean {
  if (host.length === 0 || host.length > 253) return false;
  return host.split('.').every((label) => HOST_LABEL.test(label));
}

function isValidIPv6(address: string): boolean {
  if (!/^[0-9A-Fa-f:.]+$/.test(address)) return false;

  const doubleColonParts = address.split('::');
  if (doubleColonParts.length > 2) return false;

  const hasCompression = doubleColonParts.length === 2;
  const left = doubleColonParts[0] ?? '';
  const right = hasCompression ? (doubleColonParts[1] ?? '') : address;
  const leftGroups = left === '' ? [] : left.split(':');
  const rightGroups = right === '' ? [] : right.split(':');
  const groups = [...leftGroups, ...rightGroups];

  if (groups.some((group) => !/^[0-9A-Fa-f]{1,4}$/.test(group))) return false;
  if (hasCompression) return groups.length < 8;
  return groups.length === 8;
}

function validateRepository(repository: string): void {
  if (repository.length === 0) {
    throw new Error('repository 不能为空');
  }
  if (repository.length > 255) {
    throw new Error('repository 总长度不能超过 255 个字符');
  }
  if (repository !== repository.toLowerCase()) {
    throw new Error('repository 只能包含小写字母，不能包含大写字符');
  }

  const components = repository.split('/');
  for (const component of components) {
    if (!REPOSITORY_COMPONENT.test(component)) {
      throw new Error(
        `repository 路径段不合法：${component || '（空路径段）'}；仅允许小写字母、数字及 . _ -，且分隔符首尾必须是字母或数字`,
      );
    }
  }
}

/**
 * 解析单个 OCI/Docker 镜像引用。
 *
 * 默认 registry 为 docker.io；无域名、端口或 localhost 首段时按 Docker Hub
 * repository 处理，并为单段名称补 library。无 tag 且无 digest 时使用 latest。
 * 该函数只处理字符串，不访问网络。
 *
 * @param input - 单个镜像引用，例如 nginx:1.27-alpine
 * @returns registry、repository、可选 tag/digest 与规范化引用
 */
export function parseImageReference(input: string): ImageReference {
  if (typeof input !== 'string' || input.trim() === '') {
    throw new Error('请输入镜像引用');
  }

  const text = input.trim();
  if (/\s/.test(text)) {
    throw new Error('镜像引用不能包含空白字符，且一次只能解析一个引用');
  }
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    throw new Error('请不要包含协议前缀（如 https://），只填写镜像引用');
  }

  let nameAndTag = text;
  let digest: string | undefined;
  const atIndex = text.lastIndexOf('@');
  if (atIndex !== -1) {
    const digestValue = text.slice(atIndex + 1);
    if (!DIGEST_PATTERN.test(digestValue)) {
      throw new Error('digest 必须是 sha256: 加 64 位十六进制字符');
    }
    digest = digestValue;
    nameAndTag = text.slice(0, atIndex);
    if (nameAndTag === '') {
      throw new Error('digest 前缺少 repository');
    }
  }

  const slashIndex = nameAndTag.indexOf('/');
  const lastSlashIndex = nameAndTag.lastIndexOf('/');
  const tagSeparatorIndex = nameAndTag.lastIndexOf(':');
  let tag: string | undefined;
  let name = nameAndTag;

  if (tagSeparatorIndex > lastSlashIndex) {
    tag = nameAndTag.slice(tagSeparatorIndex + 1);
    name = nameAndTag.slice(0, tagSeparatorIndex);
    if (tag === '') {
      throw new Error('tag 不能为空');
    }
    if (!TAG_PATTERN.test(tag)) {
      throw new Error(
        `tag 不合法：${tag}；须以字母、数字或下划线开头，最长 128 个字符，仅允许字母、数字、._-`,
      );
    }
  }

  if (name === '') {
    throw new Error('registry 与 repository 不能为空');
  }

  let registry = DEFAULT_REGISTRY;
  let repository = name;
  if (slashIndex !== -1) {
    const firstSegment = name.slice(0, slashIndex);
    const detectedRegistry = parseRegistryHost(firstSegment);
    if (detectedRegistry !== null) {
      registry = detectedRegistry;
      repository = name.slice(slashIndex + 1);
    }
  }

  if (DOCKER_HUB_REGISTRIES.has(registry.toLowerCase()) && !repository.includes('/')) {
    repository = `library/${repository}`;
  }

  // 在补全 Docker Hub 的 library/ 命名空间后检查最终长度。
  validateRepository(repository);

  const effectiveTag = tag ?? (digest === undefined ? 'latest' : undefined);
  const reference = `${registry}/${repository}${effectiveTag ? `:${effectiveTag}` : ''}${
    digest ? `@${digest}` : ''
  }`;

  return {
    registry,
    repository,
    ...(effectiveTag ? { tag: effectiveTag } : {}),
    ...(digest ? { digest } : {}),
    normalized: reference,
  };
}
