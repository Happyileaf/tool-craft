export const DEFAULT_SUBPATH = './features/auth.js';

export const DEFAULT_CUSTOM_CONDITIONS = ['development'];

export const SAMPLE_INPUT = `{
  ".": {
    "import": "./dist/index.mjs",
    "require": "./dist/index.cjs",
    "default": "./dist/index.js"
  },
  "./features/*.js": {
    "development": "./src/features/*.js",
    "import": "./esm/features/*.js",
    "require": "./cjs/features/*.js",
    "default": "./dist/features/*.js"
  },
  "./experimental": {
    "import": ["./experimental.mjs", "./stable.mjs"],
    "default": null
  },
  "./internal/*": null,
  "./package.json": "./package.json"
}`;

export const FULL_PACKAGE_SAMPLE = `{
  "name": "example-ui",
  "version": "1.0.0",
  "type": "module",
  "exports": {
    ".": {
      "import": "./dist/index.mjs",
      "require": "./dist/index.cjs"
    },
    "./button": {
      "types": "./button.d.ts",
      "import": "./button.mjs",
      "require": "./button.cjs"
    },
    "./styles.css": "./styles.css",
    "./private/*": null
  }
}`;

export const CONDITION_SUGGESTIONS = [
  'development',
  'production',
  'browser',
  'types',
  'module',
  'react-server',
];

export const MODE_OPTIONS: { label: string; value: 'import' | 'require' }[] = [
  { label: 'import · ESM', value: 'import' },
  { label: 'require · CJS', value: 'require' },
];
