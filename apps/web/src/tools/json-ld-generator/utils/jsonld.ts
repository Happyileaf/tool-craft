/**
 * JSON-LD 结构化数据生成器的纯函数逻辑：模板定义、空值剔除、对象拼装与 script 包装，不触碰 DOM / React。
 */

/** 支持的 schema.org 类型 */
export type JsonLdType =
  | 'Organization'
  | 'Article'
  | 'Product'
  | 'FAQPage'
  | 'BreadcrumbList'
  | 'Event';

/** FAQ 问答条目 */
export interface FaqItem {
  id: number;
  question: string;
  answer: string;
}

/** 面包屑条目 */
export interface CrumbItem {
  id: number;
  name: string;
  url: string;
}

/** 字段表单状态（嵌套对象通过扁平 key 表达，如 address.streetAddress） */
export interface JsonLdState {
  type: JsonLdType;
  /** 扁平字段值：key 为字段路径，值统一按字符串编辑，构建时转换 */
  fields: Record<string, string>;
  /** FAQ 列表（仅 FAQPage 使用） */
  faqs: FaqItem[];
  /** 面包屑列表（仅 BreadcrumbList 使用） */
  crumbs: CrumbItem[];
}

/** 构建结果 */
export interface JsonLdBuildResult {
  /** JSON 对象（已剔除空值） */
  data: Record<string, unknown>;
  /** 格式化后的 JSON 文本 */
  json: string;
  /** 可嵌入 head 的 script 代码块 */
  scriptTag: string;
  /** 校验问题（非阻断） */
  issues: string[];
}

/** schema.org 上下文 */
export const SCHEMA_CONTEXT = 'https://schema.org';

/** 支持的类型顺序（用于 UI） */
export const JSONLD_TYPES: JsonLdType[] = [
  'Organization',
  'Article',
  'Product',
  'FAQPage',
  'BreadcrumbList',
  'Event',
];

/** 每个类型的标量字段定义：key 为点路径，label 为中文标签，required 为建议必填 */
export interface FieldDef {
  key: string;
  label: string;
  required?: boolean;
  /** 构建时作为数字输出 */
  numeric?: boolean;
  placeholder?: string;
}

/** 各类型字段表 */
export const TYPE_FIELDS: Record<JsonLdType, FieldDef[]> = {
  Organization: [
    { key: 'name', label: '组织名称 name', required: true, placeholder: 'Example Inc.' },
    { key: 'url', label: '官网 url', placeholder: 'https://example.com' },
    { key: 'logo', label: 'Logo 地址 logo', placeholder: 'https://example.com/logo.png' },
    { key: 'description', label: '简介 description' },
    { key: 'address.streetAddress', label: '街道地址 streetAddress' },
    { key: 'address.addressLocality', label: '城市 addressLocality' },
    { key: 'address.addressCountry', label: '国家 addressCountry', placeholder: 'CN' },
    { key: 'contactPoint.telephone', label: '联系电话 telephone' },
    { key: 'contactPoint.email', label: '联系邮箱 email' },
  ],
  Article: [
    { key: 'headline', label: '标题 headline', required: true },
    { key: 'description', label: '摘要 description' },
    { key: 'image', label: '封面图 image' },
    { key: 'author.name', label: '作者 author.name', required: true },
    { key: 'publisher.name', label: '发布方 publisher.name' },
    { key: 'datePublished', label: '发布日期 datePublished', placeholder: '2026-12-26' },
    { key: 'dateModified', label: '修改日期 dateModified', placeholder: '2026-12-26' },
    { key: 'mainEntityOfPage', label: '正文页 URL mainEntityOfPage' },
  ],
  Product: [
    { key: 'name', label: '商品名称 name', required: true },
    { key: 'image', label: '商品图 image' },
    { key: 'description', label: '商品描述 description' },
    { key: 'brand', label: '品牌 brand' },
    { key: 'offers.price', label: '价格 offers.price', required: true, numeric: true, placeholder: '99.00' },
    { key: 'offers.priceCurrency', label: '币种 offers.priceCurrency', placeholder: 'CNY' },
    { key: 'offers.availability', label: '库存状态 availability', placeholder: 'https://schema.org/InStock' },
    { key: 'offers.url', label: '购买链接 offers.url' },
  ],
  FAQPage: [],
  BreadcrumbList: [],
  Event: [
    { key: 'name', label: '活动名称 name', required: true },
    { key: 'startDate', label: '开始时间 startDate', required: true, placeholder: '2026-12-31T19:30' },
    { key: 'endDate', label: '结束时间 endDate', placeholder: '2026-12-31T22:00' },
    { key: 'location.name', label: '地点名称 location.name' },
    { key: 'location.address.streetAddress', label: '街道地址 location.address.streetAddress' },
    { key: 'location.address.addressLocality', label: '城市 location.address.addressLocality' },
    { key: 'description', label: '活动描述 description' },
    { key: 'eventStatus', label: '状态 eventStatus', placeholder: 'https://schema.org/EventScheduled' },
    { key: 'offers.price', label: '票价 offers.price', numeric: true, placeholder: '0' },
    { key: 'offers.priceCurrency', label: '票价币种 offers.priceCurrency', placeholder: 'CNY' },
    { key: 'offers.url', label: '购票链接 offers.url' },
  ],
};

