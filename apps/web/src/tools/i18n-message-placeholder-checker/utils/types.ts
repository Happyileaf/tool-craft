import type { SourcePosition } from './locations';

export type IssueSeverity = 'error' | 'warning';

export type IssueCategory = 'structure' | 'languages' | 'keys' | 'empty' | 'placeholders';

export type IssueCode =
  | 'input-too-large'
  | 'too-many-keys'
  | 'too-many-languages'
  | 'json-parse'
  | 'root-type'
  | 'unsupported-value'
  | 'empty-value'
  | 'missing-key'
  | 'extra-key'
  | 'placeholder-mismatch'
  | 'language-label-required'
  | 'duplicate-language'
  | 'language-required'
  | 'base-unavailable';

export interface MessageLocation extends Partial<SourcePosition> {
  /** RFC 6901 JSON Pointer；消息键对应 /escapedKey。 */
  pointer: string;
}

export interface PlaceholderInfo {
  /** 用于比较的稳定身份，包含格式类别、名称/位置及必要的类型信息。 */
  signature: string;
  /** 原文中的完整 token。 */
  token: string;
  kind: 'double-brace' | 'brace' | 'printf';
  /** 命名参数名；位置型 printf 使用数字字符串。 */
  name: string;
  /** 同一消息中该签名出现的次数。 */
  count: number;
}

export interface LanguageInput {
  language: string;
  json: string;
}

export interface CheckOptions {
  baseLanguage?: string;
  maxInputBytes?: number;
  maxKeys?: number;
}

export interface Issue {
  code: IssueCode;
  category: IssueCategory;
  severity: IssueSeverity;
  message: string;
  language?: string;
  targetLanguage?: string;
  key?: string;
  pointer: string;
  line?: number;
  column?: number;
  /** 顶层 line/column 实际所属语言；目标键缺失时可能是基准语言。 */
  locationLanguage?: string;
  /** 该 key 在各已解析语言中的位置；缺失或根文档无效的语言为 null。 */
  locations?: Record<string, MessageLocation | null>;
  missingPlaceholders?: string[];
  extraPlaceholders?: string[];
  /** 原生 JSON 解析错误等技术细节。 */
  detail?: string;
  /** 触发保护时的上限。 */
  limit?: number;
  /** 实际键数、语言数、重复次数或输入序号。 */
  count?: number;
  valueType?: 'object' | 'array';
  /** 各语言去重后的占位符原文，不包含消息正文。 */
  placeholders?: Record<string, string[]>;
}

export type LanguageStatus = 'empty' | 'valid' | 'invalid';

export interface LanguageCheck {
  language: string;
  status: LanguageStatus;
  /** 顶层键数；根对象无效或输入为空时为 0。 */
  keyCount: number;
  /** 字符串消息数，只有这些值参与占位符提取。 */
  stringValueCount: number;
  emptyValueCount: number;
  errorCount: number;
  warningCount: number;
}

export interface CheckStats {
  /** 非空白输入的语言数。 */
  activeLanguages: number;
  /** 顶层为对象的语言数，包括含不支持值的对象。 */
  parsedLanguages: number;
  /** 基准语言中的顶层键数。 */
  baseKeys: number;
  /** 所有语言顶层键的并集大小。 */
  unionKeys: number;
  missingKeys: number;
  extraKeys: number;
  emptyValues: number;
  placeholderMismatches: number;
  errors: number;
  warnings: number;
}

export type CheckStatus = 'empty' | 'valid' | 'warning' | 'invalid';

export interface CheckResult {
  status: CheckStatus;
  baseLanguage?: string;
  languages: LanguageCheck[];
  issues: Issue[];
  stats: CheckStats;
  limits: {
    maxInputBytes: number;
    maxKeys: number;
  };
}
