/**
 * 以太坊 ABI 函数选择器与事件 Topic0 计算的纯函数实现（Ethereum ABI 规范）。
 *
 * 对 canonical signature 做 keccak-256：函数/自定义 error 取前 4 字节为 selector，
 * 事件取完整 32 字节为 Topic0。规范化会剔除参数名、空格与 storage 关键字，并递归展开 tuple。
 * 零依赖，keccak-256 使用同目录本地实现。
 */

import { keccak256 } from './keccak256';

/** ABI 条目类型（仅覆盖本工具需要的子集） */
export type AbiItemType = 'function' | 'event' | 'error' | 'constructor' | 'receive' | 'fallback';

export interface AbiInput {
  name?: string;
  type: string;
  components?: AbiInput[];
  internalType?: string;
  indexed?: boolean;
}

export interface AbiItem {
  type?: AbiItemType | string;
  name?: string;
  inputs?: AbiInput[];
  stateMutability?: string;
  anonymous?: boolean;
}

/** 单条签名的计算结果 */
export interface SignatureResult {
  kind: 'function' | 'event' | 'error';
  name: string;
  canonicalSignature: string;
  /** 完整 keccak-256 摘要（0x 前缀小写） */
  hash32: string;
  /** 函数 / 自定义 error 的 4 字节 selector */
  selector?: string;
  /** 事件的 32 字节 Topic0 */
  topic0?: string;
}

/** 文本编码为 UTF-8 字节 */
function utf8Bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

/** keccak-256 并输出 0x 前缀小写 hex */
export function keccakHex(text: string): string {
  const digest = keccak256(utf8Bytes(text));
  let hex = '0x';
  for (const byte of digest) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return hex;
}

/** 递归把单个 ABI 参数规范化为类型字符串（tuple 展开为 (t1,t2,...)，保留数组后缀） */
function canonicalType(input: AbiInput): string {
  const rawType = input.type.trim();
  // 拆出数组后缀，如 tuple[] / uint256[][2]
  const arraySuffixMatch = rawType.match(/(\[.*\])+$/);
  const arraySuffix = arraySuffixMatch ? arraySuffixMatch[0] : '';
  const baseType = arraySuffix ? rawType.slice(0, rawType.length - arraySuffix.length) : rawType;

  if (baseType === 'tuple' || baseType.startsWith('tuple')) {
    if (!input.components || input.components.length === 0) {
      throw new Error(`tuple 类型 “${input.type}” 缺少 components 定义`);
    }
    const inner = input.components.map((component) => canonicalType(component)).join(',');
    return `(${inner})${arraySuffix}`;
  }

  if (!/^[a-zA-Z0-9]+$/.test(baseType)) {
    throw new Error(`不支持的 ABI 类型名：“${input.type}”`);
  }
  return `${baseType}${arraySuffix}`;
}

/** 由名称与参数数组构造 canonical signature：name(type1,type2,...)，无空格无参数名 */
export function buildCanonicalSignature(name: string, inputs: AbiInput[] = []): string {
  const types = inputs.map((input) => canonicalType(input)).join(',');
  return `${name}(${types})`;
}

/**
 * 规范化用户直接输入的签名字符串：剔除参数名、多余空白与 storage 关键字（calldata/memory/storage）。
 * 例如 transfer(address from, uint256 amount) → transfer(address,uint256)
 */
export function normalizeRawSignature(raw: string): string {
  const text = raw.trim();
  const openIndex = text.indexOf('(');
  const closeIndex = text.lastIndexOf(')');
  if (openIndex === -1 || closeIndex === -1 || closeIndex < openIndex) {
    throw new Error('签名必须包含成对括号，形如 transfer(address,uint256)');
  }
  const name = text.slice(0, openIndex).trim();
  if (name === '' || /\s/.test(name)) {
    throw new Error('函数/事件名称缺失或非法');
  }
  const inner = text.slice(openIndex + 1, closeIndex).trim();
  if (inner === '') {
    return `${name}()`;
  }

  // 按顶层逗号切分（忽略括号内逗号），逐参数剥离参数名与 storage 关键字
  const params = splitTopLevel(inner);
  const normalizedTypes = params.map((param) => normalizeParameter(param));
  return `${name}(${normalizedTypes.join(',')})`;
}

