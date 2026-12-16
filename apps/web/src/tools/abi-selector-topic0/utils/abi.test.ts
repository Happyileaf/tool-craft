import { describe, expect, it } from 'vitest';
import {
  analyzeAbiJson,
  analyzeSignatures,
  type SignatureResult,
} from './abi';

function onlySuccess(input: string): SignatureResult {
  const entries = analyzeSignatures(input, 'auto');
  expect(entries).toHaveLength(1);
  const entry = entries[0]!;
  if (!entry.ok) throw new Error(entry.message);
  return entry;
}

describe('签名 selector 与 topic0', () => {
  it('计算 transfer 的 canonical signature、method selector 和完整 hash', () => {
    const result = onlySuccess(' transfer( address, uint256 ) ');

    expect(result.kind).toBe('function');
    expect(result.canonicalSignature).toBe('transfer(address,uint256)');
    expect(result.selector).toBe('0xa9059cbb');
    expect(result.hash).toMatch(/^0xa9059cbb[0-9a-f]{56}$/);
    expect(result.hash).toHaveLength(66);
  });

  it('计算 approve(address,uint256) 的已知 selector', () => {
    const result = onlySuccess('approve(address,uint256)');
    expect(result.selector).toBe('0x095ea7b3');
  });

  it('计算 Transfer 事件的已知 topic0', () => {
    const result = onlySuccess('Transfer(address,address,uint256)');

    expect(result.kind).toBe('event');
    expect(result.selector).toBeNull();
    expect(result.hash).toBe(
      '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef',
    );
  });

  it('显式 function 模式可以计算同名函数的完整 hash', () => {
    const entries = analyzeSignatures('Transfer(address,address,uint256)', 'function');
    const result = entries[0]!;

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.kind).toBe('function');
      expect(result.selector).toBe('0x' + result.hash.slice(2, 10));
      expect(result.hash).toBe(
        '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef',
      );
    }
  });
});

describe('canonical 类型规范化', () => {
  it('展开行内 tuple、动态数组与 bytes32', () => {
    const result = onlySuccess('settle((address,uint256)[], bytes32)');
    expect(result.canonicalSignature).toBe('settle((address,uint256)[],bytes32)');
    expect(result.selector).toBe(`0x${result.hash.slice(2, 10)}`);
  });

  it('保留多维及定长数组的后缀顺序并规范化别名', () => {
    const result = onlySuccess(
      'normalize(uint,int,byte,fixed,ufixed,uint256[2][],address[][3])',
    );
    expect(result.canonicalSignature).toBe(
      'normalize(uint256,int256,bytes1,fixed128x18,ufixed128x18,uint256[2][],address[][3])',
    );
  });

  it('支持嵌套行内 tuple 数组', () => {
    const result = onlySuccess('run(((address,bytes)[2],uint256)[])');
    expect(result.canonicalSignature).toBe('run(((address,bytes)[2],uint256)[])');
  });
});

describe('非法签名与逐行错误', () => {
  it.each([
    ['transfer(address,uint256', '缺少右圆括号'],
    ['transfer(address,,uint256)', '空参数'],
    ['transfer(address,uint129)', '不支持或无效'],
    ['1bad(address)', '名称无效'],
    ['transfer(address,uint256) returns (bool)', '右圆括号'],
    ['missing-parentheses', '缺少左圆括号'],
    ['foo(())', '至少需要一个 component'],
    ['foo(uint256[0])', '正整数'],
  ])('拒绝非法签名 %s', (signature, expectedMessage) => {
    const entries = analyzeSignatures(signature, 'function');
    expect(entries).toHaveLength(1);
    expect(entries[0]!.ok).toBe(false);
    expect(entries[0]!.status).toBe('error');
    if (!entries[0]!.ok) expect(entries[0]!.message).toContain(expectedMessage);
  });

  it('模式冲突与显式前缀都会明确报错或识别', () => {
    const mismatch = analyzeSignatures('event Transfer(address)', 'function');
    expect(mismatch[0]!.ok).toBe(false);

    const explicit = analyzeSignatures('function approve(address,uint256)', 'auto');
    expect(explicit[0]!.ok).toBe(true);
    if (explicit[0]!.ok) expect(explicit[0]!.canonicalSignature).toBe('approve(address,uint256)');
  });

  it('保留有效行并报告真实行号，不静默丢弃错误行', () => {
    const entries = analyzeSignatures(
      'approve(address,uint256)\n\ntransfer(address,\nTransfer(address,address,uint256)',
      'auto',
    );

    expect(entries).toHaveLength(3);
    expect(entries.map((entry) => entry.location)).toEqual(['第 1 行', '第 3 行', '第 4 行']);
    expect(entries[0]!.ok).toBe(true);
    expect(entries[1]!.ok).toBe(false);
    expect(entries[2]!.ok).toBe(true);
  });

  it('receive/fallback/error 作为不支持条目保留', () => {
    const entries = analyzeSignatures('receive()\nfallback()\nerror Unauthorized()', 'auto');
    expect(entries.map((entry) => entry.status)).toEqual([
      'unsupported',
      'unsupported',
      'unsupported',
    ]);
  });
});

