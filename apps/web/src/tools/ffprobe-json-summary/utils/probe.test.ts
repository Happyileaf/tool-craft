import { describe, expect, it } from 'vitest';
import { SAMPLE_PROBE_INPUT } from '../sample';
import {
  ALL_STREAM_TYPES,
  MAX_PROBE_INPUT_CHARS,
  MAX_PROBE_STREAMS,
  activeDispositions,
  buildSimplifiedSummary,
  commonStreamTags,
  filterStreams,
  formatBitRate,
  formatBytes,
  formatDuration,
  formatFrameRate,
  formatInteger,
  formatSampleRate,
  groupStreams,
  parseFrameRate,
  parseProbeJson,
  streamsToCsv,
  summaryToJson,
  type ProbeSummary,
} from './probe';

function parse(input: string): ProbeSummary {
  const result = parseProbeJson(input);
  if (!result.ok) throw new Error(result.error);
  return result.summary;
}

describe('parseProbeJson', () => {
  it('完整解析视频、音频、字幕和数据流样本', () => {
    const summary = parse(SAMPLE_PROBE_INPUT);

    expect(summary.format).toMatchObject({
      filename: 'media/demo.mp4',
      formatName: 'mov,mp4,m4a,3gp,3g2,mj2',
      formatLongName: 'QuickTime / MOV',
      duration: 126.5,
      size: 73400320,
      bitRate: 4640000,
      tags: {
        major_brand: 'isom',
        encoder: 'Lavf60.16.100',
      },
    });
    expect(summary.streams).toHaveLength(4);

    const video = summary.streams[0];
    expect(video).toMatchObject({
      index: 0,
      codecName: 'h264',
      profile: 'High',
      codecType: 'video',
      width: 1920,
      height: 1080,
      pixFmt: 'yuv420p',
      bitRate: 4500000,
      duration: 126.5,
      nbFrames: 3791,
      language: 'eng',
    });
    expect(video?.rFrameRate).toBeCloseTo(29.97002997, 8);
    expect(video?.avgFrameRate).toBeCloseTo(29.97002997, 8);
    expect(activeDispositions(video?.disposition ?? null)).toEqual(['default']);
    expect(commonStreamTags(video?.tags ?? null)).toMatchObject({
      title: 'Main feature',
      handler_name: 'VideoHandler',
    });

    expect(summary.streams[1]).toMatchObject({
      codecType: 'audio',
      sampleRate: 48000,
      channels: 2,
      channelLayout: 'stereo',
      language: 'eng',
    });
    expect(summary.streams[1]?.rFrameRate).toBeNull();
    expect(summary.streams[2]).toMatchObject({
      codecType: 'subtitle',
      language: 'chi',
      duration: 120,
    });
    expect(activeDispositions(summary.streams[2]?.disposition ?? null)).toEqual([
      'forced',
    ]);
    expect(summary.streams[3]?.codecType).toBe('data');
  });

  it('把 rational 帧率转换为数值，并拒绝零分母和非法值', () => {
    expect(parseFrameRate('30000/1001')).toBeCloseTo(29.97002997, 8);
    expect(parseFrameRate('25/1')).toBe(25);
    expect(parseFrameRate('29.97')).toBe(29.97);
    expect(parseFrameRate('0/1')).toBe(0);
    expect(parseFrameRate('0/0')).toBeNull();
    expect(parseFrameRate('30/0')).toBeNull();
    expect(parseFrameRate('-30000/1001')).toBeNull();
    expect(parseFrameRate('abc/1')).toBeNull();
    expect(parseFrameRate('N/A')).toBeNull();
    expect(parseFrameRate('')).toBeNull();
    expect(parseFrameRate(undefined)).toBeNull();

    const summary = parse(
      JSON.stringify({
        streams: [
          {
            index: 0,
            codec_type: 'video',
            r_frame_rate: '24000/1001',
            avg_frame_rate: 'invalid',
          },
        ],
      }),
    );
    expect(summary.streams[0]?.rFrameRate).toBeCloseTo(23.97602398, 8);
    expect(summary.streams[0]?.avgFrameRate).toBeNull();
  });

  it('保留真实的 0，缺失和非法数值统一为 null 而不是 0', () => {
    const summary = parse(
      JSON.stringify({
        format: {
          duration: '0',
          size: 0,
          bit_rate: '-1',
        },
        streams: [
          {
            index: 0,
            codec_type: 'video',
            width: 0,
            height: 'bad',
            bit_rate: 'N/A',
            duration: '',
            nb_frames: '12.9',
            sample_rate: '0',
            channels: 0,
          },
          {
            index: 1,
            codec_type: 'audio',
          },
        ],
      }),
    );

    expect(summary.format.duration).toBe(0);
    expect(summary.format.size).toBe(0);
    expect(summary.format.bitRate).toBeNull();

    const video = summary.streams[0];
    expect(video?.index).toBe(0);
    expect(video?.width).toBe(0);
    expect(video?.height).toBeNull();
    expect(video?.bitRate).toBeNull();
    expect(video?.duration).toBeNull();
    expect(video?.nbFrames).toBeNull();
    expect(video?.sampleRate).toBe(0);
    expect(video?.channels).toBe(0);
    expect(summary.streams[1]?.codecName).toBeNull();
    expect(summary.streams[1]?.language).toBeNull();
    expect(summary.streams[1]?.disposition).toBeNull();
  });

  it('接受空 streams 和缺失 format，并安全处理异常 stream 项', () => {
    const emptyStreams = parse(JSON.stringify({ streams: [] }));
    expect(emptyStreams.streams).toEqual([]);
    expect(emptyStreams.format).toEqual({
      filename: null,
      formatName: null,
      formatLongName: null,
      duration: null,
      size: null,
      bitRate: null,
      tags: null,
    });

    const missingEverything = parse('{}');
    expect(missingEverything.streams).toEqual([]);
    expect(missingEverything.format.filename).toBeNull();

    const invalidItems = parse(
      JSON.stringify({ streams: [null, 'video', 42, { index: 2 }] }),
    );
    expect(invalidItems.streams).toHaveLength(1);
    expect(invalidItems.streams[0]?.index).toBe(2);
  });

  it('报告非法 JSON、空输入和错误根节点', () => {
    const invalidJson = parseProbeJson('{"format":');
    expect(invalidJson.ok).toBe(false);
    if (!invalidJson.ok) {
      expect(invalidJson.code).toBe('invalid-json');
      expect(invalidJson.error.length).toBeGreaterThan(0);
    }

    const empty = parseProbeJson('   ');
    expect(empty).toMatchObject({ ok: false, code: 'empty' });
    expect(parseProbeJson('[]')).toMatchObject({
      ok: false,
      code: 'invalid-root',
    });
    expect(parseProbeJson('null')).toMatchObject({
      ok: false,
      code: 'invalid-root',
    });
  });

  it('拒绝超过输入字符上限的内容', () => {
    const result = parseProbeJson(' '.repeat(MAX_PROBE_INPUT_CHARS + 1));

    expect(result.ok).toBe(false);
    expect(result).toMatchObject({ code: 'input-limit' });
  });

  it('拒绝 streams 数量超过上限的报告', () => {
    const input = JSON.stringify({
      streams: Array.from({ length: MAX_PROBE_STREAMS + 1 }, () => ({})),
    });
    const result = parseProbeJson(input);

    expect(result.ok).toBe(false);
    expect(result).toMatchObject({ code: 'stream-limit' });
  });
});

