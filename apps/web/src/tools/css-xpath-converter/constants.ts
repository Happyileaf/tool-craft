/**
 * css-xpath-converter 工具内常量
 */

/** CSS 转 XPath 方向的示例选择器 */
export const CSS_SAMPLES: string[] = [
  'div.container > p#main',
  "a[href*='login']:first-child",
  'ul.nav li:nth-child(2) > a',
  'input[type="text"]',
];

/** XPath 转 CSS 方向的示例表达式 */
export const XPATH_SAMPLES: string[] = [
  "//div[@id='x']/span",
  "//a[contains(@href,'login')]",
  '//li[position()=1]',
  "//input[@type='text']",
];

/** 支持的语法能力说明 */
export const SUPPORTED_SYNTAX: { css: string; xpath: string }[] = [
  { css: '标签 / #id / .class', xpath: "//tag、[@id='v']、class contains 谓词" },
  { css: '后代（空格）/ 子代（>）', xpath: '// 与 / 层级' },
  { css: '[attr]、[a=v]、[a*=v]、[a^=v]、[a$=v]', xpath: '@attr、=、contains、starts-with、substring' },
  { css: ':first-child / :last-child / :nth-child(n)', xpath: 'position()=1 / last() / n' },
];

/** 明确不支持、会给出提示的语法 */
export const UNSUPPORTED_SYNTAX: string[] = [
  ':hover / :focus 等非结构伪类',
  '::before / ::after 伪元素',
  '通用兄弟 ~ 与相邻兄弟 + 组合器',
  ':not()、:nth-of-type 等复杂伪类',
  'XPath 轴（following-sibling 等）、text() 与 or 复杂谓词',
];
