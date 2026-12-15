'use client';

import {
  Alert,
  Button,
  Card,
  Col,
  Divider,
  Empty,
  Input,
  InputNumber,
  Row,
  Select,
  Space,
  Tag,
  Typography,
} from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { useMemo, useState } from 'react';
import {
  EMPTY_HOST,
  generateSshConfig,
  parseSshConfig,
  type CodecResult,
  type SshHost,
} from './utils/codec';
import {
  IDENTITIES_OPTIONS,
  SAMPLE_CONFIG_TEXT,
  SAMPLE_HOSTS,
  STRICT_HOST_KEY_OPTIONS,
  newHostId,
} from './constants';

const { Text } = Typography;

export default function SshConfigCodec() {
  const [hosts, setHosts] = useState<SshHost[]>(SAMPLE_HOSTS);
  const [parseText, setParseText] = useState(SAMPLE_CONFIG_TEXT);
  const [copied, setCopied] = useState(false);

  const built: CodecResult<string> = useMemo(() => generateSshConfig(hosts), [hosts]);
  const parsed: CodecResult<SshHost[]> = useMemo(() => parseSshConfig(parseText), [parseText]);

  const updateHost = (id: string, partial: Partial<SshHost>) =>
    setHosts((prev) => prev.map((h) => (h.id === id ? { ...h, ...partial } : h)));
  const addHost = () => setHosts((prev) => [...prev, EMPTY_HOST(newHostId())]);
  const removeHost = (id: string) => setHosts((prev) => prev.filter((h) => h.id !== id));

  const updateExtra = (id: string, idx: number, patch: { key?: string; value?: string }) =>
    setHosts((prev) =>
      prev.map((h) => {
        if (h.id !== id) return h;
        const extra = [...(h.extra ?? [])];
        const current = extra[idx];
        if (!current) return h;
        extra[idx] = { ...current, ...patch };
        return { ...h, extra };
      }),
    );

  const onCopy = async () => {
    if (built.ok) {
      await navigator.clipboard.writeText(built.value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  const loadParsed = () => {
    if (parsed.ok) setHosts(parsed.value.map((h) => ({ ...h, id: newHostId() })));
  };

  return (
    <Row gutter={[16, 16]}>
      <Col xs={24} lg={13}>
        <Space direction="vertical" style={{ width: '100%' }} size="middle">
          {hosts.map((host) => (
            <Card key={host.id} size="small" title={`Host ${host.host || '（未命名）'}`}>
              <Space direction="vertical" style={{ width: '100%' }} size="small">
                <Row gutter={8}>
                  <Col span={12}>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      Host 模式（必填，支持通配符）
                    </Text>
                    <Input
                      size="small"
                      value={host.host}
                      status={!host.host.trim() ? 'error' : ''}
                      onChange={(e) => updateHost(host.id, { host: e.target.value })}
                      placeholder="prod 或 *.example.com"
                    />
                  </Col>
                  <Col span={12}>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      HostName
                    </Text>
                    <Input
                      size="small"
                      value={host.hostName}
                      onChange={(e) => updateHost(host.id, { hostName: e.target.value })}
                      placeholder="10.0.0.8 或 host.example.com"
                    />
                  </Col>
                </Row>
                <Row gutter={8}>
                  <Col span={8}>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      User
                    </Text>
                    <Input
                      size="small"
                      value={host.user}
                      onChange={(e) => updateHost(host.id, { user: e.target.value })}
                      placeholder="deploy"
                    />
                  </Col>
                  <Col span={8}>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      Port
                    </Text>
                    <InputNumber
                      size="small"
                      style={{ width: '100%' }}
                      min={1}
                      max={65535}
                      value={host.port === '' || host.port === undefined ? null : Number(host.port)}
                      onChange={(value) => updateHost(host.id, { port: value ?? '' })}
                      placeholder="22"
                    />
                  </Col>
                  <Col span={8}>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      ServerAliveInterval（秒）
                    </Text>
                    <InputNumber
                      size="small"
                      style={{ width: '100%' }}
                      min={0}
                      value={
                        host.serverAliveInterval === '' || host.serverAliveInterval === undefined
                          ? null
                          : Number(host.serverAliveInterval)
                      }
                      onChange={(value) =>
                        updateHost(host.id, { serverAliveInterval: value ?? '' })
                      }
                      placeholder="60"
                    />
                  </Col>
                </Row>
                <Row gutter={8}>
                  <Col span={12}>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      IdentityFile
                    </Text>
                    <Input
                      size="small"
                      value={host.identityFile}
                      onChange={(e) => updateHost(host.id, { identityFile: e.target.value })}
                      placeholder="~/.ssh/id_ed25519"
                    />
                  </Col>
                  <Col span={12}>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      ProxyJump
                    </Text>
                    <Input
                      size="small"
                      value={host.proxyJump}
                      onChange={(e) => updateHost(host.id, { proxyJump: e.target.value })}
                      placeholder="gateway"
                    />
                  </Col>
                </Row>
                <Row gutter={8}>
                  <Col span={12}>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      IdentitiesOnly
                    </Text>
                    <Select
                      size="small"
                      style={{ width: '100%' }}
                      value={host.identitiesOnly}
                      options={IDENTITIES_OPTIONS}
                      onChange={(value) => updateHost(host.id, { identitiesOnly: value })}
                    />
                  </Col>
                  <Col span={12}>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      StrictHostKeyChecking
                    </Text>
                    <Select
                      size="small"
                      style={{ width: '100%' }}
                      value={host.strictHostKeyChecking}
                      options={STRICT_HOST_KEY_OPTIONS}
                      onChange={(value) => updateHost(host.id, { strictHostKeyChecking: value })}
                    />
                  </Col>
                </Row>
                <div>
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    块上方注释（每行一条）
                  </Text>
                  <Input
                    size="small"
                    value={(host.comments ?? []).join('\n')}
                    onChange={(e) =>
                      updateHost(host.id, {
                        comments: e.target.value.split('\n').filter((line) => line.trim()),
                      })
                    }
                    placeholder="生产环境跳板机"
                  />
                </div>
                <div>
                  <Row justify="space-between" align="middle" style={{ marginBottom: 4 }}>
                    <Col>
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        额外指令（未知指令原样保留）
                      </Text>
                    </Col>
                    <Col>
                      <Button
                        size="small"
                        icon={<PlusOutlined />}
                        onClick={() =>
                          updateHost(host.id, { extra: [...(host.extra ?? []), { key: '', value: '' }] })
                        }
                      >
                        添加
                      </Button>
                    </Col>
                  </Row>
                  <Space direction="vertical" style={{ width: '100%' }} size={4}>
                    {(host.extra ?? []).map((item, idx) => (
                      <Row gutter={8} key={idx}>
                        <Col span={9}>
                          <Input
                            size="small"
                            value={item.key}
                            placeholder="ForwardAgent"
                            onChange={(e) => updateExtra(host.id, idx, { key: e.target.value })}
                          />
                        </Col>
                        <Col flex="auto">
                          <Input
                            size="small"
                            value={item.value}
                            placeholder="yes"
                            onChange={(e) => updateExtra(host.id, idx, { value: e.target.value })}
                          />
                        </Col>
                        <Col>
                          <Button
                            danger
                            size="small"
                            icon={<DeleteOutlined />}
                            onClick={() =>
                              updateHost(host.id, {
                                extra: (host.extra ?? []).filter((_, i) => i !== idx),
                              })
                            }
                          />
                        </Col>
                      </Row>
                    ))}
                  </Space>
                </div>
                <Row justify="end">
                  <Button danger size="small" icon={<DeleteOutlined />} onClick={() => removeHost(host.id)}>
                    删除该 Host
                  </Button>
                </Row>
              </Space>
            </Card>
          ))}
          <Button block icon={<PlusOutlined />} onClick={addHost}>
            添加 Host 块
          </Button>
        </Space>
      </Col>

      <Col xs={24} lg={11}>
        <Card
          size="small"
          title="生成的 ~/.ssh/config 片段"
          extra={
            <Button type="primary" size="small" onClick={onCopy} disabled={!built.ok || !built.value}>
              {copied ? '已复制' : '复制'}
            </Button>
          }
        >
          {built.ok ? (
            built.value ? (
              <pre
                style={{
                  margin: 0,
                  padding: 12,
                  background: 'var(--color-fill-quaternary, #fafafa)',
                  borderRadius: 8,
                  fontSize: 12,
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-all',
                }}
              >
                {built.value}
              </pre>
            ) : (
              <Empty description="尚未添加 Host 块" />
            )
          ) : (
            <Alert type="warning" showIcon message="无法生成" description={built.error} />
          )}
        </Card>

        <Divider style={{ margin: '12px 0' }} />

        <Card
          size="small"
          title="解析现有 config"
          extra={
            <Button size="small" onClick={loadParsed} disabled={!parsed.ok}>
              载入到左侧编辑器
            </Button>
          }
        >
          <Input.TextArea
            rows={6}
            value={parseText}
            onChange={(e) => setParseText(e.target.value)}
            style={{ fontFamily: 'monospace', fontSize: 12 }}
            placeholder="Host dev&#10;  HostName 192.168.1.20&#10;  User dev"
          />
          <div style={{ marginTop: 8 }}>
            {parsed.ok ? (
              <Space direction="vertical" style={{ width: '100%' }} size={6}>
                {parsed.value.length === 0 && <Empty description="未解析到 Host 块" />}
                {parsed.value.map((host) => (
                  <Card key={host.id} size="small" bodyStyle={{ padding: 8 }}>
                    <Space size={4} wrap>
                      <Tag color="blue">Host {host.host}</Tag>
                      {host.hostName && <Tag>HostName {host.hostName}</Tag>}
                      {host.user && <Tag>User {host.user}</Tag>}
                      {host.port && <Tag>Port {String(host.port)}</Tag>}
                      {host.identityFile && <Tag>IdentityFile {host.identityFile}</Tag>}
                      {host.proxyJump && <Tag>ProxyJump {host.proxyJump}</Tag>}
                      {host.identitiesOnly && <Tag>IdentitiesOnly {host.identitiesOnly}</Tag>}
                      {host.strictHostKeyChecking && (
                        <Tag>StrictHostKeyChecking {host.strictHostKeyChecking}</Tag>
                      )}
                      {host.serverAliveInterval && (
                        <Tag>ServerAliveInterval {String(host.serverAliveInterval)}</Tag>
                      )}
                      {(host.extra ?? []).map((item, i) => (
                        <Tag key={`e-${i}`}>
                          {item.key} {item.value}
                        </Tag>
                      ))}
                    </Space>
                  </Card>
                ))}
                <Text type="secondary" style={{ fontSize: 12 }}>
                  支持 key value 与 key=value 两种写法，关键字大小写不敏感；本工具不发起任何 SSH 连接。
                </Text>
              </Space>
            ) : (
              <Alert type="error" showIcon message="解析失败" description={parsed.error} />
            )}
          </div>
        </Card>
      </Col>
    </Row>
  );
}
