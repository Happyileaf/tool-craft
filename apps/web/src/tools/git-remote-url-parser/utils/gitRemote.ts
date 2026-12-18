/**
 * 单个 Git remote 的解析、脱敏与 Web URL 推导。
 * 仅处理字符串，不执行 git，也不发起网络请求。
 */

export type GitProtocol = 'https' | 'http' | 'ssh' | 'scp-like' | 'git';

export interface GitRemoteReport {
  protocol: GitProtocol;
  /** 安全展示的用户名；HTTP(S) 与 git 协议统一为 ***，不存在用户信息时为 null。 */
  username: string | null;
  usernameMasked: boolean;
  hasUserinfo: boolean;
  redactionApplied: boolean;
  host: string;
  port: number | null;
  /** 第一级 namespace；单段仓库路径没有 owner 时为 null。 */
  owner: string | null;
  /** 仓库之前的完整命名空间，例如 owner/group/subgroup。 */
  namespace: string | null;
  /** owner 之后的多级 subgroup。 */
  subgroups: string[];
  repository: string;
  hasGitSuffix: boolean;
  /** 仅 HTTP(S) 生成；其他协议无法可靠确定网页地址时为 null。 */
  webUrl: string | null;
  redactedRemote: string;
}

interface ParsedPath {
  owner: string | null;
  namespace: string | null;
  subgroups: string[];
  repository: string;
  hasGitSuffix: boolean;
  canonicalPath: string;
}

interface Userinfo {
  username: string;
  usernameMasked: boolean;
  hasUserinfo: true;
  redactionApplied: boolean;
  redacted: string;
}

interface Authority {
  host: string;
  port: number | null;
  userinfo: Userinfo | null;
}

const MAX_INPUT_LENGTH = 4096;
const MASK = '***';
const SUPPORTED_SCHEMES = new Set(['http', 'https', 'ssh', 'git']);

function parseError(message: string): never {
  throw new Error(message);
}

function decodeComponent(value: string, label: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return parseError(`${label}包含无效的百分号编码，请检查是否遗漏了编码或 % 后不是两位十六进制数`);
  }
}

function parseUserinfo(raw: string, protocol: GitProtocol): Userinfo {
  if (!raw) {
    return parseError('用户信息为空；请删除多余的 @，或补全用户名');
  }
  if (raw.includes('@')) {
    return parseError('用户信息中包含未编码的 @；请对用户名或认证信息中的 @ 做百分号编码');
  }

  const colonIndex = raw.indexOf(':');
  const encodedUsername = colonIndex === -1 ? raw : raw.slice(0, colonIndex);
  const encodedSecret = colonIndex === -1 ? null : raw.slice(colonIndex + 1);
  const decodedUsername = decodeComponent(encodedUsername, '用户名');

  if (encodedSecret !== null) {
    // 只验证编码，不把解码后的认证信息放入返回值。
    decodeComponent(encodedSecret, '密码或 token');
  }

  const shouldMaskUsername =
    protocol === 'http' || protocol === 'https' || protocol === 'git' || decodedUsername === '';
  const username = shouldMaskUsername ? MASK : decodedUsername;
  const redactedUsername = shouldMaskUsername ? MASK : encodedUsername;
  const redacted =
    colonIndex === -1
      ? redactedUsername
      : `${redactedUsername}:${MASK}`;

  return {
    username,
    usernameMasked: shouldMaskUsername,
    hasUserinfo: true,
    redactionApplied: shouldMaskUsername || encodedSecret !== null,
    redacted,
  };
}

function isValidIpv6(value: string): boolean {
  if (!/^[0-9a-f:.]+$/i.test(value)) return false;
  try {
    // URL 构造器只用于本地语法校验，不会发起请求。
    const url = new URL(`http://[${value}]/`);
    return url.hostname.length > 2;
  } catch {
    return false;
  }
}

