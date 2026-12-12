import { describe, it, expect } from 'vitest';
import {
  TRACEPARENT_VERSION,
  TRACESTATE_MAX_MEMBERS,
  generateTraceparent,
  generateTraceId,
  generateParentId,
  parseTraceparent,
  isSampled,
  parseTracestate,
  buildTracestate,
  validateTracestateKey,
  validateTracestateValue,
  normalizeHexId,
} from './traceContext';
import { SAMPLE_TRACEPARENT, SAMPLE_TRACESTATE } from '../constants';

describe('generateTraceparent', () => {
  it('produces a well-formed four-segment header', () => {
    const header = generateTraceparent(true);
    const result = parseTraceparent(header);
    expect(result.valid).toBe(true);
    expect(header.split('-')).toHaveLength(4);
  });

  it('encodes the sampled flag', () => {
    expect(generateTraceparent(true).endsWith('-01')).toBe(true);
    expect(generateTraceparent(false).endsWith('-00')).toBe(true);
  });

  it('never emits all-zero ids', () => {
    for (let i = 0; i < 20; i += 1) {
      expect(generateTraceId()).not.toMatch(/^0+$/);
      expect(generateParentId()).not.toMatch(/^0+$/);
    }
  });

  it('uses version 00 and correct field lengths', () => {
    const [version, traceId, parentId, flags] = generateTraceparent(false).split('-');
    expect(version).toBe(TRACEPARENT_VERSION);
    expect(traceId).toHaveLength(32);
    expect(parentId).toHaveLength(16);
    expect(flags).toHaveLength(2);
  });
});

describe('parseTraceparent', () => {
  it('parses the W3C worked example', () => {
    const result = parseTraceparent(SAMPLE_TRACEPARENT);
    expect(result.valid).toBe(true);
    expect(result.parts).toEqual({
      version: '00',
      traceId: '0af7651916cd43dd8448eb211c80319c',
      parentId: 'b7ad6b7169203331',
      traceFlags: '01',
    });
    expect(isSampled(result.parts!.traceFlags)).toBe(true);
  });

  it('accepts uppercase hex by normalizing to lowercase', () => {
    const upper = SAMPLE_TRACEPARENT.toUpperCase();
    const result = parseTraceparent(upper);
    expect(result.valid).toBe(true);
    expect(result.parts?.traceId).toBe('0af7651916cd43dd8448eb211c80319c');
  });

  it('trims surrounding whitespace', () => {
    expect(parseTraceparent(`  ${SAMPLE_TRACEPARENT}\n`).valid).toBe(true);
  });

  it('rejects empty input', () => {
    expect(parseTraceparent('   ').errors[0]).toMatch(/不能为空/);
  });

  it('rejects wrong segment count', () => {
    const result = parseTraceparent('00-abc-def-01-extra');
    expect(result.valid).toBe(false);
    expect(result.errors[0]).toMatch(/段数错误/);
  });

  it('rejects non-hex characters', () => {
    const bad = '00-0af7651916cd43dd8448eb211c8031gz-b7ad6b7169203331-01';
    expect(parseTraceparent(bad).errors.some((e) => e.includes('trace-id'))).toBe(true);
  });

  it('rejects wrong field lengths', () => {
    const bad = '00-tooshort-b7ad6b7169203331-01';
    expect(parseTraceparent(bad).errors.some((e) => e.includes('32 位'))).toBe(true);
  });

  it('rejects all-zero trace-id and parent-id', () => {
    const zeroTrace = '00-00000000000000000000000000000000-b7ad6b7169203331-01';
    expect(parseTraceparent(zeroTrace).errors.some((e) => e.includes('trace-id'))).toBe(true);

    const zeroParent = '00-0af7651916cd43dd8448eb211c80319c-0000000000000000-01';
    expect(parseTraceparent(zeroParent).errors.some((e) => e.includes('parent-id'))).toBe(true);
  });

  it('rejects reserved version ff and unknown versions', () => {
    const reserved = 'ff-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01';
    expect(parseTraceparent(reserved).errors[0]).toMatch(/保留/);

    const unknown = '01-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01';
    expect(parseTraceparent(unknown).errors[0]).toMatch(/暂不支持/);
  });

  it('reads the sampled bit correctly', () => {
    expect(isSampled('01')).toBe(true);
    expect(isSampled('00')).toBe(false);
    expect(isSampled('03')).toBe(true);
  });
});

