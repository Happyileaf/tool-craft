import { describe, expect, it } from 'vitest';
import {
  buildReport,
  checkI18nMessages,
  DEFAULT_MAX_INPUT_BYTES,
  DEFAULT_MAX_KEYS,
} from './checker';
import type { LanguageInput } from './types';

function table(messages: Record<string, unknown>): string {
  return JSON.stringify(messages, null, 2);
}

function pair(zh: Record<string, unknown>, en: Record<string, unknown>): LanguageInput[] {
  return [
    { language: 'zh', json: table(zh) },
    { language: 'en', json: table(en) },
  ];
}

function issuesWith(result: ReturnType<typeof checkI18nMessages>, code: string) {
  return result.issues.filter((issue) => issue.code === code);
}

describe('键集合与多语言比较', () => {
  it('报告缺失键和额外键，并带上目标语言、JSON Pointer 与基准行号', () => {
    const result = checkI18nMessages(
      pair(
        {
          welcome: '欢迎 {name}',
          'a/b~c': '斜杠和波浪号 {count}',
        },
        { welcome: 'Welcome {name}', added: 'Extra' },
      ),
    );

    const missing = issuesWith(result, 'missing-key');
    const extra = issuesWith(result, 'extra-key');
    expect(missing).toHaveLength(1);
    expect(missing[0]).toMatchObject({
      language: 'en',
      key: 'a/b~c',
      pointer: '/a~1b~0c',
      locationLanguage: 'zh',
      line: 3,
      severity: 'error',
    });
    expect(missing[0]?.locations?.en).toBeNull();
    expect(missing[0]?.locations?.zh?.line).toBe(3);
    expect(missing[0]?.placeholders?.en).toEqual([]);
    expect(extra).toHaveLength(1);
    expect(extra[0]).toMatchObject({
      language: 'en',
      key: 'added',
      pointer: '/added',
      locationLanguage: 'en',
      line: 3,
    });
    expect(result.stats.missingKeys).toBe(1);
    expect(result.stats.extraKeys).toBe(1);
    expect(result.stats.unionKeys).toBe(3);
    expect(result.baseLanguage).toBe('zh');
  });

  it('占位符顺序变化和重复出现不产生差异', () => {
    const result = checkI18nMessages(
      pair(
        { message: '{name} %s {name} %1$s {{count}}' },
        { message: '{{count}} %1$s %s {name}' },
      ),
    );

    expect(issuesWith(result, 'placeholder-mismatch')).toEqual([]);
    expect(result.stats.errors).toBe(0);
    expect(result.status).toBe('valid');
  });

  it('不同语言中缺失和新增的占位符分别列出，并保留各语言集合', () => {
    const result = checkI18nMessages(
      pair({ message: 'Hi {name}, you have {count} and %s' }, { message: 'Hello {user} %d' }),
    );

    const mismatch = issuesWith(result, 'placeholder-mismatch')[0];
    expect(mismatch).toMatchObject({
      code: 'placeholder-mismatch',
      key: 'message',
      language: 'en',
      pointer: '/message',
      missingPlaceholders: ['{name}', '{count}', '%s'],
      extraPlaceholders: ['{user}', '%d'],
      placeholders: {
        zh: ['{name}', '{count}', '%s'],
        en: ['{user}', '%d'],
      },
    });
  });

  it('区分 %s 与 %d，不把它们当作同类占位符', () => {
    const result = checkI18nMessages(pair({ number: '%s' }, { number: '%d' }));
    expect(issuesWith(result, 'placeholder-mismatch')[0]?.missingPlaceholders).toEqual(['%s']);
    expect(issuesWith(result, 'placeholder-mismatch')[0]?.extraPlaceholders).toEqual(['%d']);
  });

  it('区分 {name} 与 {{name}}，以及 %1$s 与 %s', () => {
    const doubleBrace = checkI18nMessages(pair({ key: '{name}' }, { key: '{{name}}' }));
    expect(issuesWith(doubleBrace, 'placeholder-mismatch')).toHaveLength(1);

    const positional = checkI18nMessages(pair({ key: '%1$s' }, { key: '%s' }));
    expect(issuesWith(positional, 'placeholder-mismatch')).toHaveLength(1);
  });

  it('以用户选择的语言为基准，切换后缺失与额外关系随之反转', () => {
    const inputs = pair(
      { zhOnly: '中文', shared: '你好 {name}' },
      { enOnly: 'English', shared: 'Hello {name}' },
    );
    const defaultResult = checkI18nMessages(inputs);
    expect(issuesWith(defaultResult, 'missing-key').map((issue) => [issue.key, issue.language])).toEqual([
      ['zhOnly', 'en'],
    ]);

    const englishBase = checkI18nMessages(inputs, { baseLanguage: 'en' });
    expect(englishBase.baseLanguage).toBe('en');
    expect(issuesWith(englishBase, 'missing-key').map((issue) => [issue.key, issue.language])).toEqual([
      ['enOnly', 'zh'],
    ]);
    expect(issuesWith(englishBase, 'extra-key').map((issue) => [issue.key, issue.language])).toEqual([
      ['zhOnly', 'zh'],
    ]);
  });

  it('第三种语言也逐一与基准比较', () => {
    const result = checkI18nMessages([
      { language: 'zh', json: '{"a":"{name}","onlyZh":"X"}' },
      { language: 'en', json: '{"a":"{name}","onlyZh":"X","b":"B"}' },
      { language: 'fr', json: '{"a":"{other}"}' },
    ]);
    expect(issuesWith(result, 'missing-key').map((issue) => issue.language)).toEqual(['fr']);
    expect(issuesWith(result, 'extra-key').map((issue) => issue.language)).toEqual(['en']);
    expect(issuesWith(result, 'placeholder-mismatch').map((issue) => issue.language)).toEqual(['fr']);
  });
});

