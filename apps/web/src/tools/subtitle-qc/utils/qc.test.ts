import { describe, expect, it } from 'vitest';
import { parseTimingLine } from '../../srt-vtt-converter/utils/subtitle';
import { DEFAULT_QC_SETTINGS } from './qc';
import {
  analyzeSubtitle,
  countVisibleCharacters,
  formatQcTime,
  parseSubtitleCues,
  type QcSettings,
} from './qc';
import { reportToCsv, reportToJson } from './report';

function analyze(input: string, options: Partial<QcSettings> = {}, format: 'auto' | 'srt' | 'vtt' = 'srt') {
  const result = analyzeSubtitle(input, { minGapMs: 0, ...options }, format);
  if (!result.ok) throw new Error(result.error);
  return result.report;
}

function srt(rows: Array<{ id?: string; timing: string; text?: string[] }>): string {
  return rows
    .map((cue, index) => {
      const lines = [cue.id ?? String(index + 1), cue.timing, ...(cue.text ?? ['字幕'])];
      return lines.join('\n');
    })
    .join('\n\n');
}

describe('时间解析与格式化', () => {
  it('复用转换器解析 SRT 逗号、VTT 点号与 MM:SS.mmm', () => {
    expect(parseTimingLine('00:00:01,500 --> 00:00:02,000')).toMatchObject({ startMs: 1500, endMs: 2000 });
    expect(parseTimingLine('01:02.250 --> 01:03.000')).toMatchObject({ startMs: 62250 });
    expect(parseTimingLine('00:01:60,000 --> 00:02:00,000')).toHaveProperty('error');
    expect(parseTimingLine('bad')).toBeNull();
    expect(formatQcTime(62250)).toBe('00:01:02.250');
    expect(formatQcTime(null)).toBe('--:--:--.---');
  });

  it('解析 SRT 序号、起止毫秒、多行原文与原始行号', () => {
    const input = '\ufeff1\n00:00:01,000 --> 00:00:02,500\n第一行\n第二行\n\n3\n00:00:04,000 --> 00:00:05,000\n下一条';
    const result = parseSubtitleCues(input);
    expect(result.format).toBe('srt');
    expect(result.cues).toHaveLength(2);
    expect(result.cues[0]).toMatchObject({
      position: 1,
      sequence: '1',
      startMs: 1000,
      endMs: 2500,
      startLine: 1,
      timingLine: 2,
      sequenceLine: 1,
      raw: '1\n00:00:01,000 --> 00:00:02,500\n第一行\n第二行',
    });
    expect(result.cues[0]!.textLines).toEqual([
      { line: 3, text: '第一行' },
      { line: 4, text: '第二行' },
    ]);
    expect(result.cues[1]).toMatchObject({ sequence: '3', startLine: 6, timingLine: 7 });
  });

  it('解析 VTT 并排除 WEBVTT/NOTE 块，保留 cue id 与定位后的时间', () => {
    const input = `WEBVTT

NOTE 说明

cue-a
00:00:01.000 --> 00:00:02.000 align:start position:0%
Hello

00:00:03.000 --> 00:00:04.000
World`;
    const result = parseSubtitleCues(input);
    expect(result.format).toBe('vtt');
    expect(result.cues).toHaveLength(2);
    expect(result.cues[0]).toMatchObject({ sequence: 'cue-a', startMs: 1000, endMs: 2000, timingLine: 6 });
    expect(result.cues[1]!.sequence).toBeNull();
  });
});

