'use client'

import React from 'react'
import type { ToolComponentProps } from '../loaders'
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Empty,
  Input,
  Space,
  Statistic,
  Table,
  Tag,
  message,
} from 'antd'
import { CopyOutlined, ReloadOutlined, SafetyCertificateOutlined } from '@ant-design/icons'
import { copyToClipboard } from '@/lib/utils'
import {
  DEFAULT_CUSTOM_RULES,
  DEFAULT_SAMPLE_PATHS,
  DEFAULT_SELECTED_KEYS,
  PRESET_GROUPS,
} from './constants'
import {
  findRedundancyTips,
  generateDockerignore,
  matchPaths,
  splitRules,
} from './utils/dockerignore'
import styles from './index.module.css'

/**
 * .dockerignore 生成器：勾选技术栈 / 场景预设并追加自定义规则，
 * 实时拼装去重后的忽略文件，支持规则命中模拟与常见冗余项提示，全部本地运算。
 *
 * @returns .dockerignore 生成器交互界面
 */
const DockerignoreGenerator: React.FC<ToolComponentProps> = () => {
  const [selectedKeys, setSelectedKeys] = React.useState<string[]>(DEFAULT_SELECTED_KEYS)
  const [customRules, setCustomRules] = React.useState<string>(DEFAULT_CUSTOM_RULES)
  const [samplePaths, setSamplePaths] = React.useState<string>(DEFAULT_SAMPLE_PATHS)

  const output = React.useMemo(
    () => generateDockerignore(selectedKeys, customRules),
    [selectedKeys, customRules],
  )

  const allRules = React.useMemo(() => splitRules(output), [output])

  const matchResults = React.useMemo(
    () => matchPaths(samplePaths, allRules),
    [samplePaths, allRules],
  )

  const redundancyTips = React.useMemo(() => findRedundancyTips(allRules), [allRules])

  const uncoveredTips = redundancyTips.filter((tip) => !tip.covered)

  const toggleKey = (key: string, checked: boolean): void => {
    setSelectedKeys((previous) =>
      checked ? [...previous, key] : previous.filter((item) => item !== key),
    )
  }

  const resetSample = (): void => {
    setSelectedKeys(DEFAULT_SELECTED_KEYS)
    setCustomRules(DEFAULT_CUSTOM_RULES)
    setSamplePaths(DEFAULT_SAMPLE_PATHS)
  }

  const copyOutput = async (): Promise<void> => {
    if (output === '') {
      message.warning('暂无规则，请先勾选预设或填写自定义规则')
      return
    }
    await copyToClipboard(output)
    message.success('.dockerignore 内容已复制')
  }

  const excludedCount = matchResults.filter((item) => item.excluded).length

  return (
    <div className={styles.container}>
      <Card
        title="选择预设（技术栈 / 场景）"
        extra={
          <Space>
            <Button
              size="small"
              onClick={() => setSelectedKeys(PRESET_GROUPS.map((group) => group.key))}
            >
              全选
            </Button>
            <Button size="small" onClick={() => setSelectedKeys([])}>
              全不选
            </Button>
            <Button size="small" icon={<ReloadOutlined />} onClick={resetSample}>
              载入示例
            </Button>
          </Space>
        }
      >
        <div className={styles.grid}>
          {PRESET_GROUPS.map((group) => (
            <Checkbox
              key={group.key}
              className={styles.checkboxLine}
              checked={selectedKeys.includes(group.key)}
              onChange={(event) => toggleKey(group.key, event.target.checked)}
            >
              {group.label}
            </Checkbox>
          ))}
        </div>
      </Card>

      <Card title="自定义规则（每行一条，追加到末尾并自动去重；! 开头为例外规则）">
        <Input.TextArea
          value={customRules}
          onChange={(event) => setCustomRules(event.target.value)}
          placeholder={'如：\n!dist/keep.js\n/local-only/'}
          autoSize={{ minRows: 4, maxRows: 10 }}
          spellCheck={false}
        />
      </Card>

      <div className={styles.panels}>
        <Card
          className={styles.card}
          title=".dockerignore 预览"
          extra={
            <Button type="primary" size="small" icon={<CopyOutlined />} onClick={copyOutput}>
              复制
            </Button>
          }
        >
          {output === '' ? (
            <Empty
              description="尚未选择任何预设，也没有自定义规则"
              image={Empty.PRESENTED_IMAGE_SIMPLE}
            />
          ) : (
            <pre className={styles.output}>{output}</pre>
          )}
          <Space style={{ marginTop: 12 }} size="large">
            <Statistic value={allRules.length} title="生效规则数" valueStyle={{ fontSize: 20 }} />
            <Statistic
              value={new Blob([output]).size}
              title="文件体积（字节）"
              valueStyle={{ fontSize: 20 }}
            />
          </Space>
          <div className={styles.hint}>
            <SafetyCertificateOutlined />
            规则仅在浏览器本地拼装，不发起任何网络请求；同名规则跨预设只保留首次出现位置。
          </div>
        </Card>

        <Card className={styles.card} title="规则命中模拟（每行一个相对构建上下文的路径）">
          <Input.TextArea
            value={samplePaths}
            onChange={(event) => setSamplePaths(event.target.value)}
            autoSize={{ minRows: 5, maxRows: 10 }}
            spellCheck={false}
            placeholder="如：src/app.ts"
          />
          <Table
            className={styles.matchTable}
            size="small"
            pagination={false}
            rowKey="path"
            dataSource={matchResults}
            columns={[
              {
                title: '路径',
                dataIndex: 'path',
                key: 'path',
                ellipsis: true,
              },
              {
                title: '结论',
                dataIndex: 'excluded',
                key: 'excluded',
                width: 90,
                render: (excluded: boolean, record) =>
                  excluded ? (
                    <Tag color={record.negated ? 'gold' : 'red'}>
                      {record.negated ? '例外纳入' : '排除'}
                    </Tag>
                  ) : (
                    <Tag color="green">保留</Tag>
                  ),
              },
              {
                title: '命中规则',
                dataIndex: 'matchedRule',
                key: 'matchedRule',
                width: 150,
                render: (rule: string | null) => rule ?? '—',
              },
            ]}
          />
          <div className={styles.hint}>
            {matchResults.length} 条路径中 {excludedCount} 条将被排除在构建上下文之外。
          </div>
        </Card>
      </div>

      <Card title="未忽略的常见冗余项">
        {uncoveredTips.length === 0 ? (
          <Alert type="success" showIcon message="常见冗余路径均已被当前规则覆盖" />
        ) : (
          <div className={styles.tips}>
            {uncoveredTips.map((tip) => (
              <Alert
                key={tip.rule}
                type="warning"
                showIcon
                message={
                  <span>
                    <code>{tip.rule}</code> — {tip.reason}（示例路径 <code>{tip.path}</code>{' '}
                    当前会被送入上下文）
                  </span>
                }
              />
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}

export default DockerignoreGenerator
