'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  Empty,
  Input,
  Row,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ClearOutlined,
  CopyOutlined,
  ExperimentOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import { useI18n } from '@/lib/i18n';
import { copyToClipboard } from '@/lib/utils';
import type { ToolComponentProps } from '../loaders';
import { DEFAULT_SAMPLE_INPUT } from './constants';
import { getToolMessages } from './i18n';
import {
  buildValidationReport,
  validateJsonRpcMessages,
  type JsonRpcMessageKind,
  type ValidatedMessage,
  type ValidationIssue,
} from './utils/validator';

const monoStyle: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  overflowWrap: 'anywhere',
  wordBreak: 'break-all',
};

const JsonRpcMessageValidator: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const { language } = useI18n();
  const text = getToolMessages(language);
  const [input, setInput] = React.useState(defaultInput ?? DEFAULT_SAMPLE_INPUT);
  const [messageApi, contextHolder] = message.useMessage();

  const result = React.useMemo(() => validateJsonRpcMessages(input), [input]);
  const report = React.useMemo(() => buildValidationReport(result), [result]);

  const copyReport = async () => {
    try {
      await copyToClipboard(report);
      messageApi.success(text.copySuccess);
    } catch {
      messageApi.error(text.copyFailed);
    }
  };

  const issueColumns: ColumnsType<ValidationIssue> = [
    {
      title: text.severity,
      dataIndex: 'severity',
      width: 96,
      render: (severity: ValidationIssue['severity']) => (
        <Tag color={severity === 'error' ? 'red' : 'gold'}>
          {severity === 'error' ? text.stats.errors : text.stats.warnings}
        </Tag>
      ),
    },
    {
      title: text.pointer,
      dataIndex: 'pointer',
      width: 250,
      render: (pointer: string) => (
        <Typography.Text code style={monoStyle} title={pointer}>
          {pointer || '""'}
        </Typography.Text>
      ),
    },
    {
      title: text.message,
      dataIndex: 'message',
      render: (description: string) => (
        <Typography.Text style={{ overflowWrap: 'anywhere' }}>{description}</Typography.Text>
      ),
    },
  ];

  const messageColumns: ColumnsType<ValidatedMessage> = [
    {
      title: text.batchIndex,
      dataIndex: 'index',
      width: 120,
      render: (index: number) => <Typography.Text code>{index}</Typography.Text>,
    },
    {
      title: text.kind,
      dataIndex: 'kind',
      render: (kind: JsonRpcMessageKind) => (
        <Tag color={kind === 'request' || kind === 'notification' ? 'blue' : 'green'}>
          {text.stats[kind]}
        </Tag>
      ),
    },
  ];

  const statisticItems: Array<{ key: JsonRpcMessageKind | 'errors' | 'warnings'; value: number }> = [
    ...(['request', 'notification', 'response', 'error-response'] as const).map((kind) => ({
      key: kind,
      value: result.counts[kind],
    })),
    { key: 'errors', value: result.errorCount },
    { key: 'warnings', value: result.warningCount },
  ];

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      {contextHolder}
      <Tag icon={<SafetyCertificateOutlined />} color="green">
        {text.pureLocal}
      </Tag>

      <Card
        size="small"
        title={text.inputTitle}
        extra={
          <Space wrap>
            <Button
              size="small"
              icon={<ExperimentOutlined />}
              onClick={() => setInput(DEFAULT_SAMPLE_INPUT)}
            >
              {text.loadSample}
            </Button>
            <Button size="small" icon={<ClearOutlined />} onClick={() => setInput('')}>
              {text.clear}
            </Button>
          </Space>
        }
      >
        <Space direction="vertical" size="small" style={{ width: '100%' }}>
          <Input.TextArea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={text.placeholder}
            aria-label={text.inputAria}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            autoSize={{ minRows: 9, maxRows: 22 }}
            style={monoStyle}
          />
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {text.inputHint}
          </Typography.Text>
        </Space>
      </Card>

      <Card
        size="small"
        title={text.resultsTitle}
        extra={
          <Space wrap>
            <Typography.Text type="secondary">{text.document(result.documentKind)}</Typography.Text>
            <Button
              size="small"
              icon={<CopyOutlined />}
              disabled={result.status === 'empty'}
              onClick={() => void copyReport()}
            >
              {text.copyReport}
            </Button>
          </Space>
        }
      >
        {result.status === 'empty' ? (
          <Empty description={text.emptyInput} />
        ) : (
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Row gutter={[8, 8]}>
              {statisticItems.map((item) => (
                <Col key={item.key} xs={12} sm={8} lg={4}>
                  <Card size="small">
                    <Statistic title={text.stats[item.key]} value={item.value} />
                  </Card>
                </Col>
              ))}
            </Row>

            <Alert
              type={result.errorCount > 0 ? 'error' : result.warningCount > 0 ? 'warning' : 'success'}
              showIcon
              message={
                result.errorCount > 0
                  ? text.errorAlert(result.errorCount, result.warningCount)
                  : text.validAlert(result.warningCount)
              }
            />

            <div>
              <Typography.Text strong>
                {text.issuesTitle}（{result.issues.length}）
              </Typography.Text>
              {result.issues.length === 0 ? (
                <Typography.Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0 }}>
                  {text.noIssues}
                </Typography.Paragraph>
              ) : (
                <Table<ValidationIssue>
                  style={{ marginTop: 8 }}
                  rowKey={(issue, index) => `${issue.pointer}-${issue.code}-${index ?? 0}`}
                  size="small"
                  columns={issueColumns}
                  dataSource={result.issues}
                  pagination={result.issues.length > 10 ? { pageSize: 10, hideOnSinglePage: true } : false}
                  scroll={{ x: 720 }}
                />
              )}
              <Typography.Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0, fontSize: 12 }}>
                {text.warningsDoNotInvalidate}
              </Typography.Paragraph>
            </div>

            <div>
              <Typography.Text strong>
                {text.messagesTitle}（{result.messages.length}）
              </Typography.Text>
              {result.messages.length === 0 ? (
                <Typography.Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0 }}>
                  {text.messagesEmpty}
                </Typography.Paragraph>
              ) : (
                <Table<ValidatedMessage>
                  style={{ marginTop: 8 }}
                  rowKey="index"
                  size="small"
                  columns={messageColumns}
                  dataSource={result.messages}
                  pagination={false}
                />
              )}
            </div>
          </Space>
        )}
      </Card>

      <Alert type="info" showIcon message={text.scopeTitle} description={text.scopeDescription} />
    </Space>
  );
};

export default JsonRpcMessageValidator;
