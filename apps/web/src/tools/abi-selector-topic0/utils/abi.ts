import {
  bytesToHex,
  keccakHash,
} from '../../sha3-keccak-hash/utils/keccak';

export type AbiKind = 'function' | 'event';
export type SignatureMode = 'auto' | AbiKind;

interface EntryBase {
  id: string;
  source: 'signature' | 'abi';
  location: string;
  label: string;
}

export interface SignatureResult extends EntryBase {
  ok: true;
  status: 'success';
  kind: AbiKind;
  canonicalSignature: string;
  hash: string;
  selector: string | null;
  warnings: string[];
}

export interface EntryIssue extends EntryBase {
  ok: false;
  status: 'error' | 'unsupported';
  message: string;
}

export type AnalysisEntry = SignatureResult | EntryIssue;

export interface AbiAnalysis {
  entries: AnalysisEntry[];
  fatalError: string | null;
}

class AbiInputError extends Error {}

function fail(message: string): never {
  throw new AbiInputError(message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertName(name: string): void {
  if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name)) {
    fail('名称无效：须以字母、下划线或 $ 开头，且只含字母、数字、下划线或 $');
  }
}

function validateDelimiters(value: string): void {
  let parentheses = 0;
  let brackets = 0;

  for (const char of value) {
    if (char === '(') parentheses += 1;
    if (char === ')') {
      parentheses -= 1;
      if (parentheses < 0) fail('括号不匹配：存在多余的右圆括号 )');
    }
    if (char === '[') brackets += 1;
    if (char === ']') {
      brackets -= 1;
      if (brackets < 0) fail('方括号不匹配：存在多余的右方括号 ]');
    }
  }

  if (parentheses > 0) fail('括号不匹配：缺少右圆括号 )');
  if (brackets > 0) fail('方括号不匹配：缺少右方括号 ]');
}

/** 按当前层级的逗号拆分参数，元组与数组内的逗号不会被误拆。 */
function splitParameters(value: string): string[] {
  if (value === '') return [];

  const parameters: string[] = [];
  let start = 0;
  let parentheses = 0;
  let brackets = 0;

  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if (char === '(') parentheses += 1;
    if (char === ')') parentheses -= 1;
    if (char === '[') brackets += 1;
    if (char === ']') brackets -= 1;

    if (char === ',' && parentheses === 0 && brackets === 0) {
      parameters.push(value.slice(start, index));
      start = index + 1;
    }
  }
  parameters.push(value.slice(start));

  if (parameters.some((parameter) => parameter.length === 0)) {
    fail('参数列表包含空参数，请检查开头、结尾或连续的逗号');
  }
  return parameters;
}

function normalizeElementaryType(type: string): string {
  if (type === 'uint') return 'uint256';
  if (type === 'int') return 'int256';
  if (type === 'byte') return 'bytes1';
  if (type === 'fixed') return 'fixed128x18';
  if (type === 'ufixed') return 'ufixed128x18';

  if (/^u?int(?:8|16|24|32|40|48|56|64|72|80|88|96|104|112|120|128|136|144|152|160|168|176|184|192|200|208|216|224|232|240|248|256)$/.test(type)) {
    return type;
  }
  if (/^bytes(?:[1-9]|[12][0-9]|3[0-2])$/.test(type)) return type;
  if (type === 'address' || type === 'bool' || type === 'string' || type === 'bytes') {
    return type;
  }
  if (type === 'function') return type;

  const fixedMatch = /^(u?fixed)(\d+)x(\d+)$/.exec(type);
  if (fixedMatch) {
    const bits = Number(fixedMatch[2]);
    const decimals = Number(fixedMatch[3]);
    if (bits >= 8 && bits <= 256 && bits % 8 === 0 && decimals <= 80) {
      return type;
    }
    fail(`定点数类型 ${type} 无效：位宽须为 8–256 且为 8 的倍数，小数位须为 0–80`);
  }

  fail(`不支持或无效的参数类型“${type || '空'}”`);
}

function normalizeArraySize(size: string): string {
  if (size === '') return '';
  if (!/^[1-9][0-9]*$/.test(size)) {
    fail(`定长数组长度“${size}”无效：须为正整数，动态数组请使用 []`);
  }
  return size;
}

function tupleComponentsFromInline(type: string): string[] {
  if (!type.startsWith('(') || !type.endsWith(')')) {
    fail('元组类型须写成 (type1,type2)，ABI 中则使用 tuple 与 components');
  }

  let depth = 0;
  for (let index = 0; index < type.length; index += 1) {
    if (type[index] === '(') depth += 1;
    if (type[index] === ')') {
      depth -= 1;
      if (depth === 0 && index !== type.length - 1) {
        fail('元组右括号后存在多余内容');
      }
    }
  }

  const inner = type.slice(1, -1);
  const parts = splitParameters(inner);
  if (parts.length === 0) fail('元组至少需要一个 component，空元组不受支持');
  return parts.map((part, index) => {
    try {
      return normalizeInlineType(part);
    } catch (error) {
      if (error instanceof AbiInputError) {
        fail(`元组第 ${index + 1} 个分量：${error.message}`);
      }
      throw error;
    }
  });
}

