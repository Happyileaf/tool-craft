import { describe, expect, it } from 'vitest';
import {
  appendJsonPointer,
  buildValidationReport,
  escapeJsonPointerToken,
  validateJsonRpcMessages,
  validateJsonRpcValue,
  type ValidationResult,
} from './validator';

function expectValid(result: ValidationResult) {
  expect(result.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
  expect(result.status).not.toBe('invalid');
}

function codesAt(result: ValidationResult, pointer: string) {
  return result.issues.filter((issue) => issue.pointer === pointer).map((issue) => issue.code);
}

describe('四类合法 JSON-RPC 消息', () => {
  it('接受带字符串 id、对象 params 的请求，并识别类型和计数', () => {
    const result = validateJsonRpcMessages(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 'req-1',
        method: 'subtract',
        params: { minuend: 42, subtrahend: 23 },
      }),
    );

    expectValid(result);
    expect(result.documentKind).toBe('single');
    expect(result.messages).toEqual([{ index: 0, kind: 'request' }]);
    expect(result.counts.request).toBe(1);
    expect(result.errorCount).toBe(0);
  });

  it('接受无 id、数组 params 的通知', () => {
    const result = validateJsonRpcValue({
      jsonrpc: '2.0',
      method: 'update',
      params: [1, 2, 3],
    });

    expectValid(result);
    expect(result.counts.notification).toBe(1);
    expect(result.messages[0]?.kind).toBe('notification');
  });

  it('接受 result 为 null、数组、对象或 false 的成功响应', () => {
    for (const resultValue of [null, [1, 2], { ok: true }, false, 0, '']) {
      const result = validateJsonRpcValue({ jsonrpc: '2.0', id: 1, result: resultValue });
      expectValid(result);
      expect(result.counts.response).toBe(1);
    }
  });

  it('接受含 data 的错误响应，并允许 data 为任意 JSON', () => {
    const result = validateJsonRpcValue({
      jsonrpc: '2.0',
      id: null,
      error: {
        code: -32602,
        message: 'Invalid params',
        data: { details: ['index', 0] },
      },
    });

    expectValid(result);
    expect(result.counts['error-response']).toBe(1);
    expect(result.messages[0]?.kind).toBe('error-response');
  });

  it('接受包含四类消息的非空批量，并分别计数', () => {
    const result = validateJsonRpcMessages(
      JSON.stringify([
        { jsonrpc: '2.0', id: 1, method: 'sum', params: [1, 2] },
        { jsonrpc: '2.0', method: 'ping' },
        { jsonrpc: '2.0', id: 1, result: 3 },
        { jsonrpc: '2.0', id: 2, error: { code: -32601, message: 'Method not found' } },
      ]),
    );

    expectValid(result);
    expect(result.documentKind).toBe('batch');
    expect(result.messages.map((message) => [message.index, message.kind])).toEqual([
      [0, 'request'],
      [1, 'notification'],
      [2, 'response'],
      [3, 'error-response'],
    ]);
    expect(result.counts).toEqual({ request: 1, notification: 1, response: 1, 'error-response': 1 });
  });
});

