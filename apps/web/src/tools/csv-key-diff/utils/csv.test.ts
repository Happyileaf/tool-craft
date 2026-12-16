import { describe, expect, it } from 'vitest';
import { DEFAULT_NEW_SAMPLE_INPUT, DEFAULT_SAMPLE_INPUT } from '../constants';
import {
  buildDiffCsv,
  buildDiffExportRows,
  buildDiffJson,
  buildSummaryText,
  compareCsv,
  compareCsvTables,
  detectDelimiter,
  escapeCsvField,
  filterDiffEntries,
  getCsvRowLine,
  parseCsv,
  suggestKeyColumns,
  summarizeEntries,
  type DiffEntry,
} from './csv';

const BASE_OLD = [
  'tenant,user,name,role,email',
  'acme,1,Alice,admin,alice@old.test',
  'acme,2,Bob,editor,bob@test',
  'beta,1,Carol,viewer,carol@test',
  'acme,3,Eve,viewer,eve@test',
].join('\n');

const BASE_NEW = [
  'tenant,user,name,role,email',
  'beta,1,Carol,viewer,carol@test',
  'acme,2,Bob,editor,bob@test',
  'acme,1,Alice,owner,alice@new.test',
  'acme,4,Frank,viewer,frank@test',
].join('\n');

function compareBase(compareColumns?: string[]) {
  return compareCsv(BASE_OLD, BASE_NEW, {
    keys: ['tenant', 'user'],
    ...(compareColumns ? { compareColumns } : {}),
  });
}

function statusByKey(entries: DiffEntry[]) {
  return Object.fromEntries(entries.map((entry) => [entry.keyId, entry.status]));
}

function normalizedEntries(entries: DiffEntry[]) {
  return entries.map((entry) => ({
    keyValues: entry.keyValues,
    status: entry.status,
    changes: entry.changes,
    oldRow: entry.oldRow,
    newRow: entry.newRow,
  }));
}

describe('CSV 解析', () => {
  it('正确解析 BOM、CRLF、引号逗号、转义双引号和字段内换行', () => {
    const text =
      '\uFEFFid,name,note\r\n' +
      '1,Alice,"hello, ""world"""\r\n' +
      '2,Bob,"line1\r\nline2"\r\n';
    const table = parseCsv(text);
    expect(table.headers).toEqual(['id', 'name', 'note']);
    expect(table.rows).toEqual([
      ['1', 'Alice', 'hello, "world"'],
      ['2', 'Bob', 'line1\r\nline2'],
    ]);
    expect(getCsvRowLine(table, 1)).toBe(3);
  });

  it('支持 LF 与 CR 换行，并保留无结尾换行的最后一行', () => {
    expect(parseCsv('a,b\n1,2\r3,4').rows).toEqual([
      ['1', '2'],
      ['3', '4'],
    ]);
    expect(parseCsv('a,b\n1,2').rows).toEqual([['1', '2']]);
  });

  it('自动识别分号、Tab 和竖线分隔符，也支持手动覆盖', () => {
    expect(detectDelimiter('a;b;c\n1;2;3')).toBe(';');
    expect(detectDelimiter('a\tb\tc\n1\t2\t3')).toBe('\t');
    expect(detectDelimiter('a|b|c\n1|2|3')).toBe('|');
    expect(parseCsv('a;b\n1;2', 'auto').rows).toEqual([['1', '2']]);
    expect(parseCsv('a\tb\n1\t2', 'auto').rows).toEqual([['1', '2']]);
    expect(parseCsv('a|b\n1|2', 'auto').rows).toEqual([['1', '2']]);
    expect(parseCsv('a,b;c\n1,2;3', ',').rows).toEqual([['1', '2;3']]);
    expect(parseCsv('a;b,c\n1;2,3', ';').rows).toEqual([['1', '2,3']]);
    expect(parseCsv('a\tb,c\n1\t2,3', '\t').rows).toEqual([['1', '2,3']]);
    expect(parseCsv('a|b,c\n1|2,3', '|').rows).toEqual([['1', '2,3']]);
  });

  it('只忽略文件末尾换行产生的一条空记录，其他空行报列数错误', () => {
    expect(parseCsv('a,b\n1,2\n').rows).toEqual([['1', '2']]);
    expect(() => parseCsv('a,b\n1,2\n\n')).toThrow(/第 3 行.*期望 2 列.*实际 1 列/);
    expect(() => parseCsv('a,b\n\n1,2')).toThrow(/第 2 行/);
  });

  it('空文本与未闭合引号给出文件和行号', () => {
    expect(() => parseCsv('', 'auto', '旧 CSV')).toThrow(/旧 CSV.*第 1 行.*为空/);
    expect(() => parseCsv('a,b\n1,"未闭合', 'auto', '新 CSV')).toThrow(
      /新 CSV 第 2 行.*未闭合/,
    );
  });

  it('拒绝空表头、空白表头和重复表头', () => {
    expect(() => parseCsv('id,,name\n1,2,3')).toThrow(/第 1 行第 2 列.*表头不能为空/);
    expect(() => parseCsv('id,   ,name\n1,2,3')).toThrow(/第 1 行第 2 列.*不能为空/);
    expect(() => parseCsv('id,name,id\n1,A,2')).toThrow(/第 1 行.*表头「id」重复/);
  });

  it('列数不一致时报告来源、物理行号、期望与实际列数', () => {
    expect(() => parseCsv('id,name,note\n1,A,"multi\nline"\n2,B', 'auto', '旧 CSV')).toThrow(
      /旧 CSV 第 4 行.*期望 3 列.*实际 2 列/,
    );
  });
});

