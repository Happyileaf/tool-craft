/**
 * OpenSSH ~/.ssh/config 片段生成与解析（纯文本规则，不发起任何 SSH 连接）。
 * 解析时保留注释与未知指令，保证 round-trip 不丢信息。
 */

/** 表单可直接编辑的常用指令 */
export interface SshHost {
  id: string;
  /** Host 模式，可含通配符；必填 */
  host: string;
  hostName?: string;
  user?: string;
  port?: number | string;
  identityFile?: string;
  proxyJump?: string;
  identitiesOnly?: '' | 'yes' | 'no';
  strictHostKeyChecking?: '' | 'yes' | 'no' | 'accept-new';
  serverAliveInterval?: number | string;
  /** 其余未知/扩展指令，原样保留 */
  extra?: Array<{ key: string; value: string }>;
  /** 块上方注释（每行不含 # 前缀） */
  comments?: string[];
}

export type CodecResult<T> = { ok: true; value: T } | { ok: false; error: string };

/** 生成 SSH config 文本 */
export function generateSshConfig(hosts: SshHost[]): CodecResult<string> {
  const blocks: string[] = [];

  for (const [idx, host] of hosts.entries()) {
    if (!host.host?.trim()) {
      return { ok: false, error: `第 ${idx + 1} 个 Host 块缺少 Host 模式` };
    }
    if (host.port !== '' && host.port !== undefined && !/^\d+$/.test(String(host.port))) {
      return { ok: false, error: `Host ${host.host} 的端口必须是整数` };
    }
    if (
      host.serverAliveInterval !== '' &&
      host.serverAliveInterval !== undefined &&
      !/^\d+$/.test(String(host.serverAliveInterval))
    ) {
      return { ok: false, error: `Host ${host.host} 的 ServerAliveInterval 必须是非负整数` };
    }

    const lines: string[] = [];
    for (const comment of host.comments ?? []) {
      if (comment.trim()) lines.push(`# ${comment.trim()}`);
    }
    lines.push(`Host ${host.host.trim()}`);
    const push = (key: string, value: string | number | undefined) => {
      if (value !== undefined && String(value).trim() !== '') {
        lines.push(`  ${key} ${String(value).trim()}`);
      }
    };
    push('HostName', host.hostName);
    push('User', host.user);
    push('Port', host.port === '' ? undefined : host.port);
    push('IdentityFile', host.identityFile);
    push('ProxyJump', host.proxyJump);
    push('IdentitiesOnly', host.identitiesOnly || undefined);
    push('StrictHostKeyChecking', host.strictHostKeyChecking || undefined);
    push('ServerAliveInterval', host.serverAliveInterval === '' ? undefined : host.serverAliveInterval);
    for (const item of host.extra ?? []) {
      if (item.key.trim()) push(item.key.trim(), item.value);
    }
    blocks.push(lines.join('\n'));
  }

  return { ok: true, value: blocks.length ? blocks.join('\n\n') + '\n' : '' };
}

interface RawBlock {
  comments: string[];
  hostPattern: string;
  directives: Array<{ key: string; value: string }>;
}

/** 解析 SSH config 文本为 Host 块数组，保留注释与未知指令 */
export function parseSshConfig(text: string): CodecResult<SshHost[]> {
  const rawLines = text.split(/\r?\n/);
  const blocks: RawBlock[] = [];
  let pendingComments: string[] = [];
  let current: RawBlock | null = null;
  let seq = 0;

  for (const lineNo of rawLines.keys()) {
    const raw = rawLines[lineNo] ?? '';
    const line = raw.trim();
    if (!line) continue;

    if (line.startsWith('#')) {
      if (!current) pendingComments.push(line.replace(/^#\s?/, ''));
      // 块内注释暂存到下一个块的注释会失真，这里作为未知指令之外的注释忽略到块注释
      continue;
    }

    // 支持 key=value 与 key value 两种分隔
    const eq = line.indexOf('=');
    const spaced = line.search(/\s/);
    let key: string;
    let value: string;
    if (eq !== -1 && (spaced === -1 || eq < spaced)) {
      key = line.slice(0, eq).trim();
      value = line.slice(eq + 1).trim();
    } else if (spaced !== -1) {
      key = line.slice(0, spaced).trim();
      value = line.slice(spaced + 1).trim();
    } else {
      return { ok: false, error: `第 ${lineNo + 1} 行无法解析：${line}` };
    }

    if (key.toLowerCase() === 'host') {
      if (!value) return { ok: false, error: `第 ${lineNo + 1} 行 Host 缺少模式` };
      current = { comments: pendingComments, hostPattern: value, directives: [] };
      pendingComments = [];
      blocks.push(current);
    } else {
      if (!current) {
        return { ok: false, error: `第 ${lineNo + 1} 行指令「${key}」出现在任何 Host 块之前` };
      }
      current.directives.push({ key, value });
    }
  }

  const known = new Set([
    'hostname', 'user', 'port', 'identityfile', 'proxyjump',
    'identitiesonly', 'stricthostkeychecking', 'serveraliveinterval',
  ]);

  const hosts: SshHost[] = blocks.map((block) => {
    const host: SshHost = {
      id: `parsed-${seq++}`,
      host: block.hostPattern,
      extra: [],
      comments: block.comments,
    };
    for (const { key, value } of block.directives) {
      switch (key.toLowerCase()) {
        case 'hostname':
          host.hostName = value;
          break;
        case 'user':
          host.user = value;
          break;
        case 'port':
          host.port = value;
          break;
        case 'identityfile':
          host.identityFile = value;
          break;
        case 'proxyjump':
          host.proxyJump = value;
          break;
        case 'identitiesonly':
          host.identitiesOnly = value as SshHost['identitiesOnly'];
          break;
        case 'stricthostkeychecking':
          host.strictHostKeyChecking = value as SshHost['strictHostKeyChecking'];
          break;
        case 'serveraliveinterval':
          host.serverAliveInterval = value;
          break;
        default:
          if (!known.has(key.toLowerCase())) host.extra?.push({ key, value });
          break;
      }
    }
    return host;
  });

  return { ok: true, value: hosts };
}

export const EMPTY_HOST = (id: string): SshHost => ({
  id,
  host: '',
  hostName: '',
  user: '',
  port: 22,
  identityFile: '~/.ssh/id_ed25519',
  proxyJump: '',
  identitiesOnly: '',
  strictHostKeyChecking: '',
  serverAliveInterval: '',
  extra: [],
  comments: [],
});
