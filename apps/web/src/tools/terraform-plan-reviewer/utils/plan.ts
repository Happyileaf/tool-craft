export const ACTION_CATEGORIES = [
  'create',
  'update',
  'delete',
  'replace',
  'no-op',
  'read',
  'other',
] as const;

export type ActionCategory = (typeof ACTION_CATEGORIES)[number];
export type ChangeStatus = 'added' | 'changed' | 'removed';

export interface ChangedKey {
  key: string;
  status: ChangeStatus;
}

export interface ResourceChange {
  id: string;
  resourceIndex: number;
  address: string;
  module: string;
  name: string;
  type: string;
  provider_name: string;
  actions: string[];
  category: ActionCategory;
  changedKeys: string[];
  keyChanges: ChangedKey[];
}

export interface PlanSummary {
  total: number;
  counts: Record<ActionCategory, number>;
}

export interface ResourceFilter {
  action?: ActionCategory | 'all';
  address?: string;
  module?: string;
}

export interface SummaryExport {
  format: 'terraform-plan-reviewer';
  version: 1;
  filters: Required<ResourceFilter>;
  summary: PlanSummary;
  resources: Array<{
    address: string;
    module: string;
    name: string;
    type: string;
    provider_name: string;
    actions: string[];
    category: ActionCategory;
    changedKeys: string[];
    changes: ChangedKey[];
  }>;
}

export type ParsePlanResult =
  | { ok: true; resources: ResourceChange[]; summary: PlanSummary }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** 按 Terraform actions 的完整组合分类，未知组合不猜测语义。 */
export function classifyActions(actions: readonly string[]): ActionCategory {
  if (actions.length === 1) {
    switch (actions[0]) {
      case 'no-op':
        return 'no-op';
      case 'read':
        return 'read';
      case 'create':
        return 'create';
      case 'update':
        return 'update';
      case 'delete':
        return 'delete';
      default:
        return 'other';
    }
  }

  if (
    actions.length === 2 &&
    actions.includes('delete') &&
    actions.includes('create')
  ) {
    return 'replace';
  }

  return 'other';
}

function deepEqual(left: unknown, right: unknown): boolean {
  const pending: Array<[unknown, unknown]> = [[left, right]];

  while (pending.length > 0) {
    const [leftValue, rightValue] = pending.pop()!;
    if (Object.is(leftValue, rightValue)) continue;
    if (
      typeof leftValue !== typeof rightValue ||
      leftValue === null ||
      rightValue === null
    ) {
      return false;
    }

    if (Array.isArray(leftValue) || Array.isArray(rightValue)) {
      if (
        !Array.isArray(leftValue) ||
        !Array.isArray(rightValue) ||
        leftValue.length !== rightValue.length
      ) {
        return false;
      }
      for (let index = 0; index < leftValue.length; index += 1) {
        pending.push([leftValue[index], rightValue[index]]);
      }
      continue;
    }

    if (isRecord(leftValue) && isRecord(rightValue)) {
      const leftKeys = Object.keys(leftValue);
      const rightKeys = Object.keys(rightValue);
      if (leftKeys.length !== rightKeys.length) return false;
      for (const key of leftKeys) {
        if (!Object.prototype.hasOwnProperty.call(rightValue, key)) return false;
        pending.push([leftValue[key], rightValue[key]]);
      }
      continue;
    }

    return false;
  }

  return true;
}

/**
 * 比较 before/after 的顶层键。对象内部仅做深比较以决定该顶层键是否变化，
 * 不递归输出嵌套键名或属性值。
 */
export function compareTopLevelKeys(before: unknown, after: unknown): ChangedKey[] {
  if (
    (before !== null && !isRecord(before)) ||
    (after !== null && !isRecord(after))
  ) {
    return [];
  }

  const beforeObject = isRecord(before) ? before : null;
  const afterObject = isRecord(after) ? after : null;
  const beforeKeys = beforeObject ? Object.keys(beforeObject) : [];
  const afterKeys = afterObject ? Object.keys(afterObject) : [];
  const beforeMap = beforeObject ?? {};
  const afterMap = afterObject ?? {};
  const keys = Array.from(new Set([...beforeKeys, ...afterKeys])).sort();
  const changes: ChangedKey[] = [];

  for (const key of keys) {
    const inBefore = Object.prototype.hasOwnProperty.call(beforeMap, key);
    const inAfter = Object.prototype.hasOwnProperty.call(afterMap, key);
    if (!inBefore && inAfter) {
      changes.push({ key, status: 'added' });
    } else if (inBefore && !inAfter) {
      changes.push({ key, status: 'removed' });
    } else if (!deepEqual(beforeMap[key], afterMap[key])) {
      changes.push({ key, status: 'changed' });
    }
  }

  return changes;
}

export function getChangedKeys(before: unknown, after: unknown): string[] {
  return compareTopLevelKeys(before, after).map((change) => change.key);
}

function normalizeAddress(value: string): string {
  return value.toLocaleLowerCase();
}

/** 删除与替换作为同一高优先级组，组内及其余资源均按 address 排序。 */
export function sortResources(resources: readonly ResourceChange[]): ResourceChange[] {
  return [...resources].sort((left, right) => {
    const leftPriority = left.category === 'delete' || left.category === 'replace' ? 0 : 1;
    const rightPriority = right.category === 'delete' || right.category === 'replace' ? 0 : 1;
    if (leftPriority !== rightPriority) return leftPriority - rightPriority;
    if (left.address !== right.address) return left.address < right.address ? -1 : 1;
    if (left.module !== right.module) return left.module < right.module ? -1 : 1;
    return left.resourceIndex - right.resourceIndex;
  });
}