describe('默认主键推断', () => {
  it('为内置多租户示例选择 tenant_id + user_id，首屏可直接比较', () => {
    const oldTable = parseCsv(DEFAULT_SAMPLE_INPUT);
    const newTable = parseCsv(DEFAULT_NEW_SAMPLE_INPUT);
    const keys = suggestKeyColumns(oldTable, newTable, [
      'tenant_id',
      'user_id',
      'name',
      'role',
      'email',
      'note',
    ]);

    expect(keys).toEqual(['tenant_id', 'user_id']);
    const result = compareCsv(DEFAULT_SAMPLE_INPUT, DEFAULT_NEW_SAMPLE_INPUT, {
      keyColumns: keys,
    });
    expect(result.summary).toEqual({ added: 1, removed: 1, modified: 2, unchanged: 2 });
  });

  it('单列已经唯一时不额外选择其他列', () => {
    const oldTable = parseCsv('id,tenant\n1,a\n2,a');
    const newTable = parseCsv('id,tenant\n1,a\n2,b');
    expect(suggestKeyColumns(oldTable, newTable, ['id', 'tenant'])).toEqual(['id']);
  });

  it('只接受在新旧两侧都唯一的最小列前缀', () => {
    const oldTable = parseCsv('tenant,user\nacme,1\nacme,2');
    const newTable = parseCsv('tenant,user\nbeta,1\nbeta,2');
    expect(suggestKeyColumns(oldTable, newTable, ['tenant', 'user'])).toEqual([
      'tenant',
      'user',
    ]);
  });

  it('所有前缀均重复时回退第一列，由比较逻辑报告重复', () => {
    const oldTable = parseCsv('tenant,user\nacme,1\nacme,1');
    const newTable = parseCsv('tenant,user\nacme,1\nacme,1');
    expect(suggestKeyColumns(oldTable, newTable, ['tenant', 'user'])).toEqual(['tenant']);
  });
});

