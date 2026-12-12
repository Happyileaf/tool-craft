/**
 * JSDoc / TSDoc 文档注释块生成与解析纯函数模块。
 *
 * 覆盖两类确定性转换：
 *   1. 从函数 / 方法签名（含 TypeScript 类型与可选 / 剩余参数）解析出
 *      函数名、参数（名称、类型、是否可选、默认值、是否剩余）与返回类型，
 *      再据此生成标准 JSDoc / TSDoc 注释块（@param / @returns / @typedef 友好）。
 *   2. 从现有注释块文本解析出描述、@param、@returns、@template、@deprecated
 *      等标准标签，供结构化查看与回填。
 *
 * 仅处理常见、可确定的签名形态，不追求完整 JS/TS 语法覆盖；无法识别时返回诊断。
 * 所有函数均为确定性纯函数，不依赖浏览器 API。
 */

/** 解析出的单个参数 */
export interface ParsedParam {
  /** 参数名（不含 ... 与 ? 标记） */
  name: string;
  /** 标注类型，缺省为通用类型 */
  type: string;
  /** 是否可选（name? 或带默认值） */
  optional: boolean;
  /** 是否为剩余参数 ...rest */
  rest: boolean;
  /** 默认值原文（无则为 null） */
  defaultValue: string | null;
}

/** 函数签名解析结果 */
export interface ParsedSignature {
  /** 函数名，匿名函数为 null */
  name: string | null;
  /** 是否为异步函数 */
  isAsync: boolean;
  /** 参数列表 */
  params: ParsedParam[];
  /** 返回类型原文；无显式标注为 null */
  returnType: string | null;
  /** 泛型类型参数 <T, U> 原文，无则为 null */
  typeParams: string[];
}

/** 注释块中的单个标签 */
export interface DocTag {
  /** 标签名，不含 @，如 param、returns */
  tag: string;
  /** 标签后的主体文本（@param 已剥离名称与类型） */
  text: string;
  /** @param 的参数名（含可选标记），其余为 null */
  paramName: string | null;
  /** @param 花括号内类型，其余为 null */
  paramType: string | null;
}

/** 注释块解析结果 */
export interface ParsedDocblock {
  /** 去掉标签后的主体描述（首段） */
  description: string;
  /** 结构化标签 */
  tags: DocTag[];
}

/** 解析诊断容器 */
export interface SignatureResult {
  signature: ParsedSignature | null;
  errors: string[];
}

/** 缺省参数类型 */
const DEFAULT_PARAM_TYPE = '*';
/** 缺省返回类型 */
const DEFAULT_RETURN_TYPE = 'void';

/**
 * 从函数 / 方法签名中解析名称、参数、返回类型与泛型。
 *
 * 支持 `function name(...)`、`async function name(...)`、箭头函数
 * `const name = (...) =>`、方法简写 `name(...) {...}` 等常见形态。
 */
export function parseSignature(input: string): SignatureResult {
  const errors: string[] = [];
  const source = input.trim();
  if (source === '') {
    return { signature: null, errors: ['请输入函数签名'] };
  }

  const isAsync = /\basync\b/.test(source);

  // 泛型类型参数：函数名或括号前的 <...>（非比较运算符场景，取首个平衡尖括号）
  const typeParams = extractTypeParameters(source);

  // 定位第一组平衡圆括号作为参数列表
  const openParen = source.indexOf('(');
  if (openParen === -1) {
    return { signature: null, errors: ['未找到参数列表圆括号 ( )'] };
  }
  const closeParen = matchParen(source, openParen);
  if (closeParen === -1) {
    return { signature: null, errors: ['参数列表括号不配对'] };
  }

  const name = extractFunctionName(source, openParen);
  const params = splitTopLevel(source.slice(openParen + 1, closeParen))
    .map((part) => part.trim())
    .filter((part) => part !== '')
    .map(parseParam);

  const returnType = extractReturnType(source, closeParen);

  if (name === null) {
    errors.push('未能识别函数名（按匿名函数处理）');
  }

  return {
    signature: { name, isAsync, params, returnType, typeParams },
    errors,
  };
}

/** 提取平衡尖括号内的泛型类型参数名称列表，如 <T, U extends X> → ['T', 'U extends X'] */
function extractTypeParameters(source: string): string[] {
  const lt = source.indexOf('<');
  if (lt === -1) {
    return [];
  }
  // 仅当尖括号出现在参数括号之前（函数名后）才视为类型参数
  const paren = source.indexOf('(');
  if (paren !== -1 && lt > paren) {
    return [];
  }
  const gt = matchAngle(source, lt);
  if (gt === -1) {
    return [];
  }
  const inner = source.slice(lt + 1, gt);
  return splitTopLevel(inner)
    .map((part) => part.trim())
    .filter((part) => part !== '');
}

