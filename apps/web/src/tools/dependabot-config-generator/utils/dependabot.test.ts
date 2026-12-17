import { describe, expect, it } from 'vitest'
import {
  generateDependabotYaml,
  validateDependabotUpdates,
  type DependabotUpdate,
} from './dependabot'

function update(partial: Partial<DependabotUpdate> = {}): DependabotUpdate {
  return {
    id: 1,
    packageEcosystem: 'npm',
    directory: '/',
    scheduleInterval: 'weekly',
    openPullRequestsLimit: 10,
    ...partial,
  }
}

describe('generateDependabotYaml', () => {
  it('按固定字段顺序生成 npm + github-actions 两项', () => {
    const output = generateDependabotYaml([
      update(),
      update({
        id: 2,
        packageEcosystem: 'github-actions',
        scheduleInterval: 'monthly',
        openPullRequestsLimit: 20,
      }),
    ])

    expect(output).toBe(
      [
        'version: 2',
        'updates:',
        '  - package-ecosystem: npm',
        '    directory: /',
        '    schedule:',
        '      interval: weekly',
        '    open-pull-requests-limit: 10',
        '  - package-ecosystem: github-actions',
        '    directory: /',
        '    schedule:',
        '      interval: monthly',
        '    open-pull-requests-limit: 20',
      ].join('\n'),
    )
  })

  it.each(['daily', 'weekly', 'monthly'] as const)('支持 %s schedule interval', (interval) => {
    const output = generateDependabotYaml([update({ scheduleInterval: interval })])
    expect(output).toContain(`      interval: ${interval}\n`)
    expect(validateDependabotUpdates([update({ scheduleInterval: interval })]).errors).toEqual([])
  })

  it('普通根目录和子目录不加引号', () => {
    const output = generateDependabotYaml([update({ directory: '/frontend' })])
    expect(output).toContain('    directory: /frontend\n')
    expect(output).not.toContain('directory: "/frontend"')
  })

  it('含 #、冒号、双引号或反斜杠的目录使用 JSON 双引号转义', () => {
    const specialDirectory = '/frontend#team:"2026"\\ci'
    const output = generateDependabotYaml([update({ directory: specialDirectory })])

    expect(output).toContain(`    directory: ${JSON.stringify(specialDirectory)}\n`)
    expect(output).toContain('directory: "/frontend#team:\\"2026\\"\\\\ci"')
    expect(output.split('\n')).toHaveLength(7)
  })

  it('校验失败时不生成 YAML', () => {
    expect(generateDependabotYaml([update({ openPullRequestsLimit: 0 })])).toBe('')
    expect(generateDependabotYaml([])).toBe('')
  })
})

describe('validateDependabotUpdates', () => {
  it('接受 PR 上限边界值 1 和 100', () => {
    expect(validateDependabotUpdates([update({ openPullRequestsLimit: 1 })]).errors).toEqual([])
    expect(validateDependabotUpdates([update({ openPullRequestsLimit: 100 })]).errors).toEqual([])
  })

  it.each([0, 101, 1.5])('拒绝非法 PR 上限 %s', (limit) => {
    const result = validateDependabotUpdates([update({ openPullRequestsLimit: limit })])
    expect(result.errors).toHaveLength(1)
    expect(result.errors[0]).toContain('1–100 的整数')
  })

  it('至少保留一个 update 项', () => {
    const result = validateDependabotUpdates([])
    expect(result.errors).toEqual(['至少保留一个 update 项。'])
  })

  it('拒绝相同 ecosystem + directory 的重复项，但允许不同生态或不同目录', () => {
    const duplicate = validateDependabotUpdates([update({ id: 1 }), update({ id: 2 })])
    expect(duplicate.errors).toHaveLength(1)
    expect(duplicate.errors[0]).toContain('第 2 项与第 1 项')
    expect(duplicate.errors[0]).toContain('重复')

    expect(
      validateDependabotUpdates([
        update({ id: 1 }),
        update({ id: 2, packageEcosystem: 'github-actions' }),
      ]).errors,
    ).toEqual([])

    expect(
      validateDependabotUpdates([update({ id: 1 }), update({ id: 2, directory: '/frontend' })])
        .errors,
    ).toEqual([])
  })

  it('directory 必填且必须以 / 开头', () => {
    expect(validateDependabotUpdates([update({ directory: '' })]).errors[0]).toContain(
      'directory 不能为空',
    )
    expect(validateDependabotUpdates([update({ directory: 'frontend' })]).errors[0]).toContain(
      '必须以 / 开头',
    )
  })

  it.each(['\n', '\r', '\r\n'])('目录中的换行序列 %j 会被拒绝且不能进入输出', (lineBreak) => {
    const directory = `/${lineBreak}schedule:\n      interval: daily`
    const item = update({ directory })
    const result = validateDependabotUpdates([item])

    expect(result.errors.some((error) => error.includes('控制字符'))).toBe(true)
    expect(generateDependabotYaml([item])).toBe('')
  })
})
