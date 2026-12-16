/** 可直接粘贴到输入框并成功分析的小型 npm v3 锁文件。 */
export const DEFAULT_SAMPLE_INPUT = `{
  "name": "npm-lockfile-analyzer-demo",
  "version": "1.0.0",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "name": "npm-lockfile-analyzer-demo",
      "version": "1.0.0",
      "dependencies": {
        "foo": "^1.0.0",
        "lodash": "^4.17.21",
        "right-pad": "^2.0.0"
      },
      "devDependencies": {
        "@babel/core": "^7.24.0"
      }
    },
    "node_modules/lodash": {
      "version": "4.17.21",
      "resolved": "https://registry.npmjs.org/lodash/-/lodash-4.17.21.tgz"
    },
    "node_modules/foo": {
      "version": "1.0.0",
      "dependencies": {
        "@scope/tool": "^2.1.0"
      }
    },
    "node_modules/foo/node_modules/@scope/tool": {
      "version": "2.1.0",
      "peer": true
    },
    "node_modules/foo/node_modules/@scope/tool/node_modules/lodash": {
      "version": "4.17.20",
      "resolved": "https://registry.npmjs.org/lodash/-/lodash-4.17.20.tgz"
    },
    "node_modules/@babel/core": {
      "version": "7.24.0",
      "dev": true
    },
    "node_modules/@babel/core/node_modules/semver": {
      "version": "7.6.0",
      "dev": true
    },
    "node_modules/left-pad": {
      "version": "1.3.0",
      "optional": true
    },
    "node_modules/right-pad": {
      "version": "2.0.0",
      "peer": true
    }
  }
}`;
