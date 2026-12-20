/** 支持的 DTMF 按键集合 */
export const DTMF_KEYS = [
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  'A',
  'B',
  'C',
  'D',
  '*',
  '#',
] as const;

/** 单个 DTMF 按键 */
export type DtmfKey = (typeof DTMF_KEYS)[number];

/** 每键发声时长下限（ms） */
export const MIN_TONE_MS = 40;

/** 每键发声时长上限（ms） */
export const MAX_TONE_MS = 1000;

/** 键间静音时长下限（ms） */
export const MIN_GAP_MS = 0;

/** 键间静音时长上限（ms） */
export const MAX_GAP_MS = 1000;

/** 最多允许的按键数量，避免生成过大的音频缓冲区 */
export const MAX_DTMF_KEYS = 500;

/** 可选采样率（Hz） */
export const SAMPLE_RATE_OPTIONS = [8000, 16000, 44100, 48000] as const;

/** 默认采样率（Hz），适合电话频段且文件较小 */
export const DEFAULT_SAMPLE_RATE = 8000;

/** 默认每键发声时长（ms） */
export const DEFAULT_TONE_MS = 160;

/** 默认键间静音时长（ms） */
export const DEFAULT_GAP_MS = 80;

/** 默认音量（0–1） */
export const DEFAULT_VOLUME = 0.35;

/** WAV 导出 MIME 类型 */
export const WAV_MIME_TYPE = 'audio/wav';

/** 默认样例：覆盖全部 16 个按键，空格仅作分隔、不会发声 */
export const DEFAULT_SAMPLE_INPUT = '123A 456B 789C *0#D';
