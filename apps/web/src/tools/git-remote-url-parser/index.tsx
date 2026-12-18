'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import { Alert, Button, Card, Descriptions, Input, Space, Tag, message } from 'antd';
import { ClearOutlined, CopyOutlined } from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import {
  DEFAULT_GIT_REMOTE,
  GIT_REMOTE_SAMPLES,
  LOCAL_PRIVACY_NOTE,
} from './constants';
import {
  parseGitRemote,
  serializeGitRemoteReport,
  type GitRemoteReport,
} from './utils/gitRemote';
import styles from './index.module.css';

const PROTOCOL_LABELS: Record<GitRemoteReport['protocol'], string> = {
  https: 'HTTPS',
  http: 'HTTP',
  ssh: 'SSH URL',
  'scp-like': 'SCP-like（user@host:path）',
  git: 'git://',
};

const unset = '—（未设置）';

/**
 * 单个 Git remote 的本地解析界面。原始输入只存在于输入框状态中，
 * 其余展示和复制内容均来自不含认证秘密的安全报告。
 */
const GitRemoteUrlParser: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [input, setInput] = React.useState(defaultInput ?? DEFAULT_GIT_REMOTE);

  const parsed = React.useMemo(() => {
    if (!input.trim()) return { report: null, error: null as string | null };
    try {
      return { report: parseGitRemote(input), error: null };
    } catch (error) {
      return {
        report: null,
        error: error instanceof Error ? error.message : 'Git remote 解析失败',
      };
    }
  }, [input]);

  const safeJson = React.useMemo(
    () => (parsed.report ? serializeGitRemoteReport(parsed.report) : ''),
    [parsed.report],
  );

  const copy = async (text: string, successMessage: string): Promise<void> => {
    if (!text) return;
    try {
      await copyToClipboard(text);
      message.success(successMessage);
    } catch {
      message.error('复制失败，请手动选择文本复制');
    }
  };

  const report = parsed.report;

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Card
        title="Git remote URL 解析与脱敏"
        extra={<Tag color="green">纯本地解析</Tag>}
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Input
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="https://user:token@git.example.com/owner/group/repo.git"
            aria-label="单个 Git remote 地址"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            className={styles.monoInput}
            suffix={
              input ? (
                <Button
                  type="text"
                  size="small"
                  aria-label="清空原始输入"
                  icon={<ClearOutlined />}
                  onClick={() => setInput('')}
                />
              ) : null
            }
          />

          <div className={styles.samples}>
            <span className={styles.hint}>常用样例（均为虚构地址）：</span>
            <Space wrap size={[8, 8]}>
              {GIT_REMOTE_SAMPLES.map((sample) => (
                <Button
                  key={sample.label}
                  size="small"
                  onClick={() => setInput(sample.value)}
                >
                  {sample.label}
                </Button>
              ))}
            </Space>
          </div>

          <Alert type="info" showIcon message={LOCAL_PRIVACY_NOTE} />
          {parsed.error ? (
            <Alert
              type="error"
              showIcon
              message="无法解析该 remote"
              description={parsed.error}
            />
          ) : null}
        </Space>
      </Card>

      {report ? (
        <>
          <Card size="small" title="结构化字段">
            <Descriptions bordered size="small" column={{ xs: 1, sm: 1, md: 2 }}>
              <Descriptions.Item label="协议">
                <Tag>{PROTOCOL_LABELS[report.protocol]}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="主机">
                <code className={styles.mono}>{report.host}</code>
              </Descriptions.Item>
              <Descriptions.Item label="端口">
                <code className={styles.mono}>{report.port ?? unset}</code>
              </Descriptions.Item>
              <Descriptions.Item label="用户">
                <code className={styles.mono}>{report.username ?? unset}</code>
              </Descriptions.Item>
              <Descriptions.Item label="Owner">
                <code className={styles.mono}>{report.owner ?? unset}</code>
              </Descriptions.Item>
              <Descriptions.Item label="完整 Namespace">
                <code className={styles.mono}>{report.namespace ?? unset}</code>
              </Descriptions.Item>
              <Descriptions.Item label="多级 Subgroups" span={2}>
                {report.subgroups.length > 0 ? (
                  <Space wrap size={[4, 4]}>
                    {report.subgroups.map((group, index) => (
                      <Tag key={`${group}-${index}`}>{group}</Tag>
                    ))}
                  </Space>
                ) : (
                  unset
                )}
              </Descriptions.Item>
              <Descriptions.Item label="Repository">
                <code className={styles.mono}>{report.repository}</code>
              </Descriptions.Item>
              <Descriptions.Item label="包含 .git 后缀">
                {report.hasGitSuffix ? '是' : '否'}
              </Descriptions.Item>
            </Descriptions>
          </Card>

          <Card
            size="small"
            title="脱敏 remote"
            extra={
              <Button
                size="small"
                icon={<CopyOutlined />}
                onClick={() => copy(report.redactedRemote, '脱敏 remote 已复制')}
              >
                复制
              </Button>
            }
          >
            <code className={styles.output}>{report.redactedRemote}</code>
            <div className={styles.hint}>
              {report.redactionApplied
                ? '已屏蔽密码、token，并保守处理可能为 token 的 HTTP(S)/git 用户名。'
                : report.hasUserinfo
                  ? '保留了普通 SSH/SCP 用户名；未发现需要屏蔽的密码段。'
                  : '原地址未包含用户信息。'}
            </div>
          </Card>

          <Card
            size="small"
            title="Web 仓库地址"
            extra={
              <Button
                size="small"
                icon={<CopyOutlined />}
                disabled={!report.webUrl}
                onClick={() => copy(report.webUrl ?? '', 'Web 地址已复制')}
              >
                复制
              </Button>
            }
          >
            {report.webUrl ? (
              <>
                <code className={styles.output}>{report.webUrl}</code>
                <div className={styles.hint}>
                  仅移除认证信息和常见的结尾 .git，保留 self-hosted 主机与端口；实际网页路由以托管平台为准。
                </div>
              </>
            ) : (
              <Alert
                type="warning"
                showIcon
                message="无法可靠生成 Web 地址"
                description="当前协议不能确定托管平台的网页访问方式。为避免把 SSH 端口或协议误当成 HTTPS 网站，本工具不会臆造链接；请在托管平台页面确认 Web URL。"
              />
            )}
          </Card>

          <Card
            size="small"
            title="安全 JSON 报告"
            extra={
              <Button
                size="small"
                icon={<CopyOutlined />}
                onClick={() => copy(safeJson, '安全 JSON 已复制')}
              >
                复制 JSON
              </Button>
            }
          >
            <pre className={styles.json}>{safeJson}</pre>
          </Card>
        </>
      ) : (
        <Card size="small">
          <span className={styles.hint}>
            {parsed.error
              ? '修正输入后会自动显示解析结果。错误信息不会回显原始地址或认证内容。'
              : '输入单个 remote 后，这里会显示结构化字段、脱敏结果与可用的 Web 地址。'}
          </span>
        </Card>
      )}
    </Space>
  );
};

export default GitRemoteUrlParser;
