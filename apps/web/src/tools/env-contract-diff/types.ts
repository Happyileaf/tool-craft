export type EnvSide = 'template' | 'current';

export type IssueCategory = 'missing' | 'extra' | 'empty' | 'duplicate' | 'invalid';

export type IssueStatus =
  | 'missing'
  | 'extra'
  | 'template-empty'
  | 'current-empty'
  | 'both-empty'
  | 'duplicate'
  | 'invalid';

export type ParseErrorCode = 'missing-equals' | 'invalid-key' | 'invalid-value';

export interface EnvDefinition {
  key: string;
  line: number;
  isEmpty: boolean;
}

export interface EnvParseError {
  line: number;
  code: ParseErrorCode;
}

export interface ParsedEnvSide {
  definitions: EnvDefinition[];
  errors: EnvParseError[];
}

export interface EnvIssue {
  key: string | null;
  category: IssueCategory;
  status: IssueStatus;
  side: EnvSide | 'both';
  /** 与当前问题相关的模板行号；不包含变量值。 */
  templateLines: number[];
  /** 与当前问题相关的当前配置行号；不包含变量值。 */
  currentLines: number[];
  /** 仅 invalid 行使用，表示通用解析错误原因。 */
  errorCode?: ParseErrorCode;
}

export interface EnvDiffStats {
  missing: number;
  extra: number;
  empty: number;
  duplicate: number;
  invalid: number;
  common: number;
}

export interface EnvDiffReport {
  stats: EnvDiffStats;
  issues: EnvIssue[];
  template: {
    definitionCount: number;
    keyCount: number;
    errorCount: number;
  };
  current: {
    definitionCount: number;
    keyCount: number;
    errorCount: number;
  };
}

export interface AnalyzeEnvInput {
  template: string;
  current: string;
}

export type IssueFilter = 'all' | IssueCategory;