describe('空值、非字符串值与非扁平结构', () => {
  it('空字符串、纯空白和 null 产生 warning，不中断其他检查', () => {
    const result = checkI18nMessages(
      pair(
        { empty: '', blank: '   ', nil: null, ok: 'OK' },
        { empty: '', blank: '\n\t', nil: null, ok: 'Okay' },
      ),
    );

    const emptyIssues = issuesWith(result, 'empty-value');
    expect(emptyIssues).toHaveLength(6);
    expect(emptyIssues.map((issue) => issue.language)).toEqual([
      'zh',
      'zh',
      'zh',
      'en',
      'en',
      'en',
    ]);
    expect(result.stats.emptyValues).toBe(6);
    expect(result.status).toBe('warning');
    expect(result.stats.errors).toBe(0);
    expect(result.languages.map((language) => language.emptyValueCount)).toEqual([3, 3]);
  });

  it('数字、布尔值不被误报为空值或嵌套结构', () => {
    const result = checkI18nMessages(pair({ count: 0, enabled: false }, { count: 2, enabled: true }));
    expect(result.issues).toEqual([]);
  });

  it('对象和数组明确报不支持，不递归比较其子键', () => {
    const result = checkI18nMessages(
      pair(
        {
          menu: { home: '首页', nested: { deep: true } },
          list: ['{name}'],
          ok: '你好 {name}',
        },
        {
          menu: { home: 'Home', other: 'Other' },
          list: ['{other}'],
          ok: 'Hello {name}',
        },
      ),
    );

    const unsupported = issuesWith(result, 'unsupported-value');
    expect(unsupported.map((issue) => [issue.language, issue.key, issue.pointer])).toEqual([
      ['zh', 'menu', '/menu'],
      ['zh', 'list', '/list'],
      ['en', 'menu', '/menu'],
      ['en', 'list', '/list'],
    ]);
    expect(issuesWith(result, 'missing-key')).toEqual([]);
    expect(issuesWith(result, 'extra-key')).toEqual([]);
    expect(issuesWith(result, 'placeholder-mismatch')).toEqual([]);
    expect(result.stats.errors).toBe(4);
  });

  it('一侧嵌套、另一侧缺键仍报告顶层缺键，但不比较嵌套值占位符', () => {
    const result = checkI18nMessages(
      pair({ menu: { home: '首页' } }, { other: 'x' }),
    );
    expect(issuesWith(result, 'unsupported-value')).toHaveLength(1);
    expect(issuesWith(result, 'missing-key').map((issue) => issue.key)).toEqual(['menu']);
    expect(issuesWith(result, 'extra-key').map((issue) => issue.key)).toEqual(['other']);
    expect(issuesWith(result, 'placeholder-mismatch')).toEqual([]);
  });

  it('JSON 示例和转义花括号不会造成跨语言占位符误报', () => {
    const result = checkI18nMessages([
      {
        language: 'zh',
        json: JSON.stringify({ example: '例如 {"name":"demo"}', escaped: String.raw`\{name}` }),
      },
      {
        language: 'en',
        json: JSON.stringify({ example: 'Example [{"name":"demo"}]', escaped: String.raw`\{name}` }),
      },
    ]);
    expect(issuesWith(result, 'placeholder-mismatch')).toEqual([]);
  });
});

