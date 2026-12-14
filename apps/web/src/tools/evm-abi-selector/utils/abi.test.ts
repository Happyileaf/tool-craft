import { describe, expect, it } from 'vitest'
import { DEFAULT_ABI_JSON } from '../constants'
import {
  computeFromAbiJson,
  computeFromSignature,
  hashSignature,
  isValidType,
  matchSelector,
  normalizeSignature,
  toHex,
} from './abi'
import { keccak256 } from '../../evm-create2-address/utils/keccak256'

describe('keccak-256 复用实现', () => {
  it('空输入向量 c5d24601...', () => {
    expect(toHex(keccak256(new Uint8Array([])))).toBe(
      '0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470',
    )
  })

  it('abc 向量 4e03657a...', () => {
    expect(toHex(keccak256(new TextEncoder().encode('abc')))).toBe(
      '0x4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45',
    )
  })
})

describe('normalizeSignature', () => {
  it('剔除参数名与空格', () => {
    expect(normalizeSignature('transfer(address from, uint256 amount)')).toEqual({
      ok: true,
      data: 'transfer(address,uint256)',
    })
  })

  it('递归规范化 tuple 与数组后缀', () => {
    expect(normalizeSignature('f( (uint256, address) , bytes )')).toEqual({
      ok: true,
      data: 'f((uint256,address),bytes)',
    })
    expect(normalizeSignature('batch((address,uint256)[],bool)')).toEqual({
      ok: true,
      data: 'batch((address,uint256)[],bool)',
    })
  })

  it('剔除 memory / calldata / storage 关键字', () => {
    expect(normalizeSignature('set(bytes memory data, string calldata note)')).toEqual({
      ok: true,
      data: 'set(bytes,string)',
    })
  })

  it('空签名、缺括号与非法类型报错', () => {
    expect(normalizeSignature('   ')).toMatchObject({ ok: false })
    expect(normalizeSignature('transfer')).toMatchObject({ ok: false })
    expect(normalizeSignature('1bad(uint256)')).toMatchObject({ ok: false })
    expect(normalizeSignature('f(notAType x)')).toMatchObject({ ok: false })
  })
})

describe('isValidType', () => {
  it('识别合法与非法类型', () => {
    expect(isValidType('address')).toBe(true)
    expect(isValidType('uint256')).toBe(true)
    expect(isValidType('int8')).toBe(true)
    expect(isValidType('bytes32')).toBe(true)
    expect(isValidType('bytes')).toBe(true)
    expect(isValidType('address[]')).toBe(true)
    expect(isValidType('uint256[3]')).toBe(true)
    expect(isValidType('tuple')).toBe(true)
    expect(isValidType('uint257')).toBe(false)
    expect(isValidType('bytes33')).toBe(false)
    expect(isValidType('notatype')).toBe(false)
  })
})

describe('computeFromSignature 固定向量', () => {
  it('transfer(address,uint256) selector = 0xa9059cbb', () => {
    const result = computeFromSignature('transfer(address,uint256)', 'function')
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.selector).toBe('0xa9059cbb')
      expect(result.data.hash32.startsWith('0xa9059cbb')).toBe(true)
      expect(result.data.topic0).toBeNull()
    }
  })

  it('带参数名与空格的写法 selector 完全一致', () => {
    const result = computeFromSignature('transfer(address from, uint256 amount)', 'function')
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.selector).toBe('0xa9059cbb')
      expect(result.data.canonicalSignature).toBe('transfer(address,uint256)')
    }
  })

  it('事件 Transfer(...) Topic0 为完整 32 字节已知向量', () => {
    const result = computeFromSignature('Transfer(address,address,uint256)', 'event')
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.topic0).toBe(
        '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef',
      )
      expect(result.data.selector).toBeNull()
    }
  })

  it('自定义 error 与函数同规则取前 4 字节', () => {
    const result = computeFromSignature('InsufficientBalance(uint256,uint256)', 'error')
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.selector).toBe(hashSignature(result.data.canonicalSignature).slice(0, 10))
    }
  })

  it('tuple 签名结果稳定（重复计算一致）', () => {
    const first = computeFromSignature('f((uint256,address),bytes)', 'function')
    const second = computeFromSignature('f( (uint256, address) , bytes )', 'function')
    expect(first).toEqual(second)
  })
})

describe('computeFromAbiJson 批量模式', () => {
  it('1 event + 2 function 输出 3 行，constructor 被排除', () => {
    const result = computeFromAbiJson(DEFAULT_ABI_JSON)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data).toHaveLength(3)
      expect(result.data.map((entry) => entry.kind)).toEqual(['function', 'function', 'event'])
      const transfer = result.data[0]
      expect(transfer?.canonicalSignature).toBe('transfer(address,uint256)')
      expect(transfer?.selector).toBe('0xa9059cbb')
      const event = result.data[2]
      expect(event?.topic0).toBe(
        '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef',
      )
    }
  })

  it('展开 tuple components 与数组类型', () => {
    const abi = `[
      {
        "type": "function",
        "name": "fill",
        "inputs": [
          {
            "name": "order",
            "type": "tuple",
            "components": [
              { "name": "maker", "type": "address" },
              { "name": "amount", "type": "uint256" }
            ]
          },
          { "name": "paths", "type": "tuple[]",
            "components": [
              { "name": "token", "type": "address" }
            ]
          }
        ]
      }
    ]`
    const result = computeFromAbiJson(abi)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data[0]?.canonicalSignature).toBe('fill((address,uint256),(address)[])')
    }
  })

  it('receive / fallback 生成无 selector 的说明行', () => {
    const result = computeFromAbiJson('[{"type":"receive"},{"type":"fallback"}]')
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data).toHaveLength(2)
      expect(result.data.every((entry) => entry.selector === null && entry.hash32 === null)).toBe(
        true,
      )
    }
  })

  it('非法 JSON 与非数组顶层报错', () => {
    expect(computeFromAbiJson('{bad')).toMatchObject({ ok: false })
    expect(computeFromAbiJson('{"a":1}')).toMatchObject({ ok: false })
  })
})

describe('matchSelector 反向匹配', () => {
  it('0xa9059cbb 匹配回 transfer 签名，支持无 0x 前缀', () => {
    const result = computeFromAbiJson(DEFAULT_ABI_JSON)
    expect(result.ok).toBe(true)
    if (!result.ok) {
      return
    }
    const hit = matchSelector('0xa9059cbb', result.data)
    expect(hit?.canonicalSignature).toBe('transfer(address,uint256)')
    const hitNoPrefix = matchSelector('A9059CBB', result.data)
    expect(hitNoPrefix?.canonicalSignature).toBe('transfer(address,uint256)')
    expect(matchSelector('0xdeadbeef', result.data)).toBeNull()
  })
})
