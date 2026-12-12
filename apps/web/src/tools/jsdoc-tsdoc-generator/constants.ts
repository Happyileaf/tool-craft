/**
 * JSDoc / TSDoc 工具的静态样例与文案
 */

/** 生成方向默认签名样例 */
export const DEFAULT_SIGNATURE = `function createUser(name: string, age: number, roles: Role[] = []): User`;

/** 一键载入的签名样例 */
export const SIGNATURE_EXAMPLES: ReadonlyArray<{ label: string; value: string }> = [
  {
    label: '带类型的函数声明',
    value: 'function calculateTotal(items: CartItem[], taxRate: number): number',
  },
  {
    label: '异步 + 可选 + 剩余参数',
    value:
      'async function fetchData(url: string, retries: number = 3, ...handlers: Handler[]): Promise<Response>',
  },
  { label: '泛型箭头函数', value: 'const unique = <T>(values: T[]): T[] =>' },
  { label: '无类型方法简写', value: 'on(event, callback) {' },
];

/** 解析方向默认注释块样例 */
export const DEFAULT_DOCBLOCK = `/**
 * Creates a new user with the given profile.
 *
 * @param {string} name - the display name
 * @param {number} age - the user age
 * @param {Role[]} [roles] - optional role list
 * @returns {User} the created user entity
 * @deprecated use createAccount instead
 */`;