describe('主键对齐与比较', () => {
  it('两个复合主键得到正确的新增、删除、修改和未变计数及字段 old/new', () => {
    const result = compareBase();
    expect(result.keyColumns).toEqual(['tenant', 'user']);
    expect(result.compareColumns).toEqual(['name', 'role', 'email']);
    expect(result.summary).toEqual({ added: 1, removed: 1, modified: 1, unchanged: 2 });

    const modified = result.entries.find((entry) => entry.status === 'modified');
    expect(modified?.keyValues).toEqual(['acme', '1']);
    expect(modified?.changes).toEqual([
      {
        column: 'role',
        old: 'admin',
        new: 'owner',
        oldValue: 'admin',
        newValue: 'owner',
      },
      {
        column: 'email',
        old: 'alice@old.test',
        new: 'alice@new.test',
        oldValue: 'alice@old.test',
        newValue: 'alice@new.test',
      },
    ]);

    const added = result.entries.find((entry) => entry.status === 'added');
    expect(added?.changes.map((change) => change.column)).toEqual(['name', 'role', 'email']);
    expect(added?.changes[0]).toMatchObject({ oldValue: '', newValue: 'Frank' });
    const removed = result.entries.find((entry) => entry.status === 'removed');
    expect(removed?.changes[0]).toMatchObject({ oldValue: 'Eve', newValue: '' });
  });

  it('未选比较列的变化不计为修改；显式空比较列表表示不比较任何字段', () => {
    const onlyName = compareBase(['name']);
    expect(onlyName.summary).toEqual({ added: 1, removed: 1, modified: 0, unchanged: 3 });
    expect(onlyName.entries.find((entry) => entry.keyValues.join() === 'acme,1')?.status).toBe(
      'unchanged',
    );

    const none = compareBase([]);
    expect(none.compareColumns).toEqual([]);
    expect(none.summary.modified).toBe(0);
    expect(none.summary.unchanged).toBe(3);
  });

  it('主键不能同时作为比较字段，且主键和比较字段必须来自交集', () => {
    expect(() => compareBase(['tenant'])).toThrow(/主键列「tenant」不能同时作为比较字段/);
    expect(() =>
      compareCsv('id,a\n1,x', 'id,a\n1,x', { keys: ['missing'] }),
    ).toThrow(/旧 CSV与新 CSV.*主键列「missing」/);
    expect(() => compareBase(['notCommon'])).toThrow(/比较字段「notCommon」/);
  });

  it('行顺序打乱后分类和字段级 old/new 完全一致', () => {
    const reordered = [
      'tenant,user,name,role,email',
      ...BASE_NEW.split('\n').slice(1).reverse(),
    ].join('\n');
    const first = compareBase();
    const second = compareCsv(BASE_OLD, reordered, { keys: ['tenant', 'user'] });
    expect(statusByKey(second.entries)).toEqual(statusByKey(first.entries));
    expect(normalizedEntries(second.entries)).toEqual(normalizedEntries(first.entries));
  });

  it('交换新旧文件后新增/删除互换，修改的 old/new 互换', () => {
    const first = compareBase();
    const swapped = compareCsv(BASE_NEW, BASE_OLD, { keys: ['tenant', 'user'] });
    expect(swapped.summary).toEqual({ ...first.summary, added: 1, removed: 1 });
    expect(swapped.summary.added).toBe(first.summary.removed);
    expect(swapped.summary.removed).toBe(first.summary.added);

    const oldModified = first.entries.find((entry) => entry.status === 'modified');
    const newModified = swapped.entries.find((entry) => entry.status === 'modified');
    expect(newModified?.changes).toEqual(
      oldModified?.changes.map((change) => ({
        ...change,
        old: change.newValue,
        new: change.oldValue,
        oldValue: change.newValue,
        newValue: change.oldValue,
      })),
    );
    expect(
      swapped.entries.find((entry) => entry.status === 'added')?.keyValues,
    ).toEqual(['acme', '3']);
    expect(
      swapped.entries.find((entry) => entry.status === 'removed')?.keyValues,
    ).toEqual(['acme', '4']);
  });

  it('复合键使用无歧义序列化，不会拼接碰撞', () => {
    const oldTable = parseCsv('a,b,v\nx,"y,z",1\nx,y,2');
    const newTable = parseCsv('a,b,v\nx,"y,z",1\nx,y,3');
    const result = compareCsvTables(oldTable, newTable, { keyColumns: ['a', 'b'] });
    expect(result.summary).toEqual({ added: 0, removed: 0, modified: 1, unchanged: 1 });
    expect(result.entries).toHaveLength(2);
  });

  it('只比较新旧共有表头，忽略任一侧独有的列', () => {
    const oldText = 'id,old_only,name\n1,ignore,A';
    const newText = 'id,new_only,name\n1,stillIgnore,A';
    const result = compareCsv(oldText, newText, { keys: ['id'] });
    expect(result.commonColumns).toEqual(['id', 'name']);
    expect(result.summary.unchanged).toBe(1);
  });

  it('默认样例包含新增、删除、两处修改、未变与乱序', () => {
    const result = compareCsv(DEFAULT_SAMPLE_INPUT, DEFAULT_NEW_SAMPLE_INPUT, {
      keys: ['tenant_id', 'user_id'],
    });
    expect(result.summary).toEqual({ added: 1, removed: 1, modified: 2, unchanged: 2 });
  });
});