/** 匹配与开圆括号配对的闭括号位置，忽略嵌套与字符串 */
function matchParen(source: string, openIndex: number): number {
  let depth = 0;
  for (let i = openIndex; i < source.length; i += 1) {
    const ch = source.charAt(i);
    if (ch === '(') {
      depth += 1;
    } else if (ch === ')') {
      depth -= 1;
      if (depth === 0) {
        return i;
      }
    }
  }
  return -1;
}

/** 匹配平衡尖括号，考虑嵌套泛型 Array<Array<T>> */
function matchAngle(source: string, openIndex: number): number {
  let depth = 0;
  for (let i = openIndex; i < source.length; i += 1) {
    const ch = source.charAt(i);
    if (ch === '<') {
      depth += 1;
    } else if (ch === '>') {
      depth -= 1;
      if (depth === 0) {
        return i;
      }
    }
  }
  return -1;
}

/** 按顶层逗号拆分，忽略圆括号、方括号、花括号与尖括号嵌套 */
function splitTopLevel(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charAt(i);
    if (ch === '(' || ch === '[' || ch === '{' || ch === '<') {
      depth += 1;
    } else if (ch === ')' || ch === ']' || ch === '}' || ch === '>') {
      depth = Math.max(0, depth - 1);
    }
    if (ch === ',' && depth === 0) {
      parts.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim() !== '') {
    parts.push(current);
  }
  return parts;
}

/** 从开括号前的文本识别函数名 */
function extractFunctionName(source: string, openParen: number): string | null {
  const head = source.slice(0, openParen);
  // function [name] / async function [name]
  const functionMatch = head.match(/function\s+([A-Za-z_$][\w$]*)\s*$/);
  if (functionMatch && functionMatch[1]) {
    return functionMatch[1];
  }
  // const/let/var name = / 箭头函数
  const arrowMatch = head.match(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:<[^>]*>\s*)?$/);
  if (arrowMatch && arrowMatch[1]) {
    return arrowMatch[1];
  }
  // 对象方法 / class 方法简写：以 name 结尾（去掉可能的泛型）
  const methodMatch = head.replace(/<[^>]*>\s*$/, '').match(/([A-Za-z_$][\w$]*)\s*$/);
  if (methodMatch && methodMatch[1] && !['function', 'async', 'const', 'let', 'var'].includes(methodMatch[1])) {
    return methodMatch[1];
  }
  return null;
}

/** 解析单个参数声明，如 name: string = 'x'、opts?: T、...rest: number[] */
function parseParam(raw: string): ParsedParam {
  let text = raw.trim();
  const rest = text.startsWith('...');
  if (rest) {
    text = text.slice(3).trim();
  }

  let defaultValue: string | null = null;
  const eq = findTopLevelEquals(text);
  if (eq !== -1) {
    defaultValue = text.slice(eq + 1).trim();
    text = text.slice(0, eq).trim();
  }

  let name = text;
  let type = DEFAULT_PARAM_TYPE;
  let optional = false;

  const colon = findTopLevelColon(text);
  if (colon !== -1) {
    name = text.slice(0, colon).trim();
    type = text.slice(colon + 1).trim();
  }

  if (name.endsWith('?')) {
    optional = true;
    name = name.slice(0, -1).trim();
  }
  // 带默认值的参数天然可选
  if (defaultValue !== null) {
    optional = true;
  }

  return { name, type: type || DEFAULT_PARAM_TYPE, optional, rest, defaultValue };
}

/** 找顶层赋值号（避开嵌套泛型 / 对象类型内的 =） */
function findTopLevelEquals(text: string): number {
  let depth = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charAt(i);
    if ('([{<'.includes(ch)) {
      depth += 1;
    } else if (')]}>'.includes(ch)) {
      depth -= 1;
    } else if (ch === '=' && depth === 0 && text.charAt(i + 1) !== '>' && text.charAt(i - 1) !== '=') {
      return i;
    }
  }
  return -1;
}

/** 找顶层类型冒号（避开嵌套括号） */
function findTopLevelColon(text: string): number {
  let depth = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charAt(i);
    if ('([{<'.includes(ch)) {
      depth += 1;
    } else if (')]}>'.includes(ch)) {
      depth -= 1;
    } else if (ch === ':' && depth === 0) {
      return i;
    }
  }
  return -1;
}

