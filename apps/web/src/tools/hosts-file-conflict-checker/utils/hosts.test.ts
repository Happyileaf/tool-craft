import { describe, expect, it } from 'vitest';
import {
  analyzeHosts,
  escapeCsvCell,
  filterRows,
  normalizeHostname,
  parseIPv4,
  parseIPv6,
  parseIpAddress,
  rowsToCsv,
  rowsToJson,
} from './hosts';

describe('IPv4 parsing', () => {
  it('accepts four ordinary decimal octets and canonicalizes them', () => {
    expect(parseIPv4('127.0.0.1')).toEqual({ kind: 'ipv4', normalized: '127.0.0.1' });
    expect(parseIPv4('0.0.0.0')).not.toBeNull();
    expect(parseIPv4('255.255.255.255')).not.toBeNull();
  });

  it.each(['256.0.0.1', '1.2.3', '1.2.3.4.5', '01.2.3.4', '1.2.3.04', '+1.2.3.4', '-1.2.3.4', '0x7f.0.0.1', ' 1.2.3.4', '1.2.3.4 '])(
    'rejects invalid IPv4 %j',
    (value) => {
      expect(parseIPv4(value)).toBeNull();
    },
  );
});

describe('IPv6 parsing', () => {
  it('parses loopback, compression and full notation', () => {
    expect(parseIPv6('::')?.normalized).toBe('::');
    expect(parseIPv6('::1')?.normalized).toBe('::1');
    expect(parseIPv6('2001:0db8:0000:0000:0000:0000:0000:0001')?.normalized).toBe('2001:db8::1');
    expect(parseIPv6('2001:db8:0:0:1:0:0:1')?.normalized).toBe('2001:db8::1:0:0:1');
  });

  it('supports embedded IPv4 and normalizes it to hexadecimal groups', () => {
    expect(parseIPv6('::ffff:192.0.2.128')?.normalized).toBe('::ffff:c000:280');
    expect(parseIPv6('2001:db8::192.0.2.1')?.normalized).toBe('2001:db8::c000:201');
    expect(parseIpAddress('::192.0.2.1')?.kind).toBe('ipv6');
  });

  it.each([
    '2001:db8::1::2',
    '1:2:3:4:5:6:7',
    '1:2:3:4:5:6:7:8:9',
    '2001:db8::1:2:3:4:5:6:7',
    '::ffff:192.168.001.1',
    '[::1]',
    'fe80::1%lo',
    '2001:db8::1/64',
    '1:2:3:4:5:6:7:192.0.2.1',
  ])('rejects invalid IPv6 %j', (value) => {
    expect(parseIPv6(value)).toBeNull();
  });
});

describe('hostname validation', () => {
  it.each(['localhost', 'api', 'api.example.test', 'a-b.c', 'x', 'UPPER.Example'])(
    'accepts %j and lowercases comparisons',
    (hostname) => {
      expect(normalizeHostname(hostname)).toBe(hostname.replace(/\.$/, '').toLowerCase());
    },
  );

  it('accepts exactly one final FQDN dot and removes it', () => {
    expect(normalizeHostname('api.example.test.')).toBe('api.example.test');
    expect(normalizeHostname('localhost.')).toBe('localhost');
  });

  it.each([
    '_internal.example',
    '-api.example',
    'api-.example',
    'api..example',
    '.api.example',
    'api.example..',
    'a_b',
    '例え.test',
    'api/path',
    'api:8080',
    '',
  ])('rejects invalid hostname %j', (hostname) => {
    expect(normalizeHostname(hostname)).toBeNull();
  });

  it('enforces label and total-length boundaries', () => {
    const label63 = `${'a'.repeat(31)}-${'b'.repeat(31)}`;
    const label64 = `${'a'.repeat(64)}`;
    expect(label63).toHaveLength(63);
    expect(normalizeHostname(`${label63}.example`)).not.toBeNull();
    expect(normalizeHostname(label64)).toBeNull();

    const length253 = ['a'.repeat(63), 'b'.repeat(63), 'c'.repeat(63), 'd'.repeat(61)].join('.');
    const length254 = ['a'.repeat(63), 'b'.repeat(63), 'c'.repeat(63), 'd'.repeat(62)].join('.');
    expect(length253).toHaveLength(253);
    expect(length254).toHaveLength(254);
    expect(normalizeHostname(length253)).toBe(length253);
    expect(normalizeHostname(length254)).toBeNull();
    expect(normalizeHostname(`${length253}.`)).toBe(length253);
  });
});