describe('JSON 与语言输入错误', () => {
  it('全部空白输入返回 empty，不报错', () => {
    const result = checkI18nMessages([
      { language: 'zh', json: '' },
      { language: 'en', json: '  \n' },
    ]);
    expect(result.status).toBe('empty');
    expect(result.issues).toEqual([]);
    expect(result.stats.activeLanguages).toBe(0);
    expect(result.stats.errors).toBe(0);
    expect(result.stats.warnings).toBe(0);
  });

  it('部分语言空白时忽略该组，不把它当成缺失整张消息表', () => {
    const result = checkI18nMessages([
      { language: 'zh', json: '{"a":"你好 {name}"}' },
      { language: 'en', json: '' },
      { language: 'fr', json: '{"a":"Bonjour {name}"}' },
    ]);
    expect(issuesWith(result, 'missing-key')).toEqual([]);
    expect(issuesWith(result, 'base-unavailable')).toEqual([]);
    expect(result.stats.activeLanguages).toBe(2);
  });

  it('非法 JSON 显示原生原因和可获得的行列，且不抛出异常', () => {
    const result = checkI18nMessages([
      { language: 'zh', json: '{\n  "a": "ok",\n}' },
      { language: 'en', json: '{"a":"ok"}' },
    ]);
    const parseIssue = issuesWith(result, 'json-parse')[0];
    expect(parseIssue).toMatchObject({ language: 'zh', pointer: '', severity: 'error' });
    expect(parseIssue?.message).toContain('JSON 解析失败');
    expect(parseIssue?.line).toBeGreaterThan(1);
    expect(result.stats.errors).toBeGreaterThan(0);
  });

  it.each(['[]', 'null', '"text"', '42', 'true'])('拒绝非对象根节点：%s', (root) => {
    const result = checkI18nMessages([
      { language: 'zh', json: root },
      { language: 'en', json: '{}' },
    ]);
    expect(issuesWith(result, 'root-type')).toHaveLength(1);
    expect(issuesWith(result, 'base-unavailable')).toHaveLength(1);
  });

  it('基准 JSON 无效时明确停止跨语言比较', () => {
    const result = checkI18nMessages([
      { language: 'zh', json: '{' },
      { language: 'en', json: '{"a":"A"}' },
    ]);
    expect(issuesWith(result, 'base-unavailable')).toHaveLength(1);
    expect(issuesWith(result, 'missing-key')).toEqual([]);
  });

  it('切换到空白或不存在的基准语言时明确报错，不静默改选', () => {
    const inputs = pair({ a: 'A' }, { a: 'A' });
    expect(
      issuesWith(checkI18nMessages(inputs, { baseLanguage: 'missing' }), 'base-unavailable'),
    ).toHaveLength(1);
    expect(
      issuesWith(checkI18nMessages(inputs, { baseLanguage: ' ' }), 'base-unavailable'),
    ).toHaveLength(0);
  });

  it('只有一个有效语言时完成结构检查并给出语言数量 warning', () => {
    const result = checkI18nMessages([{ language: 'zh', json: '{"a":"A"}' }]);
    expect(issuesWith(result, 'language-required')).toHaveLength(1);
    expect(result.status).toBe('warning');
  });

  it('缺少语言标签和重复标签均阻止不可靠的跨语言报告', () => {
    const missing = checkI18nMessages([
      { language: ' ', json: '{"a":"A"}' },
      { language: 'en', json: '{"a":"A"}' },
    ]);
    expect(issuesWith(missing, 'language-label-required')).toHaveLength(1);
    expect(issuesWith(missing, 'missing-key')).toEqual([]);

    const duplicate = checkI18nMessages([
      { language: 'zh', json: '{"a":"A"}' },
      { language: ' zh ', json: '{"a":"B"}' },
    ]);
    expect(issuesWith(duplicate, 'duplicate-language')).toHaveLength(1);
    expect(issuesWith(duplicate, 'placeholder-mismatch')).toEqual([]);
  });
});

