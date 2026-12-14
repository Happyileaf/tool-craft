import { describe, expect, it } from 'vitest'
import {
  compileRule,
  findRedundancyTips,
  generateDockerignore,
  matchPaths,
  splitRules,
} from './dockerignore'
import { DEFAULT_SELECTED_KEYS, PRESET_GROUPS } from '../constants'

describe('splitRules', () => {
  it('去除空白行与注释行', () => {
    expect(splitRules('  node_modules/ \n\n# comment\n*.log\n')).toEqual(['node_modules/', '*.log'])
  })
})

describe('generateDockerignore', () => {
  it('按预设分组拼装并带注释头', () => {
    const output = generateDockerignore(['node'], '')
    expect(output.startsWith('# Node.js / 前端工程\nnode_modules/')).toBe(true)
    expect(output).toContain('coverage/')
  })

  it('跨组与自定义规则全局去重，顺序以首次出现为准', () => {
    const output = generateDockerignore(['node', 'editor'], 'npm-debug.log*\n  \n*.local')
    const lines = output.split('\n')
    const occurrences = lines.filter((line) => line === 'npm-debug.log*')
    expect(occurrences).toHaveLength(1)
    expect(output).toContain('# 自定义规则')
    expect(output).toContain('*.local')
  })

  it('默认勾选可生成非空文件，且全部预设 key 均存在', () => {
    expect(generateDockerignore(DEFAULT_SELECTED_KEYS, '')).not.toBe('')
    for (const group of PRESET_GROUPS) {
      expect(generateDockerignore([group.key], '')).toContain(group.label)
    }
  })

  it('无任何规则时返回空字符串', () => {
    expect(generateDockerignore([], '\n  \n# only comment')).toBe('')
  })
})

describe('compileRule / matchPaths', () => {
  it('非锚定通配规则匹配任意层级同名项', () => {
    const regexp = compileRule('*.log')
    expect(regexp.test('app.log')).toBe(true)
    expect(regexp.test('logs/app.log')).toBe(true)
    expect(regexp.test('app.log.bak')).toBe(false)
  })

  it('根锚定规则只匹配上下文根下路径', () => {
    const regexp = compileRule('/config.json')
    expect(regexp.test('config.json')).toBe(true)
    expect(regexp.test('sub/config.json')).toBe(false)
  })

  it('目录规则命中目录本身与其所有子路径', () => {
    const regexp = compileRule('node_modules/')
    expect(regexp.test('node_modules/react/index.js')).toBe(true)
    expect(regexp.test('node_modules')).toBe(true)
    expect(regexp.test('src/node_modules/x')).toBe(true)
    expect(regexp.test('src/app.ts')).toBe(false)
  })

  it('** 跨任意层级目录匹配', () => {
    const regexp = compileRule('**/*.tmp')
    expect(regexp.test('a.tmp')).toBe(true)
    expect(regexp.test('a/b/c.tmp')).toBe(true)
  })

  it('字符类与 ? 通配按 Go filepath.Match 语义工作', () => {
    expect(compileRule('*.py[cod]').test('foo.pyc')).toBe(true)
    expect(compileRule('*.py[cod]').test('foo.pyt')).toBe(false)
    expect(compileRule('file?.txt').test('file1.txt')).toBe(true)
    expect(compileRule('file?.txt').test('file12.txt')).toBe(false)
  })

  it('例外规则按最后匹配生效重新纳入路径', () => {
    const results = matchPaths('dist/app.js\ndist/keep.js', ['dist/', '!dist/keep.js'])
    expect(results[0]).toMatchObject({
      path: 'dist/app.js',
      excluded: true,
      matchedRule: 'dist/',
    })
    expect(results[1]).toMatchObject({
      path: 'dist/keep.js',
      excluded: false,
      matchedRule: '!dist/keep.js',
      negated: true,
    })
  })

  it('无规则命中时 excluded 为 false 且 matchedRule 为 null', () => {
    const [result] = matchPaths('src/app.ts', ['node_modules/'])
    expect(result).toEqual({
      path: 'src/app.ts',
      excluded: false,
      matchedRule: null,
      negated: false,
    })
  })

  it('自动剥离前导 ./ 与斜杠并忽略空行', () => {
    const result = matchPaths('./src/app.ts\n\n', ['src/'])[0]
    expect(result).toBeDefined()
    expect(result?.path).toBe('src/app.ts')
    expect(result?.excluded).toBe(true)
  })
})

describe('findRedundancyTips', () => {
  it('未覆盖 .git 时给出提示，覆盖 node_modules 后标记 covered', () => {
    const withoutNode = findRedundancyTips(['.env'])
    const nodeTip = withoutNode.find((tip) => tip.rule === 'node_modules/')
    expect(nodeTip?.covered).toBe(false)

    const withNode = findRedundancyTips(['node_modules/'])
    expect(withNode.find((tip) => tip.rule === 'node_modules/')?.covered).toBe(true)
  })
})
