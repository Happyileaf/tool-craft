export type GitProtocol = 'https' | 'http' | 'ssh' | 'git+ssh' | 'git' | 'scp-like';

export type ParseErrorCode =
  | 'empty'
  | 'whitespace'
  | 'unsupported-protocol'
  | 'unsupported-local-path'
  | 'invalid-format'
  | 'missing-host'
  | 'invalid-host'
  | 'invalid-ipv6'
  | 'invalid-port'
  | 'invalid-userinfo'
  | 'git-userinfo'
  | 'missing-path'
  | 'invalid-path'
  | 'query-or-fragment';

export type WebUrlReasonCode =
  | 'unsupported-protocol'
  | 'unknown-ssh-host'
  | 'incomplete-namespace'
  | 'unsupported-path';

export interface ParseOptions {
  /** Remove the login from ssh://, git+ssh:// and SCP-like remotes. */
  removeSshLogin?: boolean;
}

export interface ParsedGitRemote {
  protocol: GitProtocol;
  /** Login retained in the sanitized remote. HTTP(S) userinfo is always removed. */
  login: string | null;
  /** Host without IPv6 brackets. */
  host: string;
  port: number | null;
  /** Repository path without a leading slash, preserving .git and trailing slash. */
  path: string;
  /** First path segment, when present. */
  owner: string | null;
  /** Path segments between owner and repository, joined by / for subgroups. */
  group: string | null;
  /** Repository segment without a terminal .git suffix. */
  repo: string;
  gitSuffix: boolean;
  sanitized: string;
  webUrl: string | null;
  webUrlReason: string | null;
  webUrlReasonCode: WebUrlReasonCode | null;
}

export type RemoteLineResult =
  | {
      lineNumber: number;
      ok: true;
      remote: ParsedGitRemote;
    }
  | {
      lineNumber: number;
      ok: false;
      errorCode: ParseErrorCode;
      error: string;
    };

export interface BatchParseResult {
  rows: RemoteLineResult[];
  validCount: number;
  errorCount: number;
  blankLineCount: number;
}

const SCHEME_PATTERN = /^([A-Za-z][A-Za-z0-9+.-]*):\/\//;
const WEB_HOST_ALIASES: Record<string, string> = {
  'github.com': 'github.com',
  'www.github.com': 'github.com',
  'ssh.github.com': 'github.com',
  'gitlab.com': 'gitlab.com',
  'bitbucket.org': 'bitbucket.org',
  'codeberg.org': 'codeberg.org',
  'gitea.com': 'gitea.com',
};

const PARSE_ERROR_MESSAGES: Record<ParseErrorCode, string> = {
  empty: '远程地址为空',
  whitespace: '远程地址不能包含空白字符，每行只能填写一个地址',
  'unsupported-protocol': '仅支持 HTTP(S)、ssh://、git+ssh://、git:// 与 SCP-like 地址',
  'unsupported-local-path': '不支持本地路径；请填写带主机的 Git 远程地址',
  'invalid-format': '地址格式无效',
  'missing-host': '缺少主机名',
  'invalid-host': '主机名包含非法字符或格式不完整',
  'invalid-ipv6': 'IPv6 地址无效；请使用方括号，例如 [2001:db8::1]',
  'invalid-port': '端口必须是 1–65535 之间的数字',
  'invalid-userinfo': '登录名无效或包含未转义的 @',
  'git-userinfo': 'git:// 地址不允许 userinfo；为避免泄露凭据，已拒绝解析',
  'missing-path': '缺少仓库路径',
  'invalid-path': '仓库路径为空、包含空段、路径穿越或未转义的特殊字符',
  'query-or-fragment': '为避免泄露令牌，不接受 URL 查询串或片段；请先移除 ? 或 # 后的内容',
};

const WEB_REASON_MESSAGES: Record<WebUrlReasonCode, string> = {
  'unsupported-protocol': 'git:// 不用于 Web 仓库页面，因此不生成 Web URL',
  'unknown-ssh-host':
    '无法确认该 SSH 主机的 Web 路径规则；仅为已知常规托管主机生成 Web URL',
  'incomplete-namespace': '路径缺少 owner/group 命名空间，无法可靠生成仓库 Web URL',
  'unsupported-path': '以 ~ 开头的路径可能是服务器主目录，不能直接推断为 Web 命名空间',
};

