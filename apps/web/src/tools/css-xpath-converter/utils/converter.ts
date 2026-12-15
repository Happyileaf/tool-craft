/**
 * CSS 选择器 ↔ XPath 双向转换（仅覆盖可稳定等价的常用子集）。
 * 纯字符串规则，不依赖 DOM，固定输入 -> 固定输出。
 */

export interface ConvertSuccess {
  ok: true;
  result: string;
}

export interface ConvertFailure {
  ok: false;
  /** 面向用户的错误原因 */
  error: string;
  /** 触发错误的词法片段，便于定位 */
  token?: string;
}

export type ConvertResult = ConvertSuccess | ConvertFailure;

const fail = (error: string, token?: string): ConvertFailure => ({ ok: false, error, token });
const ok = (result: string): ConvertSuccess => ({ ok: true, result });

/** 支持的结构伪类 */
const NTH_PSEUDO = new Set(['first-child', 'last-child', 'nth-child']);

/* ------------------------------------------------------------------ *
 * Tokenizer：把 CSS 选择器拆成「组合器 + 简单选择器序列」的 token 流
 * ------------------------------------------------------------------ */

type Combinator = ' ' | '>' | '+' | '~';

interface SimpleSelector {
  tag: string;
  id?: string;
  classes: string[];
  attributes: Array<{ name: string; op?: string; value?: string }>;
  pseudos: Array<{ name: string; arg?: string }>;
}

interface CssToken {
  combinator: Combinator;
  selector: SimpleSelector;
}

const PSEUDO_UNSUPPORTED = new Set([
  'hover', 'focus', 'active', 'visited', 'link', 'checked', 'disabled', 'enabled',
  'required', 'optional', 'valid', 'invalid', 'empty', 'root', 'not', 'is', 'where',
  'has', 'nth-of-type', 'first-of-type', 'last-of-type', 'only-child', 'only-of-type',
]);

function parseSimpleSequence(raw: string): SimpleSelector | { error: string; token?: string } {
  const selector: SimpleSelector = { tag: '*', classes: [], attributes: [], pseudos: [] };
  let i = 0;

  // 开头的标签名 / 通配符
  const tagMatch = /^[a-zA-Z][\w-]*|^\*/.exec(raw);
  if (tagMatch) {
    selector.tag = tagMatch[0];
    i = tagMatch[0].length;
  }

  while (i < raw.length) {
    const ch = raw[i];
    if (ch === '#') {
      const m = /#([\w-]+)/.exec(raw.slice(i));
      if (!m || !m[1]) return { error: 'ID 选择器名称不合法', token: raw.slice(i) };
      if (selector.id) return { error: '一个选择器序列不能包含多个 ID', token: m[1] };
      selector.id = m[1];
      i += m[0].length;
    } else if (ch === '.') {
      const m = /\.([\w-]+)/.exec(raw.slice(i));
      if (!m || !m[1]) return { error: '类选择器名称不合法', token: raw.slice(i) };
      selector.classes.push(m[1]);
      i += m[0].length;
    } else if (ch === '[') {
      const close = raw.indexOf(']', i);
      if (close === -1) return { error: '属性选择器缺少闭合的 ]', token: raw.slice(i) };
      const inner = raw.slice(i + 1, close).trim();
      const attr = parseAttribute(inner);
      if ('error' in attr) return attr;
      selector.attributes.push(attr);
      i = close + 1;
    } else if (ch === ':') {
      const rest = raw.slice(i + 1);
      const m = /^([\w-]+)(?:\(([^)]*)\))?/.exec(rest);
      if (!m || !m[1]) return { error: '伪类语法不合法', token: rest };
      const name = m[1];
      if (PSEUDO_UNSUPPORTED.has(name) || raw[i + 1] === ':') {
        return { error: `暂不支持的伪类/伪元素：${raw[i + 1] === ':' ? '::' + name : ':' + name}`, token: name };
      }
      if (!NTH_PSEUDO.has(name)) {
        return { error: `暂不支持的伪类：:${name}`, token: name };
      }
      selector.pseudos.push({ name, arg: m[2]?.trim() });
      i += 1 + m[0].length;
    } else {
      return { error: `无法识别的选择器片段：${ch}`, token: ch };
    }
  }
  return selector;
}

function parseAttribute(inner: string): { name: string; op?: string; value?: string } | { error: string; token?: string } {
  const m = /^([\w-]+)\s*(?:([~^$*|]?=)\s*("([^"]*)"|'([^']*)'|[^\s"']+))?$/.exec(inner);
  if (!m || !m[1]) return { error: '属性选择器语法不合法', token: inner };
  const name = m[1];
  if (!m[2]) return { name };
  const value = m[4] ?? m[5] ?? m[3] ?? '';
  return { name, op: m[2], value };
}

