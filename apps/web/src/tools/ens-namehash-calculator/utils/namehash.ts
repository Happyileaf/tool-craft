/**
 * EIP-137 ENS Namehash 纯函数实现。
 *
 * 算法：
 * 1. 域名按 `.` 拆分为标签数组（空串表示根域，标签数组为空）；
 * 2. node 初始为 32 字节全零；
 * 3. 从最右侧标签开始向左迭代：node = keccak256(node || keccak256(label))；
 * 4. 最终输出 0x 前缀的 32 字节 hex。
 *
 * 规范化遵循 ENS 规则：NFKC 归一化后转小写（完整 UTS-46 由 ENS 注册器在链上处理，
 * 本工具覆盖常见大小写与兼容字符场景并对可疑输入提示）。
 */
import { keccak256, keccak256Hex } from './keccak256';

/** 32 字节全零：根域与初始 node */
export const ZERO_NODE_HEX = '0x' + '00'.repeat(32);

export interface NamehashStep {
  /** 当前迭代处理的标签 */
  label: string;
  /** 该标签自身的 keccak256（label hash） */
  labelHash: string;
  /** 处理该标签后的累计 node */
  node: string;
}

export interface NamehashResult {
  ok: boolean;
  /** 规范化后的标签数组（左→右顺序） */
  labels: string[];
  /** 最终 namehash，失败时为 null */
  node: string | null;
  /** 从根向外的逐级展开（先处理的顶级标签排在前面） */
  steps: NamehashStep[];
  errors: string[];
  warnings: string[];
}

/**
 * 将十六进制字符串转为字节数组
 *
 * @param hex - 不含 0x 前缀的偶数长度 hex
 */
function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/**
 * 规范化域名：NFKC 归一 + 小写 + 去除首尾点
 *
 * @param name - 原始域名
 * @returns 规范化后的标签数组与告警
 */
export function normalizeName(name: string): { labels: string[]; warnings: string[] } {
  const warnings: string[] = [];
  const normalized = name
    .normalize('NFKC')
    .toLowerCase()
    .trim()
    .replace(/^\.+|\.+$/g, '');

  if (/[\u200b-\u200f\ufeff]/.test(name)) {
    warnings.push('输入包含零宽/不可见字符（如 U+200D、U+FEFF），已按 NFKC 规则处理，请确认是否符合预期');
  }

  if (normalized === '') {
    return { labels: [], warnings };
  }
  return { labels: normalized.split('.'), warnings };
}

/**
 * 计算 ENS namehash 并返回逐级展开
 *
 * @param input - 域名（如 `foo.eth`、空串表示根域）
 * @returns namehash 结果，含每级 label hash 与累计 node
 */
export function namehash(input: string): NamehashResult {
  const errors: string[] = [];
  const { labels, warnings } = normalizeName(input);

  if (labels.some((label) => label === '')) {
    errors.push('存在空标签：域名中不能包含连续的点（如 `a..b`）');
    return { ok: false, labels, node: null, steps: [], errors, warnings };
  }

  let nodeBytes = new Uint8Array(32);
  const steps: NamehashStep[] = [];

  // 从最右侧标签（顶级域）向左迭代
  for (let i = labels.length - 1; i >= 0; i -= 1) {
    const label = labels[i]!;
    const labelHash = keccak256Hex(label);
    const labelHashBytes = hexToBytes(labelHash.slice(2));

    const combined = new Uint8Array(64);
    combined.set(nodeBytes, 0);
    combined.set(labelHashBytes, 32);
    const digest = keccak256(combined) as Uint8Array<ArrayBuffer>;
    nodeBytes = digest;

    steps.push({
      label,
      labelHash,
      node:
        '0x' +
        Array.from(nodeBytes)
          .map((b) => b.toString(16).padStart(2, '0'))
          .join(''),
    });
  }

  const node =
    steps.length === 0
      ? ZERO_NODE_HEX
      : steps[steps.length - 1]!.node;

  return { ok: true, labels, node, steps, errors, warnings };
}