describe('parseTracestate', () => {
  it('parses ordered members from the sample header', () => {
    const result = parseTracestate(SAMPLE_TRACESTATE);
    expect(result.valid).toBe(true);
    expect(result.members).toEqual([
      { key: 'congo', value: 't61rcWkgMzE' },
      { key: 'rojo', value: '00f067aa0ba902b7' },
    ]);
  });

  it('treats empty header as valid empty list', () => {
    const result = parseTracestate('   ');
    expect(result.valid).toBe(true);
    expect(result.members).toEqual([]);
  });

  it('tolerates optional whitespace around commas', () => {
    const result = parseTracestate('a=1, b=2 , c=3');
    expect(result.valid).toBe(true);
    expect(result.members.map((m) => m.key)).toEqual(['a', 'b', 'c']);
  });

  it('round-trips through buildTracestate', () => {
    const parsed = parseTracestate(SAMPLE_TRACESTATE);
    expect(buildTracestate(parsed.members)).toBe(SAMPLE_TRACESTATE);
  });

  it('rejects more than 32 members', () => {
    const members = Array.from({ length: TRACESTATE_MAX_MEMBERS + 1 }, (_, i) => `k${i}=v${i}`);
    const result = parseTracestate(members.join(','));
    expect(result.valid).toBe(false);
    expect(result.errors[0]).toMatch(/超过上限 32/);
  });

  it('rejects empty members caused by double commas', () => {
    const result = parseTracestate('a=1,,b=2');
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes('空成员'))).toBe(true);
  });

  it('rejects member missing equals sign', () => {
    const result = parseTracestate('a=1,broken');
    expect(result.errors.some((e) => e.includes('='))).toBe(true);
  });

  it('rejects duplicate keys', () => {
    const result = parseTracestate('a=1,a=2');
    expect(result.errors.some((e) => e.includes('重复'))).toBe(true);
  });

  it('rejects invalid keys and values', () => {
    expect(validateTracestateKey('UPPER')).not.toBeNull();
    expect(validateTracestateKey('a@b@c')).not.toBeNull();
    expect(validateTracestateKey('good_key-1*')).toBeNull();
    expect(validateTracestateValue(' has space ')).not.toBeNull();
    expect(validateTracestateValue('comma,bad')).not.toBeNull();
    expect(validateTracestateValue('ok-value_123')).toBeNull();
  });

  it('emits a soft-limit warning above 512 chars without invalidating', () => {
    // 单成员值上限为 256，用多个合法成员把整体长度推过 512 软上限
    const members = Array.from({ length: 10 }, (_, i) => `k${i}=${'v'.repeat(60)}`);
    const result = parseTracestate(members.join(','));
    expect(result.valid).toBe(true);
    expect(result.warnings.some((w) => w.includes('软上限'))).toBe(true);
  });
});

describe('normalizeHexId', () => {
  it('lowercases and trims valid hex', () => {
    expect(normalizeHexId(' ABCD ', 4)).toEqual({ ok: true, value: 'abcd' });
  });

  it('reports charset and length errors', () => {
    expect(normalizeHexId('zz', 2).ok).toBe(false);
    const lengthResult = normalizeHexId('ab', 4);
    expect(lengthResult.ok).toBe(false);
    if (!lengthResult.ok) expect(lengthResult.error).toMatch(/长度/);
  });
});
