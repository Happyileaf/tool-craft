import { describe, expect, it } from 'vitest';
import {
  appendPointer,
  createValidationReportText,
  formatJson,
  parseJsonInput,
  validateJsonRpcText,
  validateJsonRpcValue,
  type MessageValidation,
} from './validation';

function message(report: ReturnType<typeof validateJsonRpcText>, index = 0): MessageValidation {
  const result = report.messages[index];
  if (!result) {
    throw new Error(`Missing validation result at index ${index}`);
  }
  return result;
}

function codes(result: MessageValidation): string[] {
  return result.issues.map((issue) => issue.code);
}

function pointerFor(result: MessageValidation, code: string): string | null | undefined {
  return result.issues.find((issue) => issue.code === code)?.pointer;
}

describe('JSON-RPC 2.0 合法消息', () => {
  it('接受字符串 id、数组 params 的 request', () => {
    const report = validateJsonRpcText(
      JSON.stringify({ jsonrpc: '2.0', id: 'req-1', method: 'sum', params: [1, 2] }),
    );
    expect(report.fatal).toBeNull();
    expect(report.valid).toBe(1);
    expect(report.invalid).toBe(0);
    expect(message(report).kind).toBe('request');
    expect(message(report).issues).toHaveLength(0);
  });

  it('接受对象 params 且无 id 的 notification', () => {
    const result = message(
      validateJsonRpcText(
        JSON.stringify({ jsonrpc: '2.0', method: 'update', params: { value: 1 } }),
      ),
    );
    expect(result.kind).toBe('notification');
    expect(result.valid).toBe(true);
    expect(result.issues).toHaveLength(0);
  });

  it('接受带 result 的 response', () => {
    const result = message(
      validateJsonRpcText(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { ok: true } })),
    );
    expect(result.kind).toBe('response');
    expect(result.valid).toBe(true);
    expect(result.issues).toHaveLength(0);
  });

  it('接受带整数 code、字符串 message 和任意 data 的 error response', () => {
    const report = validateJsonRpcText(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        error: { code: -32601, message: 'Method not found', data: { method: 'missing' } },
      }),
    );
    expect(message(report).kind).toBe('response');
    expect(message(report).valid).toBe(true);
    expect(codes(message(report))).toContain('STANDARD_ERROR_CODE');
  });

  it('接受数字 id、null id 与小数 id，但后两者产生 warning', () => {
    const integer = message(
      validateJsonRpcText(JSON.stringify({ jsonrpc: '2.0', id: 12, method: 'ping' })),
    );
    expect(integer.valid).toBe(true);
    expect(integer.issues).toHaveLength(0);

    for (const id of [null, 1.5]) {
      const result = message(
        validateJsonRpcText(JSON.stringify({ jsonrpc: '2.0', id, method: 'ping' })),
      );
      expect(result.valid).toBe(true);
      expect(codes(result)).toContain(id === null ? 'NULL_ID' : 'FRACTIONAL_ID');
    }
  });
});

describe('request 结构错误与 JSON Pointer', () => {
  it('定位非法 jsonrpc、method、params 和 id', () => {
    const result = message(
      validateJsonRpcText(
        JSON.stringify({ jsonrpc: '1.0', id: true, method: 42, params: 'wrong' }),
      ),
    );
    expect(result.valid).toBe(false);
    expect(pointerFor(result, 'INVALID_JSONRPC')).toBe('/jsonrpc');
    expect(pointerFor(result, 'INVALID_METHOD')).toBe('/method');
    expect(pointerFor(result, 'INVALID_PARAMS')).toBe('/params');
    expect(pointerFor(result, 'INVALID_ID')).toBe('/id');
  });

  it.each([false, true, {}, [], ['1']])('禁止 request id %j', (id) => {
    const result = message(
      validateJsonRpcText(JSON.stringify({ jsonrpc: '2.0', id, method: 'ping' })),
    );
    expect(result.valid).toBe(false);
    expect(pointerFor(result, 'INVALID_ID')).toBe('/id');
  });

  it('禁止 response 使用 boolean/object/array id，并允许检查 null warning', () => {
    const result = message(
      validateJsonRpcText(JSON.stringify({ jsonrpc: '2.0', id: {}, result: null })),
    );
    expect(result.valid).toBe(false);
    expect(pointerFor(result, 'INVALID_ID')).toBe('/id');

    const nullId = message(
      validateJsonRpcText(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } })),
    );
    expect(nullId.valid).toBe(true);
    expect(pointerFor(nullId, 'NULL_ID')).toBe('/id');
  });

  it('缺失 jsonrpc、method 或 response id 均有稳定路径', () => {
    const request = message(validateJsonRpcText(JSON.stringify({ id: 1, params: [] })));
    expect(pointerFor(request, 'MISSING_JSONRPC')).toBe('/jsonrpc');
    expect(pointerFor(request, 'INVALID_METHOD')).toBe('/method');

    const response = message(validateJsonRpcText(JSON.stringify({ jsonrpc: '2.0', result: 1 })));
    expect(pointerFor(response, 'MISSING_ID')).toBe('/id');
  });

  it('为 rpc.* 系统扩展方法保留 warning 而不判无效', () => {
    const result = message(
      validateJsonRpcText(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'rpc.discover' })),
    );
    expect(result.valid).toBe(true);
    expect(codes(result)).toContain('RPC_RESERVED_METHOD');
    expect(pointerFor(result, 'RPC_RESERVED_METHOD')).toBe('/method');
  });
});

