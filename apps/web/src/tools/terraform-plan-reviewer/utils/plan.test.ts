import { describe, expect, it } from 'vitest';
import { DEFAULT_SAMPLE_INPUT } from '../constants';
import {
  ACTION_CATEGORIES,
  classifyActions,
  compareTopLevelKeys,
  createSummaryExport,
  exportSummaryJson,
  filterResources,
  getChangedKeys,
  parsePlanJson,
  sortResources,
  summarizeResources,
  type ResourceChange,
} from './plan';

function parseResources(plan: unknown): ResourceChange[] {
  const result = parsePlanJson(JSON.stringify(plan));
  if (!result.ok) throw new Error(result.error);
  return result.resources;
}

function resource(
  address: string,
  actions: string[],
  options: {
    module?: string;
    type?: string;
    before?: unknown;
    after?: unknown;
  } = {},
): Record<string, unknown> {
  return {
    address,
    module_address: options.module ?? '',
    name: address.split('.').pop() ?? address,
    type: options.type ?? address.split('.')[0],
    provider_name: 'registry.terraform.io/hashicorp/test',
    change: {
      actions,
      before: options.before === undefined ? {} : options.before,
      after: options.after === undefined ? {} : options.after,
    },
  };
}

function parseEntries(entries: unknown[]): ResourceChange[] {
  return parseResources({ resource_changes: entries });
}

describe('classifyActions', () => {
  it('maps all single-action categories', () => {
    expect(classifyActions(['no-op'])).toBe('no-op');
    expect(classifyActions(['read'])).toBe('read');
    expect(classifyActions(['create'])).toBe('create');
    expect(classifyActions(['update'])).toBe('update');
    expect(classifyActions(['delete'])).toBe('delete');
  });

  it('maps both replace action orders', () => {
    expect(classifyActions(['delete', 'create'])).toBe('replace');
    expect(classifyActions(['create', 'delete'])).toBe('replace');
  });

  it('preserves unknown action combinations as other', () => {
    expect(classifyActions(['forget'])).toBe('other');
    expect(classifyActions(['update', 'delete'])).toBe('other');
    expect(classifyActions([])).toBe('other');
  });
});

describe('parsePlanJson', () => {
  it('parses the default sample, module root and all included actions', () => {
    const result = parsePlanJson(DEFAULT_SAMPLE_INPUT);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.resources).toHaveLength(5);
    expect(result.summary.counts.create).toBe(1);
    expect(result.summary.counts.update).toBe(1);
    expect(result.summary.counts.delete).toBe(1);
    expect(result.summary.counts.replace).toBe(1);
    expect(result.summary.counts['no-op']).toBe(1);
    expect(result.resources.find((item) => item.address === 'aws_instance.web')?.module).toBe('root');
    expect(result.resources.find((item) => item.address === 'aws_s3_bucket.logs')?.module).toBe(
      'module.storage',
    );
  });

  it('parses read and preserves original other actions', () => {
    const resources = parseEntries([
      resource('data.aws_ami.ubuntu', ['read']),
      resource('custom_widget.example', ['forget']),
    ]);
    expect(resources.find((item) => item.address === 'data.aws_ami.ubuntu')?.category).toBe('read');
    const other = resources.find((item) => item.address === 'custom_widget.example');
    expect(other?.category).toBe('other');
    expect(other?.actions).toEqual(['forget']);
  });

  it('accepts an empty resource_changes array as a valid empty plan', () => {
    const result = parsePlanJson('{"resource_changes":[],"planned_values":{}}');
    expect(result).toEqual({
      ok: true,
      resources: [],
      summary: {
        total: 0,
        counts: {
          create: 0,
          update: 0,
          delete: 0,
          replace: 0,
          'no-op': 0,
          read: 0,
          other: 0,
        },
      },
    });
  });

  it('reports invalid JSON', () => {
    const result = parsePlanJson('{not-json');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('不是合法 JSON');
  });

  it('treats a missing resource_changes field as an empty plan', () => {
    const result = parsePlanJson('{"format_version":"1.2"}');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.resources).toEqual([]);
      expect(result.summary.total).toBe(0);
    }
  });

  it('compares deeply nested field values without recursive stack overflow', () => {
    const depth = 20_000;
    const beforeValue = `${'{"child":'.repeat(depth)}0${'}'.repeat(depth)}`;
    const afterValue = `${'{"child":'.repeat(depth)}1${'}'.repeat(depth)}`;
    const result = parsePlanJson(
      `{"resource_changes":[{"address":"aws_instance.deep","change":{` +
        `"actions":["update"],"before":{"payload":${beforeValue}},` +
        `"after":{"payload":${afterValue}}}}]}`,
    );

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.resources[0]?.changedKeys).toEqual(['payload']);
  });

  it('reports non-array resource_changes', () => {
    const result = parsePlanJson('{"resource_changes":{}}');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('必须是数组');
  });

  it('reports missing change.actions with the resource address', () => {
    const result = parsePlanJson(
      JSON.stringify({ resource_changes: [{ address: 'aws_bad.example', change: {} }] }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('aws_bad.example');
      expect(result.error).toContain('change.actions');
    }
  });

  it('reports non-string action entries with the resource address', () => {
    const result = parsePlanJson(
      JSON.stringify(
        {
          resource_changes: [
            { address: 'aws_bad.example', change: { actions: ['create', 1] } },
          ],
        },
      ),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('aws_bad.example');
      expect(result.error).toContain('非字符串');
    }
  });

  it('reports a malformed resource entry by array index', () => {
    const result = parsePlanJson('{"resource_changes":[null]}');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('resource_changes[0]');
  });
});

