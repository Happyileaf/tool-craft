export type Severity = 'error' | 'warning';

export type Issue = {
  severity: Severity;
  message: string;
  line?: number;
};

export type Submodule = {
  name: string;
  nameLine: number;
  path?: string;
  pathLine?: number;
  url?: string;
  urlLine?: number;
  branch?: string;
  branchLine?: number;
  status?: SubmoduleStatus;
};

export type SubmoduleStatus = {
  flag: ' ' | '-' | '+' | 'U';
  commit: string;
  path: string;
  describe?: string;
  line: number;
  label: string;
};

export type CheckResult = {
  modules: Submodule[];
  issues: Issue[];
  statusProvided: boolean;
};

function unquoteSectionName(raw: string): string | null {
  const match = /^submodule\s+"((?:\\.|[^"\\])*)"$/i.exec(raw.trim());
  if (!match) return null;
  try {
    return JSON.parse(`"${match[1]}"`) as string;
  } catch {
    return null;
  }
}

export function normalizeSubmodulePath(value: string): string {
  const parts: string[] = [];
  for (const part of value.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (parts.length > 0 && parts[parts.length - 1] !== '..') parts.pop();
      else parts.push('..');
    } else {
      parts.push(part);
    }
  }
  return parts.join('/');
}

function isUnsafePath(path: string): boolean {
  return path.startsWith('/') || path.startsWith('\\') || /^[A-Za-z]:[\\/]/.test(path)
    || path.split(/[\\/]/).includes('..') && normalizeSubmodulePath(path).startsWith('../')
    || normalizeSubmodulePath(path) === '..';
}