function tokenizeCss(css: string): CssToken[] | { error: string; token?: string } {
  const src = css.trim();
  if (!src) return { error: '选择器为空' };

  // 在「方括号外」的显式组合器 > + ~ 两侧补空白（保留 [a~=v] 内部符号），再按空白切分
  const spaced: string[] = [];
  let bracketDepth = 0;
  for (const ch of src) {
    if (ch === '[') bracketDepth++;
    if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1);
    if (bracketDepth === 0 && (ch === '>' || ch === '+' || ch === '~')) {
      spaced.push(` ${ch} `);
    } else {
      spaced.push(ch);
    }
  }
  const chunks = spaced.join('').split(/\s+/).filter(Boolean);

  const tokens: CssToken[] = [];
  let pendingCombinator: Combinator = ' ';
  let combinatorArmed = false; // 上一个 chunk 是否为组合器，用于检测连续组合器
  for (const chunk of chunks) {
    if (chunk === '>' || chunk === '+' || chunk === '~') {
      if (combinatorArmed) return { error: '不允许连续的组合器', token: chunk };
      if (tokens.length === 0) return { error: '组合器前缺少选择器', token: chunk };
      pendingCombinator = chunk as Combinator;
      combinatorArmed = true;
      continue;
    }
    const parsed = parseSimpleSequence(chunk);
    if ('error' in parsed) return parsed;
    tokens.push({ combinator: pendingCombinator, selector: parsed });
    pendingCombinator = ' ';
    combinatorArmed = false;
  }
  if (combinatorArmed) return { error: '组合器后缺少选择器', token: pendingCombinator };
  return tokens;
}

/* ------------------------------------------------------------------ *
 * CSS -> XPath
 * ------------------------------------------------------------------ */

function attributeToXpath(attr: { name: string; op?: string; value?: string }): string {
  const { name, op, value } = attr;
  if (!op) return `@${name}`;
  const v = value ?? '';
  switch (op) {
    case '=':
      return `@${name}='${v}'`;
    case '~=':
      return `contains(concat(' ', normalize-space(@${name}), ' '), ' ${v} ')`;
    case '^=':
      return `starts-with(@${name}, '${v}')`;
    case '$=':
      return `substring(@${name}, string-length(@${name}) - ${Math.max(v.length - 1, 0)})='${v}'`;
    case '*=':
      return `contains(@${name}, '${v}')`;
    case '|=':
      return `(@${name}='${v}' or starts-with(@${name}, '${v}-'))`;
    default:
      return `@${name}`;
  }
}

function simpleToXpathPredicates(sel: SimpleSelector): string[] {
  const predicates: string[] = [];
  if (sel.id) predicates.push(`@id='${sel.id}'`);
  for (const cls of sel.classes) {
    predicates.push(`contains(concat(' ', normalize-space(@class), ' '), ' ${cls} ')`);
  }
  for (const attr of sel.attributes) predicates.push(attributeToXpath(attr));
  for (const pseudo of sel.pseudos) {
    if (pseudo.name === 'first-child') predicates.push('position()=1');
    else if (pseudo.name === 'last-child') predicates.push('position()=last()');
    else if (pseudo.name === 'nth-child') predicates.push(nthArgToPosition(pseudo.arg ?? ''));
  }
  return predicates;
}

function nthArgToPosition(arg: string): string {
  const trimmed = arg.replace(/\s+/g, '');
  if (/^\d+$/.test(trimmed)) return `position()=${trimmed}`;
  // odd / even
  if (trimmed === 'odd') return '((position() mod 2)=1)';
  if (trimmed === 'even') return '((position() mod 2)=0)';
  // An+B 形式（仅支持可线性化的常见写法）
  const m = /^([+-]?\d*)?n([+-]\d+)?$/i.exec(trimmed);
  if (m) {
    const a = m[1] === undefined || m[1] === '' || m[1] === '+' ? 1 : m[1] === '-' ? -1 : parseInt(m[1], 10);
    const b = m[2] ? parseInt(m[2], 10) : 0;
    if (a === 0) return `position()=${b}`;
    if (b === 0) return `((position() mod ${Math.abs(a)})=0)`;
    return `((position() - ${b}) mod ${a}=0 and position()>=${b})`;
  }
  return `position()=${trimmed}`;
}

export function cssToXpath(css: string): ConvertResult {
  const input = css?.trim();
  if (!input) return fail('请输入 CSS 选择器');
  if (input.includes(',')) return fail('暂不支持逗号分隔的选择器分组，请一次转换一条');
  if (input.includes('::')) return fail('XPath 无法等价表达 CSS 伪元素（::）', '::');

  const tokens = tokenizeCss(input);
  if (!Array.isArray(tokens)) return fail(tokens.error, tokens.token);

  const segments: string[] = [];
  for (const { combinator, selector } of tokens) {
    const tag = selector.tag === '*' ? '*' : selector.tag;
    const predicates = simpleToXpathPredicates(selector);
    const axis = combinator === '>' ? '/' : '//';
    segments.push(`${axis}${tag}${predicates.map((p) => `[${p}]`).join('')}`);
  }
  return ok(segments.join(''));
}

/* ------------------------------------------------------------------ *
 * XPath -> CSS（仅支持 //tag[...] 形态的可映射子集）
 * ------------------------------------------------------------------ */