export class GitRemoteParseError extends Error {
  readonly code: ParseErrorCode;

  constructor(code: ParseErrorCode) {
    super(PARSE_ERROR_MESSAGES[code]);
    this.name = 'GitRemoteParseError';
    this.code = code;
  }
}

function parsePort(value: string): number {
  if (!/^\d{1,5}$/.test(value)) throw new GitRemoteParseError('invalid-port');
  const port = Number(value);
  if (port < 1 || port > 65535) throw new GitRemoteParseError('invalid-port');
  return port;
}

function isValidHostname(host: string): boolean {
  if (host.length === 0 || host.length > 253) return false;
  const labels = host.split('.');
  return labels.every(
    (label) =>
      label.length > 0 &&
      label.length <= 63 &&
      /^[A-Za-z0-9_](?:[A-Za-z0-9_-]*[A-Za-z0-9_])?$/.test(label),
  );
}

function isValidIPv6(address: string): boolean {
  if (address.length === 0 || !/^[0-9A-Fa-f:.]+$/.test(address)) return false;
  const halves = address.split('::');
  if (halves.length > 2) return false;
  const compressed = halves.length === 2;
  const left = halves[0] ?? '';
  const right = compressed ? (halves[1] ?? '') : address;
  const leftGroups = left === '' ? [] : left.split(':');
  const rightGroups = right === '' ? [] : right.split(':');
  const groups = [...leftGroups, ...rightGroups];
  if (groups.some((group) => !/^[0-9A-Fa-f]{1,4}$/.test(group))) return false;
  return compressed ? groups.length < 8 : groups.length === 8;
}

function parseHostPort(authority: string): { host: string; port: number | null } {
  if (authority === '') throw new GitRemoteParseError('missing-host');

  if (authority.startsWith('[')) {
    const closing = authority.indexOf(']');
    if (closing === -1) throw new GitRemoteParseError('invalid-ipv6');
    const host = authority.slice(1, closing);
    if (!isValidIPv6(host)) throw new GitRemoteParseError('invalid-ipv6');
    const remainder = authority.slice(closing + 1);
    if (remainder === '') return { host, port: null };
    if (!remainder.startsWith(':')) throw new GitRemoteParseError('invalid-format');
    return { host, port: parsePort(remainder.slice(1)) };
  }

  const colonCount = (authority.match(/:/g) ?? []).length;
  if (colonCount > 1) throw new GitRemoteParseError('invalid-ipv6');
  const colon = authority.lastIndexOf(':');
  const host = colon === -1 ? authority : authority.slice(0, colon);
  const portText = colon === -1 ? null : authority.slice(colon + 1);
  if (!isValidHostname(host)) throw new GitRemoteParseError('invalid-host');
  return { host, port: portText === null ? null : parsePort(portText) };
}

