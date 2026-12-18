import { describe, expect, it } from 'vitest';
import {
  ALL_LEVELS,
  analyzeNginxErrorLog,
  buildCsvReport,
  buildJsonReport,
  filterAnalysisByLevel,
  normalizeMessageTemplate,
  parseNginxErrorLine,
  type NormalizeOptions,
} from './parser';

function logLine(
  message: string,
  options: {
    time?: string;
    level?: string;
    pid?: number;
    tid?: number;
    connection?: number | null;
  } = {},
): string {
  const {
    time = '2026/12/19 06:00:00',
    level = 'error',
    pid = 123,
    tid = 0,
    connection = 456,
  } = options;
  const connectionPart = connection === null ? '' : ` *${connection}`;
  return `${time} [${level}] ${pid}#${tid}:${connectionPart} ${message}`;
}

const TYPICAL_MESSAGE =
  'connect() failed (111: Connection refused) while connecting to upstream, ' +
  'client: 10.0.0.1, server: example.com, ' +
  'request: "GET /a?id=1 HTTP/1.1", upstream: "http://127.0.0.1:8080/a", host: "example.com"';

describe('parseNginxErrorLine', () => {
  it('解析典型行的时间、级别、进程线程、连接、阶段和完整消息', () => {
    const line = logLine(TYPICAL_MESSAGE);
    const entry = parseNginxErrorLine(line, 7);

    expect(entry.parsed).toBe(true);
    if (!entry.parsed) return;

    expect(entry.lineNumber).toBe(7);
    expect(entry.raw).toBe(line);
    expect(entry.timestamp).toBe('2026/12/19 06:00:00');
    expect(entry.time).toBe(Date.UTC(2026, 11, 19, 6, 0, 0));
    expect(entry.level).toBe('error');
    expect(entry.rawLevel).toBe('error');
    expect(entry.pid).toBe(123);
    expect(entry.tid).toBe(0);
    expect(entry.connectionId).toBe(456);
    expect(entry.component).toBe('upstream');
    expect(entry.stage).toBe('connecting to upstream');
    expect(entry.message).toBe(TYPICAL_MESSAGE);
    expect(entry.template).toContain('connect() failed (111: Connection refused)');
    expect(entry.template).toContain('client: <client>');
    expect(entry.template).toContain('server: <server>');
    expect(entry.template).toContain('request: "GET <path> HTTP/1.1"');
    expect(entry.template).toContain('upstream: "<url>"');
    expect(entry.template).toContain('host: <host>');
  });

  it('允许省略 connection id，并归一化 warning 级别别名', () => {
    const entry = parseNginxErrorLine(
      logLine('an upstream response is buffered', { level: 'warn', connection: null }),
    );

    expect(entry.parsed).toBe(true);
    if (!entry.parsed) return;
    expect(entry.connectionId).toBeNull();
    expect(entry.level).toBe('warn');
  });

  it.each(['this is not a log', '2026/12/19 06:00:00 [error] missing-pid', ''])(
    '无法识别的头部进入 unparsed：%j',
    (raw) => {
      const entry = parseNginxErrorLine(raw, 3);
      expect(entry.parsed).toBe(false);
      if (!entry.parsed) {
        expect(entry.lineNumber).toBe(3);
        expect(entry.raw).toBe(raw);
        expect(entry.reason).toBe('unrecognized-header');
      }
    },
  );
});

