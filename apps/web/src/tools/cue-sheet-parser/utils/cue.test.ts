import { describe, expect, it } from 'vitest';
import {
  formatCueSummary,
  parseCueSheet,
  parseTimeCode,
  serializeCueJson,
  type CueSheetResult,
} from './cue';
import { DEFAULT_SAMPLE_INPUT } from '../constants';

function codes(result: CueSheetResult, severity: 'error' | 'warning' = 'error') {
  return result.issues
    .filter((issue) => issue.severity === severity)
    .map((issue) => issue.code);
}

describe('CUE Sheet 正常层级', () => {
  it('默认样例可直接解析且没有错误或警告', () => {
    const result = parseCueSheet(DEFAULT_SAMPLE_INPUT);
    expect(result.issues).toEqual([]);
    expect(result.stats).toMatchObject({ files: 2, tracks: 3, indexes: 5, errors: 0, warnings: 0 });
  });

  it('解析多文件、多轨、专辑字段和索引', () => {
    const input = [
      'TITLE "现场合集"',
      'PERFORMER "多位艺人"',
      'FILE "a-side.wav" WAVE',
      '  TITLE "A 面"',
      '  TRACK 01 AUDIO',
      '    TITLE "第一首"',
      '    PERFORMER "艺人甲"',
      '    INDEX 00 00:00:00',
      '    INDEX 01 00:02:00',
      '  TRACK 02 MODE1/2352',
      '    TITLE "第二首"',
      '    INDEX 01 03:15:30',
      'FILE "b-side.flac" FLAC',
      '  TRACK 03 AUDIO',
      '    TITLE "第三首"',
      '    PERFORMER "艺人乙"',
      '    INDEX 01 00:00:00',
    ].join('\n');

    const result = parseCueSheet(input);

    expect(result.title).toBe('现场合集');
    expect(result.performer).toBe('多位艺人');
    expect(result.stats).toMatchObject({ files: 2, tracks: 3, indexes: 4, errors: 0, warnings: 0 });
    expect(result.issues).toEqual([]);
    expect(result.files[0]).toMatchObject({ name: 'a-side.wav', type: 'WAVE', title: 'A 面' });
    expect(result.files[0]!.tracks[0]).toMatchObject({
      number: 1,
      type: 'AUDIO',
      title: '第一首',
      performer: '艺人甲',
    });
    expect(result.files[0]!.tracks[0]!.indexes[1]).toMatchObject({
      number: 1,
      time: '00:02:00',
      lineNumber: 9,
    });
    expect(result.files[0]!.tracks[1]!.type).toBe('MODE1/2352');
    expect(result.files[1]!.tracks[0]!.title).toBe('第三首');
  });

  it('允许省略 INDEX 00，并允许相同时间', () => {
    const result = parseCueSheet([
      'FILE "a.wav" WAVE',
      'TRACK 01 AUDIO',
      'INDEX 01 00:00:00',
      'INDEX 02 00:00:00',
    ].join('\n'));

    expect(result.issues).toEqual([]);
    expect(result.stats.indexes).toBe(2);
  });

  it('识别单双引号、转义引号、REM 和行内 REM', () => {
    const result = parseCueSheet([
      'REM 第一行注释',
      'FILE "my \\"live\\" set.wav" WAVE REM 行尾注释',
      'TRACK 01 AUDIO',
      "TITLE 'Don\\'t Stop' REM 另一行注释",
      'PERFORMER "The Band"',
      'INDEX 01 00:00:00 REM cue point',
    ].join('\r\n'));

    expect(result.stats.errors).toBe(0);
    expect(result.stats.warnings).toBe(0);
    expect(result.files[0]!.name).toBe('my "live" set.wav');
    expect(result.files[0]!.tracks[0]!.title).toBe("Don't Stop");
    expect(result.files[0]!.tracks[0]!.performer).toBe('The Band');
    expect(result.files[0]!.tracks[0]!.indexes).toHaveLength(1);
  });
});

