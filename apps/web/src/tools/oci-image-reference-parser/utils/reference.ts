export interface OciReference {
  original: string;
  registry: string;
  repository: string;
  namespace: string;
  image: string;
  tag?: string;
  digest?: string;
  digestAlgorithm?: string;
  normalized: string;
}

export type OciParseResult =
  | { valid: true; reference: OciReference; warnings: string[] }
  | { valid: false; error: string };

const TAG_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/;
const NAME_COMPONENT = /^[a-z0-9]+(?:(?:[._]|__|-+)[a-z0-9]+)*$/;
const DOMAIN = /^(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/;
const ALGORITHM = /^[A-Za-z][A-Za-z0-9_+.-]*$/;
const ENCODED_DIGEST = /^[A-Za-z0-9=_-]+$/;

function invalid(message: string): OciParseResult {
  return { valid: false, error: message };
}

function validRegistry(registry: string): boolean {
  if (registry.startsWith('[')) {
    const match = /^\[[0-9A-Fa-f:.]+\](?::\d{1,5})?$/.exec(registry);
    if (!match) return false;
    const port = registry.includes(']:') ? Number(registry.split(']:')[1]) : undefined;
    return port === undefined || (port > 0 && port <= 65535);
  }

  const colon = registry.lastIndexOf(':');
  const host = colon >= 0 ? registry.slice(0, colon) : registry;
  const port = colon >= 0 ? registry.slice(colon + 1) : '';
  if (colon >= 0 && (!/^\d{1,5}$/.test(port) || Number(port) === 0 || Number(port) > 65535)) {
    return false;
  }
  if (host === 'localhost') return true;
  if (!DOMAIN.test(host)) return false;
  return !host.includes('.') || host.includes('.');
}

/** 解析并规范化 Docker / OCI 镜像引用，不访问 Registry。 */
export function parseImageReference(rawInput: string): OciParseResult {
  const original = rawInput.trim();
  if (!original) return invalid('请输入镜像引用');
  if (/\s/.test(original)) return invalid('镜像引用不能包含空白字符');
  if (original.includes('://')) return invalid('请去掉 https:// 等协议前缀');
  if (original.includes('@') && original.indexOf('@') !== original.lastIndexOf('@')) {
    return invalid('镜像引用最多只能包含一个 @');
  }

  const warnings: string[] = [];
  let nameAndTag = original;
  let digest: string | undefined;
  let digestAlgorithm: string | undefined;

  const at = original.lastIndexOf('@');
  if (at >= 0) {
    nameAndTag = original.slice(0, at);
    digest = original.slice(at + 1);
    const separator = digest.indexOf(':');
    if (separator <= 0) return invalid('Digest 必须采用 algorithm:encoded 形式');
    digestAlgorithm = digest.slice(0, separator);
    const encoded = digest.slice(separator + 1);
    if (!ALGORITHM.test(digestAlgorithm) || !ENCODED_DIGEST.test(encoded)) {
      return invalid('Digest 的算法或编码字符不合法');
    }
    const expectedLength: Record<string, number> = { sha256: 64, sha384: 96, sha512: 128 };
    if (digestAlgorithm in expectedLength) {
      if (!new RegExp(`^[0-9a-fA-F]{${expectedLength[digestAlgorithm]}}$`).test(encoded)) {
        return invalid(`${digestAlgorithm} Digest 应为 ${expectedLength[digestAlgorithm]} 位十六进制字符`);
      }
      if (encoded !== encoded.toLowerCase()) warnings.push('Digest 含大写十六进制字符，规范化时已转为小写');
      digest = `${digestAlgorithm}:${encoded.toLowerCase()}`;
    } else {
      warnings.push(`未内置 ${digestAlgorithm} 的长度校验，仅检查了 Digest 字符集`);
    }
  }

  let tag: string | undefined;
  const slash = nameAndTag.lastIndexOf('/');
  const colon = nameAndTag.lastIndexOf(':');
  if (colon > slash) {
    tag = nameAndTag.slice(colon + 1);
    nameAndTag = nameAndTag.slice(0, colon);
    if (!tag || !TAG_PATTERN.test(tag)) {
      return invalid('Tag 须为 1–128 位，以字母、数字或下划线开头，仅含字母、数字、_ . -');
    }
  }

  const segments = nameAndTag.split('/');
  if (segments.some((segment) => !segment)) return invalid('镜像名称中存在空的路径段');

  const first = segments[0];
  const explicitRegistry =
    segments.length > 1 &&
    (first.includes('.') || first.includes(':') || first === 'localhost' || first.startsWith('['));

  let registry = 'docker.io';
  let repositorySegments = segments;
  if (explicitRegistry) {
    registry = first;
    repositorySegments = segments.slice(1);
    if (!validRegistry(registry)) return invalid('Registry 主机名、IPv6 地址或端口不合法');
  } else if (first.includes('.') || first.includes(':') || first === 'localhost') {
    return invalid('显式 Registry 后缺少仓库与镜像名');
  }

  if (repositorySegments.length === 0) return invalid('镜像引用缺少仓库与镜像名');
  if (repositorySegments.some((part) => !NAME_COMPONENT.test(part))) {
    return invalid(
      '仓库路径段须为小写字母或数字，并以单个分隔符连接字母数字；支持 .、_、__、- 等合法分隔形式',
    );
  }

  let repository = repositorySegments.join('/');
  if (registry === 'docker.io' && !repository.includes('/')) {
    repository = `library/${repository}`;
    warnings.push('已为 Docker Hub 官方镜像补全 library/ 命名空间');
  }

  const repositoryParts = repository.split('/');
  const image = repositoryParts.pop() ?? repository;
  const namespace = repositoryParts.join('/') || (registry === 'docker.io' ? 'library' : '—');
  const effectiveTag = tag ?? (digest ? undefined : 'latest');
  if (!tag && !digest) warnings.push('未指定 Tag，已按 Docker 规则补全 latest');

  const normalized = `${registry}/${repository}${effectiveTag ? `:${effectiveTag}` : ''}${digest ? `@${digest}` : ''}`;

  return {
    valid: true,
    warnings,
    reference: {
      original,
      registry,
      repository,
      namespace,
      image,
      tag: effectiveTag,
      digest,
      digestAlgorithm,
      normalized,
    },
  };
}