describe('校验错误', () => {
  it('重复主键报告文件、实际行号和首次出现行', () => {
    const oldText = 'id,name\n1,A\n2,B\n1,C';
    const newText = 'id,name\n1,A\n2,B';
    expect(() => compareCsv(oldText, newText, { keys: ['id'] })).toThrow(
      /旧 CSV 第 4 行.*主键「1」重复.*首次出现在第 2 行/,
    );
  });

  it('复合主键中任一列为空都会报告对应文件、行号和主键列', () => {
    const oldText = 'tenant,id,name\na,1,A\nb,,B';
    const newText = 'tenant,id,name\na,1,A';
    expect(() => compareCsv(oldText, newText, { keys: ['tenant', 'id'] })).toThrow(
      /旧 CSV 第 3 行.*主键「id」不能为空/,
    );
    expect(() =>
      compareCsv('id,name\n1,A', 'id,name\n1,A\n ,B', { keys: ['id'] }),
    ).toThrow(/新 CSV 第 3 行.*主键「id」不能为空/);
  });

  it('重复、空表头在 compare 阶段同样阻止输出', () => {
    expect(() =>
      compareCsv('id,id\n1,2', 'id,id\n1,2', { keys: ['id'] }),
    ).toThrow(/旧 CSV 第 1 行.*重复/);
    expect(() => compareCsv('id,name\n1,A', 'id,\n1,B', { keys: ['id'] })).toThrow(
      /新 CSV 第 1 行第 2 列.*不能为空/,
    );
  });

  it('列数错误时不产生部分差异或汇总', () => {
    expect(() =>
      compareCsv('id,name\n1,A\n2', 'id,name\n1,A', { keys: ['id'] }),
    ).toThrow(/旧 CSV 第 3 行.*列数不一致/);
  });

  it('无交集表头与未选择主键均明确提及新旧文件和表头行', () => {
    expect(() => compareCsv('id,a\n1,x', 'key,b\n2,y', { keys: [] })).toThrow(
      /旧 CSV与新 CSV 第 1 行没有共有表头/,
    );
    expect(() => compareCsv('id,a\n1,x', 'id,b\n1,y', { keys: [] })).toThrow(
      /旧 CSV与新 CSV 第 1 行.*至少选择一个主键/,
    );
    expect(() =>
      compareCsv('id,a\n1,x', 'id,b\n2,y', { keys: ['missing'] }),
    ).toThrow(/旧 CSV与新 CSV 第 1 行.*主键列「missing」/);
  });
});

