/**
 * 中英文标点与排版规范化转换器工具内常量
 */

/** 规范化规则标识 */
export enum NormalizeRuleEnum {
  /** 直引号配对为弯引号 */
  QUOTES = 'quotes',
  /** 连字符替换为 en/em dash */
  DASHES = 'dashes',
  /** 连续点号替换为省略号 */
  ELLIPSIS = 'ellipsis',
  /** 重复标点压缩 */
  REPEATED = 'repeated',
  /** 中英文交界补空格 */
  CJK_SPACING = 'cjkSpacing',
  /** 英文句首字母大写 */
  CAPITALIZE = 'capitalize',
}

/** 各规则中文标签，用于开关与统计表 */
export const RULE_LABELS: Record<NormalizeRuleEnum, string> = {
  [NormalizeRuleEnum.QUOTES]: '直引号配对弯引号',
  [NormalizeRuleEnum.DASHES]: '连字符转破折号',
  [NormalizeRuleEnum.ELLIPSIS]: '连续点号转省略号',
  [NormalizeRuleEnum.REPEATED]: '重复标点清理',
  [NormalizeRuleEnum.CJK_SPACING]: '中英文交界空格',
  [NormalizeRuleEnum.CAPITALIZE]: '英文句首大写',
};

/** 规则开关集合（全开；句首大写默认关） */
export interface NormalizeOptions {
  [NormalizeRuleEnum.QUOTES]: boolean;
  [NormalizeRuleEnum.DASHES]: boolean;
  [NormalizeRuleEnum.ELLIPSIS]: boolean;
  [NormalizeRuleEnum.REPEATED]: boolean;
  [NormalizeRuleEnum.CJK_SPACING]: boolean;
  [NormalizeRuleEnum.CAPITALIZE]: boolean;
}

/** 默认规则开关：除句首大写外全部启用 */
export const DEFAULT_OPTIONS: NormalizeOptions = {
  [NormalizeRuleEnum.QUOTES]: true,
  [NormalizeRuleEnum.DASHES]: true,
  [NormalizeRuleEnum.ELLIPSIS]: true,
  [NormalizeRuleEnum.REPEATED]: true,
  [NormalizeRuleEnum.CJK_SPACING]: true,
  [NormalizeRuleEnum.CAPITALIZE]: false,
};

/** 规则复选框选项（按展示顺序） */
export const RULE_CHECK_OPTIONS = (
  Object.values(NormalizeRuleEnum) as NormalizeRuleEnum[]
).map((rule) => ({ label: RULE_LABELS[rule], value: rule }));

/** 首屏示例文本，覆盖引号、破折号、省略号、重复标点与中英文交界 */
export const DEFAULT_SAMPLE =
  'He said "hello" and wrote: wait... Hello!!! a---b 你好world  你好 world';