interface XpathStep {
  tag: string;
  predicates: string[];
  directChild: boolean;
}

const XPATH_UNSUPPORTED = /(^|[\s[(])(ancestor|ancestor-or-self|attribute|descendant|following|parent|preceding|self)::|\btext\(\)|\bnode\(\)|::/;

function parseXpathSteps(xpath: string): XpathStep[] | { error: string; token?: string } {
  const expr = xpath.trim();
  if (XPATH_UNSUPPORTED.test(expr)) {
    return { error: '暂不支持 XPath 轴、text()/node()、and/or 等无法映射为 CSS 的语法' };
  }

  // 用单个「/」切分：'//' 会产生一个空串（后代），'/x' 产生 'x'（子代）
  const rawSteps = expr.split('/').slice(1); // 首个元素为空（绝对路径）
  const steps: XpathStep[] = [];

  for (let i = 0; i < rawSteps.length; i++) {
    const piece = rawSteps[i];
    if (piece === undefined) continue;
    if (piece === '') {
      // 空串意味着这里是 '//'，下一个 piece 为后代节点
      const next = rawSteps[i + 1];
      if (next === undefined || next === '') return { error: 'XPath 路径中存在多余的斜杠' };
      const parsed = parseOneStep(next, false);
      if ('error' in parsed) return parsed;
      steps.push(parsed);
      i++;
    } else {
      const parsed = parseOneStep(piece, true);
      if ('error' in parsed) return parsed;
      steps.push(parsed);
    }
  }
  return steps;
}

function parseOneStep(piece: string, directChild: boolean): XpathStep | { error: string; token?: string } {
  const tagMatch = /^([a-zA-Z][\w-]*|\*)/.exec(piece);
  if (!tagMatch) return { error: 'XPath 步骤缺少合法的标签名', token: piece };
  const tag = tagMatch[0];
  let remaining = piece.slice(tag.length);
  const predicates: string[] = [];
  while (remaining.startsWith('[')) {
    const close = indexOfMatchingBracket(remaining);
    if (close === -1) return { error: 'XPath 谓词缺少闭合的 ]', token: remaining };
    predicates.push(remaining.slice(1, close));
    remaining = remaining.slice(close + 1);
  }
  if (remaining.length) return { error: `无法识别的 XPath 步骤片段：${remaining}`, token: remaining };
  return { tag, predicates, directChild };
}

function indexOfMatchingBracket(s: string): number {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '[') depth++;
    else if (s[i] === ']') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function predicateToCss(predicate: string): string | { error: string; token?: string } {
  const p = predicate.trim();

  // position() 谓词
  if (p === 'position()=1') return ':first-child';
  if (p === 'position()=last()') return ':last-child';
  let m = /^position\(\)=(\d+)$/.exec(p);
  if (m) return `:nth-child(${m[1]})`;

  // @id='x'
  m = /^@id='([^']*)'$/.exec(p) ?? /^@id="([^"]*)"$/.exec(p);
  if (m) return `#${m[1]}`;

  // @class 包含（normalize-space 形态） -> .class
  m = /^contains\(concat\(' ', normalize-space\(@class\), ' '\), ' ([^']*) '\)$/.exec(p);
  if (m) return `.${m[1]}`;

  // 属性存在 @attr
  m = /^@([\w-]+)$/.exec(p);
  if (m) return `[${m[1]}]`;

  // 属性等值 @attr='v'
  m = /^@([\w-]+)=['"]([^'"]*)['"]$/.exec(p);
  if (m) return `[${m[1]}='${m[2]}']`;

  // contains(@attr, 'v') -> [attr*=v]
  m = /^contains\(@([\w-]+), ['"]([^'"]*)['"]\)$/.exec(p);
  if (m) return `[${m[1]}*='${m[2]}']`;

  // starts-with(@attr, 'v') -> [attr^=v]
  m = /^starts-with\(@([\w-]+), ['"]([^'"]*)['"]\)$/.exec(p);
  if (m) return `[${m[1]}^='${m[2]}']`;

  return { error: `暂不支持映射的 XPath 谓词：[${p}]`, token: p };
}

export function xpathToCss(xpath: string): ConvertResult {
  const input = xpath?.trim();
  if (!input) return fail('请输入 XPath 表达式');
  if (!input.startsWith('/')) return fail('仅支持以 / 或 // 开头的 XPath 路径');

  const steps = parseXpathSteps(input);
  if (!Array.isArray(steps)) return fail(steps.error, steps.token);

  const rebuilt: string[] = [];
  for (let idx = 0; idx < steps.length; idx++) {
    const step = steps[idx];
    if (!step) continue;
    const pieces: string[] = [step.tag === '*' ? '*' : step.tag];
    for (const predicate of step.predicates) {
      const css = predicateToCss(predicate);
      if (typeof css !== 'string') return fail(css.error, css.token);
      pieces.push(css);
    }
    const segment = pieces.join('');
    if (idx === 0) rebuilt.push(segment);
    else rebuilt.push(step.directChild ? `> ${segment}` : segment);
  }
  return ok(rebuilt.join(' '));
}
