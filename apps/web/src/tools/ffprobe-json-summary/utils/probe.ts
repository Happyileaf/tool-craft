export type ProbeTags = Record<string, string>;
export type ProbeDisposition = Record<string, boolean>;

export interface ProbeFormat {
  filename: string | null;
  formatName: string | null;
  formatLongName: string | null;
  duration: number | null;
  size: number | null;
  bitRate: number | null;
  tags: ProbeTags | null;
}

export interface ProbeStream {
  id: string;
  index: number | null;
  codecName: string | null;
  codecLongName: string | null;
  profile: string | null;
  codecType: string | null;
  width: number | null;
  height: number | null;
  pixFmt: string | null;
  rFrameRate: number | null;
  avgFrameRate: number | null;
  bitRate: number | null;
  duration: number | null;
  nbFrames: number | null;
  sampleRate: number | null;
  channels: number | null;
  channelLayout: string | null;
  language: string | null;
  disposition: ProbeDisposition | null;
  tags: ProbeTags | null;
}

export interface ProbeSummary {
  format: ProbeFormat;
  streams: ProbeStream[];
}

export const MAX_PROBE_INPUT_CHARS = 5_000_000;
export const MAX_PROBE_STREAMS = 5_000;
export const PROBE_STREAM_RENDER_LIMIT = 100;

export type ProbeParseErrorCode =
  | 'empty'
  | 'invalid-json'
  | 'invalid-root'
  | 'input-limit'
  | 'stream-limit';

export type ProbeParseResult =
  | { ok: true; summary: ProbeSummary }
  | {
      ok: false;
      code: ProbeParseErrorCode;
      error: string;
    };

export interface ProbeWorkerRequest {
  id: number;
  input: string;
}

export interface ProbeWorkerResponse {
  id: number;
  result?: ProbeParseResult;
  error?: string;
}

export interface StreamFilters {
  type: string;
  query: string;
}

export interface ProbeStreamGroup {
  type: string;
  streams: ProbeStream[];
}

export const ALL_STREAM_TYPES = 'all';

export const DEFAULT_STREAM_FILTERS: StreamFilters = {
  type: ALL_STREAM_TYPES,
  query: '',
};

export const STREAM_TYPE_ORDER = [
  'video',
  'audio',
  'subtitle',
  'data',
  'attachment',
  'unknown',
] as const;

const COMMON_STREAM_TAGS = [
  'language',
  'title',
  'handler_name',
  'vendor_id',
  'encoder',
  'creation_time',
  'comment',
  'description',
] as const;

