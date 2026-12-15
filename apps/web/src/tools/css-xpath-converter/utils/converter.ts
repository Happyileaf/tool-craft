/**
 * CSS 选择器 ↔ XPath 双向转换纯函数集合。
 * 仅覆盖可双向等价映射的子集：标签、#id、.class、后代/子代组合器、
 * 属性选择器（存在/等值/包含/前缀/后缀）与 first/last/nth-child 结构伪类。
 * 遇到无法等价表达的写法时显式返回不支持，绝不猜测产出错误结果；全程本地字符串处理。
 */

/** 转换成功结果 */
export interface ConvertOk {
  /** 是否成功 */
  ok: true;
  /** 转换后的表达式 */
  output: string;
}

/** 转换失败 / 不支持结果 */
export interface ConvertError {
  /** 是否成功 */
  ok: false;
  /** 错误或不支持原因 */
  message: string;
}

/** 转换结果联合类型 */
export type ConvertResult = ConvertOk | ConvertError;

/** 单个复合选择器节点（一个元素层级上的全部条件） */
interface Compound {
  /** 标签名，缺省为 * */
  tag: string;
  /** id 条件 */
  id?: string;
  /** class 条件集合 */
  classes: string[];
  /** 属性条件集合 */
  attributes: AttrCondition[];
  /** 结构伪类条件 */
  structural: StructuralPseudo[];
}

/** 属性条件 */
interface AttrCondition {
  /** 属性名 */
  name: string;
  /** 操作符：存在 / = / *= / ^= / $= */
  operator: '' | '=' | '*=' | '^=' | '$=';
  /** 比较值（存在判断时为空） */
  value: string;
}

/** 结构伪类 */
interface StructuralPseudo {
  /** 伪类种类 */
  kind: 'first-child' | 'last-child' | 'nth-child';
  /** nth-child 的序号（从 1 开始） */
  index?: number;
}

/** 组合器：后代（空格）或子代（>） */
type Combinator = 'descendant' | 'child';

/** 带组合器的复合节点 */
interface SequenceItem {
  /** 与前一节点的关系 */
  combinator: Combinator;
  /** 该层级的复合条件 */
  compound: Compound;
}

/** 不支持的伪类集合（非结构伪类无法等价为 XPath） */
const UNSUPPORTED_PSEUDO = [
  ':hover',
  ':focus',
  ':active',
  ':visited',
  ':link',
  ':checked',
  ':disabled',
  ':enabled',
  ':required',
  ':empty',
  ':not(',
  ':nth-of-type',
  ':first-of-type',
  ':last-of-type',
];

/**
 * 工具：抛出带「不支持」前缀的错误
 *
 * @param message - 原因
 */
function fail(message: string): ConvertError {
  return { ok: false, message };
}

/**
 * 词法切分一个复合选择器（不含组合器）为标签、#id、.class、[]、伪类
 *
 * @param raw - 复合选择器文本
 * @returns 复合节点
 */