describe('sortResources and filtering', () => {
  const entries = [
    resource('aws_instance.z', ['no-op'], { module: 'module.zeta' }),
    resource('aws_instance.b', ['update'], { module: 'module.alpha' }),
    resource('aws_instance.a', ['delete'], { module: 'module.zeta' }),
    resource('aws_db_instance.c', ['create', 'delete'], { module: 'module.alpha' }),
    resource('aws_s3_bucket.d', ['create'], { module: 'module.storage' }),
  ];

  it('sorts delete and replace first, then address', () => {
    const resources = parseEntries(entries);
    expect(resources.map((item) => item.address)).toEqual([
      'aws_db_instance.c',
      'aws_instance.a',
      'aws_instance.b',
      'aws_instance.z',
      'aws_s3_bucket.d',
    ]);
    expect(sortResources(resources).map((item) => item.address)).toEqual(
      resources.map((item) => item.address),
    );
  });

  it('combines action, address and module filters', () => {
    const resources = parseEntries(entries);
    expect(
      filterResources(resources, {
        action: 'delete',
        address: 'INSTANCE',
        module: 'zeta',
      }).map((item) => item.address),
    ).toEqual(['aws_instance.a']);
    expect(filterResources(resources, { action: 'delete', module: 'alpha' })).toHaveLength(0);
  });

  it('matches module and address substrings independently and trims queries', () => {
    const resources = parseEntries(entries);
    expect(filterResources(resources, { address: 's3', module: ' storage ' })).toHaveLength(1);
    expect(filterResources(resources, { address: 's3', module: 'alpha' })).toHaveLength(0);
    expect(filterResources(resources, { action: 'all' })).toHaveLength(5);
  });

  it('counts only the supplied resources and includes zero categories', () => {
    const resources = parseEntries(entries);
    const summary = summarizeResources(filterResources(resources, { action: 'replace' }));
    expect(summary.total).toBe(1);
    expect(summary.counts.replace).toBe(1);
    for (const category of ACTION_CATEGORIES) {
      expect(summary.counts[category]).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('top-level changed keys', () => {
  it('ignores object key order and reports nested changes only at the top-level key', () => {
    const before = {
      same: { a: 1, b: [1, { x: 2, y: 3 }] },
      nested: { a: 1, b: 2 },
      removed: 'old',
      changed: 'before',
    };
    const after = {
      changed: 'after',
      nested: { b: 2, a: 1, c: 3 },
      same: { b: [1, { y: 3, x: 2 }], a: 1 },
      added: 'new',
    };

    expect(compareTopLevelKeys(before, after)).toEqual([
      { key: 'added', status: 'added' },
      { key: 'changed', status: 'changed' },
      { key: 'nested', status: 'changed' },
      { key: 'removed', status: 'removed' },
    ]);
  });

  it('lists all after keys as added when create has null before', () => {
    expect(compareTopLevelKeys(null, { name: 'bucket', acl: 'private' })).toEqual([
      { key: 'acl', status: 'added' },
      { key: 'name', status: 'added' },
    ]);
  });

  it('lists all before keys as removed when delete has null after', () => {
    expect(getChangedKeys({ identifier: 'db', class: 'small' }, null)).toEqual([
      'class',
      'identifier',
    ]);
  });

  it('does not report equal arrays or key-reordered nested objects', () => {
    expect(
      compareTopLevelKeys(
        { list: [1, 2, 3], object: { a: 1, b: 2 } },
        { object: { b: 2, a: 1 }, list: [1, 2, 3] },
      ),
    ).toEqual([]);
  });
});

describe('JSON export', () => {
  it('re-parses to exactly the filtered metadata and changed keys', () => {
    const resources = parseEntries([
      resource('aws_instance.keep', ['update'], {
        module: 'module.app',
        before: { size: 'small', unchanged: 1 },
        after: { size: 'large', unchanged: 1 },
      }),
      resource('aws_instance.drop', ['delete'], {
        before: { secret: 'do-not-export' },
        after: null,
      }),
    ]);
    const filters = { action: 'update' as const, address: 'keep', module: 'app' };
    const json = exportSummaryJson(resources, filters);
    const exported = JSON.parse(json) as ReturnType<typeof createSummaryExport>;

    expect(exported.format).toBe('terraform-plan-reviewer');
    expect(exported.filters).toEqual(filters);
    expect(exported.summary.total).toBe(1);
    expect(exported.resources).toHaveLength(1);
    expect(exported.resources[0]).toMatchObject({
      address: 'aws_instance.keep',
      module: 'module.app',
      type: 'aws_instance',
      name: 'keep',
      provider_name: 'registry.terraform.io/hashicorp/test',
      actions: ['update'],
      category: 'update',
      changedKeys: ['size'],
    });
    expect(exported.resources[0]?.changes).toEqual([{ key: 'size', status: 'changed' }]);
  });

  it('never includes before/after values or sensitive-looking input values', () => {
    const resources = parseEntries([
      resource('aws_instance.secret', ['update'], {
        before: { password: 'super-secret-before' },
        after: { password: 'super-secret-after', token: 'token-value' },
      }),
    ]);
    const json = exportSummaryJson(resources);
    expect(json).toContain('password');
    expect(json).toContain('token');
    expect(json).not.toContain('super-secret-before');
    expect(json).not.toContain('super-secret-after');
    expect(json).not.toContain('token-value');
    expect(json).not.toContain('"before"');
    expect(json).not.toContain('"after"');
  });
});