describe('ABI JSON', () => {
  it('从函数 ABI 生成 selector，从事件 ABI 生成 topic0', () => {
    const abi = [
      {
        type: 'function',
        name: 'approve',
        inputs: [
          { name: 'spender', type: 'address' },
          { name: 'amount', type: 'uint256' },
        ],
      },
      {
        type: 'event',
        name: 'Transfer',
        inputs: [
          { name: 'from', type: 'address', indexed: true },
          { name: 'to', type: 'address', indexed: true },
          { name: 'value', type: 'uint256', indexed: false },
        ],
      },
    ];

    const analysis = analyzeAbiJson(JSON.stringify(abi));
    expect(analysis.fatalError).toBeNull();
    expect(analysis.entries).toHaveLength(2);
    expect(analysis.entries[0]).toMatchObject({
      ok: true,
      canonicalSignature: 'approve(address,uint256)',
      selector: '0x095ea7b3',
    });
    expect(analysis.entries[1]).toMatchObject({
      ok: true,
      canonicalSignature: 'Transfer(address,address,uint256)',
      hash: '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef',
    });
  });

  it('递归展开 components 元组及 tuple 数组', () => {
    const abi = [
      {
        type: 'function',
        name: 'settle',
        inputs: [
          {
            name: 'orders',
            type: 'tuple[]',
            components: [
              { name: 'maker', type: 'address' },
              { name: 'amounts', type: 'uint256[]' },
              {
                name: 'route',
                type: 'tuple',
                components: [
                  { name: 'token', type: 'address' },
                  { name: 'data', type: 'bytes' },
                ],
              },
            ],
          },
          { name: 'note', type: 'string' },
        ],
      },
    ];

    const analysis = analyzeAbiJson(JSON.stringify(abi));
    expect(analysis.entries).toHaveLength(1);
    const result = analysis.entries[0]!;
    if (!result.ok) throw new Error(result.message);
    expect(result.canonicalSignature).toBe(
      'settle((address,uint256[],(address,bytes))[],string)',
    );
    expect(result.selector).toBe(`0x${result.hash.slice(2, 10)}`);
  });

  it('逐项保留非法对象、缺失 components、不支持类型与有效对象', () => {
    const analysis = analyzeAbiJson(
      JSON.stringify([
        null,
        { type: 'function', name: 'Bad', inputs: [{ name: 'x', type: 'tuple' }] },
        { type: 'function', name: 'ok', inputs: [] },
        { type: 'receive', stateMutability: 'payable' },
        { type: 'error', name: 'Unauthorized', inputs: [] },
      ]),
    );

    expect(analysis.fatalError).toBeNull();
    expect(analysis.entries).toHaveLength(5);
    expect(analysis.entries.map((entry) => entry.status)).toEqual([
      'error',
      'error',
      'success',
      'unsupported',
      'unsupported',
    ]);
    expect(analysis.entries[1]!.location).toBe('ABI 第 2 项');
    if (!analysis.entries[1]!.ok) {
      expect(analysis.entries[1]!.message).toContain('components');
    }
  });

  it('报告 JSON 语法错误及非数组顶层，不伪造空结果', () => {
    const malformed = analyzeAbiJson('[{');
    expect(malformed.fatalError).toContain('JSON 解析失败');
    expect(malformed.entries).toEqual([]);

    const object = analyzeAbiJson('{"type":"function"}');
    expect(object.fatalError).toContain('顶层必须是数组');
  });

  it('提示 anonymous 事件的签名哈希不等于实际日志 topic0 列表', () => {
    const analysis = analyzeAbiJson(
      JSON.stringify([
        { type: 'event', name: 'Anonymous', anonymous: true, inputs: [] },
      ]),
    );
    const result = analysis.entries[0]!;
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.warnings[0]).toContain('anonymous');
  });
});