describe('response 与 error 对象', () => {
  it('result 与 error 同时存在时无效', () => {
    const result = message(
      validateJsonRpcText(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          result: true,
          error: { code: -32603, message: 'Internal error' },
        }),
      ),
    );
    expect(result.valid).toBe(false);
    expect(codes(result)).toContain('RESULT_AND_ERROR');
    expect(result.issues.find((issue) => issue.code === 'RESULT_AND_ERROR')?.pointer).toBe('');
  });

  it('result 与 error 都缺失时无效并定位 /result', () => {
    const result = message(validateJsonRpcText(JSON.stringify({ jsonrpc: '2.0', id: 1 })));
    expect(result.valid).toBe(false);
    expect(pointerFor(result, 'MISSING_RESULT_OR_ERROR')).toBe('/result');
  });

  it('error.code 必须为整数且 error.message 必须为字符串', () => {
    const result = message(
      validateJsonRpcText(
        JSON.stringify({ jsonrpc: '2.0', id: 1, error: { code: '-32603', message: 9 } }),
      ),
    );
    expect(result.valid).toBe(false);
    expect(pointerFor(result, 'INVALID_ERROR_CODE')).toBe('/error/code');
    expect(pointerFor(result, 'INVALID_ERROR_MESSAGE')).toBe('/error/message');
  });

  it('缺失 error.code/message 与非对象 error 均能定位', () => {
    const missing = message(
      validateJsonRpcText(JSON.stringify({ jsonrpc: '2.0', id: 1, error: { data: null } })),
    );
    expect(pointerFor(missing, 'MISSING_ERROR_CODE')).toBe('/error/code');
    expect(pointerFor(missing, 'MISSING_ERROR_MESSAGE')).toBe('/error/message');

    const invalid = message(
      validateJsonRpcText(JSON.stringify({ jsonrpc: '2.0', id: 1, error: 'failed' })),
    );
    expect(pointerFor(invalid, 'INVALID_ERROR')).toBe('/error');
  });

  it('识别全部标准错误码与 Server error 范围', () => {
    const standardCodes = [-32700, -32600, -32601, -32602, -32603];
    for (const code of standardCodes) {
      const result = message(
        validateJsonRpcValue({ jsonrpc: '2.0', id: null, error: { code, message: 'error' } }),
      );
      expect(pointerFor(result, 'STANDARD_ERROR_CODE')).toBe('/error/code');
    }

    for (const code of [-32000, -32050, -32099]) {
      const result = message(
        validateJsonRpcValue({ jsonrpc: '2.0', id: 1, error: { code, message: 'error' } }),
      );
      expect(result.valid).toBe(true);
      expect(pointerFor(result, 'SERVER_ERROR_RANGE')).toBe('/error/code');
    }
  });

  it('未知或其他保留范围错误码只提示，不误判结构无效', () => {
    for (const code of [-32001 + 100, -32010, 40001]) {
      const result = message(
        validateJsonRpcValue({ jsonrpc: '2.0', id: 1, error: { code, message: 'error' } }),
      );
      expect(result.valid).toBe(true);
      expect(result.issues.some((issue) => issue.severity === 'error')).toBe(false);
    }
  });

  it('顶层裸 error 对象会被识别为不完整消息，而不是合法 response', () => {
    const result = message(
      validateJsonRpcValue({ code: -32603, message: 'Internal error' }),
    );
    expect(result.kind).toBe('error');
    expect(result.valid).toBe(false);
    expect(codes(result)).toContain('STANDALONE_ERROR_OBJECT');
  });
});

