import { describe, expect, it } from 'vitest';
import { SAMPLE_HTTP, SAMPLE_ISSUES_HTTP } from '../constants';
import { analyzeHttpFile } from './parser';

describe('built-in examples', () => {
  it('真实示例覆盖四个请求、局部与全局定义、内置变量、body 和脚本忽略', () => {
    const result = analyzeHttpFile(SAMPLE_HTTP);
    expect(result.stats).toMatchObject({
      requests: 4,
      validRequests: 4,
      definitions: 5,
      references: 16,
      undefinedReferences: 1,
      diagnostics: 1,
      errors: 1,
      warnings: 0,
    });
    expect(result.requests.map((request) => request.name)).toEqual([
      'List projects',
      'Create project',
      'Get missing project',
      'Health check',
    ]);
    expect(result.globalDefinitions.map((definition) => definition.name)).toEqual([
      'host',
      'protocol',
      'token',
      'tenant',
    ]);
    expect(result.variables.find((variable) => variable.name === 'requestId')?.definitions[0]?.scope).toBe('request');
    expect(result.diagnostics[0]).toMatchObject({
      code: 'undefined-variable',
      line: 32,
      params: { name: 'projectId' },
    });
  });

  it('诊断示例包含重复定义、空段、缺请求、异常方法、非法 URL 和未定义引用', () => {
    const result = analyzeHttpFile(SAMPLE_ISSUES_HTTP);
    expect(result.stats).toMatchObject({
      requests: 5,
      definitions: 3,
      references: 3,
      undefinedReferences: 1,
      validRequests: 1,
      errors: 4,
      warnings: 3,
    });
    expect(new Set(result.diagnostics.map((diagnostic) => diagnostic.code))).toEqual(
      new Set([
        'duplicate-definition',
        'empty-section',
        'missing-request',
        'invalid-method',
        'invalid-url',
        'invalid-request-line',
        'undefined-variable',
      ]),
    );
  });
});