/** 从闭括号之后提取返回类型（: Type 或 => Type），无标注返回 null */
function extractReturnType(source: string, closeParen: number): string | null {
  const tail = source.slice(closeParen + 1);
  // 箭头函数：) => Type 或 ): Type
  const colonMatch = tail.match(/^\s*(?:=>)?\s*:\s*([^={;]+?)\s*(=>|$|{)/);
  if (colonMatch && colonMatch[1]) {
    return colonMatch[1].trim();
  }
  // 箭头函数无类型：) => { 或 ) => expr
  if (/^\s*=>/.test(tail)) {
    return null;
  }
  return null;
}

export interface GenerateOptions {
  /** 主体描述，留空则用占位 */
  description?: string;
  /** 是否输出 TSDoc 风格（默认与 JSDoc 一致，仅标签细节微调） */
  tsdoc?: boolean;
  /** 缩进空格数，默认 0（顶格） */
  indent?: number;
}

/**
 * 依据解析出的签名生成 JSDoc / TSDoc 注释块文本。
 */
export function generateDocblock(signature: ParsedSignature, options: GenerateOptions = {}): string {
  const indent = ' '.repeat(options.indent ?? 0);
  const description = options.description?.trim() || 'TODO: 补充函数说明';
  const lines: string[] = [];
  lines.push(`${indent}/**`);
  lines.push(`${indent} * ${description}`);

  for (const typeParam of signature.typeParams) {
    const typeName = typeParam.split(/\s+extends\s+|\s+/)[0];
    lines.push(`${indent} * @template ${typeName}`);
  }

  for (const param of signature.params) {
    const label = `${param.rest ? '...' : ''}${param.name}${param.optional ? '?' : ''}`;
    lines.push(`${indent} * @param {${param.type}} ${label} - TODO: 描述参数 \`${param.name}\``);
  }

  const returnType = signature.returnType ?? (signature.isAsync ? 'Promise' : DEFAULT_RETURN_TYPE);
  if (returnType !== 'void' && returnType !== 'undefined') {
    lines.push(`${indent} * @returns {${returnType}} TODO: 描述返回值`);
  }

  lines.push(`${indent} */`);
  return lines.join('\n');
}

/** 解析现有 JSDoc / TSDoc 注释块（可带或不带外层 /** */
export function parseDocblock(input: string): ParsedDocblock {
  // 去掉 /** ... */ 外壳与每行的 * 前缀
  const stripped = input
    .replace(/^\s*\/\*\*/, '')
    .replace(/\*\/\s*$/, '')
    .split('\n')
    .map((line) => line.replace(/^\s*\*\s?/, ''))
    .join('\n')
    .trim();

  const descriptionLines: string[] = [];
  const tags: DocTag[] = [];
  let current: DocTag | null = null;

  for (const line of stripped.split('\n')) {
    const tagMatch = line.match(/^@([A-Za-z]+)\s*(.*)$/);
    if (tagMatch) {
      if (current) {
        tags.push(current);
      }
      const tag = tagMatch[1] as string;
      const rest = tagMatch[2] ?? '';
      current = buildTag(tag, rest);
    } else if (current) {
      // 标签的续行并入上一个标签文本
      current.text = `${current.text} ${line}`.trim();
    } else {
      descriptionLines.push(line);
    }
  }
  if (current) {
    tags.push(current);
  }

  return { description: descriptionLines.join('\n').trim(), tags };
}

/** 把标签主体解析为结构化 DocTag */
function buildTag(tag: string, rest: string): DocTag {
  if (tag === 'param' || tag === 'arg' || tag === 'argument') {
    // 形态：{Type} [name] - desc 或 {Type} name desc
    const typeMatch = rest.match(/^\{([^}]*)\}\s*(.*)$/);
    const type = typeMatch?.[1] ?? null;
    const remainder = typeMatch ? (typeMatch[2] ?? '') : rest;
    const nameMatch = remainder.match(/^(\[?[A-Za-z_$][\w$.]*\]?|\.\.\.[A-Za-z_$][\w$]*)\s*-?\s*(.*)$/);
    const paramName = nameMatch?.[1] ?? null;
    const text = nameMatch?.[2]?.trim() ?? remainder.trim();
    return { tag: 'param', text, paramName, paramType: type };
  }
  if (tag === 'returns' || tag === 'return') {
    const typeMatch = rest.match(/^\{([^}]*)\}\s*(.*)$/);
    return {
      tag: 'returns',
      text: typeMatch?.[2]?.trim() ?? rest.trim(),
      paramName: null,
      paramType: typeMatch?.[1] ?? null,
    };
  }
  return { tag, text: rest.trim(), paramName: null, paramType: null };
}
