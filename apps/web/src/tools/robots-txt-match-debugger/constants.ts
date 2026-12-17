/** 调试器默认 robots.txt 样例 */
export const DEFAULT_ROBOTS_TXT = `# robots.txt 匹配示例
User-agent: *
Disallow: /admin
Disallow: /private/
Allow: /private/public

User-agent: Googlebot
Disallow: /search?private=1
Allow: /public/

Sitemap: https://example.com/sitemap.xml`;

/** 默认测试 User-Agent */
export const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (compatible; Googlebot/2.1; +https://www.google.com/bot.html)';

/** 默认测试 URL，包含 query 以演示 query 也参与匹配 */
export const DEFAULT_URL_OR_PATH = 'https://example.com/public/report.pdf?download=1';
