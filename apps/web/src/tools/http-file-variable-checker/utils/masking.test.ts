import { describe, expect, it } from 'vitest';
import { maskVariableValues, mergeMaskedEdit } from './masking';

describe('variable value masking', () => {
  it('遮蔽定义值但保留名称、缩进和后续 HTTP 内容', () => {
    const raw = '@token = super-secret\nGET https://example.com/{{token}}';
    const masked = maskVariableValues(raw);
    expect(masked).not.toContain('super-secret');
    expect(masked).toContain('@token =');
    expect(masked).toContain('GET https://example.com/{{token}}');
    expect(masked).toHaveLength(raw.length);
  });

  it('允许修改值之外的请求行或变量名区域', () => {
    const raw = '@token = secret\nGET https://old.example.com';
    const masked = maskVariableValues(raw);
    const next = masked.replace('old.example.com', 'new.example.com');
    expect(mergeMaskedEdit(raw, next)).toBe(
      '@token = secret\nGET https://new.example.com',
    );
  });

  it('拒绝直接改写遮蔽值，并允许清空后整段粘贴', () => {
    const raw = '@token = secret';
    const masked = maskVariableValues(raw);
    const attempted = `${masked}x`;
    expect(mergeMaskedEdit(raw, attempted)).toBeNull();
    expect(mergeMaskedEdit(raw, 'GET https://example.com')).toBe('GET https://example.com');
  });
});