/** 按顶层逗号切分，括号内逗号不切分 */
function splitTopLevel(inner: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const char of inner) {
    if (char === '(') depth += 1;
    if (char === ')') depth -= 1;
    if (depth < 0) {
      throw new Error('tuple 括号不匹配：存在多余的 “)”');
    }
    if (char === ',' && depth === 0) {
      parts.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  if (depth !== 0) {
    throw new Error('tuple 括号不匹配：存在未闭合的 “(”');
  }
  parts.push(current);
  return parts;
}

/** 剥离单个参数的 storage 关键字与参数名，仅保留类型（含 tuple 递归） */
function normalizeParameter(param: string): string {
  const collapsed = param.replace(/\s+/g, ' ').trim();
  if (collapsed === '') {
    throw new Error('存在空参数');
  }
  // 去掉 storage 关键字
  const withoutStorage = collapsed
    .replace(/\b(calldata|memory|storage)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // tuple 类型：保留括号结构，递归规范化括号内部
  if (withoutStorage.startsWith('tuple') || withoutStorage.startsWith('(')) {
    return normalizeTupleParameter(withoutStorage);
  }

  // 普通类型：第一个 token 即类型（可能带数组后缀），其余为参数名，丢弃
  const tokens = withoutStorage.split(' ');
  const typeToken = tokens[0]!;
  if (!/^[a-zA-Z0-9\[\]]+$/.test(typeToken)) {
    throw new Error(`不支持的类型名：“${param.trim()}”`);
  }
  return typeToken;
}

/** 规范化形如 tuple(uint256 a, address b)[] memory x 的参数 */
function normalizeTupleParameter(param: string): string {
  // 直接在原始（仅折叠空白后的）参数上定位，避免 storage 关键字清理时吞掉数组后缀
  const working = param.replace(/\s+/g, ' ').trim();
  const open = working.indexOf('(');
  const close = working.lastIndexOf(')');
  if (open === -1 || close === -1 || close < open) {
    throw new Error(`tuple 参数括号不匹配：“${param.trim()}”`);
  }
  // 右括号之后到 storage 关键字/参数名之前，仅保留形如 [] 的数组后缀
  const tail = working.slice(close + 1);
  const suffixMatch = tail.match(/^((?:\[\d*\])*)/);
  const arraySuffix = suffixMatch ? suffixMatch[1] : '';
  const inner = working.slice(open + 1, close).trim();
  const innerTypes = inner === '' ? [] : splitTopLevel(inner).map((item) => normalizeParameter(item));
  return `(${innerTypes.join(',')})${arraySuffix}`;
}

/** 计算一条 canonical signature 的 selector / topic0 */
export function computeSignature(canonicalSignature: string, kind: SignatureResult['kind']): SignatureResult {
  const nameMatch = canonicalSignature.match(/^([a-zA-Z_$][a-zA-Z0-9_$]*)\(/);
  if (!nameMatch) {
    throw new Error(`canonical signature 名称非法：“${canonicalSignature}”`);
  }
  const name = nameMatch[1]!;
  const hash32 = keccakHex(canonicalSignature);
  const result: SignatureResult = {
    kind,
    name,
    canonicalSignature,
    hash32,
  };
  if (kind === 'event') {
    result.topic0 = hash32;
  } else {
    result.selector = hash32.slice(0, 10); // 0x + 8 hex = 4 字节
  }
  return result;
}

/** 便捷入口：直接输入原始签名文本与种类，内部先规范化再计算 */
export function computeFromRawSignature(raw: string, kind: SignatureResult['kind']): SignatureResult {
  return computeSignature(normalizeRawSignature(raw), kind);
}

/** 解析 ABI JSON 数组，批量产出 function/event/error 的结果（constructor/receive/fallback 跳过） */
export function parseAbi(jsonText: string): SignatureResult[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('ABI JSON 解析失败：请输入合法的 JSON 数组');
  }
  if (!Array.isArray(parsed)) {
    throw new Error('ABI 必须是条目数组（[ ... ]）');
  }

  const results: SignatureResult[] = [];
  for (const item of parsed as AbiItem[]) {
    if (!item || typeof item !== 'object') {
      throw new Error('ABI 中存在非对象条目');
    }
    const type = (item.type ?? 'function') as AbiItemType;
    if (type === 'function' || type === 'event' || type === 'error') {
      if (!item.name || item.name.trim() === '') {
        throw new Error(`${type} 条目缺少 name 字段`);
      }
      const canonical = buildCanonicalSignature(item.name, item.inputs ?? []);
      results.push(computeSignature(canonical, type === 'function' ? 'function' : type === 'event' ? 'event' : 'error'));
    }
    // constructor / receive / fallback 不产生 selector/topic0，直接排除
  }
  return results;
}

/** 在批量结果中按 selector（0x 前缀或裸 8 位 hex，大小写不敏感）反向匹配 */
export function matchSelector(results: SignatureResult[], selectorInput: string): SignatureResult | undefined {
  const normalized = selectorInput.trim().toLowerCase();
  const needle = normalized.startsWith('0x') ? normalized : `0x${normalized}`;
  return results.find((result) => result.selector === needle);
}