export function parseGitmodules(input: string): { modules: Submodule[]; issues: Issue[] } {
  const modules: Submodule[] = [];
  const issues: Issue[] = [];
  let current: Submodule | null = null;

  input.split(/\r?\n/).forEach((raw, index) => {
    const line = index + 1;
    const text = raw.trim();
    if (!text || text.startsWith('#') || text.startsWith(';')) return;
    if (text.startsWith('[')) {
      if (!text.endsWith(']')) {
        issues.push({ severity: 'error', line, message: '配置节缺少结束方括号。' });
        current = null;
        return;
      }
      const name = unquoteSectionName(text.slice(1, -1));
      if (name === null) {
        issues.push({ severity: 'warning', line, message: '忽略非 submodule 或名称无法解析的配置节。' });
        current = null;
        return;
      }
      if (!name) issues.push({ severity: 'error', line, message: '子模块名称不能为空。' });
      current = { name, nameLine: line };
      modules.push(current);
      return;
    }

    if (!current) {
      issues.push({ severity: 'error', line, message: '字段不属于任何 submodule 配置节。' });
      return;
    }
    const match = /^([A-Za-z][A-Za-z0-9_-]*)\s*=\s*(.*?)\s*$/.exec(text);
    if (!match) {
      issues.push({ severity: 'error', line, message: '无法识别的配置行，应为 key = value。' });
      return;
    }
    const key = match[1]!.toLowerCase();
    let value = match[2]!;
    if ((value.startsWith('"') && value.endsWith('"')) || (!value.includes('"') && /[#;]/.test(value))) {
      if (value.startsWith('"') && value.endsWith('"')) {
        try { value = JSON.parse(value) as string; } catch { /* 保留原值供后续校验 */ }
      } else {
        value = value.replace(/\s+[#;].*$/, '').trim();
      }
    }
    if (!['path', 'url', 'branch'].includes(key)) return;
    const field = key as 'path' | 'url' | 'branch';
    if (current[field] !== undefined) {
      issues.push({ severity: 'warning', line, message: `${current.name} 的 ${field} 字段重复，后值将覆盖前值用于本次检查。` });
    }
    current[field] = value;
    current[`${field}Line`] = line;
  });

  const names = new Map<string, number>();
  const paths = new Map<string, { path: string; module: Submodule; line: number }>();
  for (const module of modules) {
    const previousName = names.get(module.name);
    if (previousName !== undefined) {
      issues.push({ severity: 'error', line: module.nameLine, message: `重复子模块名称“${module.name}”；首次出现于第 ${previousName} 行。` });
    } else {
      names.set(module.name, module.nameLine);
    }
    if (!module.path) {
      issues.push({ severity: 'error', line: module.nameLine, message: `${module.name} 缺少必填 path。` });
    } else {
      if (!module.path.trim()) issues.push({ severity: 'error', line: module.pathLine, message: `${module.name} 的 path 不能为空。` });
      if (isUnsafePath(module.path)) {
        issues.push({ severity: 'error', line: module.pathLine, message: `${module.name} 的 path“${module.path}”是绝对路径或会逃逸仓库根目录。` });
      }
      const normalized = normalizeSubmodulePath(module.path.replaceAll('\\', '/'));
      const previousPath = paths.get(normalized);
      if (previousPath) {
        issues.push({ severity: 'error', line: module.pathLine, message: `路径 ${module.path} 与 ${previousPath.module.name}（第 ${previousPath.line} 行）重复。` });
      } else {
        paths.set(normalized, { path: module.path, module, line: module.pathLine ?? module.nameLine });
      }
    }
    if (!module.url) {
      issues.push({ severity: 'error', line: module.urlLine ?? module.nameLine, message: `${module.name} 缺少必填 url。` });
    } else if (!module.url.trim()) {
      issues.push({ severity: 'error', line: module.urlLine, message: `${module.name} 的 url 不能为空。` });
    }
  }
  return { modules, issues };
}

function unquoteGitPath(path: string): string {
  if (!path.startsWith('"') || !path.endsWith('"')) return path;
  try {
    return JSON.parse(path) as string;
  } catch {
    return path.slice(1, -1);
  }
}

export function parseSubmoduleStatus(input: string): { statuses: SubmoduleStatus[]; issues: Issue[] } {
  const statuses: SubmoduleStatus[] = [];
  const issues: Issue[] = [];
  if (!input.trim()) return { statuses, issues };
  const labels = {
    ' ': '已初始化，检出提交与索引一致',
    '-': '未初始化',
    '+': '已检出提交与索引不一致',
    U: '合并冲突',
  } as const;

  input.split(/\r?\n/).forEach((raw, index) => {
    const line = index + 1;
    if (!raw.trim()) return;
    const match = /^([ \-+U])([0-9a-fA-F]{40,64})\s+(.+)$/.exec(raw);
    if (!match) {
      issues.push({ severity: 'error', line, message: '无法识别 status 行；应以空格、-、+ 或 U 开头，后接完整提交哈希和路径。' });
      return;
    }
    let remainder = match[3]!.trim();
    let describe: string | undefined;
    const describeMatch = /\s+\(([^()]*)\)\s*$/.exec(remainder);
    if (describeMatch) {
      describe = describeMatch[1];
      remainder = remainder.slice(0, describeMatch.index).trim();
    }
    statuses.push({
      flag: match[1] as SubmoduleStatus['flag'],
      commit: match[2]!,
      path: unquoteGitPath(remainder),
      describe,
      line,
      label: labels[match[1] as keyof typeof labels],
    });
  });
  return { statuses, issues };
}

export function checkGitmodules(configInput: string, statusInput = ''): CheckResult {
  const config = parseGitmodules(configInput);
  const status = parseSubmoduleStatus(statusInput);
  const issues = [...config.issues, ...status.issues];
  const statusProvided = statusInput.trim().length > 0;
  const byPath = new Map<string, Submodule>();
  for (const module of config.modules) {
    if (module.path) byPath.set(normalizeSubmodulePath(module.path.replaceAll('\\', '/')), module);
  }
  const associated = new Set<Submodule>();

  for (const state of status.statuses) {
    const module = byPath.get(normalizeSubmodulePath(state.path));
    if (!module) {
      issues.push({ severity: 'warning', line: state.line, message: `status 路径“${state.path}”无法关联到任何 .gitmodules path。` });
      continue;
    }
    if (associated.has(module)) {
      issues.push({ severity: 'warning', line: state.line, message: `${module.name} 出现多条 status 记录，后一条仍展示但请核对输出。` });
    }
    associated.add(module);
    module.status = state;
    if (state.flag === '-') issues.push({ severity: 'warning', line: state.line, message: `${module.name} 未初始化（status 前缀 -）。` });
    if (state.flag === '+') issues.push({ severity: 'error', line: state.line, message: `${module.name} 检出提交与索引不一致（status 前缀 +）。` });
    if (state.flag === 'U') issues.push({ severity: 'error', line: state.line, message: `${module.name} 存在合并冲突（status 前缀 U）。` });
  }

  if (statusProvided) {
    for (const module of config.modules) {
      if (module.path && !associated.has(module)) {
        issues.push({ severity: 'warning', line: module.pathLine, message: `${module.name} 在 status 输出中缺少对应路径 ${module.path}。` });
      }
    }
  }
  return { modules: config.modules, issues, statusProvided };
}
