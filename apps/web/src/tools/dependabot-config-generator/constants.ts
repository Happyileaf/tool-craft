import type { DependabotUpdate, PackageEcosystem, ScheduleInterval } from './utils/dependabot'

export const DEFAULT_DIRECTORY = '/'
export const DEFAULT_SCHEDULE_INTERVAL: ScheduleInterval = 'weekly'
export const DEFAULT_OPEN_PULL_REQUESTS_LIMIT = 10

export const ECOSYSTEM_OPTIONS: { label: string; value: PackageEcosystem }[] = [
  { label: 'npm', value: 'npm' },
  { label: 'GitHub Actions（github-actions）', value: 'github-actions' },
]

export const SCHEDULE_OPTIONS: { label: string; value: ScheduleInterval }[] = [
  { label: '每日（daily）', value: 'daily' },
  { label: '每周（weekly）', value: 'weekly' },
  { label: '每月（monthly）', value: 'monthly' },
]

export function createUpdate(
  id: number,
  packageEcosystem: PackageEcosystem = 'npm',
): DependabotUpdate {
  return {
    id,
    packageEcosystem,
    directory: DEFAULT_DIRECTORY,
    scheduleInterval: DEFAULT_SCHEDULE_INTERVAL,
    openPullRequestsLimit: DEFAULT_OPEN_PULL_REQUESTS_LIMIT,
  }
}

export function createDefaultUpdates(): DependabotUpdate[] {
  return [createUpdate(1, 'npm')]
}