describe('75fps 时间码', () => {
  it('接受 74 帧并换算为总帧数', () => {
    expect(parseTimeCode('01:02:74')).toEqual({ totalFrames: BigInt(4724), error: null });
  });

  it.each([
    ['00:00:75', /小于 75/],
    ['00:60:00', /小于 60/],
    ['0:00:00', /MM:SS:FF/],
    ['00:00:0', /MM:SS:FF/],
    ['00-00-00', /MM:SS:FF/],
    ['00:00:00:00', /MM:SS:FF/],
  ])('拒绝非法时间 %s', (time, message) => {
    const result = parseTimeCode(time);
    expect(result.totalFrames).toBeNull();
    expect(result.error).toMatch(message);
  });

  it('报告超出有限数值范围的时间，而不是崩溃或静默舍入', () => {
    const result = parseTimeCode(`${'9'.repeat(400)}:00:00`);
    expect(result.error).toMatch(/有限值/);
    expect(result.totalFrames).toBeNull();
  });

  it('在完整解析中给非法时间附加行号和 INDEX 编号', () => {
    const result = parseCueSheet([
      'FILE "a.wav" WAVE',
      'TRACK 01 AUDIO',
      'INDEX 01 00:00:75',
    ].join('\n'));

    expect(result.stats.errors).toBe(1);
    expect(result.issues[0]).toMatchObject({ lineNumber: 3, severity: 'error' });
    expect(result.issues[0]!.message).toContain('INDEX 01');
    expect(result.issues[0]!.message).toContain('75 fps');
  });
});

describe('重复、编号和顺序校验', () => {
  it('报告重复 INDEX 及首次出现行号', () => {
    const result = parseCueSheet([
      'FILE "a.wav" WAVE',
      'TRACK 01 AUDIO',
      'INDEX 01 00:00:00',
      'INDEX 01 00:01:00',
    ].join('\n'));

    expect(codes(result)).toEqual(['duplicate-index']);
    expect(result.issues[0]).toMatchObject({ lineNumber: 4, severity: 'error' });
    expect(result.issues[0]!.message).toContain('第 3 行');
    expect(result.files[0]!.tracks[0]!.indexes).toHaveLength(2);
  });

  it.each([
    ['TRACK 00 AUDIO', 'invalid-track-number'],
    ['TRACK 100 AUDIO', 'invalid-track-number'],
    ['TRACK XX AUDIO', 'invalid-track-number'],
  ])('拒绝非法 TRACK 编号：%s', (trackLine, expectedCode) => {
    const result = parseCueSheet([
      'FILE "a.wav" WAVE',
      trackLine,
      'INDEX 01 00:00:00',
    ].join('\n'));

    expect(codes(result)).toContain(expectedCode);
    expect(result.issues.find((issue) => issue.code === expectedCode)?.lineNumber).toBe(2);
  });

  it('拒绝非法 INDEX 编号且保留原始值', () => {
    const result = parseCueSheet([
      'FILE "a.wav" WAVE',
      'TRACK 01 AUDIO',
      'INDEX 100 00:00:00',
      'INDEX X 00:01:00',
    ].join('\n'));

    expect(codes(result).filter((code) => code === 'invalid-index-number')).toHaveLength(2);
    expect(result.files[0]!.tracks[0]!.indexes[0]).toMatchObject({ number: null, numberText: '100' });
    expect(result.files[0]!.tracks[0]!.indexes[1]).toMatchObject({ number: null, numberText: 'X' });
  });

  it('INDEX 编号倒退和 00 位于 01 后给出警告', () => {
    const result = parseCueSheet([
      'FILE "a.wav" WAVE',
      'TRACK 01 AUDIO',
      'INDEX 01 00:00:00',
      'INDEX 00 00:00:00',
    ].join('\n'));

    expect(codes(result, 'warning')).toContain('index-order');
    expect(codes(result)).toEqual([]);
    expect(result.stats.warnings).toBe(1);
  });

  it('同轨时间倒退给出警告，跨轨不比较', () => {
    const result = parseCueSheet([
      'FILE "a.wav" WAVE',
      'TRACK 01 AUDIO',
      'INDEX 01 00:10:00',
      'INDEX 02 00:09:00',
      'TRACK 02 AUDIO',
      'INDEX 01 00:00:00',
    ].join('\n'));

    expect(codes(result, 'warning')).toEqual(['time-order']);
    expect(result.issues[0]).toMatchObject({ lineNumber: 4 });
  });
});