describe('jsonrpc、method、params 与 id 规则', () => {
  it.each([undefined, '1.0', 2, null])('拒绝错误的 jsonrpc 值：%j', (version) => {
    const message: Record<string, unknown> = { id: 1, method: 'ping' };
    if (version !== undefined) message.jsonrpc = version;
    const result = validateJsonRpcValue(message);

    expect(result.valid).toBe(false);
    expect(codesAt(result, '/jsonrpc')).toContain('jsonrpc-version');
  });

  it('要求 method 存在且为字符串，空方法仅 warning', () => {
    const missing = validateJsonRpcValue({ jsonrpc: '2.0', id: 1 });
    expect(codesAt(missing, '/method')).toContain('method-required');

    const wrongType = validateJsonRpcValue({ jsonrpc: '2.0', id: 1, method: 9 });
    expect(codesAt(wrongType, '/method')).toContain('method-type');

    const empty = validateJsonRpcValue({ jsonrpc: '2.0', method: '   ' });
    expect(empty.errorCount).toBe(0);
    expect(codesAt(empty, '/method')).toContain('method-empty');
    expect(empty.counts.notification).toBe(1);
  });

  it.each([null, 'params', 1, true])('拒绝非法 params：%j', (params) => {
    const result = validateJsonRpcValue({ jsonrpc: '2.0', method: 'ping', params });
    expect(codesAt(result, '/params')).toContain('params-type');
  });

  it('允许省略 params，以及空对象和空数组', () => {
    for (const params of [undefined, {}, []]) {
      const message: Record<string, unknown> = { jsonrpc: '2.0', method: 'ping' };
      if (params !== undefined) message.params = params;
      expectValid(validateJsonRpcValue(message));
    }
  });

  it('请求允许 string、integer、null id；通知以省略 id 判定', () => {
    for (const id of ['abc', 0, -12, null]) {
      const result = validateJsonRpcValue({ jsonrpc: '2.0', id, method: 'ping' });
      expectValid(result);
      expect(result.counts.request).toBe(1);
    }

    const notification = validateJsonRpcValue({ jsonrpc: '2.0', method: 'ping' });
    expect(notification.counts.notification).toBe(1);
    expect(notification.counts.request).toBe(0);
  });

  it.each([true, false, {}, [], undefined])('拒绝对象、布尔等非 string/number/null id', (id) => {
    const result = validateJsonRpcValue({ jsonrpc: '2.0', id, method: 'ping' });
    expect(codesAt(result, '/id')).toContain('id-type');
  });

  it('小数 id 产生 warning 而不是 error', () => {
    const result = validateJsonRpcValue({ jsonrpc: '2.0', id: 1.5, method: 'ping' });
    expect(result.errorCount).toBe(0);
    expect(result.warningCount).toBe(1);
    expect(result.issues[0]).toMatchObject({ severity: 'warning', pointer: '/id' });
    expect(result.counts.request).toBe(1);
  });

  it('响应必须有 id，但允许 null；缺少或类型错误均定位 /id', () => {
    const missing = validateJsonRpcValue({ jsonrpc: '2.0', result: 1 });
    expect(codesAt(missing, '/id')).toContain('id-required');

    const wrong = validateJsonRpcValue({ jsonrpc: '2.0', id: {}, result: 1 });
    expect(codesAt(wrong, '/id')).toContain('id-type');

    expectValid(validateJsonRpcValue({ jsonrpc: '2.0', id: null, result: 1 }));
    expectValid(
      validateJsonRpcValue({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error' },
      }),
    );
  });
});

describe('result 与 error 组合', () => {
  it('成功响应缺少 result 时给出必需载荷错误', () => {
    const result = validateJsonRpcValue({ jsonrpc: '2.0', id: 1 });
    expect(codesAt(result, '')).toContain('response-payload-required');
  });

  it('同时包含 result 与 error 时报告互斥错误', () => {
    const result = validateJsonRpcValue({
      jsonrpc: '2.0',
      id: 1,
      result: null,
      error: { code: -32603, message: 'Internal error' },
    });

    expect(codesAt(result, '/error')).toContain('response-result-error');
    expect(result.counts.response).toBe(0);
    expect(result.counts['error-response']).toBe(0);
  });

  it('请求或通知包含 result/error 时报告错误', () => {
    const request = validateJsonRpcValue({
      jsonrpc: '2.0',
      id: 1,
      method: 'ping',
      result: null,
      error: null,
    });
    expect(codesAt(request, '/result')).toContain('request-result');
    expect(codesAt(request, '/error')).toContain('request-error');
  });

  it('响应包含 method/params 时报告错误', () => {
    const result = validateJsonRpcValue({
      jsonrpc: '2.0',
      id: 1,
      method: 'ping',
      params: [],
      result: 1,
    });
    expect(codesAt(result, '/method')).toContain('response-method');
    expect(codesAt(result, '/params')).toContain('response-params');
  });
});

describe('error 对象字段', () => {
  it.each([null, 'error', 1, []])('拒绝非对象 error：%j', (error) => {
    const result = validateJsonRpcValue({ jsonrpc: '2.0', id: null, error });
    expect(codesAt(result, '/error')).toContain('error-type');
  });

  it('要求 code 和 message 存在且类型正确', () => {
    const missing = validateJsonRpcValue({ jsonrpc: '2.0', id: 1, error: {} });
    expect(codesAt(missing, '/error/code')).toContain('error-code-required');
    expect(codesAt(missing, '/error/message')).toContain('error-message-required');

    const wrong = validateJsonRpcValue({
      jsonrpc: '2.0',
      id: 1,
      error: { code: 1.25, message: false },
    });
    expect(codesAt(wrong, '/error/code')).toContain('error-code-type');
    expect(codesAt(wrong, '/error/message')).toContain('error-message-type');
  });

  it('接受整数 code、字符串 message 和省略 data', () => {
    const result = validateJsonRpcValue({
      jsonrpc: '2.0',
      id: 1,
      error: { code: -32000, message: 'Server error' },
    });
    expectValid(result);
  });
});

