import type { VersionCore } from './types';

const VERSION_PATTERN =
  /^v?(?:(\d+)!)?(\d+(?:\.\d+)*)(?:[-_.]?(a|b|c|rc|alpha|beta|pre|preview)[-_.]?(\d+))?(?:[-_.]?(post|rev|r)[-_.]?(\d+)|[-_.]?(\d+))?(?:[-_.]?(dev)[-_.]?(\d+))?(?:\+([a-z0-9]+(?:[._-][a-z0-9]+)*))?$/i;

function compareNumeric(left: string, right: string): number {
  const a = left.replace(/^0+(?=\d)/, '');
  const b = right.replace(/^0+(?=\d)/, '');
  if (a.length !== b.length) return a.length < b.length ? -1 : 1;
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function compareNullableNumeric(
  left: string | null,
  right: string | null,
  missingValue: string,
): number {
  return compareNumeric(left ?? missingValue, right ?? missingValue);
}

/** 解析常见 PEP 440 版本；无法可靠解析时返回 null，而不是猜测大小。 */
export function parsePep440(input: string): VersionCore | null {
  const match = input.trim().match(VERSION_PATTERN);
  if (!match) return null;

  const preToken = match[3]?.toLowerCase();
  const preKind =
    preToken === 'a' || preToken === 'alpha'
      ? 'a'
      : preToken === 'b' || preToken === 'beta'
        ? 'b'
        : preToken
          ? 'rc'
          : null;
  const post = match[6] ?? match[7] ?? null;
  const local = match[10]
    ? match[10]
        .toLowerCase()
        .split(/[._-]+/)
        .map((part) => (/^\d+$/.test(part) ? part.replace(/^0+(?=\d)/, '') : part))
    : null;

  return {
    epoch: match[1] ?? '0',
    release: (match[2] ?? '0').split('.').map((part) => part.replace(/^0+(?=\d)/, '')),
    preKind,
    preNumber: match[4] ?? '0',
    post,
    dev: match[9] ?? null,
    local,
  };
}

export function compareVersions(left: VersionCore, right: VersionCore): number {
  let result = compareNumeric(left.epoch, right.epoch);
  if (result !== 0) return result;

  const releaseLength = Math.max(left.release.length, right.release.length);
  for (let index = 0; index < releaseLength; index += 1) {
    result = compareNumeric(left.release[index] ?? '0', right.release[index] ?? '0');
    if (result !== 0) return result;
  }

  if (left.preKind !== right.preKind) {
    // 同一 release 下，只有 dev-only 正式开发版排在预发布版之前；
    // 正式版和 post 版均排在预发布版之后。
    if (left.preKind === null) {
      return left.dev !== null && left.post === null ? -1 : 1;
    }
    if (right.preKind === null) {
      return right.dev !== null && right.post === null ? 1 : -1;
    }
    const order = { a: 0, b: 1, rc: 2 } as const;
    return order[left.preKind] < order[right.preKind] ? -1 : 1;
  }

  if (left.preKind !== null && left.preKind === right.preKind) {
    result = compareNumeric(left.preNumber, right.preNumber);
    if (result !== 0) return result;
  }

  result = compareNullableNumeric(left.post, right.post, '-1');
  if (result !== 0) return result;

  if (left.dev !== right.dev) {
    if (left.dev === null) return 1;
    if (right.dev === null) return -1;
    result = compareNumeric(left.dev, right.dev);
    if (result !== 0) return result;
  }

  if (left.local === null || right.local === null) {
    if (left.local === null && right.local !== null) return -1;
    if (left.local !== null && right.local === null) return 1;
    return 0;
  }

  const localLength = Math.max(left.local.length, right.local.length);
  for (let index = 0; index < localLength; index += 1) {
    const a = left.local[index];
    const b = right.local[index];
    if (a === undefined) return -1;
    if (b === undefined) return 1;
    const aNumeric = /^\d+$/.test(a);
    const bNumeric = /^\d+$/.test(b);
    if (aNumeric && bNumeric) {
      result = compareNumeric(a, b);
    } else if (aNumeric !== bNumeric) {
      return aNumeric ? -1 : 1;
    } else if (a !== b) {
      return a < b ? -1 : 1;
    }
    if (result !== 0) return result;
  }

  return 0;
}

export function isRangeStable(core: VersionCore): boolean {
  return core.preKind === null && core.dev === null && core.local === null;
}

export function hasUnsafeRangeMetadata(core: VersionCore): {
  prerelease: boolean;
  local: boolean;
} {
  return {
    prerelease: core.preKind !== null || core.dev !== null,
    local: core.local !== null,
  };
}

/** 返回一个大于给定 release 前缀所有公开发布版本的稳定边界，例如 1.4 -> 1.5。 */
export function upperReleaseBoundary(epoch: string, release: string[]): VersionCore {
  const last = release.at(-1) ?? '0';
  return {
    epoch,
    release: [...release.slice(0, -1), (BigInt(last) + BigInt(1)).toString()],
    preKind: null,
    preNumber: '0',
    post: null,
    dev: null,
    local: null,
  };
}

export function coreFromRelease(epoch: string, release: string[]): VersionCore {
  return {
    epoch,
    release,
    preKind: null,
    preNumber: '0',
    post: null,
    dev: null,
    local: null,
  };
}

export function formatCore(core: VersionCore): string {
  const epoch = compareNumeric(core.epoch, '0') === 0 ? '' : `${core.epoch}!`;
  const release = core.release.join('.');
  const pre = core.preKind ? `${core.preKind}${core.preNumber}` : '';
  const post = core.post === null ? '' : `.post${core.post}`;
  const dev = core.dev === null ? '' : `.dev${core.dev}`;
  const local = core.local === null ? '' : `+${core.local.join('.')}`;
  return `${epoch}${release}${pre}${post}${dev}${local}`;
}