/**
 * 生成一个简单唯一 id（仅用于 React 列表 key，不参与输出）
 *
 * @returns 递增 id
 */
let idSeed = 1000;
export function nextItemId(): number {
  idSeed += 1;
  return idSeed;
}

/**
 * 创建指定类型的示例状态
 *
 * @param type schema.org 类型
 * @returns 带示例数据的状态
 */
export function createDefaultState(type: JsonLdType = 'Organization'): JsonLdState {
  const base: JsonLdState = { type, fields: {}, faqs: [], crumbs: [] };
  switch (type) {
    case 'Organization':
      return {
        ...base,
        fields: {
          name: '示例科技有限公司',
          url: 'https://example.com',
          logo: 'https://example.com/logo.png',
          description: '让结构化数据生成更简单的示例公司。',
          'address.addressCountry': 'CN',
          'address.addressLocality': '上海',
          'address.streetAddress': '南京路 100 号',
          'contactPoint.telephone': '+86-21-00000000',
          'contactPoint.email': 'contact@example.com',
        },
      };
    case 'Article':
      return {
        ...base,
        fields: {
          headline: '如何使用 JSON-LD 提升搜索表现',
          description: '一篇介绍结构化数据的示例文章。',
          image: 'https://example.com/cover.png',
          'author.name': '张三',
          'publisher.name': '示例博客',
          datePublished: '2026-12-26',
          dateModified: '2026-12-26',
          mainEntityOfPage: 'https://example.com/blog/json-ld',
        },
      };
    case 'Product':
      return {
        ...base,
        fields: {
          name: '示例无线耳机',
          image: 'https://example.com/product.png',
          description: '长续航、主动降噪的示例产品。',
          brand: 'ExampleAudio',
          'offers.price': '299.00',
          'offers.priceCurrency': 'CNY',
          'offers.availability': 'https://schema.org/InStock',
          'offers.url': 'https://example.com/product/1',
        },
      };
    case 'FAQPage':
      return {
        ...base,
        faqs: [
          { id: nextItemId(), question: '什么是 JSON-LD？', answer: 'JSON-LD 是一种以 JSON 表达关联数据的结构化数据格式。' },
          { id: nextItemId(), question: 'JSON-LD 放在页面哪里？', answer: '通常以 application/ld+json 脚本块放在 head 或 body 中。' },
        ],
      };
    case 'BreadcrumbList':
      return {
        ...base,
        crumbs: [
          { id: nextItemId(), name: '首页', url: 'https://example.com/' },
          { id: nextItemId(), name: '文档', url: 'https://example.com/docs' },
          { id: nextItemId(), name: 'JSON-LD 生成器', url: 'https://example.com/tools/json-ld-generator' },
        ],
      };
    case 'Event':
      return {
        ...base,
        fields: {
          name: '前端性能分享会',
          startDate: '2026-12-31T19:30',
          endDate: '2026-12-31T22:00',
          'location.name': '示例会议中心',
          'location.address.addressCountry': 'CN',
          'location.address.addressLocality': '上海',
          'location.address.streetAddress': '世纪大道 1 号',
          description: '一场关于 Web 性能与结构化数据的线上线下同步活动。',
          eventStatus: 'https://schema.org/EventScheduled',
          'offers.price': '0',
          'offers.priceCurrency': 'CNY',
          'offers.url': 'https://example.com/events/1',
        },
      };
  }
}

/**
 * 按点路径向对象写入非空值，自动创建嵌套对象
 *
 * @param target 目标对象
 * @param path 点分隔路径
 * @param value 已转换的值
 */
function setPath(target: Record<string, unknown>, path: string, value: unknown): void {
  const parts = path.split('.');
  let cursor = target;
  parts.forEach((part, index) => {
    if (index === parts.length - 1) {
      cursor[part] = value;
      return;
    }
    const next = cursor[part];
    if (typeof next !== 'object' || next === null || Array.isArray(next)) {
      cursor[part] = {};
    }
    cursor = cursor[part] as Record<string, unknown>;
  });
}