describe('消息模板归一化', () => {
  it('不同 IP、域名、路径、查询串和上游端口共享模板', () => {
    const first = logLine(
      'connect() failed (111: Connection refused) while connecting to upstream, ' +
        'client: 10.0.0.1, server: example.com, request: "GET /a?id=1 HTTP/1.1", ' +
        'upstream: "http://127.0.0.1:8080/a", host: "example.com"',
      { connection: 1 },
    );
    const second = logLine(
      'connect() failed (111: Connection refused) while connecting to upstream, ' +
        'client: 192.168.1.20, server: api.example.org, request: "GET /b?token=xyz HTTP/1.1", ' +
        'upstream: "http://10.20.30.40:9090/v2/b", host: "api.example.org"',
      { connection: 2 },
    );

    const result = analyzeNginxErrorLog(`${first}\n${second}`);
    expect(result.clusters).toHaveLength(1);
    expect(result.clusters[0]?.count).toBe(2);
    expect(result.clusters[0]?.template).toContain('request: "GET <path> HTTP/1.1"');
  });

  it('保留不同 errno、固定错误文本和函数名，避免过度合并', () => {
    const refused = normalizeMessageTemplate(
      'connect() failed (111: Connection refused) while connecting to upstream',
    );
    const timedOut = normalizeMessageTemplate(
      'connect() failed (110: Connection timed out) while connecting to upstream',
    );
    const denied = normalizeMessageTemplate(
      'open() failed (13: Permission denied) while opening file',
    );
    const missing = normalizeMessageTemplate(
      'open() failed (2: No such file or directory) while opening file',
    );

    expect(new Set([refused, timedOut, denied, missing]).size).toBe(4);
    expect(refused).toContain('111: Connection refused');
    expect(timedOut).toContain('110: Connection timed out');
    expect(denied).toContain('open() failed (13: Permission denied)');
    expect(missing).toContain('open() failed (2: No such file or directory)');
  });

  it('保留 upstream timed out 与 prematurely closed 等关键短语', () => {
    const timeout = normalizeMessageTemplate('upstream timed out (110: Connection timed out)');
    const closed = normalizeMessageTemplate('upstream prematurely closed connection');
    expect(timeout).not.toBe(closed);
    expect(timeout).toContain('upstream timed out');
    expect(closed).toContain('upstream prematurely closed connection');
  });

  it('归一化 IPv4、带括号和裸 IPv6，同时保留错误码', () => {
    const ipv4 = normalizeMessageTemplate(
      'peer 10.0.0.1:12345 failed (111: Connection refused)',
    );
    const ipv6Bracket = normalizeMessageTemplate(
      'peer [2001:db8::1]:443 failed (111: Connection refused)',
    );
    const ipv6Bare = normalizeMessageTemplate(
      'peer 2001:db8:0:0::2 failed (111: Connection refused)',
    );

    expect(ipv4).toContain('<ip>');
    expect(ipv6Bracket).toContain('<ip>');
    expect(ipv6Bare).toContain('<ip>');
    expect(new Set([ipv4, ipv6Bracket, ipv6Bare]).size).toBe(1);
    expect(ipv4).toContain('111:');
  });

  it('归一化 URL 和带引号文件路径', () => {
    const first = normalizeMessageTemplate(
      'rewrite or internal redirection cycle while redirect to "http://example.com/a?id=1"',
    );
    const second = normalizeMessageTemplate(
      'rewrite or internal redirection cycle while redirect to "https://other.example.net/b"',
    );
    expect(first).toBe(second);
    expect(first).toContain('<url>');

    const missingA = normalizeMessageTemplate('open() "/var/www/a/1.js" failed (2: No such file)');
    const missingB = normalizeMessageTemplate('open() "/srv/www/b/2.js" failed (2: No such file)');
    expect(missingA).toBe(missingB);
    expect(missingA).toContain('open() "<path>" failed (2: No such file)');
  });

  it('忽略数字开关只影响独立动态数字，不删除错误码或 HTTP 版本', () => {
    const options: NormalizeOptions = { normalizeNumbers: false };
    const original = 'worker process 1234 exited on signal 9; HTTP/1.1; error code: 111';
    expect(normalizeMessageTemplate(original, options)).toContain('1234');
    expect(normalizeMessageTemplate(original, options)).toContain('signal 9');
    expect(normalizeMessageTemplate(original)).toContain('<n>');
    expect(normalizeMessageTemplate(original)).toContain('HTTP/1.1');
    expect(normalizeMessageTemplate(original)).toContain('error code: 111');
  });
});