function normalizeFilter(
  filters: ResourceFilter | ActionCategory | 'all' = {},
  address?: string,
  module?: string,
): Required<ResourceFilter> {
  const filterObject = typeof filters === 'string' ? { action: filters } : filters;
  return {
    action: filterObject.action ?? 'all',
    address: address ?? filterObject.address ?? '',
    module: module ?? filterObject.module ?? '',
  };
}

/** 动作分类、地址子串与模块子串可组合；文本筛选不区分大小写。 */
export function filterResources(
  resources: readonly ResourceChange[],
  filters?: ResourceFilter | ActionCategory | 'all',
  address?: string,
  module?: string,
): ResourceChange[] {
  const normalized = normalizeFilter(filters, address, module);
  const addressQuery = normalizeAddress(normalized.address.trim());
  const moduleQuery = normalizeAddress(normalized.module.trim());

  return resources.filter((resource) => {
    if (normalized.action !== 'all' && resource.category !== normalized.action) return false;
    if (addressQuery && !normalizeAddress(resource.address).includes(addressQuery)) return false;
    if (moduleQuery && !normalizeAddress(resource.module).includes(moduleQuery)) return false;
    return true;
  });
}

export function countByAction(resources: readonly ResourceChange[]): Record<ActionCategory, number> {
  const counts = Object.fromEntries(
    ACTION_CATEGORIES.map((category) => [category, 0]),
  ) as Record<ActionCategory, number>;
  for (const resource of resources) counts[resource.category] += 1;
  return counts;
}

export function summarizeResources(resources: readonly ResourceChange[]): PlanSummary {
  return { total: resources.length, counts: countByAction(resources) };
}

/**
 * 解析 terraform show -json 文本，仅读取 resource_changes。
 * 其他顶层字段和资源字段不会进入导出模型。
 */
export function parsePlanJson(input: string): ParsePlanResult {
  if (input.trim() === '') {
    return { ok: false, error: '请输入 terraform show -json 生成的计划 JSON。' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, error: `计划 JSON 不是合法 JSON：${detail}` };
  }

  if (!isRecord(parsed)) {
    return { ok: false, error: '计划 JSON 顶层必须是对象。' };
  }

  const entries = Object.prototype.hasOwnProperty.call(parsed, 'resource_changes')
    ? parsed.resource_changes
    : [];
  if (!Array.isArray(entries)) {
    return { ok: false, error: 'resource_changes 必须是数组。' };
  }

  const resources: ResourceChange[] = [];

  for (let index = 0; index < entries.length; index += 1) {
    const entry: unknown = entries[index];
    if (!isRecord(entry)) {
      return { ok: false, error: `resource_changes[${index}] 必须是对象。` };
    }

    const address = readString(entry.address);
    const location = address || `resource_changes[${index}]`;
    const change = entry.change;
    if (!isRecord(change) || !Array.isArray(change.actions)) {
      return {
        ok: false,
        error: `${location} 的 change.actions 缺失或格式非法，应为字符串数组。`,
      };
    }

    const actions = change.actions;
    if (!actions.every((action): action is string => typeof action === 'string')) {
      return {
        ok: false,
        error: `${location} 的 change.actions 包含非字符串条目。`,
      };
    }

    const before = change.before;
    const after = change.after;
    const keyChanges = compareTopLevelKeys(before, after);
    const moduleAddress = readString(entry.module_address);

    resources.push({
      id: `${index}:${address}`,
      resourceIndex: index,
      address,
      module: moduleAddress || 'root',
      name: readString(entry.name),
      type: readString(entry.type),
      provider_name: readString(entry.provider_name),
      actions: [...actions],
      category: classifyActions(actions),
      changedKeys: keyChanges.map((item) => item.key),
      keyChanges,
    });
  }

  const sorted = sortResources(resources);
  return { ok: true, resources: sorted, summary: summarizeResources(sorted) };
}

/** 导出当前筛选结果的元数据、原始 actions 与 changedKeys，不包含 before/after 值。 */
export function createSummaryExport(
  resources: readonly ResourceChange[],
  filters?: ResourceFilter | ActionCategory | 'all',
  address?: string,
  module?: string,
): SummaryExport {
  const normalized = normalizeFilter(filters, address, module);
  const filtered = sortResources(filterResources(resources, normalized));

  return {
    format: 'terraform-plan-reviewer',
    version: 1,
    filters: normalized,
    summary: summarizeResources(filtered),
    resources: filtered.map((resource) => ({
      address: resource.address,
      module: resource.module,
      name: resource.name,
      type: resource.type,
      provider_name: resource.provider_name,
      actions: [...resource.actions],
      category: resource.category,
      changedKeys: [...resource.changedKeys],
      changes: resource.keyChanges.map((change) => ({ ...change })),
    })),
  };
}

export function exportSummaryJson(
  resources: readonly ResourceChange[],
  filters?: ResourceFilter | ActionCategory | 'all',
  address?: string,
  module?: string,
): string {
  return JSON.stringify(createSummaryExport(resources, filters, address, module), null, 2);
}
