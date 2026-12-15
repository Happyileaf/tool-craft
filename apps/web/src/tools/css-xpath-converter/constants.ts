export const SAMPLE_CSS = 'div.card > ul.items > li:first-child';

export const SAMPLE_XPATH = "//div[contains(concat(' ', normalize-space(@class), ' '), ' card ')]/ul/li[position()=1]";

export const SUPPORTED_FEATURES: Array<{ zh: string; en: string }> = [
  { zh: '标签、通配符 *、#id、.class（含多类）', en: 'Tag, wildcard *, #id, .class (multiple)' },
  { zh: '后代（空格）与子代（>）组合器', en: 'Descendant (space) and child (>) combinators' },
  { zh: '属性选择器 [a] [a=v] [a*=] [a^=] [a$=] [a~=] [a|=]', en: 'Attribute selectors [a] [a=v] [a*=] [a^=] [a$=] [a~=] [a|=]' },
  { zh: '结构伪类 :first-child :last-child :nth-child()', en: ':first-child :last-child :nth-child()' },
];

export const UNSUPPORTED_HINTS: Array<{ zh: string; en: string }> = [
  { zh: '逗号分隔的选择器分组（请逐条转换）', en: 'Comma-separated selector groups (convert one by one)' },
  { zh: '伪元素 ::before/::after 与交互伪类 :hover 等', en: 'Pseudo-elements ::before/::after and interactive pseudos like :hover' },
  { zh: 'XPath 轴（ancestor:: 等）、text()、and/or 复合谓词', en: 'XPath axes, text(), and/or compound predicates' },
];