function parseCompound(raw: string): Compound {
  const compound: Compound = { tag: '*', classes: [], attributes: [], structural: [] };
  let rest = raw;

  // 属性选择器优先整体提取，避免内部符号干扰
  const attrRegex = /\[([^\]]+)\]/g;
  const attrMatches = [...rest.matchAll(attrRegex)];
  attrMatches.forEach((match) => {
    const inner = (match[1] ?? '').trim();
    const operatorMatch = inner.match(/^([\w-]+)\s*(\*=|\^=|\$=|=)?\s*["']?([^"']*)["']?$/);
    if (!operatorMatch) {
      throw new Error(`属性选择器语法无法识别：[${inner}]`);
    }
    compound.attributes.push({
      name: operatorMatch[1] ?? '',
      operator: (operatorMatch[2] ?? '') as AttrCondition['operator'],
      value: operatorMatch[3] ?? '',
    });
  });
  rest = rest.replace(attrRegex, '');

  // 伪类提取
  const pseudoRegex = /:[a-z-]+(\([^)]*\))?/g;
  const pseudoMatches = [...rest.matchAll(pseudoRegex)];
  pseudoMatches.forEach((match) => {
    const token = match[0] ?? '';
    if (token === ':first-child') {
      compound.structural.push({ kind: 'first-child' });
    } else if (token === ':last-child') {
      compound.structural.push({ kind: 'last-child' });
    } else if (token.startsWith(':nth-child')) {
      const nthMatch = token.match(/:nth-child\((\d+)\)/);
      if (!nthMatch) {
        throw new Error('仅支持 :nth-child(数字) 形式，odd/even 与公式暂不支持');
      }
      compound.structural.push({
        kind: 'nth-child',
        index: Number(nthMatch[1]),
      });
    } else {
      throw new Error(`不支持的伪类：${token}`);
    }
  });
  rest = rest.replace(pseudoRegex, '');

  // 剩余部分按 # 与 . 拆标签、id、class
  const tokenRegex = /[#.]?[^#.]+/g;
  const tokens = rest.match(tokenRegex) ?? [];
  tokens.forEach((token) => {
    if (token.startsWith('#')) {
      if (compound.id) {
        throw new Error('一个复合选择器只能包含一个 id');
      }
      compound.id = token.slice(1);
    } else if (token.startsWith('.')) {
      compound.classes.push(token.slice(1));
    } else if (token.trim() !== '') {
      if (compound.tag !== '*') {
        throw new Error(`复合选择器标签重复：${raw}`);
      }
      compound.tag = token.trim();
    }
  });

  return compound;
}

/**
 * 解析完整 CSS 选择器为带组合器的节点序列
 *
 * @param selector - CSS 选择器
 * @returns 节点序列
 */
function parseSelector(selector: string): SequenceItem[] {
  const trimmed = selector.trim();
  if (trimmed === '') {
    throw new Error('选择器不能为空');
  }
  UNSUPPORTED_PSEUDO.forEach((pseudo) => {
    if (trimmed.includes(pseudo)) {
      throw new Error(`不支持的语法：${pseudo.replace('(', '')}`);
    }
  });
  if (trimmed.includes('~') || trimmed.includes('+')) {
    throw new Error('通用兄弟 ~ 与相邻兄弟 + 组合器无法等价映射为 XPath');
  }
  if (trimmed.includes('::')) {
    throw new Error('伪元素（::）无法等价映射为 XPath');
  }

  // 手动扫描分词：区分 > 子代组合器与空白后代组合器，方括号内符号视为属性内容
  const tokens: string[] = [];
  let buffer = '';
  let bracketDepth = 0;
  for (const char of trimmed) {
    if (char === '[') {
      bracketDepth += 1;
      buffer += char;
    } else if (char === ']') {
      bracketDepth = Math.max(0, bracketDepth - 1);
      buffer += char;
    } else if (bracketDepth === 0 && char === '>') {
      if (buffer.trim()) {
        tokens.push(buffer.trim());
      }
      tokens.push('>');
      buffer = '';
    } else if (bracketDepth === 0 && /\s/.test(char)) {
      if (buffer.trim()) {
        tokens.push(buffer.trim());
        buffer = '';
      }
    } else {
      buffer += char;
    }
  }
  if (buffer.trim()) {
    tokens.push(buffer.trim());
  }

  const sequence: SequenceItem[] = [];
  let pendingCombinator: Combinator = 'descendant';

  tokens.forEach((token) => {
    if (token === '>') {
      pendingCombinator = 'child';
      return;
    }
    sequence.push({
      combinator: sequence.length === 0 ? 'descendant' : pendingCombinator,
      compound: parseCompound(token),
    });
    pendingCombinator = 'descendant';
  });

  return sequence;
}

/**
 * 把单个属性条件渲染为 XPath 谓词片段
 *
 * @param attr - 属性条件
 * @returns XPath 谓词内容
 */
function renderAttrXPath(attr: AttrCondition): string {
  const name = `@${attr.name}`;
  switch (attr.operator) {
    case '':
      return name;
    case '=':
      return `${name}='${attr.value}'`;
    case '*=':
      return `contains(${name},'${attr.value}')`;
    case '^=':
      return `starts-with(${name},'${attr.value}')`;
    case '$=':
      // XPath 1.0 无 ends-with，用 substring 比较实现
      return `substring(${name},string-length(${name})-string-length('${attr.value}')+1)='${attr.value}'`;
    default:
      throw new Error(`不支持的属性操作符：${attr.operator}`);
  }
}