describe('聚类、时间和过滤', () => {
  const first = logLine(TYPICAL_MESSAGE, { time: '2026/12/19 06:00:00' });
  const second = logLine(TYPICAL_MESSAGE, { time: '2026/12/19 06:02:00', connection: 457 });
  const earlier = logLine(TYPICAL_MESSAGE, { time: '2026/12/19 05:59:00', connection: 458 });
  const warning = logLine('upstream timed out (110: Connection timed out)', {
    time: '2026/12/19 06:03:00',
    level: 'warn',
  });

  it('统计聚类数、行数、级别、重复行及首末时间；时间乱序时取实际最早最晚', () => {
    const result = analyzeNginxErrorLog(`${first}\n${second}\n${earlier}\n${first}\n${warning}`);

    expect(result.status).toBe('completed');
    expect(result.totalLines).toBe(5);
    expect(result.processedLines).toBe(5);
    expect(result.parsedLines).toBe(5);
    expect(result.unparsedLines).toBe(0);
    expect(result.clusters).toHaveLength(2);
    expect(result.levelCounts).toMatchObject({ error: 4, warn: 1 });

    const cluster = result.clusters.find((item) => item.level === 'error');
    expect(cluster?.count).toBe(4);
    expect(cluster?.firstTimestamp).toBe('2026/12/19 05:59:00');
    expect(cluster?.lastTimestamp).toBe('2026/12/19 06:02:00');
    expect(cluster?.firstLineNumber).toBe(3);
    expect(cluster?.lastLineNumber).toBe(2);
    expect(cluster?.entries).toHaveLength(4);
    expect(cluster?.sample).toBe(first);
  });

  it('同时间的末次出现保留最后输入行号', () => {
    const result = analyzeNginxErrorLog(`${first}\n${first}`);
    const cluster = result.clusters[0];
    expect(cluster?.firstLineNumber).toBe(1);
    expect(cluster?.lastLineNumber).toBe(2);
  });

  it('按级别过滤模板及组内原始行，unparsed 可单独过滤', () => {
    const malformed = '    at async handleRequest (/app/server.js:10:20)';
    const result = analyzeNginxErrorLog(`${first}\n${warning}\n${malformed}`);

    const errors = filterAnalysisByLevel(result, 'error');
    expect(errors.clusters).toHaveLength(1);
    expect(errors.clusters[0]?.count).toBe(1);
    expect(errors.entries).toHaveLength(1);
    expect(errors.unparsedEntries).toHaveLength(0);

    const warns = filterAnalysisByLevel(result, 'warn');
    expect(warns.clusters).toHaveLength(1);
    expect(warns.clusters[0]?.level).toBe('warn');
    expect(warns.entries).toHaveLength(1);

    const unparsed = filterAnalysisByLevel(result, 'unparsed');
    expect(unparsed.clusters).toHaveLength(0);
    expect(unparsed.unparsedEntries).toHaveLength(1);
    expect(unparsed.entries).toHaveLength(1);

    expect(filterAnalysisByLevel(result, ALL_LEVELS).entries).toHaveLength(3);
    expect(result.levelCounts.error).toBe(1);
  });

  it('畸形行和跨行堆栈的每一行都独立标记，不合并也不静默丢弃', () => {
    const stack = '2026/12/19 06:00:00 [error] 123#0: *1 upstream timed out\n' +
      '    at upstream (/usr/local/nginx/module.c:123)\n' +
      'caused by: connection reset';
    const result = analyzeNginxErrorLog(stack);

    expect(result.parsedLines).toBe(1);
    expect(result.unparsedLines).toBe(2);
    expect(result.unparsedEntries.map((entry) => entry.lineNumber)).toEqual([2, 3]);
    expect(result.unparsedEntries[0]?.raw).toContain('at upstream');
    expect(result.clusters[0]?.entries).toHaveLength(1);
  });

  it('支持 CRLF，并去除行尾 CR；空行忽略但畸形行保留', () => {
    const result = analyzeNginxErrorLog(`\r\n${first}\r\nnot-a-log\r\n\r\n`);

    expect(result.blankLines).toBe(2);
    expect(result.processedLines).toBe(2);
    expect(result.parsedEntries[0]?.raw).toBe(first);
    expect(result.unparsedEntries[0]?.raw).toBe('not-a-log');
  });

  it('空输入和纯空白不报错，状态为 empty', () => {
    for (const input of ['', '   \n\t\r\n']) {
      const result = analyzeNginxErrorLog(input);
      expect(result.status).toBe('empty');
      expect(result.clusters).toEqual([]);
      expect(result.unparsedLines).toBe(0);
      expect(result.levelCounts).toEqual({});
      expect(buildJsonReport(result)).toContain('"clusterCount": 0');
      expect(buildCsvReport(result)).toContain('template');
    }
  });

  it('超过最大行数时只处理前 N 行并报告忽略数量', () => {
    const input = Array.from({ length: 5 }, (_, index) =>
      logLine(`upstream timed out (${110 + index}: x)`),
    ).join('\n');
    const result = analyzeNginxErrorLog(input, { maxLines: 2 });

    expect(result.processedLines).toBe(2);
    expect(result.ignoredLines).toBe(3);
    expect(result.truncated).toBe(true);
  });
});

describe('报告', () => {
  it('生成可解析的 JSON 和正确转义的 CSV，包含全部原始行与 unparsed', () => {
    const raw = logLine('open() "/tmp/a,b.txt" failed (2: No such file)');
    const malformed = 'broken "quoted", line';
    const result = analyzeNginxErrorLog(`${raw}\n${malformed}`);

    const json = JSON.parse(buildJsonReport(result)) as {
      summary: { clusterCount: number; unparsedLines: number };
      clusters: Array<{ count: number; lines: Array<{ raw: string }> }>;
      unparsed: Array<{ raw: string }>;
    };
    expect(json.summary.clusterCount).toBe(1);
    expect(json.summary.unparsedLines).toBe(1);
    expect(json.clusters[0]?.lines[0]?.raw).toBe(raw);
    expect(json.unparsed[0]?.raw).toBe(malformed);

    const csv = buildCsvReport(result);
    expect(csv).toContain('first_time,last_time');
    expect(csv).toContain('"open() ""<path>"" failed');
    expect(csv).toContain('"broken ""quoted"", line"');
  });
});