describe('资源保护、定位与报告', () => {
  it('超过键数上限时停止该语言的展开比较', () => {
    const result = checkI18nMessages(
      [
        { language: 'zh', json: '{"a":"A","b":"B"}' },
        { language: 'en', json: '{"a":"A","b":"B"}' },
      ],
      { maxKeys: 1 },
    );
    expect(issuesWith(result, 'too-many-keys')).toHaveLength(2);
    expect(issuesWith(result, 'missing-key')).toEqual([]);
  });

  it('超过输入字节上限时不执行 JSON.parse', () => {
    const result = checkI18nMessages(
      [{ language: 'zh', json: '{"a":"一个较长的中文消息"}' }],
      { maxInputBytes: 8 },
    );
    expect(issuesWith(result, 'input-too-large')).toHaveLength(1);
    expect(issuesWith(result, 'json-parse')).toEqual([]);
  });

  it('限制非空语言数量', () => {
    const inputs = Array.from({ length: 13 }, (_, index) => ({
      language: `l${index}`,
      json: '{}',
    }));
    const result = checkI18nMessages(inputs);
    expect(issuesWith(result, 'too-many-languages')).toHaveLength(1);
  });

  it('转义键的 Pointer 与嵌套值之后的普通 key 行号均可定位', () => {
    const json = '{\n  "nested": {\n    "child": true\n  },\n  "a/b~c": "Hello"\n}';
    const result = checkI18nMessages([
      { language: 'zh', json },
      { language: 'en', json: '{}' },
    ]);
    const missing = issuesWith(result, 'missing-key').find((issue) => issue.key === 'a/b~c');
    expect(missing?.pointer).toBe('/a~1b~0c');
    expect(missing?.line).toBe(5);
    expect(missing?.column).toBe(3);
  });

  it('报告是可解析 JSON，不包含原始消息正文或原始输入', () => {
    const result = checkI18nMessages(pair({ secret: '原值 {name}' }, { secret: 'Translated' }));
    const report = buildReport(result);
    const parsed = JSON.parse(report);
    expect(parsed).toMatchObject({
      format: 'i18n-message-placeholder-checker',
      version: 1,
      baseLanguage: 'zh',
      stats: { placeholderMismatches: 1 },
    });
    expect(report).toContain('{name}');
    expect(report).not.toContain('原值');
    expect(report).not.toContain('rawInput');
  });

  it('导出的默认保护上限可用于界面说明', () => {
    expect(DEFAULT_MAX_INPUT_BYTES).toBeGreaterThan(0);
    expect(DEFAULT_MAX_KEYS).toBeGreaterThan(0);
  });
});
