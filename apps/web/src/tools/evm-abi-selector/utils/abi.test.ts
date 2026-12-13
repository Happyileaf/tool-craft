import { describe, expect, it } from 'vitest';
import {
  buildCanonicalSignature,
  computeFromRawSignature,
  computeSignature,
  keccakHex,
  matchSelector,
  normalizeRawSignature,
  parseAbi,
} from './abi';

describe('keccak 空输入固定向量', () => {
  it('keccak256("") = c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470', () => {
    expect(keccakHex('')).toBe(
      '0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470',
    );
  });
});

describe('函数 selector 固定向量', () => {
  it('transfer(address,uint256) → 0xa9059cbb，全摘要以其开头', () => {
    const result = computeSignature('transfer(address,uint256)', 'function');
    expect(result.selector).toBe('0xa9059cbb');
    expect(result.hash32.startsWith('0xa9059cbb')).toBe(true);
  });

  it('带参数名与空格的签名规范化后 selector 一致', () => {
    const result = computeFromRawSignature('transfer(address from, uint256 amount)', 'function');
    expect(result.canonicalSignature).toBe('transfer(address,uint256)');
    expect(result.selector).toBe('0xa9059cbb');
  });

  it('storage 关键字被剔除', () => {
    expect(normalizeRawSignature('f(uint256[] memory x, bytes calldata b)')).toBe(
      'f(uint256[],bytes)',
    );
  });
});

describe('事件 Topic0 固定向量', () => {
  it('Transfer(address,address,uint256) Topic0', () => {
    const result = computeSignature('Transfer(address,address,uint256)', 'event');
    expect(result.topic0).toBe(
      '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef',
    );
    expect(result.selector).toBeUndefined();
  });
});

describe('tuple 递归规范化', () => {
  it('f((uint256,address),bytes) canonical 稳定', () => {
    const canonical = normalizeRawSignature('f((uint256 a, address b), bytes data)');
    expect(canonical).toBe('f((uint256,address),bytes)');
    const a = computeSignature(canonical, 'function');
    const b = computeSignature(canonical, 'function');
    expect(a.hash32).toBe(b.hash32);
  });

  it('tuple 数组后缀保留', () => {
    expect(normalizeRawSignature('f(tuple(uint256 x, address y)[] items)')).toBe(
      'f((uint256,address)[])',
    );
  });

  it('从 ABI components 构造 tuple 签名', () => {
    const canonical = buildCanonicalSignature('f', [
      {
        type: 'tuple',
        components: [
          { name: 'x', type: 'uint256' },
          { name: 'y', type: 'address' },
        ],
      },
      { type: 'bytes' },
    ]);
    expect(canonical).toBe('f((uint256,address),bytes)');
  });
});

describe('ABI JSON 批量模式', () => {
  const abi = [
    { type: 'event', name: 'Transfer', inputs: [{ type: 'address' }, { type: 'address' }, { type: 'uint256' }] },
    { type: 'function', name: 'transfer', inputs: [{ type: 'address' }, { type: 'uint256' }] },
    { type: 'function', name: 'balanceOf', inputs: [{ type: 'address' }] },
    { type: 'constructor', inputs: [{ type: 'uint256' }] },
    { type: 'error', name: 'InsufficientBalance', inputs: [{ type: 'uint256' }, { type: 'uint256' }] },
  ];

  it('输出 event + 2 function + 1 error 共 4 行，constructor 被排除', () => {
    const results = parseAbi(JSON.stringify(abi));
    expect(results).toHaveLength(4);
    expect(results.map((item) => item.kind)).toEqual(['event', 'function', 'function', 'error']);
    expect(results.find((item) => item.name === 'transfer')?.selector).toBe('0xa9059cbb');
  });

  it('自定义 error 按函数规则产出 4 字节 selector', () => {
    const results = parseAbi(JSON.stringify(abi));
    const errorItem = results.find((item) => item.kind === 'error');
    expect(errorItem?.selector).toMatch(/^0x[0-9a-f]{8}$/);
    expect(errorItem?.canonicalSignature).toBe('InsufficientBalance(uint256,uint256)');
  });

  it('反向匹配 0xa9059cbb → transfer(address,uint256)', () => {
    const results = parseAbi(JSON.stringify(abi));
    const matched = matchSelector(results, '0xa9059cbb');
    expect(matched?.canonicalSignature).toBe('transfer(address,uint256)');
    // 裸 8 位 hex 与大小写不敏感
    expect(matchSelector(results, 'A9059CBB')?.canonicalSignature).toBe('transfer(address,uint256)');
  });

  it('非法 JSON 与非数组报错', () => {
    expect(() => parseAbi('{not json')).toThrow('JSON');
    expect(() => parseAbi('{"a":1}')).toThrow('数组');
  });
});

describe('错误分支', () => {
  it('无括号报错', () => {
    expect(() => normalizeRawSignature('transfer')).toThrow('括号');
  });

  it('空名称报错', () => {
    expect(() => normalizeRawSignature('(uint256)')).toThrow('名称');
  });

  it('tuple 括号不匹配报错', () => {
    expect(() => normalizeRawSignature('f((uint256, address)')).toThrow('不匹配');
    expect(() => normalizeRawSignature('f(uint256, address))')).toThrow('不匹配');
  });

  it('空签名归一报错', () => {
    expect(() => normalizeRawSignature('   ')).toThrow('括号');
  });
});