function normalizeInlineType(rawType: string): string {
  let type = rawType.trim();
  if (type === '') fail('参数类型不能为空');

  const suffixes: string[] = [];
  while (type.endsWith(']')) {
    const open = type.lastIndexOf('[');
    if (open < 0) fail('数组方括号不完整');
    const size = normalizeArraySize(type.slice(open + 1, -1));
    suffixes.unshift(`[${size}]`);
    type = type.slice(0, open);
  }

  if (type.startsWith('(')) {
    const components = tupleComponentsFromInline(type);
    return `(${components.join(',')})${suffixes.join('')}`;
  }

  return `${normalizeElementaryType(type)}${suffixes.join('')}`;
}

function normalizeAbiParameter(parameter: unknown, path: string): string {
  if (!isRecord(parameter)) fail(`${path} 必须是对象`);
  if (typeof parameter.type !== 'string' || parameter.type.trim() === '') {
    fail(`${path}.type 必须是非空字符串`);
  }
  if (parameter.name !== undefined && typeof parameter.name !== 'string') {
    fail(`${path}.name 必须是字符串`);
  }

  let type = parameter.type.replace(/\s+/g, '');
  const suffixes: string[] = [];
  while (type.endsWith(']')) {
    const open = type.lastIndexOf('[');
    if (open < 0) fail(`${path} 的数组方括号不完整`);
    const size = normalizeArraySize(type.slice(open + 1, -1));
    suffixes.unshift(`[${size}]`);
    type = type.slice(0, open);
  }

  if (type === 'tuple') {
    if (!Array.isArray(parameter.components)) {
      fail(`${path} 为 tuple，但 components 缺失或不是数组`);
    }
    if (parameter.components.length === 0) {
      fail(`${path}.components 至少需要一个分量`);
    }
    const components = parameter.components.map((component, index) =>
      normalizeAbiParameter(component, `${path}.components[${index}]`),
    );
    return `(${components.join(',')})${suffixes.join('')}`;
  }

  if (type.startsWith('(')) {
    return `${normalizeInlineType(type)}${suffixes.join('')}`;
  }

  return `${normalizeElementaryType(type)}${suffixes.join('')}`;
}

function parseSignature(raw: string, mode: SignatureMode): {
  kind: AbiKind;
  canonicalSignature: string;
} {
  const trimmed = raw.trim();
  const prefixMatch = /^(function|event)\b/i.exec(trimmed);
  const explicitKind = prefixMatch?.[1]?.toLowerCase() as AbiKind | undefined;

  if (explicitKind && mode !== 'auto' && explicitKind !== mode) {
    fail(`显式前缀为 ${explicitKind}，与当前选择的${mode === 'function' ? '函数' : '事件'}模式不一致`);
  }

  const kind: AbiKind = explicitKind ?? (mode === 'auto'
    ? (/^[A-Z]/.test(trimmed) ? 'event' : 'function')
    : mode);
  const withoutPrefix = explicitKind ? trimmed.slice(prefixMatch![0].length) : trimmed;
  const compact = withoutPrefix.replace(/\s+/g, '');

  if (compact === '') fail('签名不能为空');
  validateDelimiters(compact);

  const open = compact.indexOf('(');
  if (open < 0) fail('缺少左圆括号 (，正确格式为 name(type1,type2)');

  let depth = 0;
  let closing = -1;
  for (let index = open; index < compact.length; index += 1) {
    if (compact[index] === '(') depth += 1;
    if (compact[index] === ')') {
      depth -= 1;
      if (depth === 0) {
        closing = index;
        break;
      }
    }
  }
  if (closing < 0) fail('缺少与参数列表匹配的右圆括号 )');
  if (closing !== compact.length - 1) {
    fail('参数列表的右圆括号 ) 后存在多余内容；不支持 returns、参数名或 indexed 等修饰符');
  }

  const name = compact.slice(0, open);
  assertName(name);

  const body = compact.slice(open + 1, closing);
  const rawParameters = splitParameters(body);
  const parameters = rawParameters.map((parameter, index) => {
    try {
      return normalizeInlineType(parameter);
    } catch (error) {
      if (error instanceof AbiInputError) {
        fail(`第 ${index + 1} 个参数：${error.message}`);
      }
      throw error;
    }
  });

  return {
    kind,
    canonicalSignature: `${name}(${parameters.join(',')})`,
  };
}

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

function createSuccess(
  entry: EntryBase,
  kind: AbiKind,
  canonicalSignature: string,
  warnings: string[] = [],
): SignatureResult {
  const hash = `0x${keccakHash(canonicalSignature, 256, 'keccak')}`;
  const selectorBytes = kind === 'function'
    ? bytesToHex(hexToBytes(hash.slice(2, 10)))
    : null;

  return {
    ...entry,
    ok: true,
    status: 'success',
    kind,
    canonicalSignature,
    hash,
    selector: selectorBytes ? `0x${selectorBytes}` : null,
    warnings,
  };
}

