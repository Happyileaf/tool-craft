import type { LayoutId } from './utils/layouts';

/** 布局下拉选项：value 与 LayoutId 对应 */
export interface LayoutOption {
  label: string;
  value: LayoutId;
}

/** 三种固定布局的展示名 */
export const LAYOUT_OPTIONS: LayoutOption[] = [
  { label: 'QWERTY（US 标准）', value: 'qwerty' },
  { label: 'Dvorak（标准 US）', value: 'dvorak' },
  { label: 'AZERTY（法语）', value: 'azerty' },
];

/** 布局标识到展示名的映射，用于警告文案 */
export const LAYOUT_LABELS: Record<LayoutId, string> = {
  qwerty: 'QWERTY',
  dvorak: 'Dvorak',
  azerty: 'AZERTY',
};

/** 示例：QWERTY 肌肉记忆打到 Dvorak 系统上的误击文本（想打 hello） */
export const QWERTY_DVORAK_SAMPLE = 'jdpps';

/** 示例：QWERTY 肌肉记忆打到 AZERTY 系统上的误击文本（想打 awertym !@#） */
export const QWERTY_AZERTY_SAMPLE = 'qzerty, 123';

/** 工具首次载入时填入的默认输入 */
export const DEFAULT_INPUT = QWERTY_DVORAK_SAMPLE;

/** 默认的实际系统布局与“本以为”布局 */
export const DEFAULT_ACTUAL_LAYOUT: LayoutId = 'dvorak';
export const DEFAULT_INTENDED_LAYOUT: LayoutId = 'qwerty';