describe('时间轴规则', () => {
  it('报告结束早于开始的 error，且不继续计算时长/CPS', () => {
    const report = analyze(srt([{ timing: '00:00:03,000 --> 00:00:02,000', text: ['很长的字幕内容'] }]));
    expect(report.issues).toHaveLength(1);
    expect(report.issues[0]).toMatchObject({ rule: 'invalid-range', severity: 'error', line: 2 });
    expect(report.counts.error).toBe(1);
  });

  it('非法时间格式保留行号并报告 error；无时间轴块也可检查', () => {
    const report = analyze('1\n00:00:01,00 --> 00:00:02,000\n正文\n\n2\n缺少时间轴\n正文');
    expect(report.cues).toHaveLength(2);
    expect(report.issues.filter((issue) => issue.rule === 'invalid-time')).toHaveLength(2);
    expect(report.issues.find((issue) => issue.line === 2)?.message).toContain('格式非法');
    expect(report.issues.some((issue) => issue.line === 5)).toBe(true);
  });

  it('重叠报告为 error，并指出关联条目', () => {
    const report = analyze(
      srt([
        { timing: '00:00:01,000 --> 00:00:03,000' },
        { timing: '00:00:02,500 --> 00:00:04,000' },
      ]),
    );
    const overlap = report.issues.find((issue) => issue.rule === 'overlap');
    expect(overlap).toMatchObject({ severity: 'error', cueIndex: 2, relatedCueIndexes: [1], line: 6 });
    expect(overlap?.message).toContain('500ms');
  });

  it('最短与最长时长均使用严格越界判断，等于阈值不报警', () => {
    const exact = analyze(
      srt([
        { timing: '00:00:00,000 --> 00:00:01,000', text: [''] },
        { timing: '00:00:10,000 --> 00:00:15,000', text: [''] },
      ]),
      { minDurationMs: 1000, maxDurationMs: 5000 },
    );
    expect(exact.issues.filter((issue) => issue.rule.startsWith('duration-'))).toHaveLength(0);

    const outOfRange = analyze(
      srt([
        { timing: '00:00:00,000 --> 00:00:00,999', text: [''] },
        { timing: '00:00:10,000 --> 00:00:15,001', text: [''] },
      ]),
      { minDurationMs: 1000, maxDurationMs: 5000 },
    );
    expect(outOfRange.issues.map((issue) => issue.rule)).toEqual(['duration-short', 'duration-long']);
  });

  it('间隔等于阈值不报警，少 1ms 报告 warning', () => {
    const exact = analyze(
      srt([
        { timing: '00:00:00,000 --> 00:00:01,000', text: [''] },
        { timing: '00:00:01,080 --> 00:00:02,000', text: [''] },
      ]),
      { minGapMs: 80 },
    );
    expect(exact.issues.some((issue) => issue.rule === 'gap-small')).toBe(false);

    const narrow = analyze(
      srt([
        { timing: '00:00:00,000 --> 00:00:01,000', text: [''] },
        { timing: '00:00:01,079 --> 00:00:02,000', text: [''] },
      ]),
      { minGapMs: 80 },
    );
    expect(narrow.issues.find((issue) => issue.rule === 'gap-small')?.message).toContain('79ms');
  });
});

describe('CPS', () => {
  it('去除 HTML、ASS 覆盖标记、实体和空白后计数', () => {
    expect(countVisibleCharacters(' <i>Hello</i> \n {\\an8} 世界 ')).toBe('Hello世界'.length);
    expect(countVisibleCharacters('A&nbsp;B&#20013;&#x6587;')).toBe('AB中文'.length);
    expect(countVisibleCharacters('😀')).toBe(1);
    expect(countVisibleCharacters('{\\i1}Line one{\\i0}\\NLine two')).toBe('LineoneLinetwo'.length);
  });

  it('整体 CPS 与每行 CPS 使用相同上限并保留正文行号', () => {
    const report = analyze(
      '1\n00:00:00,000 --> 00:00:01,000\n<i>一二三四五</i>\n短行',
      { maxCps: 4, minDurationMs: 0 },
    );
    const total = report.issues.find((issue) => issue.rule === 'cps-total');
    const line = report.issues.find((issue) => issue.rule === 'cps-line' && issue.line === 3);
    expect(total?.severity).toBe('warning');
    expect(total?.message).toContain('7.0');
    expect(line).toMatchObject({ severity: 'info', line: 3 });
    expect(report.issues.some((issue) => issue.rule === 'cps-line' && issue.line === 4)).toBe(false);
  });

  it('等于 CPS 上限时不报警，标签字符不计入', () => {
    const report = analyze(
      '1\n00:00:00,000 --> 00:00:01,000\n<i>一二三四五</i>',
      { maxCps: 5, minDurationMs: 0 },
    );
    expect(report.issues.filter((issue) => issue.rule.startsWith('cps-'))).toHaveLength(0);
  });
});

