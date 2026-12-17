import { describe, expect, it } from 'vitest';
import { DEFAULT_SAMPLE_INPUT } from '../constants';
import {
  analyzeKnownHosts,
  buildSummaryText,
  decodeBase64,
  diagnosticsToCsv,
  escapeCsvCell,
  filterRecords,
  getRecordSeverity,
  isValidBase64,
} from './knownHosts';

const KEY_A = 'AAA=';
const KEY_A_UNPADDED = 'AAA';
const KEY_B = 'AQID';
const KEY_C = 'BAUG';

function hostLine(
  host = 'example.com',
  keyType = 'ssh-ed25519',
  publicKey = KEY_A,
  comment = '',
): string {
  return [host, keyType, publicKey, comment].filter(Boolean).join(' ');
}

function codes(input: string): string[] {
  return analyzeKnownHosts(input).records.flatMap((record) =>
    record.issues.map((issue) => issue.code),
  );
}

describe('known_hosts 逐行解析', () => {
  it('忽略空行、空白行和 # 注释，并保留物理行号', () => {
    const input = `# 顶层注释\n\n   \n  # 缩进注释\n${hostLine()}`;
    const analysis = analyzeKnownHosts(input);

    expect(analysis.records).toHaveLength(1);
    expect(analysis.records[0]?.lineNumber).toBe(5);
    expect(analysis.stats.totalLines).toBe(5);
    expect(analysis.stats.totalRecords).toBe(1);
  });

  it('解析正常明文行，第 4 段之后全部保留为 comment', () => {
    const analysis = analyzeKnownHosts(
      `${hostLine('example.com', 'ssh-ed25519', KEY_A, '运维 备注 with spaces')}\n`,
    );
    const record = analysis.records[0];

    expect(record).toMatchObject({
      host: 'example.com',
      keyType: 'ssh-ed25519',
      publicKey: KEY_A,
      comment: '运维 备注 with spaces',
      marker: null,
      duplicateOf: null,
    });
    expect(record?.issues).toHaveLength(0);
    expect(getRecordSeverity(record!)).toBe('ok');
  });

  it('核心字段不足时报告缺少字段，不把缺失 key type 当作有效记录', () => {
    const analysis = analyzeKnownHosts('example.com ssh-ed25519');
    const record = analysis.records[0];

    expect(record?.issues[0]).toMatchObject({
      severity: 'error',
      code: 'missing-fields',
    });
    expect(record?.issues[0]?.message).toContain('base64 公钥');
    expect(analysis.stats.validRecords).toBe(0);
    expect(analysis.stats.errors).toBe(1);
  });

  it('只有 host 时同时指出缺失的 key type 和公钥', () => {
    const analysis = analyzeKnownHosts('example.com');

    expect(analysis.records[0]?.keyType).toBe('');
    expect(analysis.records[0]?.publicKey).toBe('');
    expect(analysis.records[0]?.issues[0]?.message).toContain('key type');
    expect(analysis.records[0]?.issues[0]?.message).toContain('base64 公钥');
  });

  it('key type 非空但 base64 含非法字符时报错', () => {
    const analysis = analyzeKnownHosts(hostLine('example.com', 'ssh-ed25519', 'AAAA!!!'));

    expect(analysis.records[0]?.issues).toContainEqual(
      expect.objectContaining({ severity: 'error', code: 'invalid-base64' }),
    );
    expect(analysis.stats.errors).toBe(1);
  });

  it('拒绝长度 mod 4 为 1 的 base64', () => {
    expect(isValidBase64('A')).toBe(false);
    expect(isValidBase64('AAAAA')).toBe(false);
    expect(decodeBase64('A')).toBeNull();
    expect(codes(hostLine('example.com', 'ssh-ed25519', 'A'))).toContain('invalid-base64');
  });

  it('拒绝错误 padding 和非末尾 padding', () => {
    expect(isValidBase64('AA=')).toBe(false);
    expect(isValidBase64('A===')).toBe(false);
    expect(isValidBase64('AA==AA')).toBe(false);
    expect(isValidBase64('====')).toBe(false);
  });

  it('接受合法的有 padding 和无 padding 标准 base64', () => {
    expect(isValidBase64('AAAA')).toBe(true);
    expect(isValidBase64('AAA=')).toBe(true);
    expect(isValidBase64('AA==')).toBe(true);
    expect(isValidBase64('AAA')).toBe(true);
    expect(isValidBase64('AA')).toBe(true);
    expect(isValidBase64('')).toBe(false);
  });

  it('兼容 CRLF 和 CR 行尾且不把行尾带入 comment', () => {
    const analysis = analyzeKnownHosts(
      `# comment\r\n${hostLine('a.example', 'ssh-ed25519', KEY_A, 'first')}\r\n${hostLine('b.example', 'ssh-ed25519', KEY_B, 'second')}\r${hostLine('c.example', 'ssh-ed25519', KEY_C, 'third')}`,
    );

    expect(analysis.stats.totalLines).toBe(4);
    expect(analysis.records.map((record) => record.lineNumber)).toEqual([2, 3, 4]);
    expect(analysis.records.map((record) => record.comment)).toEqual([
      'first',
      'second',
      'third',
    ]);
  });
});