const CSV_COLUMNS = [
  'index',
  'codec_type',
  'codec_name',
  'codec_long_name',
  'profile',
  'width',
  'height',
  'pix_fmt',
  'r_frame_rate',
  'avg_frame_rate',
  'bit_rate',
  'duration',
  'nb_frames',
  'sample_rate',
  'channels',
  'channel_layout',
  'language',
  'disposition',
  'tags',
] as const;

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readString(value: unknown): string | null {
  if (typeof value === 'string') {
    return value.trim() === '' ? null : value;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function readNumber(value: unknown, integer = false): number | null {
  if (value === null || value === undefined || typeof value === 'boolean') {
    return null;
  }

  const text = typeof value === 'string' ? value.trim() : value;
  if (text === '') return null;

  const number = typeof text === 'number' ? text : Number(text);
  if (!Number.isFinite(number) || number < 0) return null;
  if (integer && !Number.isInteger(number)) return null;
  return number;
}

export function parseFrameRate(value: unknown): number | null {
  if (typeof value !== 'string' || !value.includes('/')) {
    return readNumber(value);
  }

  const parts = value.split('/');
  if (parts.length !== 2) return null;

  const numerator = readNumber(parts[0]);
  const denominator = readNumber(parts[1]);
  if (numerator === null || denominator === null || denominator === 0) {
    return null;
  }
  return numerator / denominator;
}

function normalizeTags(value: unknown): ProbeTags | null {
  const record = asRecord(value);
  if (!record) return null;

  const tags: ProbeTags = {};
  for (const [key, rawValue] of Object.entries(record)) {
    const tagValue = readString(rawValue);
    if (tagValue !== null) tags[key] = tagValue;
  }
  return tags;
}

function normalizeDisposition(value: unknown): ProbeDisposition | null {
  const record = asRecord(value);
  if (!record) return null;

  const disposition: ProbeDisposition = {};
  for (const [key, rawValue] of Object.entries(record)) {
    disposition[key] =
      rawValue === 1 || rawValue === true || rawValue === '1';
  }
  return disposition;
}

function normalizeFormat(value: unknown): ProbeFormat {
  const format = asRecord(value) ?? {};
  return {
    filename: readString(format.filename),
    formatName: readString(format.format_name),
    formatLongName: readString(format.format_long_name),
    duration: readNumber(format.duration),
    size: readNumber(format.size),
    bitRate: readNumber(format.bit_rate),
    tags: normalizeTags(format.tags),
  };
}

function normalizeStream(value: unknown, position: number): ProbeStream | null {
  const stream = asRecord(value);
  if (!stream) return null;

  const tags = normalizeTags(stream.tags);
  return {
    id: `stream-${position}`,
    index: readNumber(stream.index, true),
    codecName: readString(stream.codec_name),
    codecLongName: readString(stream.codec_long_name),
    profile: readString(stream.profile),
    codecType: readString(stream.codec_type)?.toLowerCase() ?? null,
    width: readNumber(stream.width, true),
    height: readNumber(stream.height, true),
    pixFmt: readString(stream.pix_fmt),
    rFrameRate: parseFrameRate(stream.r_frame_rate),
    avgFrameRate: parseFrameRate(stream.avg_frame_rate),
    bitRate: readNumber(stream.bit_rate),
    duration: readNumber(stream.duration),
    nbFrames: readNumber(stream.nb_frames, true),
    sampleRate: readNumber(stream.sample_rate),
    channels: readNumber(stream.channels, true),
    channelLayout: readString(stream.channel_layout),
    language: readString(stream.language) ?? tags?.language ?? null,
    disposition: normalizeDisposition(stream.disposition),
    tags,
  };
}

export function parseProbeJson(input: string): ProbeParseResult {
  if (input.length > MAX_PROBE_INPUT_CHARS) {
    return {
      ok: false,
      code: 'input-limit',
      error: `Input exceeds the ${MAX_PROBE_INPUT_CHARS}-character limit`,
    };
  }

  if (input.trim() === '') {
    return { ok: false, code: 'empty', error: 'Input is empty' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch (error) {
    return {
      ok: false,
      code: 'invalid-json',
      error: error instanceof Error ? error.message : String(error),
    };
  }

  const root = asRecord(parsed);
  if (!root) {
    return {
      ok: false,
      code: 'invalid-root',
      error: 'The ffprobe JSON root must be an object',
    };
  }

  const rawStreams = Array.isArray(root.streams) ? root.streams : [];
  if (rawStreams.length > MAX_PROBE_STREAMS) {
    return {
      ok: false,
      code: 'stream-limit',
      error: `Report contains more than ${MAX_PROBE_STREAMS} streams`,
    };
  }

  const streams = rawStreams
    .map((stream, position) => normalizeStream(stream, position))
    .filter((stream): stream is ProbeStream => stream !== null);

  return {
    ok: true,
    summary: {
      format: normalizeFormat(root.format),
      streams,
    },
  };
}

export function activeDispositions(
  disposition: ProbeDisposition | null,
): string[] {
  if (!disposition) return [];
  return Object.entries(disposition)
    .filter(([, active]) => active)
    .map(([name]) => name);
}

export function commonStreamTags(tags: ProbeTags | null): ProbeTags | null {
  if (tags === null) return null;
  const common: ProbeTags = {};
  for (const key of COMMON_STREAM_TAGS) {
    if (tags[key] !== undefined) common[key] = tags[key];
  }
  return common;
}

function streamSearchText(stream: ProbeStream): string {
  return [
    stream.index,
    stream.codecName,
    stream.codecLongName,
    stream.profile,
    stream.codecType,
    stream.pixFmt,
    stream.channelLayout,
    stream.language,
    ...activeDispositions(stream.disposition),
    ...Object.entries(stream.tags ?? {}).flatMap(([key, value]) => [key, value]),
  ]
    .filter((value) => value !== null && value !== undefined)
    .join(' ')
    .toLowerCase();
}

export function filterStreams(
  streams: readonly ProbeStream[],
  filters: StreamFilters = DEFAULT_STREAM_FILTERS,
): ProbeStream[] {
  const query = filters.query.trim().toLowerCase();
  return streams.filter((stream) => {
    const typeMatches =
      filters.type === ALL_STREAM_TYPES ||
      (stream.codecType ?? 'unknown') === filters.type;
    return typeMatches && (query === '' || streamSearchText(stream).includes(query));
  });
}

export function streamType(stream: ProbeStream): string {
  return stream.codecType ?? 'unknown';
}

export function groupStreams(
  streams: readonly ProbeStream[],
): ProbeStreamGroup[] {
  const groups = new Map<string, ProbeStream[]>();
  for (const stream of streams) {
    const type = streamType(stream);
    const group = groups.get(type) ?? [];
    group.push(stream);
    groups.set(type, group);
  }

  return [...groups.entries()]
    .sort(([left], [right]) => {
      const leftIndex = STREAM_TYPE_ORDER.indexOf(
        left as (typeof STREAM_TYPE_ORDER)[number],
      );
      const rightIndex = STREAM_TYPE_ORDER.indexOf(
        right as (typeof STREAM_TYPE_ORDER)[number],
      );
      const normalizedLeft = leftIndex === -1 ? STREAM_TYPE_ORDER.length : leftIndex;
      const normalizedRight =
        rightIndex === -1 ? STREAM_TYPE_ORDER.length : rightIndex;
      return normalizedLeft - normalizedRight || left.localeCompare(right);
    })
    .map(([type, groupedStreams]) => ({ type, streams: groupedStreams }));
}

function trimFixed(value: number, digits: number): string {
  return value.toFixed(digits).replace(/\.?0+$/, '');
}

export function formatInteger(
  value: number | null,
  unknown = '未知',
): string {
  return value === null ? unknown : value.toLocaleString('en-US');
}

export function formatDuration(
  value: number | null,
  unknown = '未知',
): string {
  return value === null ? unknown : `${trimFixed(value, 3)} s`;
}

export function formatBytes(value: number | null, unknown = '未知'): string {
  if (value === null) return unknown;
  if (value < 1024) return `${trimFixed(value, 2)} B`;

  const units = ['KiB', 'MiB', 'GiB', 'TiB', 'PiB'];
  let scaled = value;
  let unit = 'B';
  for (const nextUnit of units) {
    scaled /= 1024;
    unit = nextUnit;
    if (scaled < 1024) break;
  }
  return `${trimFixed(scaled, 2)} ${unit}`;
}

export function formatBitRate(value: number | null, unknown = '未知'): string {
  if (value === null) return unknown;
  if (value < 1000) return `${trimFixed(value, 2)} bps`;

  const units = ['kbps', 'Mbps', 'Gbps', 'Tbps'];
  let scaled = value;
  let unit = 'bps';
  for (const nextUnit of units) {
    scaled /= 1000;
    unit = nextUnit;
    if (scaled < 1000) break;
  }
  return `${trimFixed(scaled, 2)} ${unit}`;
}

export function formatFrameRate(
  value: number | null,
  unknown = '未知',
): string {
  return value === null ? unknown : `${trimFixed(value, 3)} fps`;
}

export function formatSampleRate(
  value: number | null,
  unknown = '未知',
): string {
  return value === null ? unknown : `${formatInteger(value)} Hz`;
}

export function buildSimplifiedSummary(
  summary: ProbeSummary,
  streams: readonly ProbeStream[] = summary.streams,
) {
  return {
    format: {
      filename: summary.format.filename,
      format_name: summary.format.formatName,
      format_long_name: summary.format.formatLongName,
      duration: summary.format.duration,
      size: summary.format.size,
      bit_rate: summary.format.bitRate,
      tags: summary.format.tags,
    },
    streams: streams.map((stream) => ({
      index: stream.index,
      codec_name: stream.codecName,
      codec_long_name: stream.codecLongName,
      profile: stream.profile,
      codec_type: stream.codecType,
      width: stream.width,
      height: stream.height,
      pix_fmt: stream.pixFmt,
      r_frame_rate: stream.rFrameRate,
      avg_frame_rate: stream.avgFrameRate,
      bit_rate: stream.bitRate,
      duration: stream.duration,
      nb_frames: stream.nbFrames,
      sample_rate: stream.sampleRate,
      channels: stream.channels,
      channel_layout: stream.channelLayout,
      language: stream.language,
      disposition: activeDispositions(stream.disposition),
      tags: stream.tags,
    })),
  };
}

export function summaryToJson(
  summary: ProbeSummary,
  streams: readonly ProbeStream[] = summary.streams,
): string {
  return JSON.stringify(buildSimplifiedSummary(summary, streams), null, 2);
}

function csvCell(value: unknown): string {
  let text: string;
  if (value === null || value === undefined) {
    text = '';
  } else if (Array.isArray(value)) {
    text = value.join(';');
  } else if (typeof value === 'object') {
    text = Object.entries(value as Record<string, unknown>)
      .map(([key, tagValue]) => `${key}=${String(tagValue)}`)
      .join(';');
  } else {
    text = String(value);
  }
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function streamsToCsv(
  streams: readonly ProbeStream[],
  unknown = '',
): string {
  const rows = streams.map((stream) => {
    const values: Record<(typeof CSV_COLUMNS)[number], unknown> = {
      index: stream.index,
      codec_type: stream.codecType,
      codec_name: stream.codecName,
      codec_long_name: stream.codecLongName,
      profile: stream.profile,
      width: stream.width,
      height: stream.height,
      pix_fmt: stream.pixFmt,
      r_frame_rate: stream.rFrameRate,
      avg_frame_rate: stream.avgFrameRate,
      bit_rate: stream.bitRate,
      duration: stream.duration,
      nb_frames: stream.nbFrames,
      sample_rate: stream.sampleRate,
      channels: stream.channels,
      channel_layout: stream.channelLayout,
      language: stream.language,
      disposition: activeDispositions(stream.disposition),
      tags: stream.tags,
    };
    return CSV_COLUMNS.map((column) => {
      const value = values[column];
      if (value === null || value === undefined || value === '') {
        return csvCell(unknown);
      }
      return csvCell(value);
    }).join(',');
  });

  return [CSV_COLUMNS.join(','), ...rows].join('\r\n');
}

export function formatNullableText(value: string | null, unknown = '未知'): string {
  return value ?? unknown;
}