describe('序号规则', () => {
  it('SRT 首号不从 1 开始及后续跳号均为 info，可关闭', () => {
    const input = srt([
      { id: '2', timing: '00:00:00,000 --> 00:00:01,000', text: [''] },
      { id: '4', timing: '00:00:02,000 --> 00:00:03,000', text: [''] },
    ]);
    const report = analyze(input);
    expect(report.issues.filter((issue) => issue.rule === 'sequence')).toHaveLength(2);
    expect(report.issues.find((issue) => issue.line === 1)?.message).toContain('从 1');
    expect(report.issues.find((issue) => issue.line === 5)?.message).toContain('期望 3');

    const disabled = analyze(input, { checkSequence: false });
    expect(disabled.issues.some((issue) => issue.rule === 'sequence')).toBe(false);
  });

  it('连续序号不报；VTT 非数字 cue id 不参与数字连续性判断', () => {
    const continuous = analyze(
      srt([
        { timing: '00:00:00,000 --> 00:00:01,000', text: [''] },
        { timing: '00:00:02,000 --> 00:00:03,000', text: [''] },
      ]),
    );
    expect(continuous.issues.some((issue) => issue.rule === 'sequence')).toBe(false);

    const vtt = analyze(
      'WEBVTT\n\ncue-a\n00:00:00.000 --> 00:00:01.000\nA\n\ncue-b\n00:00:02.000 --> 00:00:03.000\nB',
      {},
      'vtt',
    );
    expect(vtt.issues.some((issue) => issue.rule === 'sequence')).toBe(false);
  });
});

describe('汇总与报告导出', () => {
  it('汇总各级问题数与受影响 cue 数，JSON 含规则、行号和原文', () => {
    const report = analyze(
      srt([
        { id: '2', timing: '00:00:00,000 --> 00:00:00,500', text: ['一二三四五六七八九十'] },
        { id: '3', timing: '00:00:00,600 --> 00:00:01,000', text: [''] },
      ]),
      { minGapMs: 100 },
    );
    expect(report.counts.total).toBe(report.issues.length);
    expect(report.counts.error + report.counts.warning + report.counts.info).toBe(report.counts.total);
    expect(report.affectedCueCount).toBeGreaterThanOrEqual(1);

    const payload = JSON.parse(reportToJson(report));
    expect(payload.tool).toBe('subtitle-qc');
    expect(payload.summary).toMatchObject({
      ...report.counts,
      cueCount: 2,
      affectedCueCount: report.affectedCueCount,
    });
    expect(payload.settings).toEqual({ ...DEFAULT_QC_SETTINGS, minGapMs: 100 });
    expect(payload.issues[0]).toMatchObject({
      rule: expect.any(String),
      ruleLabel: expect.any(String),
      line: expect.any(Number),
      originalText: expect.stringContaining('00:00:00'),
    });
  });

  it('CSV 含表头、中文级别，并正确转义逗号、双引号和换行', () => {
    const report = analyze(
      '1\n00:00:03,000 --> 00:00:02,000\n"第一行",内容\n第二行',
    );
    const csv = reportToCsv(report);
    const [header, row] = csv.split('\r\n');
    expect(header).toBe('级别,规则,字幕条目,关联条目,行号,开始时间,结束时间,消息,原文');
    expect(row).toContain('错误,时间区间错误,1,,2,');
    expect(row).toContain('""第一行"",内容\n第二行"');
  });
});
