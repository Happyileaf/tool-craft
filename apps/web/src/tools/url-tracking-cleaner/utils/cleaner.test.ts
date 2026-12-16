import { describe, expect, it } from 'vitest';
import {
  cleanUrl,
  cleanUrls,
  escapeCsvCell,
  formatRemovedParameters,
  resultsToText,
  toCsv,
  type CleanUrlResult,
} from './cleaner';

describe('cleanUrl', () => {
  it('清理全部默认 utm_ 参数且键名大小写不敏感', () => {
    const result = cleanUrl(
      'https://example.com/?utm_source=a&UTM_MEDIUM=b&Utm_Campaign=c&id=1',
    );

    expect(result.ok).toBe(true);
    expect(result.cleanedUrl).toBe('https://example.com/?id=1');
    expect(result.removed.map((item) => item.key)).toEqual([
      'utm_source',
      'UTM_MEDIUM',
      'Utm_Campaign',
    ]);
    expect(result.removed.map((item) => item.value)).toEqual(['a', 'b', 'c']);
  });

  it('清理默认广告跟踪键，默认保留 ref 与 ref_src', () => {
    const result = cleanUrl(
      'https://example.com/?gclid=1&FBclid=2&gbraid=3&wbraid=4&msclkid=5&yclid=6&mc_cid=7&mc_eid=8&ref=nav&ref_src=footer',
    );

    expect(result.cleanedUrl).toBe('https://example.com/?ref=nav&ref_src=footer');
    expect(result.removed).toHaveLength(8);

    const withRef = cleanUrl('https://example.com/?ref=nav&ref_src=footer&page=2', {
      includeRef: true,
    });
    expect(withRef.cleanedUrl).toBe('https://example.com/?page=2');
  });

  it('保留非跟踪参数及重复键，并逐条记录被删除的重复跟踪键', () => {
    const result = cleanUrl(
      'https://example.com/p?id=1&utm_source=a&id=2&utm_source=b&tag=x',
    );

    expect(result.cleanedUrl).toBe('https://example.com/p?id=1&id=2&tag=x');
    expect(result.removed).toEqual([
      { key: 'utm_source', value: 'a', location: 'query' },
      { key: 'utm_source', value: 'b', location: 'query' },
    ]);
  });

  it('支持逗号或换行分隔的自定义精确键与前缀', () => {
    const result = cleanUrl(
      'https://example.com/?cmpid=1&pk_campaign=a&pk_kwd=b&mtm_source=c&keep=1',
      {
        exactKeys: 'cmpid, custom_key',
        prefixes: 'pk_,\nmtm_',
      },
    );

    expect(result.cleanedUrl).toBe('https://example.com/?keep=1');
    expect(result.removed.map((item) => item.key)).toEqual([
      'cmpid',
      'pk_campaign',
      'pk_kwd',
      'mtm_source',
    ]);
  });

  it('自定义规则同样不区分大小写，并兼容数组输入', () => {
    const result = cleanUrl('https://example.com/?Custom_Key=1&PK_SOURCE=a', {
      exactKeys: ['custom_key'],
      prefixes: ['PK_'],
    });

    expect(result.cleanedUrl).toBe('https://example.com/');
    expect(result.removed).toHaveLength(2);
  });

  it('默认不处理 fragment；开启后只删除其中的跟踪参数，不删除普通 hash', () => {
    const original = 'https://example.com/p?utm_source=q#/docs?utm_content=toc&page=2';
    const defaultResult = cleanUrl(original);
    expect(defaultResult.cleanedUrl).toBe('https://example.com/p#/docs?utm_content=toc&page=2');

    const result = cleanUrl(original, { cleanFragment: true });
    expect(result.cleanedUrl).toBe('https://example.com/p#/docs?page=2');
    expect(result.removed).toEqual([
      { key: 'utm_source', value: 'q', location: 'query' },
      { key: 'utm_content', value: 'toc', location: 'fragment' },
    ]);

    const plainAnchor = cleanUrl('https://example.com/p#section', { cleanFragment: true });
    expect(plainAnchor.cleanedUrl).toBe('https://example.com/p#section');

    const pureQueryHash = cleanUrl('https://example.com/p#utm_source=x&page=2', {
      cleanFragment: true,
    });
    expect(pureQueryHash.cleanedUrl).toBe('https://example.com/p#page=2');
  });

  it('无效 URL 返回具体错误，相对 URL 明确拒绝', () => {
    const relative = cleanUrl('/products?utm_source=x');
    expect(relative.ok).toBe(false);
    expect(relative.cleanedUrl).toBeNull();
    expect(relative.error).toContain('相对 URL');

    expect(cleanUrl('../products').error).toContain('相对 URL');
    expect(cleanUrl('example.com/products').error).toContain('相对 URL');

    const invalid = cleanUrl('http://');
    expect(invalid.ok).toBe(false);
    expect(invalid.error).toContain('无效 URL');
  });
});