function validateLogin(login: string): void {
  if (
    login === '' ||
    login.includes('@') ||
    !/^[A-Za-z0-9._~!$&'()*+,;=%-]+$/.test(login)
  ) {
    throw new GitRemoteParseError('invalid-userinfo');
  }
}

function parsePath(rawPath: string): {
  path: string;
  owner: string | null;
  group: string | null;
  repo: string;
  gitSuffix: boolean;
} {
  if (rawPath === '') throw new GitRemoteParseError('missing-path');
  if (rawPath.startsWith('/') || rawPath.includes('\\')) {
    throw new GitRemoteParseError('invalid-path');
  }
  if (/%(?![0-9A-Fa-f]{2})/.test(rawPath)) {
    throw new GitRemoteParseError('invalid-path');
  }

  const path = rawPath;
  const segments = path.split('/');
  if (segments.at(-1) === '') segments.pop();
  if (
    segments.length === 0 ||
    segments.some(
      (segment) =>
        segment === '' ||
        segment === '.' ||
        segment === '..' ||
        segment === '.git' ||
        /[\x00-\x1f\x7f?#]/.test(segment),
    )
  ) {
    throw new GitRemoteParseError('invalid-path');
  }

  const repoSegment = segments.at(-1);
  if (repoSegment === undefined) throw new GitRemoteParseError('invalid-path');
  const gitSuffix = /\.git$/i.test(repoSegment);
  const repo = gitSuffix ? repoSegment.slice(0, -4) : repoSegment;
  if (repo === '' || repo === '.' || repo === '..') {
    throw new GitRemoteParseError('invalid-path');
  }

  return {
    path,
    owner: segments.length >= 2 ? (segments[0] ?? null) : null,
    group: segments.length > 2 ? segments.slice(1, -1).join('/') : null,
    repo,
    gitSuffix,
  };
}

function hostForUrl(host: string): string {
  return host.includes(':') ? `[${host}]` : host;
}

function buildWebUrl(
  protocol: GitProtocol,
  host: string,
  port: number | null,
  path: string,
  owner: string | null,
): { webUrl: string | null; reasonCode: WebUrlReasonCode | null } {
  let reasonCode: WebUrlReasonCode | null = null;
  const isSsh = protocol === 'ssh' || protocol === 'git+ssh' || protocol === 'scp-like';
  const canonicalHost = isSsh ? WEB_HOST_ALIASES[host.toLowerCase()] : host;
  if (protocol === 'git') reasonCode = 'unsupported-protocol';
  else if (owner === null) reasonCode = 'incomplete-namespace';
  else if (owner === '~') reasonCode = 'unsupported-path';
  else if (isSsh && canonicalHost === undefined) reasonCode = 'unknown-ssh-host';

  if (reasonCode !== null || canonicalHost === undefined) {
    return { webUrl: null, reasonCode: reasonCode ?? 'unknown-ssh-host' };
  }

  const webPath = path.replace(/\/+$/, '').replace(/\.git$/i, '');
  const scheme = protocol === 'http' ? 'http' : 'https';
  const portSuffix = !isSsh && port !== null ? `:${port}` : '';
  return {
    webUrl: `${scheme}://${hostForUrl(canonicalHost)}${portSuffix}/${webPath}`,
    reasonCode: null,
  };
}

function parseUrlRemote(
  text: string,
  scheme: string,
  options: ParseOptions,
): ParsedGitRemote {
  const protocol = scheme.toLowerCase() as GitProtocol;
  const remainder = text.slice(scheme.length + 3);
  if (remainder === '' || remainder.startsWith('/')) {
    throw new GitRemoteParseError('missing-host');
  }
  if (/[?#]/.test(remainder)) throw new GitRemoteParseError('query-or-fragment');

  const slashIndex = remainder.indexOf('/');
  const authority = slashIndex === -1 ? remainder : remainder.slice(0, slashIndex);
  const rawPath = slashIndex === -1 ? '' : remainder.slice(slashIndex + 1);

  let login: string | null = null;
  let hostPort = authority;
  const atIndex = authority.lastIndexOf('@');
  if (atIndex !== -1) {
    const userinfo = authority.slice(0, atIndex);
    hostPort = authority.slice(atIndex + 1);
    if (protocol === 'git') throw new GitRemoteParseError('git-userinfo');
    if (protocol === 'ssh' || protocol === 'git+ssh') {
      const rawLogin = userinfo.split(':', 1)[0] ?? '';
      validateLogin(rawLogin);
      login = options.removeSshLogin ? null : rawLogin;
    }
    // HTTP(S) username and password/token are always discarded without validation
    // or retention, including the token-only and oauth2:TOKEN forms.
  }

  const { host, port } = parseHostPort(hostPort);
  const pathFields = parsePath(rawPath);
  const portSuffix = port === null ? '' : `:${port}`;
  const loginPrefix = login === null ? '' : `${login}@`;
  const sanitized =
    protocol === 'https' || protocol === 'http' || protocol === 'git'
      ? `${protocol}://${hostForUrl(host)}${portSuffix}/${pathFields.path}`
      : `${protocol}://${loginPrefix}${hostForUrl(host)}${portSuffix}/${pathFields.path}`;
  const web = buildWebUrl(protocol, host, port, pathFields.path, pathFields.owner);

  return {
    protocol,
    login,
    host,
    port,
    ...pathFields,
    sanitized,
    webUrl: web.webUrl,
    webUrlReasonCode: web.reasonCode,
    webUrlReason: web.reasonCode === null ? null : WEB_REASON_MESSAGES[web.reasonCode],
  };
}

function parseScpLike(text: string, options: ParseOptions): ParsedGitRemote {
  const match = /^(?:([^@/\s]+)@)?([^:/\s]+):(.+)$/.exec(text);
  if (!match) {
    if (!text.includes('://') && !/^[^@/]+@[^:]+:.+/.test(text)) {
      throw new GitRemoteParseError('unsupported-local-path');
    }
    throw new GitRemoteParseError('invalid-format');
  }

  const [, rawLogin, host, rawPath] = match;
  if (rawLogin !== undefined) validateLogin(rawLogin);
  if (host === undefined || rawPath === undefined) {
    throw new GitRemoteParseError('invalid-format');
  }
  if (!isValidHostname(host)) throw new GitRemoteParseError('invalid-host');
  if (/^[A-Za-z]:[\\/]/.test(text)) {
    throw new GitRemoteParseError('unsupported-local-path');
  }
  if (/[?#]/.test(rawPath)) throw new GitRemoteParseError('query-or-fragment');

  const pathFields = parsePath(rawPath);
  const login = rawLogin === undefined || options.removeSshLogin ? null : rawLogin;
  const sanitized = `${login === null ? '' : `${login}@`}${host}:${pathFields.path}`;
  const web = buildWebUrl('scp-like', host, null, pathFields.path, pathFields.owner);

  return {
    protocol: 'scp-like',
    login,
    host,
    port: null,
    ...pathFields,
    sanitized,
    webUrl: web.webUrl,
    webUrlReasonCode: web.reasonCode,
    webUrlReason: web.reasonCode === null ? null : WEB_REASON_MESSAGES[web.reasonCode],
  };
}

/** Parse one remote. The original input is never included in returned errors. */
export function parseGitRemote(input: string, options: ParseOptions = {}): ParsedGitRemote {
  if (typeof input !== 'string' || input.trim() === '') {
    throw new GitRemoteParseError('empty');
  }
  const text = input.trim();
  if (/\s/.test(text)) throw new GitRemoteParseError('whitespace');
  if (/^[A-Za-z]:[\\/]/.test(text)) {
    throw new GitRemoteParseError('unsupported-local-path');
  }

  const schemeMatch = SCHEME_PATTERN.exec(text);
  if (schemeMatch) {
    const scheme = schemeMatch[1] ?? '';
    const protocol = scheme.toLowerCase();
    if (!['https', 'http', 'ssh', 'git+ssh', 'git'].includes(protocol)) {
      throw new GitRemoteParseError('unsupported-protocol');
    }
    return parseUrlRemote(text, scheme, options);
  }

  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(text)) {
    throw new GitRemoteParseError('unsupported-protocol');
  }
  return parseScpLike(text, options);
}

/** Parse non-empty physical lines independently, retaining their original line numbers. */
export function parseRemoteLines(
  input: string,
  options: ParseOptions = {},
): BatchParseResult {
  const rows: RemoteLineResult[] = [];
  let validCount = 0;
  let errorCount = 0;
  let blankLineCount = 0;

  if (typeof input !== 'string') {
    return { rows, validCount, errorCount, blankLineCount };
  }

  input.split(/\r?\n/).forEach((line, index) => {
    const lineNumber = index + 1;
    if (line.trim() === '') {
      blankLineCount += 1;
      return;
    }
    try {
      const remote = parseGitRemote(line, options);
      rows.push({ lineNumber, ok: true, remote });
      validCount += 1;
    } catch (error) {
      const code = error instanceof GitRemoteParseError ? error.code : 'invalid-format';
      rows.push({
        lineNumber,
        ok: false,
        errorCode: code,
        error: PARSE_ERROR_MESSAGES[code],
      });
      errorCount += 1;
    }
  });

  return { rows, validCount, errorCount, blankLineCount };
}

export function successfulRemotes(result: BatchParseResult): ParsedGitRemote[] {
  return result.rows.flatMap((row) => (row.ok ? [row.remote] : []));
}

export function buildSanitizedText(result: BatchParseResult): string {
  return successfulRemotes(result)
    .map((remote) => remote.sanitized)
    .join('\n');
}

export function buildWebUrlsText(result: BatchParseResult): string {
  return successfulRemotes(result)
    .flatMap((remote) => (remote.webUrl === null ? [] : [remote.webUrl]))
    .join('\n');
}
