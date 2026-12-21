import type { QcRule, QcSeverity, SubtitleFormatOption } from './utils/qc';

export const MAX_INPUT_CHARACTERS = 1_000_000;
export const MAX_FILE_BYTES = 2_000_000;
export const MAX_CUE_COUNT = 5_000;
export const INPUT_DEBOUNCE_MS = 300;
export const ISSUE_PAGE_SIZE = 500;

export const FORMAT_OPTIONS: Array<{ value: SubtitleFormatOption; label: string }> = [
  { value: 'auto', label: '自动识别' },
  { value: 'srt', label: 'SRT' },
  { value: 'vtt', label: 'WebVTT' },
];

export const SEVERITY_LABELS: Record<QcSeverity, string> = {
  error: '错误',
  warning: '警告',
  info: '提示',
};

export const RULE_LABELS: Record<QcRule, string> = {
  'invalid-time': '非法时间',
  'invalid-range': '时间区间错误',
  overlap: '时间重叠',
  'duration-short': '时长过短',
  'duration-long': '时长过长',
  'gap-small': '间隔过小',
  'cps-total': '整体 CPS 过高',
  'cps-line': '单行 CPS 过高',
  sequence: '序号不连续',
};

export const SAMPLE_SUBTITLE = `1
00:00:00,200 --> 00:00:00,700
这一条字幕非常短

3
00:00:00,760 --> 00:00:03,000
这一条与上一条间隔很小，而且序号不连续

4
00:00:02,500 --> 00:00:09,800
This cue contains far too many characters to read comfortably in the available time.

5
00:00:10,000 --> 00:00:12,000
<b>第二行较长的字幕 content</b>
短行`;