describe('重复、分组与暂不支持的主机行', () => {
  it('host 列表、key type 和解码后公钥完全重复时，仅后续行给 warning', () => {
    const analysis = analyzeKnownHosts(
      `${hostLine()} \n${hostLine('example.com', 'ssh-ed25519', KEY_A, 'copy')}`,
    );
    const [first, second] = analysis.records;

    expect(first?.issues).toHaveLength(0);
    expect(second).toMatchObject({ isDuplicate: true, duplicateOf: 1 });
    expect(second?.issues).toContainEqual(
      expect.objectContaining({ severity: 'warning', code: 'duplicate-key' }),
    );
    expect(analysis.stats.duplicates).toBe(1);
    expect(analysis.stats.warnings).toBe(1);
  });

  it('Base64 padding 不同但解码字节相同仍判为重复', () => {
    const analysis = analyzeKnownHosts(`${hostLine()} \n${hostLine('example.com', 'ssh-ed25519', KEY_A_UNPADDED)}`);

    expect(analysis.records[1]?.duplicateOf).toBe(1);
    expect(analysis.records[1]?.isDuplicate).toBe(true);
  });

  it('同一 host+type 的不同公钥只给信息性分组，不误报重复', () => {
    const analysis = analyzeKnownHosts(
      `${hostLine('example.com', 'ssh-ed25519', KEY_A)}\n${hostLine('example.com', 'ssh-ed25519', KEY_B)}`,
    );

    expect(analysis.stats.duplicates).toBe(0);
    expect(analysis.stats.warnings).toBe(0);
    expect(codes(analysis.records.map((record) => record.raw).join('\n')).filter((code) => code === 'duplicate-key')).toHaveLength(0);
    for (const record of analysis.records) {
      expect(record.issues).toContainEqual(
        expect.objectContaining({ severity: 'info', code: 'multiple-keys' }),
      );
    }
  });

  it('同一 host 列表出现多种 key type 时给信息性提示，不误报重复', () => {
    const analysis = analyzeKnownHosts(
      `${hostLine('example.com', 'ssh-ed25519', KEY_A)}\n${hostLine('example.com', 'ssh-rsa', KEY_B)}`,
    );

    expect(analysis.stats.duplicates).toBe(0);
    expect(analysis.stats.warnings).toBe(0);
    expect(codes(analysis.records.map((record) => record.raw).join('\n'))).toContain('multiple-types');
    expect(analysis.records[0]?.issues.at(-1)?.message).toContain('ssh-ed25519, ssh-rsa');
  });

  it('相同公钥出现在不同 host 列表时不判重复', () => {
    const analysis = analyzeKnownHosts(
      `${hostLine('a.example')}\n${hostLine('b.example')}`,
    );

    expect(analysis.stats.duplicates).toBe(0);
    expect(analysis.stats.warnings).toBe(0);
  });

  it('host 列表完全一致才比较：不同顺序或不同列表不臆测为重复', () => {
    const analysis = analyzeKnownHosts(
      `${hostLine('a.example,b.example')}\n${hostLine('b.example,a.example')}\n${hostLine('a.example')}`,
    );

    expect(analysis.stats.duplicates).toBe(0);
  });

  it('hashed host 给跳过主机分析的 info，仍校验 base64 且不参与重复判断', () => {
    const hashed = '|1|fGhzaGVkU2FsdA==|hashedHostDigest';
    const analysis = analyzeKnownHosts(
      `${hostLine(hashed)}\n${hostLine(hashed)}\n${hostLine(hashed, 'ssh-ed25519', 'BAD!!!')}`,
    );

    expect(analysis.records[0]?.skipHostAnalysis).toBe(true);
    expect(analysis.records[0]?.issues).toContainEqual(
      expect.objectContaining({ severity: 'info', code: 'hashed-host-skipped' }),
    );
    expect(analysis.records[2]?.issues).toContainEqual(
      expect.objectContaining({ severity: 'error', code: 'invalid-base64' }),
    );
    expect(analysis.stats.duplicates).toBe(0);
    expect(analysis.stats.warnings).toBe(0);
    expect(analysis.stats.errors).toBe(1);
  });

  it('@cert-authority 被识别为 marker，给范围语义未深度解析提示且不当作普通 host', () => {
    const line = `@cert-authority *.example.org ssh-ed25519 ${KEY_A} CA comment`;
    const analysis = analyzeKnownHosts(line);
    const record = analysis.records[0];

    expect(record).toMatchObject({
      marker: '@cert-authority',
      host: '*.example.org',
      keyType: 'ssh-ed25519',
      comment: 'CA comment',
      skipHostAnalysis: true,
    });
    expect(record?.issues).toContainEqual(
      expect.objectContaining({ code: 'marker-skipped', severity: 'info' }),
    );
    expect(record?.issues.some((issue) => issue.code === 'multiple-types')).toBe(false);
  });

  it('@revoked 只做识别和基础校验，不声称解析撤销范围', () => {
    const line = `@revoked revoked.example.org ssh-ed25519 ${KEY_A}`;
    const record = analyzeKnownHosts(line).records[0];

    expect(record?.marker).toBe('@revoked');
    expect(record?.issues[0]?.message).toContain('暂不支持');
    expect(record?.issues[0]?.message).toContain('撤销');
  });

  it('非标准端口、否定 host 与逗号列表按原文保留', () => {
    const host = '[db.example.com]:2222,!internal.example.com';
    const record = analyzeKnownHosts(hostLine(host)).records[0];

    expect(record?.host).toBe(host);
    expect(record?.issues).toHaveLength(0);
  });
});

