import type { LanguageEnum } from '@/lib/i18n';
import type { JsonRpcMessageKind } from './utils/validator';

const zh = {
  pureLocal: '纯本地结构校验 · 不执行方法 · 不关联请求 · 不发起网络请求',
  inputTitle: 'JSON-RPC 2.0 消息',
  inputHint: '支持单个对象或非空数组；批量成员按数组下标定位。空白输入不会报错。',
  placeholder: '粘贴一条 JSON-RPC 请求、通知、响应，或一个批量数组…',
  loadSample: '载入合法批量样例',
  clear: '清空',
  copyReport: '复制 JSON 报告',
  copySuccess: '校验报告已复制',
  copyFailed: '复制失败，请检查浏览器剪贴板权限后重试。',
  inputAria: 'JSON-RPC 消息 JSON 输入',
  resultsTitle: '校验结果',
  emptyInput: '输入 JSON 后，这里会显示消息类型计数、错误和警告。',
  valid: '结构有效',
  invalid: '存在错误',
  warningOnly: '无错误，有警告',
  errorAlert: (errors: number, warnings: number) =>
    `发现 ${errors} 个 error、${warnings} 个 warning；请根据 JSON Pointer 定位问题。`,
  validAlert: (warnings: number) =>
    warnings > 0 ? `核心结构有效；另有 ${warnings} 个 warning。` : '未发现结构问题。',
  stats: {
    request: '请求',
    notification: '通知',
    response: '成功响应',
    'error-response': '错误响应',
    errors: 'Error',
    warnings: 'Warning',
  } satisfies Record<JsonRpcMessageKind | 'errors' | 'warnings', string>,
  document: (kind: 'single' | 'batch' | null): string =>
    kind === 'batch' ? '批量文档' : kind === 'single' ? '单条 / 顶层值' : '尚无文档',
  issuesTitle: '问题清单',
  noIssues: '没有 error 或 warning。',
  severity: '级别',
  pointer: 'JSON Pointer',
  message: '说明',
  warningsDoNotInvalidate:
    '未知扩展字段仅产生 warning；method 建议非空，数字 id 建议避免小数。params 和 result 内部的任意 JSON 不做递归字段限制。',
  messagesTitle: '可识别的有效消息',
  messagesEmpty: '暂无可计入的有效消息。',
  batchIndex: '数组下标',
  kind: '消息类型',
  scopeTitle: '校验范围',
  scopeDescription:
    '检查 jsonrpc、method/params/id、result/error 互斥、error.code/message/data、顶层与批量结构。只做结构校验，不检查传输、权限、方法是否存在，也不根据 id 关联请求与响应。',
};

const en: typeof zh = {
  pureLocal: 'Local structural validation · no method execution · no request correlation · no network requests',
  inputTitle: 'JSON-RPC 2.0 messages',
  inputHint:
    'Accepts one object or a non-empty array. Batch members are located by array index. Blank input is not an error.',
  placeholder: 'Paste a request, notification, response, or batch array…',
  loadSample: 'Load valid batch example',
  clear: 'Clear',
  copyReport: 'Copy JSON report',
  copySuccess: 'Validation report copied',
  copyFailed: 'Copy failed. Check browser clipboard permission and try again.',
  inputAria: 'JSON-RPC message JSON input',
  resultsTitle: 'Validation result',
  emptyInput: 'Enter JSON to see message counts, errors, and warnings.',
  valid: 'Structurally valid',
  invalid: 'Errors found',
  warningOnly: 'No errors; warnings present',
  errorAlert: (errors: number, warnings: number) =>
    `${errors} error(s), ${warnings} warning(s). Use the JSON Pointer column to locate each issue.`,
  validAlert: (warnings: number) =>
    warnings > 0 ? `Core structure is valid, with ${warnings} warning(s).` : 'No structural issues found.',
  stats: {
    request: 'Requests',
    notification: 'Notifications',
    response: 'Success responses',
    'error-response': 'Error responses',
    errors: 'Error',
    warnings: 'Warning',
  },
  document: (kind: 'single' | 'batch' | null): string =>
    kind === 'batch' ? 'Batch document' : kind === 'single' ? 'Single / top-level value' : 'No document yet',
  issuesTitle: 'Issues',
  noIssues: 'No errors or warnings.',
  severity: 'Severity',
  pointer: 'JSON Pointer',
  message: 'Description',
  warningsDoNotInvalidate:
    'Unknown extension fields produce warnings only. method should be non-empty and numeric ids should avoid fractions. Arbitrary JSON inside params and result is not recursively restricted.',
  messagesTitle: 'Recognized valid messages',
  messagesEmpty: 'No valid messages to count yet.',
  batchIndex: 'Array index',
  kind: 'Message type',
  scopeTitle: 'Scope',
  scopeDescription:
    'Checks jsonrpc, method/params/id, result/error exclusivity, error.code/message/data, and top-level/batch structure. This is structural validation only: no transport, authorization, method lookup, or request/response id correlation.',
};

const messages: Record<LanguageEnum, typeof zh> = { zh, en };

export function getToolMessages(language: LanguageEnum): typeof zh {
  return messages[language] ?? zh;
}