describe('stream filters and groups', () => {
  it('按类型和关键字筛选，关键字覆盖编码、语言、标签和 disposition', () => {
    const summary = parse(SAMPLE_PROBE_INPUT);

    expect(
      filterStreams(summary.streams, { type: 'video', query: '' }),
    ).toHaveLength(1);
    expect(
      filterStreams(summary.streams, { type: ALL_STREAM_TYPES, query: 'CHI' }),
    ).toEqual([summary.streams[2]]);
    expect(
      filterStreams(summary.streams, {
        type: ALL_STREAM_TYPES,
        query: 'VideoHandler',
      }),
    ).toEqual([summary.streams[0]]);
    expect(
      filterStreams(summary.streams, {
        type: ALL_STREAM_TYPES,
        query: 'forced',
      }),
    ).toEqual([summary.streams[2]]);
    expect(
      filterStreams(summary.streams, { type: 'audio', query: 'chi' }),
    ).toEqual([]);
    expect(filterStreams(summary.streams)).toHaveLength(4);
  });

  it('按 video/audio/subtitle/data 等固定顺序分组', () => {
    const summary = parse(SAMPLE_PROBE_INPUT);
    expect(groupStreams(summary.streams).map((group) => group.type)).toEqual([
      'video',
      'audio',
      'subtitle',
      'data',
    ]);

    const unknown = parse(
      JSON.stringify({ streams: [{ index: 0 }, { codec_type: 'attachment' }] }),
    );
    expect(groupStreams(unknown.streams).map((group) => group.type)).toEqual([
      'attachment',
      'unknown',
    ]);
  });
});