describe('统计、筛选、摘要和导出', () => {
  it('统计总行、有效记录、错误、警告、提示和后续重复项', () => {
    const analysis = analyzeKnownHosts(
      `\n${hostLine('a.example', 'ssh-ed25519', KEY_A)}\n${hostLine('a.example', 'ssh-ed25519', KEY_A)}\n${hostLine('b.example', 'ssh-ed25519', 'BAD!!!')}`,
    );

    expect(analysis.stats).toEqual({
      totalLines: 4,
      totalRecords: 3,
      validRecords: 2,
      errors: 1,
      warnings: 1,
      infos: 0,
      duplicates: 1,
    });
  });

  it('按记录最高严重级别筛选，并按 host、key type、comment 和问题文本搜索', () => {
    const analysis = analyzeKnownHosts(
      `${hostLine('ok.example', 'ssh-ed25519', KEY_A, 'normal comment')}\n${hostLine('bad.example', 'ssh-ed25519', 'BAD!!!')}\n${hostLine('dup.example', 'ssh-ed25519', KEY_B)}\n${hostLine('dup.example', 'ssh-ed25519', KEY_B)}`,
    );

    expect(filterRecords(analysis.records, { severity: 'error' })).toHaveLength(1);
    expect(filterRecords(analysis.records, { severity: 'warning' })).toHaveLength(1);
    // “正常”表示没有任何 issue；第 3 行是重复组的首条，本身没有警告。
    expect(filterRecords(analysis.records, { severity: 'ok' })).toHaveLength(2);
    expect(
      filterRecords(analysis.records, { severity: 'ok' }).map((record) => record.lineNumber),
    ).toEqual([1, 3]);
    expect(filterRecords(analysis.records, { query: 'BAD!!!' })).toHaveLength(1);
    expect(filterRecords(analysis.records, { query: 'normal comment' })).toHaveLength(1);
    expect(filterRecords(analysis.records, { query: '第 4 段' })).toHaveLength(0);
  });

  it('CSV 对逗号、双引号和换行正确转义，诊断列包含问题', () => {
    expect(escapeCsvCell('plain')).toBe('plain');
    expect(escapeCsvCell('a,b')).toBe('"a,b"');
    expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCsvCell('line1\nline2')).toBe('"line1\nline2"');
    expect(escapeCsvCell('=2+2')).toBe("'=2+2");
    expect(escapeCsvCell('+cmd')).toBe("'+cmd");
    expect(escapeCsvCell('-cmd')).toBe("'-cmd");
    expect(escapeCsvCell('@cmd')).toBe("'@cmd");
    expect(escapeCsvCell('  =2+2')).toBe("'  =2+2");
    expect(escapeCsvCell('=2+2,"quoted"')).toBe(`"'=2+2,""quoted"""`);
    expect(escapeCsvCell(-42)).toBe('-42');

    const analysis = analyzeKnownHosts(
      `${hostLine('a.example,b.example', 'ssh-ed25519', KEY_A, '备注, "引号"')}\n${hostLine('bad.example', 'ssh-ed25519', 'BAD!!!')}`,
    );
    const csv = diagnosticsToCsv(analysis.records);
    const lines = csv.split('\r\n');

    expect(lines[0]).toBe('行号,严重级别,Host,Key Type,Comment,问题');
    expect(lines[1]).toContain('"a.example,b.example"');
    expect(lines[1]).toContain('"备注, ""引号"""');
    expect(lines[2]).toContain('invalid-base64'.length > 0 ? 'base64 公钥无效' : '');
    expect(csv.startsWith('\uFEFF')).toBe(false);
  });

  it('摘要包含关键统计，空输入不会产生记录', () => {
    const empty = analyzeKnownHosts('');
    expect(empty.stats.totalLines).toBe(0);
    expect(empty.records).toEqual([]);
    expect(buildSummaryText(empty)).toContain('总行数：0');

    const summary = buildSummaryText(analyzeKnownHosts(hostLine()));
    expect(summary).toContain('非空记录：1');
    expect(summary).toContain('有效记录（无错误）：1');
    expect(summary).toContain('重复行（后续重复项）：0');
  });

  it('内置示例覆盖正常、错误、重复、hashed 和 marker，且没有缺失字段', () => {
    const analysis = analyzeKnownHosts(DEFAULT_SAMPLE_INPUT);

    expect(analysis.records.length).toBeGreaterThanOrEqual(8);
    expect(analysis.stats.duplicates).toBeGreaterThanOrEqual(1);
    expect(analysis.stats.errors).toBeGreaterThanOrEqual(2);
    expect(codes(DEFAULT_SAMPLE_INPUT)).toEqual(
      expect.arrayContaining([
        'duplicate-key',
        'invalid-base64',
        'missing-fields',
        'hashed-host-skipped',
        'marker-skipped',
        'multiple-keys',
        'multiple-types',
      ]),
    );
  });
});
