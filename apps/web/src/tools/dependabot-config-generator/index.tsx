'use client'

import React from 'react'
import { Alert, Button, Card, Empty, Input, InputNumber, Select, Space, message } from 'antd'
import { CopyOutlined, DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import type { ToolComponentProps } from '../loaders'
import { copyToClipboard } from '@/lib/utils'
import {
  ECOSYSTEM_OPTIONS,
  SCHEDULE_OPTIONS,
  createDefaultUpdates,
  createUpdate,
} from './constants'
import {
  generateDependabotYaml,
  validateDependabotUpdates,
  type DependabotUpdate,
  type PackageEcosystem,
} from './utils/dependabot'

const fieldStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  minWidth: 0,
}

const fieldGridStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
  gap: 12,
}

const outputStyle: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 13,
  lineHeight: 1.6,
  margin: 0,
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
}

const hintStyle: React.CSSProperties = {
  color: 'rgb(107 114 128)',
  fontSize: 13,
  lineHeight: 1.8,
  marginTop: 12,
}

/** Dependabot 最小配置生成器：维护多个生态的目录、频率与 PR 上限。 */
const DependabotConfigGenerator: React.FC<ToolComponentProps> = () => {
  const [updates, setUpdates] = React.useState<DependabotUpdate[]>(createDefaultUpdates)

  const validation = React.useMemo(() => validateDependabotUpdates(updates), [updates])
  const output = React.useMemo(() => generateDependabotYaml(updates), [updates])

  const updateItem = (id: number, patch: Partial<DependabotUpdate>): void => {
    setUpdates((previous) =>
      previous.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    )
  }

  const addItem = (packageEcosystem: PackageEcosystem): void => {
    setUpdates((previous) => {
      const nextId = previous.reduce((max, item) => Math.max(max, item.id), 0) + 1
      return [...previous, createUpdate(nextId, packageEcosystem)]
    })
  }

  const removeItem = (id: number): void => {
    setUpdates((previous) => {
      if (previous.length <= 1) {
        return previous
      }
      return previous.filter((item) => item.id !== id)
    })
  }

  const copyOutput = async (): Promise<void> => {
    if (output === '') {
      message.warning('请先修正配置中的问题')
      return
    }
    await copyToClipboard(output)
    message.success('Dependabot YAML 已复制')
  }

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      {updates.map((item, index) => (
        <Card
          key={item.id}
          size="small"
          title={`更新项 ${index + 1}`}
          extra={
            <Button
              size="small"
              danger
              icon={<DeleteOutlined />}
              disabled={updates.length === 1}
              onClick={() => removeItem(item.id)}
            >
              删除
            </Button>
          }
        >
          <div style={fieldGridStyle}>
            <div style={fieldStyle}>
              <label htmlFor={`dependabot-ecosystem-${item.id}`}>包生态</label>
              <Select
                id={`dependabot-ecosystem-${item.id}`}
                value={item.packageEcosystem}
                options={ECOSYSTEM_OPTIONS}
                onChange={(value: PackageEcosystem) =>
                  updateItem(item.id, { packageEcosystem: value })
                }
              />
            </div>
            <div style={fieldStyle}>
              <label htmlFor={`dependabot-directory-${item.id}`}>directory（以 / 开头）</label>
              <Input
                id={`dependabot-directory-${item.id}`}
                value={item.directory}
                placeholder="/ 或 /frontend"
                onChange={(event) => updateItem(item.id, { directory: event.target.value })}
              />
            </div>
            <div style={fieldStyle}>
              <label htmlFor={`dependabot-interval-${item.id}`}>检查频率</label>
              <Select
                id={`dependabot-interval-${item.id}`}
                value={item.scheduleInterval}
                options={SCHEDULE_OPTIONS}
                onChange={(value) => updateItem(item.id, { scheduleInterval: value })}
              />
            </div>
            <div style={fieldStyle}>
              <label htmlFor={`dependabot-limit-${item.id}`}>开放 PR 上限（1–100 的整数）</label>
              <InputNumber
                id={`dependabot-limit-${item.id}`}
                min={1}
                max={100}
                step={1}
                value={item.openPullRequestsLimit}
                onChange={(value) => updateItem(item.id, { openPullRequestsLimit: value })}
                style={{ width: '100%' }}
              />
            </div>
          </div>
        </Card>
      ))}

      <Space wrap>
        <Button block icon={<PlusOutlined />} onClick={() => addItem('npm')}>
          添加 npm 更新项
        </Button>
        <Button block icon={<PlusOutlined />} onClick={() => addItem('github-actions')}>
          添加 github-actions 更新项
        </Button>
      </Space>

      {validation.errors.length > 0 ? (
        <Alert
          type="warning"
          showIcon
          message="配置校验未通过，暂不生成成功 YAML"
          description={
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {validation.errors.map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          }
        />
      ) : null}

      <Card
        title=".github/dependabot.yml 预览"
        extra={
          <Button
            type="primary"
            icon={<CopyOutlined />}
            disabled={output === ''}
            onClick={copyOutput}
          >
            复制
          </Button>
        }
      >
        {output === '' ? (
          <Empty
            description={validation.errors.length > 0 ? '请先修正上述问题' : '暂无更新项'}
            image={Empty.PRESENTED_IMAGE_SIMPLE}
          />
        ) : (
          <pre style={outputStyle}>{output}</pre>
        )}
        <div style={hintStyle}>
          仅生成包含所列字段的最小配置，不代表完整 Dependabot Schema
          校验；所有处理均在浏览器本地完成。
        </div>
      </Card>
    </Space>
  )
}

export default DependabotConfigGenerator