function validateHost(rawHost: string): string {
  if (!rawHost) return parseError('主机不能为空');
  if (rawHost.length > 253) return parseError('主机名过长');

  if (rawHost.includes('[') || rawHost.includes(']')) {
    return parseError('主机括号不匹配；IPv6 地址必须放在 [] 中');
  }

  if (/^\d+(?:\.\d+){3}$/.test(rawHost)) {
    const octets = rawHost.split('.');
    if (octets.some((part) => Number(part) > 255)) {
      return parseError('IPv4 地址的每一段必须在 0–255 之间');
    }
    return rawHost;
  }

  if (!/^[A-Za-z0-9._-]+$/.test(rawHost)) {
    return parseError('主机包含非法字符；国际化域名请使用 Punycode，IPv6 地址请放在 [] 中');
  }

  const labels = rawHost.split('.');
  if (labels.some((label) => !label)) {
    return parseError('主机名不能包含空的域名段或多余的点');
  }
  if (
    labels.some(
      (label) =>
        label.length > 63 ||
        label.startsWith('-') ||
        label.endsWith('-'),
    )
  ) {
    return parseError('域名段不能为空、超过 63 个字符或以连字符开头/结尾');
  }

  return rawHost.toLowerCase();
}

function parsePort(rawPort: string): number {
  if (!/^\d+$/.test(rawPort)) {
    return parseError('端口必须是十进制数字；SCP-like 地址不支持端口，请改用 ssh://host:port/owner/repo.git');
  }
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return parseError('端口必须是 1–65535 之间的整数');
  }
  return port;
}

function parseAuthority(rawAuthority: string, protocol: GitProtocol): Authority {
  if (!rawAuthority) return parseError('地址缺少主机部分');

  let userinfo: Userinfo | null = null;
  let hostPort = rawAuthority;
  const atIndex = rawAuthority.lastIndexOf('@');
  if (atIndex !== -1) {
    userinfo = parseUserinfo(rawAuthority.slice(0, atIndex), protocol);
    hostPort = rawAuthority.slice(atIndex + 1);
  }

  let host: string;
  let port: number | null = null;

  if (hostPort.startsWith('[')) {
    const closingBracket = hostPort.indexOf(']');
    if (closingBracket === -1) {
      return parseError('IPv6 主机缺少结束方括号');
    }
    const ipv6 = hostPort.slice(1, closingBracket);
    if (!isValidIpv6(ipv6)) return parseError('IPv6 主机地址不合法');
    host = `[${ipv6.toLowerCase()}]`;

    const remainder = hostPort.slice(closingBracket + 1);
    if (remainder) {
      if (!remainder.startsWith(':') || remainder.length === 1) {
        return parseError('IPv6 主机括号后只能跟 :port');
      }
      port = parsePort(remainder.slice(1));
    }
  } else {
    const colonIndex = hostPort.indexOf(':');
    if (colonIndex !== -1) {
      if (hostPort.indexOf(':', colonIndex + 1) !== -1) {
        return parseError('裸 IPv6 地址存在歧义，请写成 ssh://[2001:db8::1]/owner/repo.git 形式')
      }
      host = validateHost(hostPort.slice(0, colonIndex));
      port = parsePort(hostPort.slice(colonIndex + 1));
    } else {
      host = validateHost(hostPort);
    }
  }

  return { host, port, userinfo };
}