describe('筛选、摘要和导出', () => {
  it('状态筛选与任一复合主键值搜索均正确', () => {
    const result = compareBase();
    expect(filterDiffEntries(result.entries, { status: 'added' })).toHaveLength(1);
    expect(filterDiffEntries(result.entries, { status: 'modified', search: 'ACME' })).toHaveLength(
      1,
    );
    expect(filterDiffEntries(result.entries, { search: 'beta' })[0]?.status).toBe('unchanged');
    expect(filterDiffEntries(result.entries, { search: '不存在' })).toEqual([]);
    expect(summarizeEntries(filterDiffEntries(result.entries, { status: 'removed' }))).toEqual({
      added: 0,
      removed: 1,
      modified: 0,
      unchanged: 0,
    });
  });

  it('新增/删除按非主键交集列展开，未变行不进入导出记录', () => {
    const result = compareBase();
    const rows = buildDiffExportRows(result.entries);
    expect(rows.some((row) => (row.change_type as string) === 'unchanged')).toBe(false);
    expect(rows.find((row) => row.change_type === 'added' && row.field === 'name')).toMatchObject(
      {
        key: 'tenant=acme | user=4',
        old_value: '',
        new_value: 'Frank',
      },
    );
    expect(rows.find((row) => row.change_type === 'removed' && row.field === 'email')).toMatchObject(
      { old_value: 'eve@test', new_value: '' },
    );
  });

  it('CSV 字段转义覆盖逗号、双引号和换行', () => {
    expect(escapeCsvField('plain')).toBe('plain');
    expect(escapeCsvField('a,b')).toBe('"a,b"');
    expect(escapeCsvField('a"b')).toBe('"a""b"');
    expect(escapeCsvField('a\nb')).toBe('"a\nb"');
  });

  it('差异 CSV 精确文本使用 CRLF，并正确转义新增行中的逗号和双引号', () => {
    const oldText = 'id,name,city\n1,Alice,Old\n3,Cara,Del';
    const newText = 'id,name,city\n1,Alicia,Old\n2,"Bob, ""B""",New';
    const result = compareCsv(oldText, newText, { keys: ['id'] });
    const csv = buildDiffCsv(result.entries);
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe(
      'change_type,key,field,old_value,new_value,status,column,oldValue,newValue',
    );
    expect(lines).toContain(
      'modified,1,name,Alice,Alicia,modified,name,Alice,Alicia',
    );
    expect(lines).toContain(
      'added,2,name,,"Bob, ""B""",added,name,,"Bob, ""B"""',
    );
    expect(lines).toContain('added,2,city,,New,added,city,,New');
    expect(lines).toContain('removed,3,name,Cara,,removed,name,Cara,');
    expect(lines).toContain('removed,3,city,Del,,removed,city,Del,');
    expect(csv.endsWith('\r\n')).toBe(true);
    expect(lines).toHaveLength(7);
  });

  it('导出的 CSV 可由本解析器重新读取，字段值与行数完整往返', () => {
    const result = compareBase();
    const csv = buildDiffCsv(result.entries);
    const reparsed = parseCsv(csv, 'auto', '导出 CSV');
    expect(reparsed.headers).toHaveLength(9);
    expect(reparsed.rows).toHaveLength(buildDiffExportRows(result.entries).length);
    const nameRow = reparsed.rows.find(
      (row) => row[0] === 'modified' && row[2] === 'email',
    );
    expect(nameRow?.[3]).toBe('alice@old.test');
    expect(nameRow?.[4]).toBe('alice@new.test');
  });

  it('CSV 和 JSON 只导出当前筛选结果，JSON 可重新解析', () => {
    const result = compareBase();
    const filtered = filterDiffEntries(result.entries, { status: 'added' });
    const csv = buildDiffCsv(filtered);
    expect(csv).toContain('added');
    expect(csv).not.toContain('removed');
    expect(csv).not.toContain('modified');

    const report = JSON.parse(buildDiffJson(result, filtered)) as {
      keyColumns: string[];
      compareColumns: string[];
      summary: Record<string, number>;
      added: unknown[];
      removed: unknown[];
      modified: unknown[];
    };
    expect(report.keyColumns).toEqual(['tenant', 'user']);
    expect(report.compareColumns).toEqual(['name', 'role', 'email']);
    expect(report.summary.added).toBe(1);
    expect(report.summary.removed).toBe(0);
    expect(report.added).toHaveLength(1);
    expect(report.removed).toEqual([]);
    expect(report.modified).toEqual([]);
  });

  it('摘要包含主键、比较字段和四类计数', () => {
    const summary = buildSummaryText(compareBase());
    expect(summary).toContain('主键：tenant, user');
    expect(summary).toContain('比较字段：name, role, email');
    expect(summary).toContain('新增：1');
    expect(summary).toContain('删除：1');
    expect(summary).toContain('修改：1');
    expect(summary).toContain('未变：2');
  });
});