describe('缺失层级与畸形输入恢复', () => {
  it('TRACK 缺少 FILE 时报告行号并作为孤立轨道保留', () => {
    const result = parseCueSheet([
      'TRACK 01 AUDIO',
      'INDEX 01 00:00:00',
    ].join('\n'));

    expect(codes(result)).toContain('track-without-file');
    expect(result.files).toHaveLength(0);
    expect(result.orphanTracks).toHaveLength(1);
    expect(result.orphanTracks[0]!.indexes).toHaveLength(1);
    expect(result.issues.find((issue) => issue.code === 'track-without-file')?.lineNumber).toBe(1);
  });

  it('INDEX 缺少 TRACK、TRACK 缺少 INDEX 均有明确错误，且不中断后续解析', () => {
    const result = parseCueSheet([
      'INDEX 01 00:00:00',
      'TRACK 01 AUDIO',
      'TRACK 02 AUDIO',
      'INDEX 01 00:00:00',
    ].join('\n'));

    expect(codes(result)).toEqual([
      'index-without-track',
      'track-without-file',
      'missing-index',
      'track-without-file',
    ]);
    expect(result.issues.map((issue) => issue.lineNumber)).toEqual([1, 2, 2, 3]);
    expect(result.orphanTracks).toHaveLength(2);
    expect(result.orphanTracks[1]!.indexes).toHaveLength(1);
  });

  it('缺少 FILE 类型或 TRACK 类型时精确定位，并保留可识别层级', () => {
    const result = parseCueSheet([
      'FILE "a.wav"',
      'TRACK 01',
      'INDEX 01 00:00:00',
    ].join('\n'));

    expect(codes(result)).toEqual(['invalid-file', 'missing-track-type']);
    expect(result.files[0]!.name).toBe('a.wav');
    expect(result.files[0]!.tracks[0]!.indexes).toHaveLength(1);
  });

  it('没有 FILE 的纯元数据输入报告 missing-file', () => {
    const result = parseCueSheet('TITLE "只有标题"');
    expect(codes(result)).toEqual(['missing-file']);
    expect(result.issues[0]!.message).toContain('FILE');
  });

  it('未闭合引号不会使解析崩溃，后续有效行仍被处理', () => {
    const result = parseCueSheet([
      'FILE "broken.wav WAVE',
      'FILE "ok.wav" WAVE',
      'TRACK 01 AUDIO',
      'INDEX 01 00:00:00',
    ].join('\n'));

    expect(codes(result)).toContain('invalid-line');
    expect(result.files).toHaveLength(1);
    expect(result.files[0]!.name).toBe('ok.wav');
    expect(result.stats.errors).toBe(1);
  });

  it('空文本安全返回空结果', () => {
    const result = parseCueSheet('  \n\t');
    expect(result.files).toEqual([]);
    expect(result.issues).toEqual([]);
    expect(result.stats).toMatchObject({ files: 0, tracks: 0, indexes: 0, errors: 0, warnings: 0 });
  });
});

describe('复制输出', () => {
  it('摘要包含层级、行号和诊断，JSON 可解析且大总帧数不丢精度', () => {
    const input = [
      'FILE "a.wav" WAVE',
      'TRACK 01 AUDIO',
      'INDEX 01 00:00:74',
    ].join('\n');
    const result = parseCueSheet(input);
    const summary = formatCueSummary(result);
    const json = serializeCueJson(result);
    const parsed = JSON.parse(json) as {
      files: Array<{ tracks: Array<{ indexes: Array<{ totalFrames: string }> }> }>;
    };

    expect(summary).toContain('FILE a.wav');
    expect(summary).toContain('TRACK 01 AUDIO');
    expect(summary).toContain('INDEX 01 00:00:74');
    expect(summary).toContain('第 3 行');
    expect(parsed.files[0]!.tracks[0]!.indexes[0]!.totalFrames).toBe('74');
  });
});
