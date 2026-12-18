import { describe, expect, it } from 'vitest';
import { extractPlaceholders } from './placeholders';

describe('基础占位符提取', () => {
  it.each([
    ['{name}', 'brace', 'name', '{name}'],
    ['{{name}}', 'double-brace', 'name', '{{name}}'],
    ['%s', 'printf', '', '%s'],
    ['%d', 'printf', '', '%d'],
    ['%1$s', 'printf', '1', '%1$s'],
    ['%2$d', 'printf', '2', '%2$d'],
  ])('识别 %s', (token, kind, name, expectedToken) => {
    const result = extractPlaceholders(`前缀 ${token} 后缀`);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ kind, name, token: expectedToken, count: 1 });
  });

  it('支持命名参数周围的空白并规范化名称', () => {
    expect(extractPlaceholders('{ user.name }')[0]).toMatchObject({
      name: 'user.name',
      signature: 'brace:user.name',
    });
    expect(extractPlaceholders('{{count}}')[0]?.signature).toBe('double-brace:count');
  });

  it('同一占位符重复出现时保留次数并只返回一个集合项', () => {
    const result = extractPlaceholders('{name} {{name}} {name} %s %s %1$s');
    expect(result.map((item) => [item.signature, item.count])).toEqual([
      ['brace:name', 2],
      ['double-brace:name', 1],
      ['printf:sequential:s', 2],
      ['printf:position:1:s', 1],
    ]);
  });

  it('区分 %s 与 %d，以及位置参数和顺序参数', () => {
    const signatures = extractPlaceholders('%s %d %1$s %1$d').map((item) => item.signature);
    expect(new Set(signatures)).toEqual(
      new Set([
        'printf:sequential:s',
        'printf:sequential:d',
        'printf:position:1:s',
        'printf:position:1:d',
      ]),
    );
  });

  it('忽略反斜杠转义的花括号、ICU 引号花括号和 %%', () => {
    const result = extractPlaceholders(String.raw`\{name} '{{name}}' '{other}' %%s {ok}`);
    expect(result.map((item) => item.token)).toEqual(['{ok}']);
  });

  it('不把完整 JSON 对象或数组示例中的内容识别为占位符', () => {
    const objectExample = '示例 {"name":"demo","nested":{"count":2}} 末尾 {actual}';
    expect(extractPlaceholders(objectExample).map((item) => item.token)).toEqual(['{actual}']);
    expect(extractPlaceholders('JSON: ["{notPlaceholder}", 2]')).toEqual([]);
  });

  it('不解析 ICU plural/select 内部结构，但仍可识别其后的普通占位符', () => {
    const message = "{count, plural, one {# item} other {# items}} by {name}";
    expect(extractPlaceholders(message).map((item) => item.token)).toEqual(['{name}']);
  });

  it('空消息和没有占位符的普通文本返回空数组', () => {
    expect(extractPlaceholders('')).toEqual([]);
    expect(extractPlaceholders('没有变量，只有 100% 的努力。')).toEqual([]);
  });
});
