'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Radio,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ClearOutlined,
  ExperimentOutlined,
  FileSearchOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import { LanguageEnum, useI18n } from '@/lib/i18n';
import type { ToolComponentProps } from '../loaders';
import { SAMPLE_PATHS } from './constants';
import { getToolMessages } from './i18n';
import {
  checkPortablePaths,
  type ConflictGroup,
  type ConflictMember,
  type PathIssue,
  type TargetPlatform,
} from './utils/checker';
import styles from './index.module.css';

const monoStyle: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
};

const FilenamePortabilityChecker: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const { language } = useI18n();
  const text = getToolMessages(language);
  const english = language === LanguageEnum.EN;
  const [input, setInput] = React.useState(defaultInput ?? SAMPLE_PATHS);
  const [target, setTarget] = React.useState<TargetPlatform>('windows');
  const [detectConflicts, setDetectConflicts] = React.useState(true);

  const result = React.useMemo(
    () => checkPortablePaths(input, { target, detectConflicts }),
    [input, target, detectConflicts],
  );
  const hasInput = input.length > 0;
  const hasPaths = result.stats.paths > 0;
  const targetHint = target === 'windows' ? text.windowsHint : text.posixHint;

  const issueColumns: ColumnsType<PathIssue> = [
    {
      title: text.line,
      dataIndex: 'line',
      width: 72,
      render: (line: number) => <Typography.Text code>{line}</Typography.Text>,
    },
    {
      title: text.severity,
      dataIndex: 'severity',
      width: 92,
      render: (severity: PathIssue['severity']) => (
        <Tag color={severity === 'error' ? 'red' : 'gold'}>
          {text.severityLabels[severity]}
        </Tag>
      ),
    },
    {
      title: text.code,
      dataIndex: 'code',
      width: 164,
      render: (code: PathIssue['code']) => (
        <Space direction="vertical" size={2}>
          <Typography.Text strong>{text.codeLabels[code]}</Typography.Text>
          <Typography.Text type="secondary" className={styles.codeText}>
            {code}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: text.path,
      dataIndex: 'path',
      width: 260,
      render: (path: string) => (
        <code style={monoStyle} className={styles.pathText} title={path}>
          {path}
        </code>
      ),
    },
    {
      title: text.explanation,
      key: 'message',
      render: (_, issue) => (
        <span className={styles.explanation}>
          {english ? issue.messageEn : issue.messageZh}
        </span>
      ),
    },
  ];

  const memberColumns: ColumnsType<ConflictMember> = [
    {
      title: text.line,
      dataIndex: 'line',
      width: 72,
      render: (line: number) => <Typography.Text code>{line}</Typography.Text>,
    },
    {
      title: text.path,
      dataIndex: 'path',
      render: (path: string, member) => (
        <Space direction="vertical" size={2} className={styles.memberPath}>
          <code style={monoStyle} className={styles.pathText}>
            {path}
          </code>
          <Typography.Text type="secondary" className={styles.codeText}>
            {member.segment}
          </Typography.Text>
        </Space>
      ),
    },
  ];

  const conflictColumns: ColumnsType<ConflictGroup> = [
    {
      title: text.directory,
      dataIndex: 'directory',
      width: 220,
      render: (directory: string) => (
        <code style={monoStyle} className={styles.pathText}>
          {directory === '.' ? text.root : directory}
        </code>
      ),
    },
    {
      title: text.reason,
      dataIndex: 'reasons',
      width: 280,
      render: (reasons: ConflictGroup['reasons']) => (
        <Space size={[4, 4]} wrap>
          {reasons.map((reason) => (
            <Tag key={reason} color="volcano">
              {text.reasonLabels[reason]}
            </Tag>
          ))}
        </Space>
      ),
    },
    {
      title: text.members,
      dataIndex: 'members',
      width: 130,
      render: (members: ConflictMember[]) => (
        <Typography.Text>{members.length}</Typography.Text>
      ),
    },
  ];

  const metrics = [
    { label: text.paths, value: result.stats.paths, tone: 'neutral' },
    { label: text.issues, value: result.stats.issues, tone: result.stats.issues ? 'active' : 'neutral' },
    { label: text.errors, value: result.stats.errors, tone: result.stats.errors ? 'error' : 'neutral' },
    { label: text.warnings, value: result.stats.warnings, tone: result.stats.warnings ? 'warning' : 'neutral' },
    { label: text.duplicates, value: result.stats.duplicates, tone: 'neutral' },
    { label: text.conflictGroups, value: result.stats.conflictGroups, tone: result.stats.conflictGroups ? 'conflict' : 'neutral' },
  ] as const;

  return (
    <div className={styles.container}>
      <div>
        <Tag icon={<SafetyCertificateOutlined />} color="green">
          {text.localBadge}
        </Tag>
      </div>

      <Card
        size="small"
        title={text.inputTitle}
        extra={
          <Space wrap>
            <Button
              size="small"
              icon={<ExperimentOutlined />}
              onClick={() => setInput(SAMPLE_PATHS)}
            >
              {text.loadSample}
            </Button>
            <Button size="small" icon={<ClearOutlined />} onClick={() => setInput('')}>
              {text.clear}
            </Button>
          </Space>
        }
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Input.TextArea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={text.placeholder}
            aria-label={text.inputTitle}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            autoSize={{ minRows: 7, maxRows: 18 }}
            style={monoStyle}
          />
          <Typography.Text type="secondary" className={styles.hint}>
            {text.inputHint}
          </Typography.Text>

          <div className={styles.controls}>
            <div className={styles.controlBlock}>
              <Typography.Text strong>{text.target}</Typography.Text>
              <Radio.Group
                value={target}
                onChange={(event) => setTarget(event.target.value as TargetPlatform)}
                optionType="button"
                buttonStyle="solid"
                aria-label={text.target}
              >
                <Radio.Button value="windows">{text.windows}</Radio.Button>
                <Radio.Button value="posix">{text.posix}</Radio.Button>
              </Radio.Group>
              <Typography.Text type="secondary" className={styles.hint}>
                {targetHint}
              </Typography.Text>
            </div>
            <div className={styles.controlBlock}>
              <Space size={8}>
                <Switch
                  checked={detectConflicts}
                  onChange={setDetectConflicts}
                  aria-label={text.detectConflicts}
                />
                <Typography.Text>{text.detectConflicts}</Typography.Text>
              </Space>
              <Typography.Text type="secondary" className={styles.hint}>
                {text.conflictsHint}
              </Typography.Text>
            </div>
          </div>

          <Alert type="info" showIcon message={text.privacy} />
        </Space>
      </Card>

      {result.truncated ? (
        <Alert
          type="warning"
          showIcon
          message={text.lineLimitWarning(result.lineLimit)}
        />
      ) : null}

      <Card size="small" title={text.statsTitle}>
        <div className={styles.statsGrid}>
          {metrics.map((metric) => (
            <div key={metric.label} className={`${styles.stat} ${styles[metric.tone]}`}>
              <span className={styles.statValue}>{metric.value}</span>
              <span className={styles.statLabel}>{metric.label}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card
        size="small"
        title={text.resultsTitle}
        extra={
          hasPaths && result.issues.length > 0 ? (
            <Typography.Text type="secondary">
              {text.issueCount(result.issues.length)}
            </Typography.Text>
          ) : undefined
        }
      >
        {!hasInput ? (
          <Empty description={text.emptyInput} />
        ) : !hasPaths ? (
          <Empty description={text.blankInput} />
        ) : result.issues.length === 0 ? (
          <Alert type="success" showIcon icon={<FileSearchOutlined />} message={text.noIssues} />
        ) : (
          <Table<PathIssue>
            rowKey="id"
            size="small"
            columns={issueColumns}
            dataSource={result.issues}
            pagination={
              result.issues.length > 12 ? { pageSize: 12, hideOnSinglePage: true } : false
            }
            scroll={{ x: 900 }}
          />
        )}
      </Card>

      {hasPaths ? (
        <Card
          size="small"
          title={text.conflictTitle}
          extra={
            result.conflicts.length > 0 ? (
              <Typography.Text type="secondary">
                {text.conflictSummary(result.stats.conflictGroups, result.stats.conflictMembers)}
              </Typography.Text>
            ) : undefined
          }
        >
          {result.conflicts.length === 0 ? (
            <Typography.Text type="secondary">{text.noConflicts}</Typography.Text>
          ) : (
            <Space direction="vertical" size="small" style={{ width: '100%' }}>
              <Typography.Text type="secondary" className={styles.hint}>
                {text.groupHint}
              </Typography.Text>
              <Table<ConflictGroup>
                rowKey="id"
                size="small"
                columns={conflictColumns}
                dataSource={result.conflicts}
                pagination={
                  result.conflicts.length > 8 ? { pageSize: 8, hideOnSinglePage: true } : false
                }
                scroll={{ x: 680 }}
                expandable={{
                  expandedRowRender: (group) => (
                    <Table<ConflictMember>
                      rowKey="line"
                      size="small"
                      columns={memberColumns}
                      dataSource={group.members}
                      pagination={false}
                      showHeader={false}
                      scroll={{ x: 420 }}
                    />
                  ),
                  rowExpandable: (group) => group.members.length > 0,
                }}
              />
            </Space>
          )}
        </Card>
      ) : null}
    </div>
  );
};

export default FilenamePortabilityChecker;