function issue(
  entry: EntryBase,
  status: EntryIssue['status'],
  message: string,
): EntryIssue {
  return { ...entry, ok: false, status, message };
}

function unsupportedSignature(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^error\b/i.test(trimmed)) return '自定义 error 不生成函数 selector 或事件 topic0';
  if (/^(?:receive|fallback)\s*\(\s*\)\s*$/i.test(trimmed)) {
    return 'receive / fallback 没有用于本工具的规范函数签名，已作为不支持条目保留';
  }
  return null;
}

/** 逐行分析规范签名；空白行只用于分隔位置，不计为输入条目。 */
export function analyzeSignatures(input: string, mode: SignatureMode): AnalysisEntry[] {
  const entries: AnalysisEntry[] = [];
  const lines = input.split(/\r?\n/);

  lines.forEach((rawLine, lineIndex) => {
    if (rawLine.trim() === '') return;

    const lineNumber = lineIndex + 1;
    const location = `第 ${lineNumber} 行`;
    const base = {
      id: `signature-${lineNumber}`,
      source: 'signature' as const,
      location,
      label: rawLine.trim(),
    };

    const unsupported = unsupportedSignature(rawLine);
    if (unsupported) {
      entries.push(issue(base, 'unsupported', unsupported));
      return;
    }

    try {
      const { kind, canonicalSignature } = parseSignature(rawLine, mode);
      entries.push(createSuccess(base, kind, canonicalSignature));
    } catch (error) {
      const message = error instanceof Error ? error.message : '无法解析该签名';
      entries.push(issue(base, 'error', message));
    }
  });

  return entries;
}

const UNSUPPORTED_ABI_TYPES = new Set(['receive', 'fallback', 'error', 'constructor']);

function analyzeAbiItem(item: unknown, index: number): AnalysisEntry {
  const location = `ABI 第 ${index + 1} 项`;
  const itemName = isRecord(item) && typeof item.name === 'string' ? item.name : '';
  const base = {
    id: `abi-${index}`,
    source: 'abi' as const,
    location,
    label: itemName || `对象 #${index + 1}`,
  };

  if (!isRecord(item)) {
    return issue(base, 'error', 'ABI 条目必须是 JSON 对象');
  }
  if (typeof item.type !== 'string' || item.type.trim() === '') {
    return issue(base, 'error', '缺少有效的 type 字段（function 或 event）');
  }

  const type = item.type.trim().toLowerCase();
  if (UNSUPPORTED_ABI_TYPES.has(type)) {
    return issue(base, 'unsupported', `${type} 条目不生成函数 selector 或事件 topic0`);
  }
  if (type !== 'function' && type !== 'event') {
    return issue(base, 'error', `未知的 ABI 条目类型“${item.type}”`);
  }

  try {
    if (typeof item.name !== 'string' || item.name.trim() === '') {
      fail(`${type} 条目缺少有效的 name`);
    }
    assertName(item.name);
    if (!Array.isArray(item.inputs)) {
      fail('inputs 缺失或不是数组');
    }

    const parameterTypes = item.inputs.map((parameter, parameterIndex) =>
      normalizeAbiParameter(parameter, `inputs[${parameterIndex}]`),
    );
    const canonicalSignature = `${item.name}(${parameterTypes.join(',')})`;
    const warnings = type === 'event' && item.anonymous === true
      ? ['anonymous 事件的日志不包含签名 topic；此处仅计算规范签名哈希，不能直接当作实际日志 topic0。']
      : [];

    return createSuccess(base, type, canonicalSignature, warnings);
  } catch (error) {
    const message = error instanceof Error ? error.message : '无法处理该 ABI 条目';
    return issue(base, 'error', message);
  }
}

/** 解析 ABI JSON 并逐项生成结果；JSON 顶层错误与条目错误分别报告。 */
export function analyzeAbiJson(input: string): AbiAnalysis {
  if (input.trim() === '') return { entries: [], fatalError: null };

  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'JSON 格式错误';
    return { entries: [], fatalError: `JSON 解析失败：${message}` };
  }

  if (!Array.isArray(parsed)) {
    return { entries: [], fatalError: 'ABI JSON 顶层必须是数组；不会忽略非数组内容。' };
  }

  return {
    entries: parsed.map((item, index) => analyzeAbiItem(item, index)),
    fatalError: null,
  };
}

export function formatSuccessfulEntries(entries: AnalysisEntry[]): string {
  return entries
    .filter((entry): entry is SignatureResult => entry.ok)
    .map((entry) => entry.kind === 'function'
      ? `${entry.canonicalSignature}\nmethod selector: ${entry.selector}\nfull keccak256: ${entry.hash}`
      : `${entry.canonicalSignature}\ntopic0: ${entry.hash}`)
    .join('\n\n');
}