function parseRepositoryPath(rawPath: string): ParsedPath {
  if (!rawPath) {
    return parseError('地址缺少仓库路径，至少需要 repository，通常为 owner/repository.git');
  }
  if (rawPath.startsWith('/')) {
    return parseError('仓库路径不能以 / 开头；请使用 host/owner/repository.git 或 host:owner/repository.git');
  }

  // 容忍末尾单个斜杠，但不接受空路径段或重复分隔符。
  const pathWithoutTrailingSlash = rawPath.endsWith('/') ? rawPath.slice(0, -1) : rawPath;
  const rawSegments = pathWithoutTrailingSlash.split('/');
  if (rawSegments.some((segment) => !segment)) {
    return parseError('namespace 或仓库名中存在空路径段、重复斜杠或末尾多余斜杠');
  }

  const segments = rawSegments.map((segment) => {
    const decoded = decodeComponent(segment, '路径');
    if (!decoded) return parseError('namespace 或仓库名不能为空');
    if (decoded === '.' || decoded === '..') {
      return parseError('路径不能包含 . 或 .. 路径段');
    }
    if (decoded.includes('/') || decoded.includes('\\')) {
      return parseError('路径段中的编码斜杠会改变 namespace 层级，请直接使用 / 分隔层级');
    }
    if (/[\u0000-\u001f\u007f]/.test(decoded)) {
      return parseError('路径包含控制字符');
    }
    return decoded;
  });

  const repositoryWithSuffix = segments.at(-1)!;
  const hasGitSuffix = /\.git$/i.test(repositoryWithSuffix);
  const repository = hasGitSuffix
    ? repositoryWithSuffix.slice(0, -4)
    : repositoryWithSuffix;

  if (!repository) return parseError('去除 .git 后仓库名不能为空');

  const namespaceSegments = segments.slice(0, -1);
  const owner = namespaceSegments[0] ?? null;
  const namespace = namespaceSegments.length > 0 ? namespaceSegments.join('/') : null;
  const subgroups = namespaceSegments.slice(1);
  const canonicalPath = [...namespaceSegments, repository]
    .map((segment) => encodeURIComponent(segment))
    .join('/');

  return {
    owner,
    namespace,
    subgroups,
    repository,
    hasGitSuffix,
    canonicalPath,
  };
}

function buildAuthority(authority: Authority): string {
  const userinfo = authority.userinfo ? `${authority.userinfo.redacted}@` : '';
  const port = authority.port === null ? '' : `:${authority.port}`;
  return `${userinfo}${authority.host}${port}`;
}

function buildReport(
  protocol: GitProtocol,
  authority: Authority,
  path: ParsedPath,
  redactedRemote: string,
): GitRemoteReport {
  const canBuildWebUrl = protocol === 'http' || protocol === 'https';
  const port = authority.port === null ? '' : `:${authority.port}`;
  const webUrl = canBuildWebUrl
    ? `${protocol}://${authority.host}${port}/${path.canonicalPath}`
    : null;

  return {
    protocol,
    username: authority.userinfo?.username ?? null,
    usernameMasked: authority.userinfo?.usernameMasked ?? false,
    hasUserinfo: authority.userinfo?.hasUserinfo ?? false,
    redactionApplied: authority.userinfo?.redactionApplied ?? false,
    host: authority.host,
    port: authority.port,
    owner: path.owner,
    namespace: path.namespace,
    subgroups: path.subgroups,
    repository: path.repository,
    hasGitSuffix: path.hasGitSuffix,
    webUrl,
    redactedRemote,
  };
}

function parseUrlRemote(raw: string, scheme: string): GitRemoteReport {
  const protocol = scheme.toLowerCase() as 'http' | 'https' | 'ssh' | 'git';
  const rest = raw.slice(scheme.length + 3);
  const slashIndex = rest.indexOf('/');
  const rawAuthority = slashIndex === -1 ? rest : rest.slice(0, slashIndex);
  const rawPath = slashIndex === -1 ? '' : rest.slice(slashIndex + 1);
  const authority = parseAuthority(rawAuthority, protocol);
  const path = parseRepositoryPath(rawPath);
  const redactedRemote = `${protocol}://${buildAuthority(authority)}/${rawPath}`;

  return buildReport(protocol, authority, path, redactedRemote);
}