describe('cleanUrls', () => {
  it('批量处理时保留原顺序和实际行号，单行错误不影响其他行', () => {
    const result = cleanUrls(
      [
        'https://example.com/a?utm_source=1',
        'not-a-valid-url',
        'https://example.com/b?id=2',
        'http://',
      ].join('\n'),
    );

    expect(result.totalCount).toBe(4);
    expect(result.validCount).toBe(2);
    expect(result.errorCount).toBe(2);
    expect(result.rows.map((row) => row.lineNumber)).toEqual([1, 2, 3, 4]);
    expect(result.rows.map((row) => row.ok)).toEqual([true, false, true, false]);
    expect(result.rows[0]?.cleanedUrl).toBe('https://example.com/a');
    expect(result.rows[2]?.cleanedUrl).toBe('https://example.com/b?id=2');
    expect(result.rows[1]?.error).toContain('相对 URL');
    expect(result.rows[3]?.error).toContain('无效 URL');
  });

  it('跳过空行与纯空白行，并兼容 CRLF', () => {
    const result = cleanUrls(
      '\r\n https://example.com/a?utm_source=1 \r\n\r\n   \r\nhttps://example.com/b\r\n',
    );

    expect(result.totalCount).toBe(2);
    expect(result.rows.map((row) => row.lineNumber)).toEqual([2, 5]);
    expect(result.rows[0]?.original).toBe('https://example.com/a?utm_source=1');
  });

  it('按清理后的 URL 去重并保留第一次出现的结果', () => {
    const input = [
      'https://example.com/p?utm_source=a',
      'https://example.com/p?utm_source=b',
      'https://example.com/p?utm_campaign=c',
      'https://example.com/other?id=1',
    ].join('\n');

    const result = cleanUrls(input, { deduplicate: true });
    expect(result.rows).toHaveLength(2);
    expect(result.duplicateCount).toBe(2);
    expect(result.validCount).toBe(2);
    expect(result.removedCount).toBe(1);
    expect(result.rows.map((row) => row.original)).toEqual([
      'https://example.com/p?utm_source=a',
      'https://example.com/other?id=1',
    ]);

    const withoutDedup = cleanUrls(input);
    expect(withoutDedup.rows).toHaveLength(4);
    expect(withoutDedup.duplicateCount).toBe(0);
  });

  it('空输入返回空结果，不产生错误行', () => {
    expect(cleanUrls('')).toEqual({
      rows: [],
      totalCount: 0,
      validCount: 0,
      errorCount: 0,
      duplicateCount: 0,
      removedCount: 0,
    });
    expect(cleanUrls('  \n\t\r\n').rows).toEqual([]);
  });
});

describe('CSV 与复制导出', () => {
  it('转义逗号、双引号和换行', () => {
    expect(escapeCsvCell('plain')).toBe('plain');
    expect(escapeCsvCell('a,b')).toBe('"a,b"');
    expect(escapeCsvCell('a"b')).toBe('"a""b"');
    expect(escapeCsvCell('a\nb')).toBe('"a\nb"');
    expect(escapeCsvCell('a\r\nb')).toBe('"a\r\nb"');
  });

  it('按原URL,清理后URL,移除参数,错误导出并正确处理引号与逗号', () => {
    const rows: CleanUrlResult[] = [
      {
        ok: true,
        original: 'https://example.com/?utm_source=a,b',
        cleanedUrl: 'https://example.com/',
        removed: [{ key: 'utm_source', value: 'a,b', location: 'query' }],
        error: null,
      },
      {
        ok: false,
        original: 'bad, "url"',
        cleanedUrl: null,
        removed: [],
        error: '无效 URL,请检查 "协议"',
      },
    ];

    const csv = toCsv(rows);
    expect(csv.split('\n')[0]).toBe('原URL,清理后URL,移除参数,错误');
    // 原始 URL 与移除值都含逗号，因此对应字段必须被双引号包裹。
    expect(csv).toContain(
      '"https://example.com/?utm_source=a,b",https://example.com/,"utm_source=a,b",',
    );
    expect(csv).toContain('"bad, ""url""",,,"无效 URL,请检查 ""协议"""');
  });

  it('空结果 CSV 返回空字符串，复制文本只包含有效清理结果', () => {
    expect(toCsv([])).toBe('');
    expect(resultsToText([])).toBe('');

    const result = cleanUrls(
      'https://example.com/a?utm_source=1\ninvalid\nhttps://example.com/b',
    );
    expect(resultsToText(result.rows)).toBe(
      'https://example.com/a\nhttps://example.com/b',
    );
    expect(formatRemovedParameters(result.rows[0]?.removed ?? [])).toBe('utm_source=1');
  });
});