describe('exports and formatting', () => {
  it('复制用精简 JSON 使用 ffprobe 字段名并保留 null 与有效 0', () => {
    const summary = parse(
      JSON.stringify({
        format: { duration: '0', size: '10' },
        streams: [
          {
            index: 0,
            codec_type: 'video',
            r_frame_rate: '30000/1001',
            disposition: { default: 1, forced: 0 },
          },
        ],
      }),
    );
    const json = summaryToJson(summary);
    const exported = JSON.parse(json);

    expect(exported.format.duration).toBe(0);
    expect(exported.format.size).toBe(10);
    expect(exported.format.filename).toBeNull();
    expect(exported.streams[0].r_frame_rate).toBeCloseTo(29.97002997, 8);
    expect(exported.streams[0].disposition).toEqual(['default']);
    expect(exported.streams[0].id).toBeUndefined();

    const filtered = buildSimplifiedSummary(summary, []);
    expect(filtered.streams).toEqual([]);
    expect(filtered.format.duration).toBe(0);
  });

  it('CSV 包含完整常用列、转义特殊字符并可指定缺失值文本', () => {
    const summary = parse(
      JSON.stringify({
        streams: [
          {
            index: 0,
            codec_type: 'subtitle',
            codec_name: 'subrip',
            tags: { language: 'chi', title: '首行\n"引号",逗号' },
            disposition: { forced: 1 },
          },
        ],
      }),
    );
    const csv = streamsToCsv(summary.streams, '未知');
    const [header, row] = csv.split('\r\n');

    expect(header?.split(',')).toEqual(
      expect.arrayContaining([
        'index',
        'codec_name',
        'width',
        'height',
        'r_frame_rate',
        'sample_rate',
        'channels',
        'language',
        'disposition',
        'tags',
      ]),
    );
    expect(row).toContain('subtitle');
    expect(row).toContain('forced');
    expect(row).toContain('language=chi');
    expect(row).toContain('""引号""');
    expect(row).toContain('未知');
    expect(streamsToCsv([])).toBe(header);
  });

  it('缺失值显示未知，数值 0 不被未知或空字符串吞掉', () => {
    expect(formatInteger(null)).toBe('未知');
    expect(formatInteger(0)).toBe('0');
    expect(formatDuration(null)).toBe('未知');
    expect(formatDuration(0)).toBe('0 s');
    expect(formatBytes(null)).toBe('未知');
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1048576)).toBe('1 MiB');
    expect(formatBitRate(null)).toBe('未知');
    expect(formatBitRate(0)).toBe('0 bps');
    expect(formatBitRate(1500000)).toBe('1.5 Mbps');
    expect(formatFrameRate(null)).toBe('未知');
    expect(formatFrameRate(0)).toBe('0 fps');
    expect(formatSampleRate(null, 'Unknown')).toBe('Unknown');
    expect(formatSampleRate(48000)).toBe('48,000 Hz');
  });
});
