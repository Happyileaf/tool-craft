import { describe, expect, it } from 'vitest';
import {
  ABOUT_BLANK,
  PROBLEM_JSON_CONTENT_TYPE,
  generateProblem,
  parseProblem,
  validateProblemInput,
} from './problemDetails';

describe('generateProblem', () => {
  it('defaults type to about:blank and emits standard members', () => {
    const result = generateProblem({
      title: 'Bad Request',
      status: 400,
      detail: 'The request body is malformed',
    });
    expect(result.valid).toBe(true);
    expect(result.object.type).toBe(ABOUT_BLANK);
    expect(result.object.title).toBe('Bad Request');
    expect(result.object.status).toBe(400);
    const reparsed = JSON.parse(result.json as string) as Record<string, unknown>;
    expect(reparsed.type).toBe(ABOUT_BLANK);
    expect(result.contentType).toBe(PROBLEM_JSON_CONTENT_TYPE);
  });

  it('keeps explicit type and instance and appends valid extensions', () => {
    const result = generateProblem({
      type: 'https://example.com/probs/out-of-credit',
      title: 'You do not have enough credit',
      status: 403,
      detail: 'Your current balance is 30, but that costs 50',
      instance: '/account/12345/msgs/abc',
      extensions: { balance: 30, accounts: ['/account/12345'] },
    });
    expect(result.valid).toBe(true);
    expect(result.object.balance).toBe(30);
    expect(result.object.accounts).toEqual(['/account/12345']);
    expect(result.json).toContain('"balance": 30');
  });

  it('rejects an out-of-range status code', () => {
    const result = generateProblem({ status: 99 });
    expect(result.valid).toBe(false);
    expect(result.issues[0]?.field).toBe('status');
  });

  it('rejects a non-integer status code', () => {
    const result = generateProblem({ status: 400.5 });
    expect(result.valid).toBe(false);
    expect(result.issues.some((issue) => issue.field === 'status')).toBe(true);
  });

  it('rejects reserved names and illegal extension member names', () => {
    const validation = validateProblemInput({
      extensions: { status: 400, 'bad name!': 1, valid_ext: 2 },
    });
    const fields = validation.issues.map((issue) => issue.field);
    expect(fields).toContain('status');
    expect(fields).toContain('bad name!');
    expect(fields).not.toContain('valid_ext');
  });

  it('rejects a malformed type URI', () => {
    const result = generateProblem({ type: 'not a uri' });
    expect(result.valid).toBe(false);
    expect(result.issues[0]?.field).toBe('type');
  });

  it('omits empty optional members from output', () => {
    const result = generateProblem({ status: 500 });
    expect(Object.keys(result.object)).not.toContain('title');
    expect(Object.keys(result.object)).not.toContain('detail');
    expect(Object.keys(result.object)).not.toContain('instance');
  });
});

describe('parseProblem', () => {
  it('parses the RFC 7807 example and separates extensions', () => {
    const sample = JSON.stringify({
      type: 'https://example.com/probs/out-of-credit',
      title: 'You do not have enough credit.',
      detail: 'Your current balance is 30, but that costs 50.',
      instance: '/account/12345/msgs/abc',
      balance: 30,
      accounts: ['/account/12345', '/account/67890'],
      status: 403,
    });
    const result = parseProblem(sample);
    expect(result.valid).toBe(true);
    expect(result.problem?.status).toBe(403);
    expect(result.problem?.extensions.balance).toBe(30);
    expect(result.problem?.extensions.accounts).toHaveLength(2);
    expect(result.problem?.title).toContain('credit');
  });

  it('defaults missing type to about:blank', () => {
    const result = parseProblem(JSON.stringify({ status: 404, title: 'Not Found' }));
    expect(result.valid).toBe(true);
    expect(result.problem?.type).toBe(ABOUT_BLANK);
  });

  it('reports invalid JSON', () => {
    const result = parseProblem('{not json');
    expect(result.valid).toBe(false);
    expect(result.problem).toBeNull();
    expect(result.issues[0]?.field).toBe('(root)');
  });

  it('rejects a non-object JSON value', () => {
    expect(parseProblem('[1,2,3]').valid).toBe(false);
    expect(parseProblem('"a string"').valid).toBe(false);
    expect(parseProblem('null').valid).toBe(false);
  });

  it('flags wrong member types', () => {
    const result = parseProblem(JSON.stringify({ status: '400', title: 123 }));
    const fields = result.issues.map((issue) => issue.field);
    expect(fields).toContain('status');
    expect(fields).toContain('title');
  });

  it('round-trips generate then parse', () => {
    const generated = generateProblem({
      type: 'https://example.com/probs/conflict',
      title: 'Conflict',
      status: 409,
      extensions: { conflictingField: 'email' },
    });
    const parsed = parseProblem(generated.json as string);
    expect(parsed.valid).toBe(true);
    expect(parsed.problem?.status).toBe(409);
    expect(parsed.problem?.extensions.conflictingField).toBe('email');
  });
});
