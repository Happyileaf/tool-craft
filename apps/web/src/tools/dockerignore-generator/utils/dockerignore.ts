/**
 * .dockerignore 规则生成与命中模拟纯函数，不依赖 DOM 与 React。
 * Docker 使用 Go filepath.Match 风格规则：末尾 `/` 仅匹配目录，开头 `/` 锚定根，
 * `**` 跨任意层级目录，`!` 取反（例外重新纳入）。
 */

import { PRESET_GROUPS, REDUNDANCY_TIPS, type RedundancyTip } from '../constants'

/**
 * 将多行文本拆分为规则数组：去除逐行首尾空白，丢弃空行与纯注释行
 *
 * @param text - 原始多行文本
 * @returns 规范化后的规则数组
 */
export function splitRules(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'))
}

/**
 * 根据勾选的预设 key 与自定义规则生成 .dockerignore 文本。
 * 输出按预设分组顺序排列，每组以 `# 组名` 注释开头；
 * 已在前面出现的规则全局去重（取反规则 `!` 独立参与去重），顺序以首次出现为准。
 *
 * @param selectedKeys - 勾选的预设 key 数组
 * @param customRules - 自定义规则文本（每行一条）
 * @returns 生成的 .dockerignore 文本；无任何规则时返回空字符串
 */
export function generateDockerignore(selectedKeys: string[], customRules: string): string {
  const sections: string[] = []
  const seen = new Set<string>()

  for (const group of PRESET_GROUPS) {
    if (!selectedKeys.includes(group.key)) {
      continue
    }
    const lines: string[] = [`# ${group.label}`]
    for (const rule of group.rules) {
      if (seen.has(rule)) {
        continue
      }
      seen.add(rule)
      lines.push(rule)
    }
    sections.push(lines.join('\n'))
  }

  const custom = splitRules(customRules)
  if (custom.length > 0) {
    const lines: string[] = ['# 自定义规则']
    for (const rule of custom) {
      if (seen.has(rule)) {
        continue
      }
      seen.add(rule)
      lines.push(rule)
    }
    if (lines.length > 1) {
      sections.push(lines.join('\n'))
    }
  }

  return sections.join('\n\n')
}

/**
 * 将单条 glob 片段（不含 `/`）转换为正则源串。
 * 支持 `*`、`?`、字符类 `[...]`（含 `[!...]` 取反）与字面量转义。
 *
 * @param segment - 路径片段
 * @returns 可嵌入正则表达式的源串
 */
function globSegmentToRegExp(segment: string): string {
  let source = ''
  for (let index = 0; index < segment.length; index += 1) {
    const char = segment[index]
    if (char === undefined) {
      continue
    }
    if (char === '*') {
      source += '[^/]*'
    } else if (char === '?') {
      source += '[^/]'
    } else if (char === '[') {
      const closeIndex = segment.indexOf(']', index + 1)
      if (closeIndex === -1) {
        source += '\\['
      } else {
        let body = segment.slice(index + 1, closeIndex)
        if (body.startsWith('!')) {
          body = `^${body.slice(1)}`
        }
        source += `[${body}]`
        index = closeIndex
      }
    } else {
      source += char.replace(/[.+^${}()|\\]/g, '\\$&')
    }
  }
  return source
}

/**
 * 将一条 .dockerignore 规则编译为匹配相对路径的正则表达式。
 * - 去掉开头 `!` 与首尾 `/`
 * - 显式含 `/` 的规则锚定根目录；不含 `/` 的规则匹配任意层级的同名项
 * - `**` 匹配任意层级（含零层）目录；末尾 `/` 表示仅目录，同时命中其子路径
 *
 * @param rule - .dockerignore 规则
 * @returns 编译后的正则
 */
