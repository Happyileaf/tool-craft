import { describe, expect, it } from 'vitest';
import { analyzeEnvContract } from './diff';
import { reportToCsv, reportToJson } from './exporters';
import { maskEnvValues, mergeMaskedEdit } from './masking';

const SECRETS = [
  'template-secret-ABC123',
  'current-secret-XYZ789',
  'malformed-secret-QWE456',
  'comment-secret-RTY321',
];

function createReport() {
  return analyzeEnvContract({
    template: `SAFE_NAME=${SECRETS[0]}\nMISSING=\nBAD ${SECRETS[2]}\n# ${SECRETS[3]}`,
    current: `SAFE_NAME=${SECRETS[1]}\nEXTRA_SAFE=${SECRETS[1]}\nBAD`,
  });
}

describe('safe exports', () => {
  it('JSON contains only whitelisted issue fields and aggregate stats', () => {
    const report = createReport();
    const json = reportToJson(report);
    const parsed = JSON.parse(json);

    expect(parsed.format).toBe('env-contract-diff');
    expect(parsed.version).toBe(1);
    expect(parsed.stats).toEqual(report.stats);
    for (const issue of parsed.issues) {
      expect(Object.keys(issue).sort()).toEqual([
        'category',
        'currentLines',
        'key',
        'side',
        'status',
        'templateLines',
      ]);
    }
    for (const secret of SECRETS) expect(json).not.toContain(secret);
    expect(json).not.toContain('errorCode');
    expect(json).not.toContain('raw');
    expect(json).toContain('EXTRA_SAFE');
    expect(json).toContain('MISSING');
  });

  it('CSV has safe headers and joins multiple line numbers', () => {
    const report = analyzeEnvContract({
      template: 'DUP=1\nDUP=2',
      current: '',
    });
    const csv = reportToCsv(report);

    expect(csv.startsWith('key,category,status,side,template_lines,current_lines\r\n')).toBe(true);
    expect(csv).toContain('DUP,duplicate,duplicate,template,1;2,\r\n');
    expect(csv).not.toContain('errorCode');
    expect(csv).not.toContain('DUP=1');
    expect(csv).not.toContain('DUP=2');
  });

  it('JSON and CSV never contain values, raw bad lines, or raw comments', () => {
    const report = createReport();
    const outputs = [reportToJson(report), reportToCsv(report)];

    for (const output of outputs) {
      for (const secret of SECRETS) expect(output).not.toContain(secret);
      expect(output).not.toContain('BAD malformed');
      expect(output).not.toContain('# comment');
    }
  });

  it('does not serialize parsed definition values because none are retained', () => {
    const report = createReport();
    const serialized = JSON.stringify(report);

    for (const secret of SECRETS) expect(serialized).not.toContain(secret);
    expect(serialized).not.toContain('definitions');
  });
});

describe('masked editors', () => {
  it('masks all values while retaining valid keys and export prefixes', () => {
    const raw = `export SAFE_NAME=${SECRETS[0]}\nOTHER = 'secret'\nEMPTY=\n# ${SECRETS[3]}`;
    const display = maskEnvValues(raw);

    expect(display).toContain('export SAFE_NAME=');
    expect(display).toContain('OTHER =');
    expect(display).toContain('EMPTY=');
    for (const secret of SECRETS) expect(display).not.toContain(secret);
  });

  it('masks malformed lines entirely so invalid keys and values are not exposed', () => {
    const display = maskEnvValues(`BAD ${SECRETS[2]}\n1INVALID=${SECRETS[0]}`);

    expect(display).not.toContain('BAD');
    expect(display).not.toContain('1INVALID');
    for (const secret of SECRETS) expect(display).not.toContain(secret);
  });

  it('preserves line breaks and keeps display length aligned for selection handling', () => {
    const raw = 'A=one\r\nB=two\nC=three';
    const display = maskEnvValues(raw);

    expect(display.split(/\r\n|\n/)).toHaveLength(3);
    expect(display.length).toBe(raw.length);
    expect(display).toContain('\r\n');
  });

  it('merges safe key edits into the raw input without replacing the original value', () => {
    const raw = 'OLD_NAME=preserve-this-secret';
    const masked = maskEnvValues(raw);
    const next = `NEW_NAME${masked.slice('OLD_NAME'.length)}`;
    const merged = mergeMaskedEdit(raw, next);

    expect(merged).toBe('NEW_NAME=preserve-this-secret');
  });

  it('rejects edits that overwrite masked content', () => {
    const raw = 'KEY=preserve-this-secret';
    const masked = maskEnvValues(raw);
    const next = `KEY=${masked.slice(4, 7)}`;

    expect(mergeMaskedEdit(raw, next)).toBeNull();
  });

  it('allows inserting a new line at the end of a masked value', () => {
    const raw = 'KEY=preserve-this-secret';
    const masked = maskEnvValues(raw);
    const next = `${masked}\nNEXT=safe`;

    expect(mergeMaskedEdit(raw, next)).toBe(`${raw}\nNEXT=safe`);
  });

  it('accepts a whole-editor replacement as newly pasted raw text', () => {
    const raw = 'OLD=old-secret';
    const merged = mergeMaskedEdit(raw, 'NEW=new-secret');

    expect(merged).toBe('NEW=new-secret');
    expect(maskEnvValues(merged ?? '')).not.toContain('new-secret');
  });
});
