import type { NpmrcBooleanKey } from './utils/npmrc';

export const DEFAULT_REGISTRY = 'https://registry.npmjs.org/';

export const BOOLEAN_OPTIONS = [
  { label: 'true（启用）', value: true },
  { label: 'false（不启用）', value: false },
] as const;

export const BOOLEAN_FIELDS: Array<{
  key: NpmrcBooleanKey;
  label: string;
  description: string;
}> = [
  {
    key: 'saveExact',
    label: 'save-exact',
    description: '安装依赖时将确切版本写入 package.json，不使用 ^ 或 ~ 范围。',
  },
  {
    key: 'packageLock',
    label: 'package-lock',
    description: '是否生成并使用 package-lock.json。',
  },
  {
    key: 'engineStrict',
    label: 'engine-strict',
    description: '严格按照 package.json 的 engines 要求检查 Node.js 与包管理器版本。',
  },
];