describe('顶层结构与批量定位', () => {
  it.each([null, true, false, 0, 1.5, 'hello'])('拒绝非对象、非数组顶层值：%j', (value) => {
    const result = validateJsonRpcValue(value);
    expect(result.valid).toBe(false);
    expect(result.documentKind).toBe('single');
    expect(result.issues[0]).toMatchObject({ severity: 'error', pointer: '', code: 'root-type' });
  });

  it('拒绝空数组并定位根节点', () => {
    const result = validateJsonRpcMessages('[]');
    expect(result.documentKind).toBe('batch');
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]).toMatchObject({ pointer: '', code: 'empty-batch' });
  });

  it('拒绝批量中的原始值、null 和数组，并使用数组下标 Pointer', () => {
    const result = validateJsonRpcMessages(
      JSON.stringify([
        { jsonrpc: '2.0', method: 'ping' },
        null,
        42,
        ['nested'],
        { jsonrpc: '2.0', id: 1, method: 'ping' },
      ]),
    );

    expect(codesAt(result, '/1')).toContain('member-type');
    expect(codesAt(result, '/2')).toContain('member-type');
    expect(codesAt(result, '/3')).toContain('member-type');
    expect(result.counts.notification).toBe(1);
    expect(result.counts.request).toBe(1);
    expect(result.messages.map((message) => message.index)).toEqual([0, 4]);
  });

  it('批量中各成员独立校验，错误 Pointer 包含成员下标', () => {
    const result = validateJsonRpcMessages(
      JSON.stringify([
        { jsonrpc: '2.0', id: 1, method: 'ok' },
        { jsonrpc: '1.0', id: 2, method: 'bad', params: null },
        { jsonrpc: '2.0', id: 3, error: { code: 'x', message: 4 } },
      ]),
    );

    expect(codesAt(result, '/1/jsonrpc')).toContain('jsonrpc-version');
    expect(codesAt(result, '/1/params')).toContain('params-type');
    expect(codesAt(result, '/2/error/code')).toContain('error-code-type');
    expect(codesAt(result, '/2/error/message')).toContain('error-message-type');
  });
});

describe('JSON Pointer 转义与未知字段', () => {
  it('按 RFC 6901 将 ~ 转义为 ~0、/ 转义为 ~1，且顺序正确', () => {
    expect(escapeJsonPointerToken('a/b~c')).toBe('a~1b~0c');
    expect(appendJsonPointer('/0', 'a/b~c')).toBe('/0/a~1b~0c');
  });

  it('未知顶层字段产生 warning，并正确转义 / 与 ~', () => {
    const result = validateJsonRpcValue([
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'ping',
        'a/b': 1,
        'x~y': 2,
      },
    ]);

    expect(result.errorCount).toBe(0);
    expect(result.valid).toBe(true);
    expect(codesAt(result, '/0/a~1b')).toContain('unknown-field');
    expect(codesAt(result, '/0/x~0y')).toContain('unknown-field');
    expect(result.warningCount).toBe(2);
  });

  it('error 内未知字段也告警，并定位到转义后的嵌套 Pointer', () => {
    const result = validateJsonRpcValue({
      jsonrpc: '2.0',
      id: 1,
      error: { code: -1, message: 'x', 'a/b~c': true },
    });

    expect(result.valid).toBe(true);
    expect(codesAt(result, '/error/a~1b~0c')).toContain('unknown-field');
  });

  it('params 与 result 内部任意字段不按消息未知字段处理', () => {
    const request = validateJsonRpcValue({
      jsonrpc: '2.0',
      id: 1,
      method: 'ping',
      params: { unexpected: true },
    });
    const response = validateJsonRpcValue({
      jsonrpc: '2.0',
      id: 1,
      result: { unexpected: true },
    });

    expect(request.issues).toEqual([]);
    expect(response.issues).toEqual([]);
  });
});

describe('JSON 解析、空输入与报告', () => {
  it('空字符串和纯空白不报错，状态为 empty', () => {
    for (const input of ['', '   \n\t']) {
      const result = validateJsonRpcMessages(input);
      expect(result.status).toBe('empty');
      expect(result.valid).toBe(true);
      expect(result.issues).toEqual([]);
      expect(result.counts).toEqual({ request: 0, notification: 0, response: 0, 'error-response': 0 });
    }
  });

  it('非法 JSON 返回友好中文解析错误，不抛出异常', () => {
    const result = validateJsonRpcMessages('{"jsonrpc":"2.0",}');
    expect(result.valid).toBe(false);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]).toMatchObject({ severity: 'error', pointer: '', code: 'json-parse' });
    expect(result.issues[0]?.message).toContain('JSON 解析失败');
    expect(result.issues[0]?.message).toContain('引号');
  });

  it('报告是不含原始输入的合法 JSON，并保留统计与问题', () => {
    const result = validateJsonRpcMessages('[]');
    const report = buildValidationReport(result);
    expect(JSON.parse(report)).toMatchObject({
      status: 'invalid',
      documentKind: 'batch',
      errorCount: 1,
      issues: [{ pointer: '', code: 'empty-batch' }],
    });
    expect(report).not.toContain('rawInput');
  });
});