describe('line parsing and diagnostics', () => {
  it('ignores blank and comment-only lines and strips inline comments while retaining line numbers', () => {
    const result = analyzeHosts('# heading\n\n   # indented comment\n127.0.0.1 localhost # inline secret\n::1 localhost\r\n');
    expect(result.stats.totalLines).toBe(6);
    expect(result.stats.activeLines).toBe(2);
    expect(result.lines).toHaveLength(2);
    expect(result.lines[0]?.lineNumber).toBe(4);
    expect(result.lines[0]?.hostnames[0]).toEqual({ raw: 'localhost', normalized: 'localhost' });
    expect(result.lines[1]?.lineNumber).toBe(5);
    expect(result.stats.errors).toBe(0);
  });

  it('reports invalid IPs and missing hostnames at their physical lines', () => {
    const result = analyzeHosts('not-an-ip\n10.0.0.1\n10.0.0.2 good_host\n');
    expect(result.lines[0]?.issues.map((item) => item.code)).toEqual(['invalid-ip', 'missing-hostname']);
    expect(result.lines[0]?.lineNumber).toBe(1);
    expect(result.lines[1]?.issues.map((item) => item.code)).toEqual(['missing-hostname']);
    expect(result.rows.find((row) => row.kind === 'line' && row.lineNumbers[0] === 2)).toBeDefined();
    expect(result.lines[2]?.hostnames[0]?.normalized).toBeNull();
    expect(result.stats.errors).toBe(4);
  });

  it('reports malformed control characters separately from invalid hostnames', () => {
    const result = analyzeHosts('127.0.0.1 bad\x01host');
    expect(result.issues.map((item) => item.code)).toContain('malformed-line');
    expect(result.issues.map((item) => item.code)).toContain('invalid-hostname');
  });

  it('keeps invalid IP text for diagnosis but does not add it to valid multi-address grouping', () => {
    const result = analyzeHosts('not-an-ip api.example\n10.0.0.1 api.example\n');
    const row = result.rows.find((item) => item.normalizedHostname === 'api.example');
    expect(row?.ipAddresses).toEqual(['not-an-ip', '10.0.0.1']);
    expect(row?.issues.map((item) => item.code)).toContain('invalid-ip');
    expect(row?.issues.map((item) => item.code)).not.toContain('multiple-addresses');
  });
});

