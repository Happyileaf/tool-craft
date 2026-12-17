export const DEFAULT_CONFIG = `{
  // 仅分析当前文件中的 compilerOptions.baseUrl 与 paths
  "compilerOptions": {
    "baseUrl": ".",
    "paths": {
      "@/*": ["src/*", "packages/shared/src/*"],
      "@components/*": ["src/components/*"],
      "@utils": ["src/lib/utils"],
      "~styles/*": ["src/styles/*"]
    }
  }
}`;

export const DEFAULT_IMPORT = "@components/Button";

export const IMPORT_SAMPLES = [
  "@components/Button",
  "@/lib/format",
  "@utils",
  "~styles/main.css",
  "lodash",
  "../relative",
];
