export const SAMPLE_CONFIG = `{
  // 支持 tsconfig 中的注释与尾逗号
  "compilerOptions": {
    "baseUrl": ".",
    "paths": {
      "@app/*": ["src/app/*"],
      "@/*": ["src/*", "generated/*"],
      "@components/button": ["src/components/button"],
    },
  },
}`;

export const SAMPLE_MODULE = '@/utils/date';
