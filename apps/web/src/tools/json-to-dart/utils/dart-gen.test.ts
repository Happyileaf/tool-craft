import { describe, expect, it } from 'vitest';
import { MAX_INPUT_LENGTH, MAX_JSON_NODES } from '../constants';
import {
  DEFAULT_DART_GEN_OPTIONS,
  formatJsonObject,
  generateDartModels,
  type DartGenOptions,
} from './dart-gen';

const plain: DartGenOptions = { ...DEFAULT_DART_GEN_OPTIONS };
const serializable: DartGenOptions = { ...plain, style: 'json_serializable' };
const freezed: DartGenOptions = { ...plain, style: 'freezed' };

const arrayMergeInput = JSON.stringify({
  orders: [
    {
      order_id: 'A-1',
      total: 99,
      items: [{ sku: 'book', quantity: 2 }],
    },
    {
      order_id: 'A-2',
      total: 128.5,
      note: null,
      items: [{ sku: 'pen' }],
    },
  ],
});

const keyMappingInput = JSON.stringify({
  user_id: 7,
  'display-name': 'Ada',
  class: 'reserved',
  fromJson: 'reserved member',
  'weird key!': 'special',
  '$schema': 'https://example.com',
  '123abc': 4,
});

describe('generateDartModels / 普通 Dart 完整结果', () => {
  it('嵌套对象、对象数组合并、原始类型、空数组、null 与混合数组', () => {
    const input = JSON.stringify({
      id: 1,
      score: 9.5,
      big: 9007199254740993,
      active: true,
      profile: {
        email: 'ada@example.com',
        address: { city: 'Shanghai' },
      },
      ...JSON.parse(arrayMergeInput),
      tags: ['dart', null],
      empty: [],
      nothing: null,
      mixed: [1, 'text'],
    });
    expect(generateDartModels(input, plain)).toMatchSnapshot();
  });

  it('snake_case、特殊 key、保留字和重复字段名', () => {
    const input = JSON.stringify({
      'user-id': 1,
      user_id: 2,
      userId: 3,
      ...JSON.parse(keyMappingInput),
    });
    expect(generateDartModels(input, plain)).toMatchSnapshot();
  });

  it('重复嵌套类名与安全根类名', () => {
    const input = JSON.stringify({
      node: { value: 1 },
      items: [{ node: { value: 2 } }],
    });
    expect(generateDartModels(input, { ...plain, rootName: ' My Response! ' })).toMatchSnapshot();
  });

  it('关闭可空字段后为标量和集合提供默认值，嵌套对象保持可空', () => {
    const input = JSON.stringify({
      required_text: 'ok',
      nullable_text: null,
      count: 1,
      items: [{ id: 1 }, { id: 2, note: 'missing before' }],
      profile: { email: 'a@example.com' },
    });
    expect(generateDartModels(input, { ...plain, nullableFields: false })).toMatchSnapshot();
  });

  it('根类名为空时回退 Root，非合法名称转为 PascalCase', () => {
    expect(generateDartModels('{"user_name":"Ada"}', { ...plain, rootName: '' })).toMatchSnapshot();
    expect(generateDartModels('{"user_name":"Ada"}', {
      ...plain,
      rootName: '404-user-response',
    })).toMatchSnapshot();
  });
});

describe('generateDartModels / 三种序列化风格完整结果', () => {
  it('json_serializable：注解、part、factory 与默认值', () => {
    expect(generateDartModels(arrayMergeInput, {
      ...serializable,
      nullableFields: false,
    })).toMatchSnapshot();
  });

  it('freezed：@freezed、abstract class/mixin、@Default 与 @JsonKey', () => {
    expect(generateDartModels(keyMappingInput, freezed)).toMatchSnapshot();
  });

  it('freezed：嵌套对象数组与缺失字段', () => {
    expect(generateDartModels(arrayMergeInput, freezed)).toMatchSnapshot();
  });
});

describe('generateDartModels / 输入校验', () => {
  it('空输入不生成代码也不报错', () => {
    expect(generateDartModels('   \n\t', plain)).toEqual({ code: '', warnings: [] });
  });

  it.each([
    ['{bad', 'JSON 解析失败'],
    ['[1,2,3]', '顶层 JSON 必须是 object，当前为 array'],
    ['null', '顶层 JSON 必须是 object，当前为 null'],
    ['"text"', '顶层 JSON 必须是 object，当前为 string'],
    ['42', '顶层 JSON 必须是 object，当前为 number'],
    ['true', '顶层 JSON 必须是 object，当前为 boolean'],
  ])('非法或非 object 输入：%s', (input, message) => {
    const result = generateDartModels(input, plain);
    expect(result.code).toBe('');
    expect(result.warnings).toEqual([]);
    expect(result.error).toContain(message);
  });

  it('限制输入字符数、节点数与嵌套深度', () => {
    const tooLong = generateDartModels(`{"a":"${'x'.repeat(MAX_INPUT_LENGTH)}"}`, plain);
    expect(tooLong.error).toContain(`${MAX_INPUT_LENGTH.toLocaleString()} 个字符`);

    const manyNodes = generateDartModels(
      JSON.stringify({ items: Array.from({ length: MAX_JSON_NODES }, (_, i) => i) }),
      plain,
    );
    expect(manyNodes.error).toContain(`${MAX_JSON_NODES.toLocaleString()} 个节点`);

    let deep = '1';
    for (let i = 0; i < 70; i += 1) deep = `[${deep}]`;
    const tooDeep = generateDartModels(`{"value":${deep}}`, plain);
    expect(tooDeep.error).toContain('嵌套过深');
  });
});

describe('formatJsonObject', () => {
  it('格式化合法 object，非法输入复用校验错误', () => {
    expect(formatJsonObject('{"id":1,"user_name":"Ada"}')).toEqual({
      code: '{\n  "id": 1,\n  "user_name": "Ada"\n}',
    });
    expect(formatJsonObject('[1,2]').error).toContain('顶层 JSON 必须是 object');
  });
});
