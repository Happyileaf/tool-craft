/**
 * Dependabot version: 2 最小配置的校验与确定性 YAML 输出。
 * 这里只覆盖本工具提供的字段，不构成完整 Dependabot Schema 校验。
 */

export const PACKAGE_ECOSYSTEMS = ['npm', 'github-actions'] as const
export type PackageEcosystem = (typeof PACKAGE_ECOSYSTEMS)[number]

export const SCHEDULE_INTERVALS = ['daily', 'weekly', 'monthly'] as const
export type ScheduleInterval = (typeof SCHEDULE_INTERVALS)[number]

/** 一条 Dependabot updates 配置；id 仅用于 React 列表渲染 */
export interface DependabotUpdate {
  id: number
  packageEcosystem: PackageEcosystem
  directory: string
  scheduleInterval: ScheduleInterval
  openPullRequestsLimit: number | null
}

export interface DependabotValidation {
  errors: string[]
}

const PLAIN_DIRECTORY_PATTERN = /^\/[A-Za-z0-9._/-]*$/
const UNSAFE_SINGLE_LINE_PATTERN = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/

/**
 * 校验更新项。重复项按 package-ecosystem + directory 的原始值判断。
 */
export function validateDependabotUpdates(updates: DependabotUpdate[]): DependabotValidation {
  const errors: string[] = []

  if (updates.length === 0) {
    errors.push('至少保留一个 update 项。')
  }

  const firstOccurrence = new Map<string, number>()

  updates.forEach((update, index) => {
    const itemLabel = `第 ${index + 1} 项`

    if (!(PACKAGE_ECOSYSTEMS as readonly string[]).includes(update.packageEcosystem)) {
      errors.push(`${itemLabel}：package-ecosystem 仅支持 npm 或 github-actions。`)
    }

    if (update.directory.trim() === '') {
      errors.push(`${itemLabel}：directory 不能为空。`)
    } else if (!update.directory.startsWith('/')) {
      errors.push(`${itemLabel}：directory 必须以 / 开头。`)
    }

    if (UNSAFE_SINGLE_LINE_PATTERN.test(update.directory)) {
      errors.push(`${itemLabel}：directory 不能包含 CR、LF、Tab 或其他控制字符。`)
    }

    if (!(SCHEDULE_INTERVALS as readonly string[]).includes(update.scheduleInterval)) {
      errors.push(`${itemLabel}：schedule.interval 仅支持 daily、weekly 或 monthly。`)
    }

    const limit = update.openPullRequestsLimit
    if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 100) {
      errors.push(`${itemLabel}：open-pull-requests-limit 必须是 1–100 的整数。`)
    }

    const duplicateKey = JSON.stringify([update.packageEcosystem, update.directory])
    const firstIndex = firstOccurrence.get(duplicateKey)
    if (firstIndex === undefined) {
      firstOccurrence.set(duplicateKey, index + 1)
    } else {
      errors.push(`${itemLabel}与第 ${firstIndex} 项的 package-ecosystem + directory 重复。`)
    }
  })

  return { errors }
}

/** 普通路径不加引号，其余可打印单行路径使用兼容 YAML 的 JSON 字符串 */
function formatDirectory(directory: string): string {
  return PLAIN_DIRECTORY_PATTERN.test(directory) ? directory : JSON.stringify(directory)
}

/**
 * 生成最小 YAML。存在任何校验错误时返回空字符串，避免展示看似成功的配置。
 */
export function generateDependabotYaml(updates: DependabotUpdate[]): string {
  if (validateDependabotUpdates(updates).errors.length > 0) {
    return ''
  }

  const lines = ['version: 2', 'updates:']

  for (const update of updates) {
    lines.push(
      `  - package-ecosystem: ${update.packageEcosystem}`,
      `    directory: ${formatDirectory(update.directory)}`,
      '    schedule:',
      `      interval: ${update.scheduleInterval}`,
      `    open-pull-requests-limit: ${String(update.openPullRequestsLimit)}`,
    )
  }

  return lines.join('\n')
}