export function compileRule(rule: string): RegExp {
  let body = rule.trim()
  if (body.startsWith('!')) {
    body = body.slice(1)
  }
  const dirOnly = body.endsWith('/')
  if (dirOnly) {
    body = body.slice(0, -1)
  }
  const leadingSlash = body.startsWith('/')
  if (leadingSlash) {
    body = body.slice(1)
  }
  // Docker 语义：规则中出现路径分隔符即锚定根目录；裸名（如 *.log）可在任意层级命中
  const anchored = leadingSlash || body.includes('/')

  const segments = body.split('/').filter((segment) => segment !== '')
  const segmentPatterns: string[] = []
  for (const segment of segments) {
    if (segment === '**') {
      // 跨任意层级（含零层）
      segmentPatterns.push('**')
    } else if (segment.includes('**')) {
      // 形如 a**b、**x 等：把 ** 展开为跨字符匹配，剩余部分按 glob 处理
      segmentPatterns.push(
        globSegmentToRegExp(segment.replace(/\*\*/g, '*')).replace(/\[\^\/\]\*/g, '.*'),
      )
    } else {
      segmentPatterns.push(globSegmentToRegExp(segment))
    }
  }

  let pattern = ''
  segmentPatterns.forEach((part, index) => {
    if (part === '**') {
      // ** 可匹配零或任意层级；与下一非 ** 片段合并：
      // 零层直接命中该片段，多层时要求至少一个父目录
      const next = segmentPatterns[index + 1]
      if (next !== undefined && next !== '**') {
        pattern += `(?:[^/]+(?:/[^/]+)*/${next}|${next})?`
      } else {
        pattern += '(?:/[^/]+)*'
      }
    } else if (segmentPatterns[index - 1] === '**') {
      // 已被前一个 ** 合并消费
      return
    } else {
      pattern += `${index === 0 ? '' : '/'}${part}`
    }
  })

  const prefix = anchored ? '^' : '^(?:.*/)?'
  // 目录规则可命中其下任意子路径；文件规则要求路径末端正好匹配
  const suffix = dirOnly ? '(?:/.*)?$' : '$'
  return new RegExp(`${prefix}${pattern}${suffix}`)
}

/** 单条规则的编译结果与取反标记 */
export interface CompiledRule {
  /** 原始规则 */
  raw: string
  /** 是否为例外规则（! 开头） */
  negated: boolean
  /** 是否仅匹配目录 */
  dirOnly: boolean
  /** 编译后的正则 */
  regexp: RegExp
}

/**
 * 编译全部规则，保留顺序以便按“最后匹配生效”语义判定。
 *
 * @param rules - 规范化规则数组
 * @returns 编译结果数组
 */
export function compileRules(rules: string[]): CompiledRule[] {
  return rules.map((raw) => {
    const negated = raw.startsWith('!')
    const dirOnly = raw.replace(/^!/, '').endsWith('/')
    return { raw, negated, dirOnly, regexp: compileRule(raw) }
  })
}

/** 单个路径的模拟判定结果 */
export interface PathMatchResult {
  /** 被判定的相对路径 */
  path: string
  /** 最终是否被排除 */
  excluded: boolean
  /** 最后生效的规则；无规则命中时为 null */
  matchedRule: string | null
  /** 生效规则是否为例外规则 */
  negated: boolean
}

/**
 * 按 Docker 语义判定一组路径是否会被排除。
 * 规则自上而下求值，后匹配的规则覆盖先前结论；`!` 规则重新纳入路径。
 * 目录规则同时命中该目录及其所有子路径。
 *
 * @param paths - 待判定的相对路径（每行一条）
 * @param rules - 规范化规则数组
 * @returns 逐条判定结果
 */
export function matchPaths(paths: string, rules: string[]): PathMatchResult[] {
  const compiled = compileRules(rules)
  const normalizedPaths = paths
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^\.\//, '').replace(/^\/+/, ''))
    .filter((line) => line !== '')

  return normalizedPaths.map((path) => {
    let excluded = false
    let matchedRule: string | null = null
    let negated = false

    for (const rule of compiled) {
      const hit = rule.regexp.test(path)
      if (hit) {
        excluded = !rule.negated
        matchedRule = rule.raw
        negated = rule.negated
      }
    }

    return { path, excluded, matchedRule, negated }
  })
}

/** 冗余项提示结果 */
export interface RedundancyResult extends RedundancyTip {
  /** 当前规则集是否已覆盖该提示路径 */
  covered: boolean
}

/**
 * 检查常见冗余路径是否已被当前规则集排除，未覆盖的条目用于提示用户。
 *
 * @param rules - 规范化规则数组
 * @returns 带覆盖标记的提示清单
 */
export function findRedundancyTips(rules: string[]): RedundancyResult[] {
  const compiled = compileRules(rules)
  return REDUNDANCY_TIPS.map((tip) => {
    const covered = compiled.some((rule) => !rule.negated && rule.regexp.test(tip.path))
    return { ...tip, covered }
  })
}
