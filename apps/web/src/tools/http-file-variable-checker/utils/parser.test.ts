import { describe, expect, it } from 'vitest';
import { analysisToCsv, analysisToJson } from './exporters';
import { analyzeHttpFile } from './parser';

const token = 'super-secret-token-123';

describe('analyzeHttpFile', () => {
  it('解析多请求、分隔符名称与 //、#// 注释', () => {
    const input = `// file comment
#// also comment
### List books
GET https://example.com/books

### Create book
POST https://example.com/books

###
HEAD https://example.com/health`;
    const result = analyzeHttpFile(input);
    expect(result.requests).toHaveLength(3);
    expect(result.requests.map((request) => request.name)).toEqual([
      'List books',
      'Create book',
      '',
    ]);
    expect(result.requests.map((request) => request.method)).toEqual(['GET', 'POST', 'HEAD']);
    expect(result.requests[0]?.line).toBe(4);
    expect(result.requests[1]?.separatorLine).toBe(6);
    expect(result.diagnostics.filter((item) => item.code === 'missing-request')).toHaveLength(0);
  });

  it('支持文件级与请求级定义，并按作用域解析引用', () => {
    const input = `@host = example.com
### first
@token = first-secret
GET https://{{host}}/first
Authorization: Bearer {{token}}

### second
GET https://{{host}}/second
Authorization: Bearer {{token}}`;
    const result = analyzeHttpFile(input);
    expect(result.globalDefinitions.map((item) => item.name)).toEqual(['host']);
    expect(result.requests[0]?.references.every((item) => item.resolved)).toBe(true);
    expect(result.requests[1]?.references.find((item) => item.name === 'token')).toMatchObject({
      resolved: false,
      line: 9,
      location: 'header',
    });
    expect(result.diagnostics.filter((item) => item.code === 'undefined-variable')).toHaveLength(1);
  });

  it('报告同一作用域的重复定义及首次定义行，不把跨请求同名视为重复', () => {
    const input = `@base = one
@base = two
### first
@token = a
GET https://example.com/{{token}}
### second
@token = b
GET https://example.com/{{token}}`;
    const result = analyzeHttpFile(input);
    const duplicates = result.diagnostics.filter((item) => item.code === 'duplicate-definition');
    expect(duplicates).toHaveLength(1);
    expect(duplicates[0]).toMatchObject({
      line: 2,
      params: { name: 'base', previousLine: 1 },
    });
    expect(result.diagnostics.some((item) => item.code === 'undefined-variable')).toBe(false);
  });

  it('内置变量不报错并计入引用次数', () => {
    const input = `GET https://example.com/users/{{$guid}}?t={{$timestamp}}
X-Request: {{$randomInt}}`;
    const result = analyzeHttpFile(input);
    expect(result.diagnostics.filter((item) => item.code === 'undefined-variable')).toHaveLength(0);
    expect(result.variables.filter((variable) => variable.builtin)).toHaveLength(3);
    expect(result.stats.references).toBe(3);
    expect(result.variables.find((variable) => variable.name === '$randomInt')?.referenceCount).toBe(1);
  });

  it('识别 URL、请求头与 JSON body 中的引用及准确行列', () => {
    const input = `@base = https://example.com
@id = 42
@token = abc
POST {{base}}/users/{{id}} HTTP/1.1
Content-Type: application/json
Authorization: Bearer {{token}}

{"id": "{{id}}", "trace": "{{missing}}"}`;
    const result = analyzeHttpFile(input);
    expect(result.requests[0]?.references.map(({ name, location, line }) => ({ name, location, line }))).toEqual([
      { name: 'base', location: 'url', line: 4 },
      { name: 'id', location: 'url', line: 4 },
      { name: 'token', location: 'header', line: 6 },
      { name: 'id', location: 'body', line: 8 },
      { name: 'missing', location: 'body', line: 8 },
    ]);
    expect(result.diagnostics.find((item) => item.params.name === 'missing')).toMatchObject({
      line: 8,
      column: 30,
      requestName: '#1',
    });
  });

  it('忽略前置与响应脚本中的引用，不执行或扫描为普通请求内容', () => {
    const input = `### with scripts
POST https://example.com/items
Content-Type: application/json

{ "name": "{{bodyValue}}" }

> {%
  client.global.set("token", "{{scriptSecret}}");
%}
> {%
  client.test("{{assertionName}}", function () {});
%}
### next
GET https://example.com/{{$uuid}}`;
    const result = analyzeHttpFile(input);
    const names = result.requests[0]?.references.map((item) => item.name);
    expect(names).toEqual(['bodyValue']);
    expect(result.diagnostics.some((item) => item.params.name === 'scriptSecret')).toBe(false);
    expect(result.diagnostics.some((item) => item.params.name === 'assertionName')).toBe(false);
    expect(result.requests).toHaveLength(2);
  });

  it('识别空段与缺少请求行的命名段', () => {
    const input = `### empty

### only variables
@host = example.com
### after
GET https://example.com`;
    const result = analyzeHttpFile(input);
    expect(result.diagnostics.filter((item) => item.code === 'empty-section')).toHaveLength(1);
    expect(result.diagnostics.find((item) => item.code === 'empty-section')).toMatchObject({
      line: 1,
      requestName: 'empty',
    });
    expect(
      result.diagnostics.find(
        (item) => item.code === 'missing-request' && item.requestName === 'only variables',
      ),
    ).toMatchObject({
      line: 4,
      requestName: 'only variables',
    });
  });

  it('报告非法请求行、可疑方法和 URL，并保留所属请求', () => {
    const input = `### bad method
FETCH https://example.com
### bad url
GET https:///missing-host
### malformed
GET
### ok
GET https://example.com`;
    const result = analyzeHttpFile(input);
    expect(result.diagnostics.find((item) => item.params.method === 'FETCH')).toMatchObject({
      code: 'invalid-method',
      severity: 'warning',
      line: 2,
      requestName: 'bad method',
    });
    expect(result.diagnostics.find((item) => item.code === 'invalid-url')).toMatchObject({
      line: 4,
      requestName: 'bad url',
    });
    expect(result.diagnostics.find((item) => item.code === 'invalid-request-line')).toMatchObject({
      line: 6,
      requestName: 'malformed',
    });
  });

  it('诊断行号使用整个文件的绝对行号并关联请求编号', () => {
    const input = `@defined = yes

### first
GET https://example.com
### second
POST https://example.com
X-Test: {{notDefined}}`;
    const result = analyzeHttpFile(input);
    expect(result.requests[1]?.line).toBe(6);
    const diagnostic = result.diagnostics.find((item) => item.code === 'undefined-variable');
    expect(diagnostic).toMatchObject({ line: 7, requestId: 'request-2', requestName: 'second' });
  });

  it('JSON 导出不含变量值、源码或未脱敏 URL', () => {
    const input = `@token = ${token}
### private
GET https://example.com/users/{{token}}?q={{missing}}`;
    const analysis = analyzeHttpFile(input);
    const json = analysisToJson(analysis);
    expect(json).not.toContain(token);
    expect(json).not.toContain('"value"');
    expect(json).toContain('"variableValuesIncluded": false');
    expect(json).toContain('https://example.com/users/***?q=***');
    const report = JSON.parse(json);
    expect(report.variables.find((variable: { name: string }) => variable.name === 'token').definitions[0]).not.toHaveProperty('value');
  });

  it('CSV 导出包含请求、定义、引用和诊断但不包含值', () => {
    const input = `@token = ${token}
GET https://example.com/{{token}}/{{missing}}`;
    const csv = analysisToCsv(analyzeHttpFile(input));
    expect(csv).not.toContain(token);
    expect(csv).toContain('record_type,request,line');
    expect(csv).toContain('definition,,1,1,global');
    expect(csv).toContain('reference,#1,2,');
    expect(csv).toContain('diagnostic,#1,2,');
    expect(csv).toContain('undefined-variable');
    expect(csv).toContain('https://example.com/***/***');
  });

  it('统计请求、定义、引用和诊断数量', () => {
    const input = `@a = one
@a = two
### first
GET https://example.com/{{a}}/{{missing}}
### empty`;
    const stats = analyzeHttpFile(input).stats;
    expect(stats).toMatchObject({
      requests: 2,
      validRequests: 1,
      emptySections: 1,
      definitions: 2,
      references: 2,
      undefinedReferences: 1,
      errors: 1,
      warnings: 2,
      diagnostics: 3,
    });
  });

  it('空输入不生成伪请求或诊断', () => {
    const result = analyzeHttpFile('  \n\n');
    expect(result.requests).toEqual([]);
    expect(result.diagnostics).toEqual([]);
    expect(analyzeHttpFile('').requests).toEqual([]);
  });
});