/**
 * 判断值是否为空（空串、null、undefined、空数组、空对象）
 *
 * @param value 任意值
 * @returns 是否为空
 */
export function isEmptyValue(value: unknown): boolean {
  if (value === undefined || value === null || value === '') {
    return true;
  }
  if (Array.isArray(value)) {
    return value.length === 0 || value.every(isEmptyValue);
  }
  if (typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).every(isEmptyValue);
  }
  return false;
}

/**
 * 递归剔除对象中的空值，返回新对象
 *
 * @param input 原始对象/数组
 * @returns 剔除后的结果
 */
export function removeEmpty<T>(input: T): T {
  if (Array.isArray(input)) {
    return input.map((item) => removeEmpty(item)).filter((item) => !isEmptyValue(item)) as T;
  }
  if (input && typeof input === 'object') {
    const result: Record<string, unknown> = {};
    Object.entries(input as Record<string, unknown>).forEach(([key, value]) => {
      const cleaned = removeEmpty(value);
      if (!isEmptyValue(cleaned)) {
        result[key] = cleaned;
      }
    });
    return result as T;
  }
  return input;
}

/**
 * 把字段表单构建为类型对象（不含 @context/@type）
 *
 * @param state 当前状态
 * @returns 类型数据对象与问题列表
 */
export function buildTypeObject(state: JsonLdState): { typeObject: Record<string, unknown>; issues: string[] } {
  const issues: string[] = [];
  const typeObject: Record<string, unknown> = {};
  const fieldDefs = TYPE_FIELDS[state.type];

  fieldDefs.forEach((field) => {
    const raw = state.fields[field.key] ?? '';
    const trimmed = raw.trim();
    if (trimmed === '') {
      if (field.required) {
        issues.push(`建议填写必填字段「${field.label}」。`);
      }
      return;
    }
    if (field.numeric) {
      const numeric = Number(trimmed);
      if (Number.isNaN(numeric)) {
        issues.push(`字段「${field.label}」应为数字，当前值「${trimmed}」已按字符串保留。`);
        setPath(typeObject, field.key, trimmed);
      } else {
        setPath(typeObject, field.key, numeric);
      }
    } else {
      setPath(typeObject, field.key, trimmed);
    }
  });

  if (state.type === 'FAQPage') {
    const validFaqs = state.faqs
      .map((item) => ({ question: item.question.trim(), answer: item.answer.trim() }))
      .filter((item) => item.question !== '' && item.answer !== '');
    if (validFaqs.length === 0) {
      issues.push('FAQPage 至少需要一组完整的问题与答案。');
    } else if (validFaqs.length < state.faqs.length) {
      issues.push('存在未填写完整的 FAQ 条目，已在输出中忽略。');
    }
    typeObject.mainEntity = validFaqs.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer },
    }));
  }

  if (state.type === 'BreadcrumbList') {
    const validCrumbs = state.crumbs
      .map((item) => ({ name: item.name.trim(), url: item.url.trim() }))
      .filter((item) => item.name !== '' && item.url !== '');
    if (validCrumbs.length === 0) {
      issues.push('BreadcrumbList 至少需要一级完整的面包屑（名称 + URL）。');
    } else if (validCrumbs.length < state.crumbs.length) {
      issues.push('存在未填写完整的面包屑条目，已在输出中忽略。');
    }
    typeObject.itemListElement = validCrumbs.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.url,
    }));
  }

  return { typeObject, issues };
}

/**
 * 转义 JSON 文本中可能提前闭合 script 的字符序列。
 * 参照行业惯例将 `<` 转义为 `\u003c`，同时处理 U+2028/U+2029 行分隔符。
 *
 * @param json 格式化 JSON
 * @returns 可安全内联到 <script> 的 JSON 文本
 */
export function escapeForScript(json: string): string {
  return json
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * 由状态构建完整 JSON-LD、JSON 文本与 script 标签
 *
 * @param state 当前状态
 * @returns 构建结果
 */
export function buildJsonLd(state: JsonLdState): JsonLdBuildResult {
  const { typeObject, issues } = buildTypeObject(state);
  const data = removeEmpty<Record<string, unknown>>({
    '@context': SCHEMA_CONTEXT,
    '@type': state.type,
    ...typeObject,
  });
  const json = JSON.stringify(data, null, 2);
  const safeJson = escapeForScript(json);
  const scriptTag = `<script type="application/ld+json">\n${safeJson}\n</script>`;
  return { data, json, scriptTag, issues };
}