describe('duplicates, multi-address behavior and source expansion', () => {
  it('warns once for each repeated IP + hostname assignment and records the first line', () => {
    const result = analyzeHosts('127.0.0.1 localhost alias\n127.0.0.1 localhost\n');
    expect(result.stats.duplicateAssignments).toBe(1);
    expect(result.stats.duplicateMappings).toBe(0);
    const duplicate = result.issues.find((item) => item.code === 'duplicate-hostname-ip');
    expect(duplicate).toMatchObject({ lineNumber: 2, firstLineNumber: 1, hostname: 'localhost' });
  });

  it('detects exact duplicate mappings independent of hostname order', () => {
    const result = analyzeHosts('10.0.0.1 b a\n10.0.0.1 a b\n');
    expect(result.stats.duplicateMappings).toBe(1);
    expect(result.stats.duplicateAssignments).toBe(2);
    expect(result.issues.find((item) => item.code === 'duplicate-mapping')).toMatchObject({
      lineNumber: 2,
      firstLineNumber: 1,
    });
  });

  it('uses canonical IPv6 and FQDN/case normalization for duplicate detection', () => {
    const result = analyzeHosts('2001:0db8::1 API.\n2001:db8::1 api\n');
    expect(result.stats.duplicateAssignments).toBe(1);
    expect(result.stats.duplicateMappings).toBe(1);
    expect(result.rows[0]?.hostname).toBe('API.');
    expect(result.rows[0]?.normalizedHostname).toBe('api');
  });

  it('creates neutral multi-address info and keeps every source line for expansion', () => {
    const result = analyzeHosts('10.0.0.1 api\n10.0.0.2 api\n10.0.0.1 api\n');
    const row = result.rows.find((item) => item.normalizedHostname === 'api');
    expect(row?.lineNumbers).toEqual([1, 2, 3]);
    expect(row?.sources).toHaveLength(3);
    expect(row?.ipAddresses).toEqual(['10.0.0.1', '10.0.0.2']);
    const multiple = result.issues.find((item) => item.code === 'multiple-addresses');
    expect(multiple?.severity).toBe('info');
    expect(multiple?.addresses).toEqual(['10.0.0.1', '10.0.0.2']);
  });

  it('does not call different hostnames on the same IP a multi-address conflict', () => {
    const result = analyzeHosts('10.0.0.1 one\n10.0.0.1 two\n');
    expect(result.issues.some((item) => item.code === 'multiple-addresses')).toBe(false);
    expect(result.stats.errors).toBe(0);
    expect(result.stats.warnings).toBe(0);
  });
});

describe('filtering and report exports', () => {
  const input = '10.0.0.1 api.example # private comment\n10.0.0.2 api.example\n10.0.0.3 other.example\n';

  it('filters by severity, IP, hostname and line number', () => {
    const analysis = analyzeHosts(input);
    expect(filterRows(analysis.rows, { severity: 'info' })).toHaveLength(1);
    expect(filterRows(analysis.rows, { query: 'OTHER' })[0]?.hostname).toBe('other.example');
    expect(filterRows(analysis.rows, { query: '10.0.0.2' })[0]?.normalizedHostname).toBe('api.example');
    expect(filterRows(analysis.rows, { query: 'line 2' })).toHaveLength(0);
    expect(filterRows(analysis.rows, { query: '2' })[0]?.normalizedHostname).toBe('api.example');
  });

  it('searches localized diagnostic text through the supplied formatter', () => {
    const analysis = analyzeHosts('bad-ip api.example\n');
    const rows = filterRows(analysis.rows, { query: '自定义地址错误' }, () => '自定义地址错误');
    expect(rows).toHaveLength(1);
  });

  it('exports JSON with only diagnostic fields and never raw lines or comments', () => {
    const analysis = analyzeHosts(input);
    const json = rowsToJson(analysis.rows);
    expect(json).not.toContain('private comment');
    expect(json).not.toContain('#');
    const parsed = JSON.parse(json) as Array<Record<string, unknown>>;
    expect(parsed).toHaveLength(2);
    expect(Object.keys(parsed[0] ?? {})).toEqual([
      'ipAddresses',
      'hostname',
      'lineNumbers',
      'issues',
    ]);
  });

  it('exports filtered CSV with line numbers and escapes quotes', () => {
    const analysis = analyzeHosts('10.0.0.1 bad,"host"\n');
    const csv = rowsToCsv(analysis.rows);
    expect(csv.startsWith('ipAddresses,hostname,lineNumbers,issues\r\n')).toBe(true);
    expect(csv).toContain('"bad,""host"""');
    expect(csv).not.toContain('10.0.0.1 bad,"host",');
  });

  it('neutralizes spreadsheet formula-like hostname cells', () => {
    expect(escapeCsvCell('=HYPERLINK()')).toBe("'=HYPERLINK()");
    expect(escapeCsvCell('+1')).toBe("'+1");
    expect(escapeCsvCell('-bad')).toBe("'-bad");
    expect(escapeCsvCell('@bad')).toBe("'@bad");
  });
});
