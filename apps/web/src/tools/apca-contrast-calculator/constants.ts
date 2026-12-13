/** 默认文字色（近黑） */
export const DEFAULT_TEXT_COLOR = '#1a1a1a';

/** 默认背景色（近白） */
export const DEFAULT_BACKGROUND_COLOR = '#ffffff';

/** 一组预设的文字 / 背景配色，便于快速切换对照 */
export const COLOR_PRESETS: { label: string; text: string; background: string }[] = [
  { label: '黑字白底', text: '#000000', background: '#ffffff' },
  { label: '白字黑底', text: '#ffffff', background: '#000000' },
  { label: '中灰文字 / 白底', text: '#888888', background: '#ffffff' },
  { label: '品牌蓝 / 白底', text: '#0a7ebb', background: '#ffffff' },
];