describe('批量消息', () => {
  it('空数组是无效 Request，并给出批量根 Pointer', () => {
    const report = validateJsonRpcText('[]');
    expect(report.isBatch).toBe(true);
    expect(report.invalid).toBe(1);
    expect(message(report).issues[0]?.code).toBe('EMPTY_BATCH');
    expect(message(report).issues[0]?.pointer).toBe('');
  });

  it('混合批量逐条独立校验并保留 /index/field Pointer', () => {
    const report = validateJsonRpcText(
      JSON.stringify([
        { jsonrpc: '2.0', id: 1, method: 'ok' },
        { jsonrpc: '2.0', id: 'bad', method: 'x', params: null },
        { jsonrpc: '2.0', id: 2, result: 'done' },
        { jsonrpc: '2.0', id: 3, result: 1, error: { code: -32603, message: 'failed' } },
      ]),
    );
    expect(report.total).toBe(4);
    expect(report.valid).toBe(2);
    expect(report.invalid).toBe(2);
    expect(report.messages.map((item) => item.index)).toEqual([0, 1, 2, 3]);
    expect(pointerFor(message(report, 1), 'INVALID_PARAMS')).toBe('/1/params');
    expect(pointerFor(message(report, 3), 'RESULT_AND_ERROR')).toBe('/3');
  });

  it('单元素数组与单条对象使用不同 Pointer 前缀', () => {
    const array = validateJsonRpcText(JSON.stringify([{ jsonrpc: '2.0', method: 1 }]));
    const single = validateJsonRpcText(JSON.stringify({ jsonrpc: '2.0', method: 1 }));
    expect(array.isBatch).toBe(true);
    expect(pointerFor(message(array), 'INVALID_METHOD')).toBe('/0/method');
    expect(single.isBatch).toBe(false);
    expect(pointerFor(message(single), 'INVALID_METHOD')).toBe('/method');
  });
});

describe('JSON 语法错误与辅助功能', () => {
  it('语法错误给出行列且 pointer 为 null，不定位到不存在的字段', () => {
    const text = '{\n  "jsonrpc": "2.0",\n  "method": "x",\n}';
    const report = validateJsonRpcText(text);
    expect(report.fatal?.code).toBe('JSON_SYNTAX');
    expect(report.fatal?.pointer).toBeNull();
    expect(report.position).toEqual({ line: 4, column: 1 });
    expect(report.messages).toHaveLength(0);
    expect(report.fatal?.message).toContain('第 4 行');
    expect(report.fatal?.message).toContain('第 1 列');
  });

  it('运行时不提供位置时也能定位到意外 token 的行列', () => {
    const report = validateJsonRpcText('{\n  "a":\n}');
    expect(report.fatal?.code).toBe('JSON_SYNTAX');
    expect(report.fatal?.pointer).toBeNull();
    expect(report.position).toEqual({ line: 3, column: 1 });
  });

  it('空输入与超限输入不进入 JSON.parse', () => {
    expect(validateJsonRpcText('   ').fatal?.code).toBe('EMPTY_INPUT');
    expect(validateJsonRpcText('x'.repeat(1_000_001)).fatal?.code).toBe('INPUT_TOO_LARGE');
  });

  it('Pointer 转义 ~ 与 /，报告和格式化可由纯函数生成', () => {
    expect(appendPointer('', 'a/b~c')).toBe('/a~1b~0c');
    const formatted = formatJson('{"jsonrpc":"2.0","method":"ping"}');
    expect(formatted.ok).toBe(true);
    if (formatted.ok) {
      expect(formatted.text).toContain('\n');
      expect(formatJson(formatted.text, true)).toEqual({
        ok: true,
        text: '{"jsonrpc":"2.0","method":"ping"}',
      });
    }

    const report = validateJsonRpcText('[]');
    expect(createValidationReportText(report)).toContain('EMPTY_BATCH');
    expect(createValidationReportText(report)).toContain('pointer=""');
    expect(parseJsonInput('{bad').kind).toBe('syntax');
  });
});
