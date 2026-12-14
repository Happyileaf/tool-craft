/**
 * .dockerignore 生成器内常量：技术栈 / 场景预设分组与默认样例
 */

/** 预设分组定义 */
export interface DockerignorePreset {
  /** 预设唯一 key */
  key: string
  /** 展示名称（中文） */
  label: string
  /** 该预设包含的 .dockerignore 规则 */
  rules: string[]
}

/**
 * 全部可选预设，顺序即生成文件中的分组顺序。
 * 规则遵循 Docker 构建上下文忽略语法：末尾 `/` 仅匹配目录，`!` 为例外，
 * 开头 `/` 锚定构建上下文根目录，`**` 匹配任意层级目录。
 */
export const PRESET_GROUPS: DockerignorePreset[] = [
  {
    key: 'version-control',
    label: '版本控制（Git / VCS 元数据）',
    rules: ['.git/', '.gitignore', '.gitattributes', '.hg/', '.svn/'],
  },
  {
    key: 'node',
    label: 'Node.js / 前端工程',
    rules: [
      'node_modules/',
      'npm-debug.log*',
      'yarn-debug.log*',
      'yarn-error.log*',
      'pnpm-debug.log*',
      '.npm/',
      '.pnpm-store/',
      'dist/',
      'build/',
      '.next/',
      '.nuxt/',
      '.turbo/',
      '.cache/',
      '*.tsbuildinfo',
      'coverage/',
      '.eslintcache',
    ],
  },
  {
    key: 'python',
    label: 'Python',
    rules: [
      '__pycache__/',
      '*.py[cod]',
      '*.egg-info/',
      '.eggs/',
      '.venv/',
      'venv/',
      'env/',
      '.pytest_cache/',
      '.mypy_cache/',
      '.ruff_cache/',
      '.tox/',
      '.coverage',
      'htmlcov/',
    ],
  },
  {
    key: 'go',
    label: 'Go',
    rules: ['*.exe', '*.exe~', '*.dll', '*.so', '*.dylib', '*.test', '*.out', 'vendor/', 'bin/'],
  },
  {
    key: 'java',
    label: 'Java / JVM',
    rules: [
      '*.class',
      'target/',
      '.gradle/',
      'build/',
      'out/',
      '*.jar',
      '*.war',
      '*.ear',
      '.mvn/',
      'dependency-reduced-pom.xml',
    ],
  },
  {
    key: 'rust',
    label: 'Rust',
    rules: ['target/', '**/*.rs.bk', '*.pdb'],
  },
  {
    key: 'editor',
    label: '编辑器 / IDE 配置',
    rules: [
      '.idea/',
      '*.iml',
      '*.iws',
      '*.ipr',
      '.vscode/',
      '*.code-workspace',
      '*.swp',
      '*.swo',
      '*~',
      '.history/',
    ],
  },
  {
    key: 'os',
    label: '操作系统杂项',
    rules: [
      '.DS_Store',
      '._*',
      '.Spotlight-V100/',
      '.Trashes/',
      'Thumbs.db',
      'ehthumbs.db',
      'Desktop.ini',
      '$RECYCLE.BIN/',
    ],
  },
  {
    key: 'secrets',
    label: '密钥与环境文件（安全）',
    rules: [
      '.env',
      '.env.local',
      '.env.*.local',
      '.env.development',
      '.env.production',
      '*.pem',
      '*.key',
      'secrets/',
    ],
  },
  {
    key: 'docs-tests',
    label: '文档与测试目录',
    rules: ['docs/', '*.md', 'test/', 'tests/', '__tests__/', '*.test.*', '*.spec.*'],
  },
  {
    key: 'ci-cd',
    label: 'CI / CD 与流水线缓存',
    rules: [
      '.github/',
      '.gitlab-ci.yml',
      '.circleci/',
      '.drone.yml',
      '.task/',
      '.runner/',
      '.terraform/',
      '*.tfstate*',
    ],
  },
  {
    key: 'docker-meta',
    label: 'Docker 自身文件',
    rules: ['Dockerfile*', 'docker-compose*.yml', 'docker-compose*.yaml', '.dockerignore'],
  },
]

/** 默认勾选的预设 key */
export const DEFAULT_SELECTED_KEYS = ['version-control', 'node', 'os', 'secrets']

/** 默认自定义规则（每行一条） */
export const DEFAULT_CUSTOM_RULES = ''

/** 规则命中模拟的默认示例路径（每行一条） */
export const DEFAULT_SAMPLE_PATHS = [
  'node_modules/react/index.js',
  '.env.production',
  'src/app.ts',
  'dist/bundle.js',
  '.git/config',
].join('\n')

/**
 * 常见冗余项清单：若最终规则未覆盖这些路径，提示用户考虑加入。
 * 每项给出可直接采用的规则与说明。
 */
export interface RedundancyTip {
  /** 用于探测的示例路径 */
  path: string
  /** 建议加入的规则 */
  rule: string
  /** 中文说明 */
  reason: string
}

export const REDUNDANCY_TIPS: RedundancyTip[] = [
  {
    path: 'node_modules/.package-lock.json',
    rule: 'node_modules/',
    reason: '依赖目录通常无需进入构建上下文，体积占比最大',
  },
  {
    path: '.env',
    rule: '.env',
    reason: '环境文件可能含密钥，进入镜像层有泄露风险',
  },
  {
    path: '.git/HEAD',
    rule: '.git/',
    reason: 'Git 元数据对镜像运行无用，却常占数十 MB',
  },
  {
    path: 'dist/app.js.map',
    rule: 'dist/',
    reason: '本地构建产物不应依赖构建上下文携带',
  },
  { path: 'README.md', rule: '*.md', reason: '文档不参与运行，可按需排除' },
  {
    path: 'coverage/lcov.info',
    rule: 'coverage/',
    reason: '测试覆盖率报告仅用于本地或 CI 展示',
  },
]