function parseScpLikeRemote(raw: string): GitRemoteReport {
  const colonIndex = raw.indexOf(':');
  if (colonIndex <= 0) {
    return parseError('无法识别为 Git remote；本地文件路径和裸仓库名不在支持范围内，请输入完整 URL 或 host:owner/repository.git');
  }

  const rawAuthority = raw.slice(0, colonIndex);
  const rawPath = raw.slice(colonIndex + 1);
  const authority = parseAuthority(rawAuthority, 'scp-like');

  if (authority.port !== null) {
    return parseError('SCP-like 地址不支持端口，请改用 ssh://host:port/owner/repository.git');
  }
  if (rawPath.includes(':')) {
    return parseError('SCP-like 路径包含额外冒号；若要指定端口，请使用 ssh://host:port/owner/repository.git');
  }
  if (/^\d+\//.test(rawPath)) {
    return parseError('SCP-like 不支持端口，数字开头的首段 namespace 存在歧义；若 2222 是端口，请改用 ssh://host:2222/owner/repository.git');
  }

  const path = parseRepositoryPath(rawPath);
  const redactedRemote = `${buildAuthority(authority)}:${rawPath}`;
  return buildReport('scp-like', authority, path, redactedRemote);
}

/**
 * 解析单个 Git remote。失败时错误消息不包含原始输入或其中的认证信息。
 */
export function parseGitRemote(input: string): GitRemoteReport {
  if (typeof input !== 'string') return parseError('请输入 Git remote 字符串');
  const raw = input.trim();
  if (!raw) return parseError('请输入 Git remote');
  if (raw.length > MAX_INPUT_LENGTH) return parseError(`输入过长，请限制在 ${MAX_INPUT_LENGTH} 个字符以内`);

  if (/^[A-Za-z]:/.test(raw)) {
    return parseError('单字母主机或 Windows 驱动器路径存在歧义；本地路径不受支持，请输入完整 HTTP(S)、SSH 或 SCP-like 远程地址');
  }
  if (/\s/.test(raw)) {
    return parseError('remote 中不能包含空白；含特殊字符的用户名、密码或路径应先进行百分号编码');
  }
  if (/[\\?#]/.test(raw)) {
    return parseError('remote 不能包含反斜杠、查询字符串或 URL fragment；请只填写仓库地址，并对特殊字符做百分号编码');
  }
  // 阻止换行及其他控制字符进入后续输出。
  if (/[\u0000-\u001f\u007f]/.test(raw)) {
    return parseError('remote 不能包含控制字符');
  }

  const schemeMatch = /^([A-Za-z][A-Za-z0-9+.-]*):\/\//.exec(raw);
  if (schemeMatch) {
    const scheme = schemeMatch[1]!;
    if (!SUPPORTED_SCHEMES.has(scheme.toLowerCase())) {
      return parseError('不支持该协议；仅支持 HTTP、HTTPS、SSH、SCP-like 与 git://');
    }
    return parseUrlRemote(raw, scheme);
  }

  const possibleScheme = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(raw)?.[1];
  if (possibleScheme && SUPPORTED_SCHEMES.has(possibleScheme.toLowerCase())) {
    return parseError('该协议的 URL 必须在冒号后包含 ://；SCP-like 地址则应使用 host:owner/repository.git');
  }
  if (/^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(raw)) {
    return parseError('无法识别协议；仅支持 HTTP、HTTPS、SSH、SCP-like 与 git://');
  }

  return parseScpLikeRemote(raw);
}

/** 显式按字段生成安全 JSON，避免把未来可能加入的内部原始字段一并导出。 */
export function serializeGitRemoteReport(report: GitRemoteReport): string {
  return JSON.stringify(
    {
      protocol: report.protocol,
      username: report.username,
      usernameMasked: report.usernameMasked,
      hasUserinfo: report.hasUserinfo,
      redactionApplied: report.redactionApplied,
      host: report.host,
      port: report.port,
      owner: report.owner,
      namespace: report.namespace,
      subgroups: report.subgroups,
      repository: report.repository,
      hasGitSuffix: report.hasGitSuffix,
      webUrl: report.webUrl,
      redactedRemote: report.redactedRemote,
    },
    null,
    2,
  );
}