/**
 * 把单个复合节点渲染为 XPath 段（标签 + 谓词）
 *
 * @param compound - 复合节点
 * @returns XPath 段文本
 */
function renderCompoundXPath(compound: Compound): string {
  const predicates: string[] = [];

  if (compound.id) {
    predicates.push(`@id='${compound.id}'`);
  }
  compound.classes.forEach((className) => {
    predicates.push(
      `contains(concat(' ',normalize-space(@class),' '),' ${className} ')`,
    );
  });
  compound.attributes.forEach((attr) => predicates.push(renderAttrXPath(attr)));
  compound.structural.forEach((pseudo) => {
    if (pseudo.kind === 'first-child') {
      predicates.push('position()=1');
    } else if (pseudo.kind === 'last-child') {
      predicates.push('position()=last()');
    } else {
      predicates.push(`position()=${pseudo.index}`);
    }
  });

  const tag = compound.tag === '*' ? '*' : compound.tag;
  return predicates.length > 0 ? `${tag}[${predicates.join(' and ')}]` : tag;
}

/**
 * CSS 选择器转 XPath
 *
 * @param selector - CSS 选择器
 * @returns 转换结果，不支持时返回 ok:false 与原因
 */
export function cssToXPath(selector: string): ConvertResult {
  try {
    const sequence = parseSelector(selector);
    const segments = sequence.map((item, index) => {
      const segment = renderCompoundXPath(item.compound);
      if (index === 0) {
        return `//${segment}`;
      }
      return item.combinator === 'child' ? `/${segment}` : `//${segment}`;
    });
    return { ok: true, output: segments.join('') };
  } catch (caught) {
    return fail(caught instanceof Error ? caught.message : '转换失败');
  }
}

/** XPath 谓词条件（解析反向转换用） */
interface XPredicate {
  /** id 等值 */
  id?: string;
  /** class 名称集合 */
  classes: string[];
  /** 属性条件 */
  attributes: AttrCondition[];
  /** 位置谓词 */
  position?: number | 'last';
}

/**
 * 解析单个 XPath 谓词（方括号内）为条件
 *
 * @param expression - 谓词表达式
 * @returns 结构化条件
 */
function parseXPathPredicate(expression: string): XPredicate {
  const result: XPredicate = { classes: [], attributes: [] };
  const trimmed = expression.trim();

  const idMatch = trimmed.match(/^@id='([^']*)'$/);
  if (idMatch) {
    result.id = idMatch[1];
    return result;
  }

  const classMatch = trimmed.match(
    /^contains\(concat\(' ',normalize-space\(@class\),' '\),' (.+) '\)$/,
  );
  if (classMatch) {
    result.classes.push(classMatch[1] ?? '');
    return result;
  }

  const positionMatch = trimmed.match(/^position\(\)=(\d+|last\(\))$/);
  if (positionMatch) {
    result.position =
      positionMatch[1] === 'last()' ? 'last' : Number(positionMatch[1]);
    return result;
  }

  const attrEqual = trimmed.match(/^@([\w-]+)='([^']*)'$/);
  if (attrEqual) {
    result.attributes.push({ name: attrEqual[1] ?? '', operator: '=', value: attrEqual[2] ?? '' });
    return result;
  }

  const attrExists = trimmed.match(/^@([\w-]+)$/);
  if (attrExists) {
    result.attributes.push({ name: attrExists[1] ?? '', operator: '', value: '' });
    return result;
  }

  const containsMatch = trimmed.match(/^contains\(@([\w-]+),'([^']*)'\)$/);
  if (containsMatch) {
    result.attributes.push({
      name: containsMatch[1] ?? '',
      operator: '*=',
      value: containsMatch[2] ?? '',
    });
    return result;
  }

  const startsMatch = trimmed.match(/^starts-with\(@([\w-]+),'([^']*)'\)$/);
  if (startsMatch) {
    result.attributes.push({
      name: startsMatch[1] ?? '',
      operator: '^=',
      value: startsMatch[2] ?? '',
    });
    return result;
  }

  throw new Error(`XPath 谓词无法回转 CSS：[${expression}]`);
}

