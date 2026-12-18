'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Empty,
  Input,
  Space,
  Switch,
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
import { SAMPLE_REMOTE_INPUT } from './constants';
import { getToolMessages } from './i18n';
import {
  buildSanitizedText,
  buildWebUrlsText,
  parseRemoteLines,
  successfulRemotes,
  type ParsedGitRemote,
  type RemoteLineResult,
} from './utils/remote';

const monoStyle: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  overflowWrap: 'anywhere',
  wordBreak: 'break-all',
};

const smallSpace = 8;

const GitRemoteSanitizer: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const { language } = useI18n();
  const text = getToolMessages(language);
  const [input, setInput] = React.useState(defaultInput ?? SAMPLE_REMOTE_INPUT);
  const [removeSshLogin, setRemoveSshLogin] = React.useState(false);
  const [messageApi, contextHolder] = message.useMessage();

  const result = React.useMemo(
    () => parseRemoteLines(input, { removeSshLogin }),
    [input, removeSshLogin],
  );
  const remotes = React.useMemo(() => successfulRemotes(result), [result]);
  const webUrlCount = remotes.filter((remote) => remote.webUrl !== null).length;
  const webUrlsText = React.useMemo(() => buildWebUrlsText(result), [result]);
  const sanitizedText = React.useMemo(() => buildSanitizedText(result), [result]);

  const copy = async (content: string, target: string) => {
    if (!content) return;
    try {
      await copyToClipboard(content);
      messageApi.success(text.copySuccess(target));
    } catch {
      messageApi.error(text.copyFailed);
    }
  };

  const renderRemoteDetails = (remote: ParsedGitRemote) => {
    const fields: Array<{ label: string; value: React.ReactNode }> = [
      { label: text.protocol, value: remote.protocol },
      { label: text.login, value: remote.login ?? text.none },
      { label: text.host, value: remote.host },
      { label: text.port, value: remote.port ?? text.none },
      { label: text.path, value: remote.path },
      { label: text.owner, value: remote.owner ?? text.none },
      { label: text.group, value: remote.group ?? text.none },
      { label: text.repo, value: remote.repo },
      { label: text.gitSuffix, value: remote.gitSuffix ? text.yes : text.no },
    ];

    return (
      <Space direction="vertical" size="small" style={{ width: '100%' }}>
        <Descriptions bordered size="small" column={{ xs: 1, sm: 2, lg: 3 }}>
          {fields.map((field) => (
            <Descriptions.Item key={field.label} label={field.label}>
              <span style={monoStyle}>{field.value}</span>
            </Descriptions.Item>
          ))}
        </Descriptions>
        <Space size={smallSpace} wrap>
          <Button
            size="small"
            icon={<CopyOutlined />}
            onClick={(event) => {
              event.stopPropagation();
              void copy(remote.sanitized, text.copyRemote);
            }}
          >
            {text.copyRemote}
          </Button>
          {remote.webUrl ? (
            <Button
              size="small"
              icon={<CopyOutlined />}
              onClick={(event) => {
                event.stopPropagation();
                void copy(remote.webUrl ?? '', text.copyWeb);
              }}
            >
              {text.copyWeb}
            </Button>
          ) : null}
        </Space>
      </Space>
    );
  };

  const columns: ColumnsType<RemoteLineResult> = [
    {
      title: text.line,
      dataIndex: 'lineNumber',
      width: 72,
      render: (lineNumber: number) => <Typography.Text code>{lineNumber}</Typography.Text>,
    },
    {
      title: text.status,
      dataIndex: 'ok',
      width: 84,
      render: (ok: boolean) => <Tag color={ok ? 'green' : 'red'}>{ok ? text.valid : text.invalid}</Tag>,
    },
    {
      title: text.sanitizedRemote,
      key: 'result',
      render: (_, row) => {
        if (!row.ok) {
          return <Typography.Text type="danger">{text.errors[row.errorCode]}</Typography.Text>;
        }
        const { remote } = row;
        return (
          <Space direction="vertical" size={4} style={{ width: '100%' }}>
            <code style={monoStyle}>{remote.sanitized}</code>
            {remote.webUrl ? (
              <Space size={6} wrap>
                <Tag color="blue">Web</Tag>
                <a
                  href={remote.webUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  title={text.openWeb}
                  style={monoStyle}
                  onClick={(event) => event.stopPropagation()}
                >
                  {remote.webUrl}
                </a>
              </Space>
            ) : (
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {text.webUnavailable(remote.webUrlReasonCode ? text.webReasons[remote.webUrlReasonCode] : '')}
              </Typography.Text>
            )}
          </Space>
        );
      },
    },
  ];

  const hasInput = input.trim() !== '';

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
            <Button size="small" icon={<ExperimentOutlined />} onClick={() => setInput(SAMPLE_REMOTE_INPUT)}>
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
          <Space direction="vertical" size={6} style={{ width: '100%' }}>
            <Space wrap>
              <Switch checked={removeSshLogin} onChange={setRemoveSshLogin} aria-label={text.removeSshLogin} />
              <Typography.Text>{text.removeSshLogin}</Typography.Text>
            </Space>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {text.removeSshLoginHint}
            </Typography.Text>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {text.inputHint}
            </Typography.Text>
          </Space>
          <Alert type="info" showIcon message={text.privacy} />
        </Space>
      </Card>

      <Card
        size="small"
        title={text.resultsTitle}
        extra={
          <Space wrap>
            <Typography.Text type="secondary">
              {text.summary(result.validCount, result.errorCount)}
            </Typography.Text>
            <Button
              size="small"
              icon={<CopyOutlined />}
              disabled={!sanitizedText}
              onClick={() => void copy(sanitizedText, text.copySanitized)}
            >
              {text.copySanitized}
            </Button>
            <Button
              size="small"
              icon={<CopyOutlined />}
              disabled={!webUrlsText}
              title={webUrlCount === 0 ? text.noWebUrls : undefined}
              onClick={() => void copy(webUrlsText, text.copyWebUrls)}
            >
              {text.copyWebUrls}
            </Button>
          </Space>
        }
      >
        {!hasInput ? (
          <Empty description={text.emptyInput} />
        ) : result.rows.length === 0 ? (
          <Empty description={text.blankInput} />
        ) : (
          <Table<RemoteLineResult>
            rowKey="lineNumber"
            size="small"
            columns={columns}
            dataSource={result.rows}
            pagination={result.rows.length > 10 ? { pageSize: 10, hideOnSinglePage: true } : false}
            scroll={{ x: 760 }}
            expandable={{
              rowExpandable: (row) => row.ok,
              expandedRowRender: (row) => (row.ok ? renderRemoteDetails(row.remote) : null),
            }}
          />
        )}
      </Card>
    </Space>
  );
};

export default GitRemoteSanitizer;