/**
 * 提取一个节点段中所有顶层方括号谓词（忽略引号内的方括号）
 *
 * @param block - 谓词区块，如 [@id='x' and position()=1]
 * @returns 各谓词表达式数组（不含外层方括号）
 */
function extractPredicates(block: string): string[] {
  const predicates: string[] = [];
  let depth = 0;
  let current = '';
  let inQuote = false;
  for (const char of block) {
    if (char === "'") {
      inQuote = !inQuote;
      current += char;
    } else if (!inQuote && char === '[') {
      depth += 1;
      if (depth === 1) {
        current = '';
      } else {
        current += char;
      }
    } else if (!inQuote && char === ']') {
      depth -= 1;
      if (depth === 0) {
        predicates.push(current);
        current = '';
      } else {
        current += char;
      }
    } else {
      current += char;
    }
  }
  return predicates.map((item) => item.trim()).filter((item) => item !== '');
}

/**
 * 把单个 XPath 节点段（标签 + 谓词）回转成 CSS 复合选择器
 *
 * @param segment - XPath 段，如 div[@id='x']
 * @returns CSS 复合选择器文本
 */
function xpathSegmentToCss(segment: string): string {
  const match = segment.match(/^([\w*-]+)((?:\[.*\])*)$/);
  if (!match) {
    throw new Error(`XPath 节点段无法识别：${segment}`);
  }
  const tagToken = match[1] ?? '*';
  const tag = tagToken === '*' ? '' : tagToken;
  const predicateBlock = match[2] ?? '';
  const predicates = extractPredicates(predicateBlock).flatMap((expression) =>
    // 同一谓词内以 and 连接的多个条件拆开分别处理
    expression.split(/\s+and\s+/),
  );

  let css = tag;
  let nthIndex: number | undefined;
  let isFirst = false;
  let isLast = false;

  predicates.forEach((expression) => {
    const parsed = parseXPathPredicate(expression);
    if (parsed.id) {
      css += `#${parsed.id}`;
    }
    parsed.classes.forEach((className) => {
      css += `.${className}`;
    });
    parsed.attributes.forEach((attr) => {
      if (attr.operator === '') {
        css += `[${attr.name}]`;
      } else {
        css += `[${attr.name}${attr.operator}'${attr.value}']`;
      }
    });
    if (parsed.position === 1) {
      isFirst = true;
    } else if (parsed.position === 'last') {
      isLast = true;
    } else if (typeof parsed.position === 'number') {
      nthIndex = parsed.position;
    }
  });

  if (isFirst) {
    css += ':first-child';
  }
  if (isLast) {
    css += ':last-child';
  }
  if (nthIndex !== undefined) {
    css += `:nth-child(${nthIndex})`;
  }
  return css;
}

/**
 * XPath 转 CSS 选择器（仅接受等价子集）
 *
 * @param xpath - XPath 表达式
 * @returns 转换结果，含不支持语法时返回 ok:false 与原因
 */
export function xPathToCss(xpath: string): ConvertResult {
  try {
    const trimmed = xpath.trim();
    if (trimmed === '') {
      throw new Error('XPath 不能为空');
    }
    if (/(::|text\(\)|following|preceding|ancestor)/i.test(trimmed)) {
      throw new Error('含 XPath 轴、text() 或复杂逻辑，无法等价回转 CSS');
    }
    if (!trimmed.startsWith('//')) {
      throw new Error('仅支持以 // 开头的相对路径 XPath');
    }

    // 拆成 //tag 与 /tag 段
    const body = trimmed.slice(2);
    const rawSegments = body.split('/').filter((segment) => segment !== '');
    if (rawSegments.length === 0) {
      throw new Error('XPath 缺少节点段');
    }

    const cssParts = rawSegments.map((segment, index) => {
      const css = xpathSegmentToCss(segment);
      // 首段无前导组合器，后续段统一用子代连接（XPath / 即直接父子）
      return index === 0 ? css : ` > ${css}`;
    });

    return { ok: true, output: cssParts.join('') };
  } catch (caught) {
    return fail(caught instanceof Error ? caught.message : '转换失败');
  }
}
