'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Input,
  Select,
  Space,
  Tabs,
  Tag,
} from 'antd';
import {
  CopyOutlined,
  DeleteOutlined,
  PlusOutlined,
} from '@ant-design/icons';
import type { ToolComponentProps } from '../loaders';
import { QUERY_PRESETS, SAMPLE_REDIS_URI } from './constants';
import {
  buildRedisUri,
  createDefaultConfig,
  createHostId,
  createQueryId,
  parseRedisUri,
  validateConfig,
  type RedisConfig,
} from './utils/redis-uri';
import styles from './index.module.css';

const { TextArea } = Input;

/**
 * Redis 连接 URI 构建与解析器：表单方向实时产出规范 redis/rediss URI，
 * 解析方向把粘贴的 URI 拆回字段并校验；含特殊字符密码的百分号编解码全程本地完成。
 *
 * @param props.defaultInput - 可选的初始 URI（进入解析页签）
 * @returns Redis URI 编解码交互界面
 */
const RedisUriCodec: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [config, setConfig] = React.useState<RedisConfig>(() =>
    createDefaultConfig(),
  );
  const [parseInput, setParseInput] = React.useState<string>(
    defaultInput || '',
  );
  const [parseResult, setParseResult] = React.useState<ReturnType<
    typeof parseRedisUri
  > | null>(null);
  const [parseFatal, setParseFatal] = React.useState<string | null>(null);

  const configErrors = React.useMemo(() => validateConfig(config), [config]);

  const builtUri = React.useMemo(() => {
    try {
      return configErrors.length === 0 ? buildRedisUri(config) : '';
    } catch {
      return '';
    }
  }, [config, configErrors]);

  const patchConfig = (patch: Partial<RedisConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // 剪贴板不可用时静默失败，用户仍可手动选择复制
    }
  };

  const handleParse = () => {
    try {
      const result = parseRedisUri(parseInput || SAMPLE_REDIS_URI);
      setParseResult(result);
      setParseFatal(null);
    } catch (caught) {
      setParseFatal(caught instanceof Error ? caught.message : '解析失败');
      setParseResult(null);
    }
  };

  return (
    <div className={styles.container}>
      <Tabs
        defaultActiveKey="build"
        items={[
          {
            key: 'build',
            label: '构建 URI',
            children: (
              <div className={styles.panels}>
                <Card title="连接参数" className={styles.card}>
                  <Space direction="vertical" style={{ width: '100%' }} size="middle">
                    <div>
                      <Tag>协议</Tag>
                      <Select
                        style={{ width: 200 }}
                        value={config.scheme}
                        options={[
                          { label: 'redis://（明文）', value: 'redis' },
                          { label: 'rediss://（TLS）', value: 'rediss' },
                        ]}
                        onChange={(scheme) => patchConfig({ scheme })}
                      />
                    </div>

                    <Input
                      addonBefore="用户名"
                      placeholder="ACL 用户名，可留空"
                      value={config.username}
                      onChange={(e) => patchConfig({ username: e.target.value })}
                    />
                    <Input.Password
                      addonBefore="密码"
                      placeholder="密码，特殊字符会自动百分号编码"
                      value={config.password}
                      onChange={(e) => patchConfig({ password: e.target.value })}
                    />

                    <Card type="inner" size="small" title="主机节点（支持多节点）">
                      {config.hosts.map((host, index) => (
                        <div key={host.id} className={styles.hostRow}>
                          <Input
                            placeholder="主机名 / IP"
                            value={host.host}
                            onChange={(e) =>
                              patchConfig({
                                hosts: config.hosts.map((item) =>
                                  item.id === host.id
                                    ? { ...item, host: e.target.value }
                                    : item,
                                ),
                              })
                            }
                          />
                          <Input
                            placeholder="端口"
                            value={host.port}
                            onChange={(e) =>
                              patchConfig({
                                hosts: config.hosts.map((item) =>
                                  item.id === host.id
                                    ? { ...item, port: e.target.value }
                                    : item,
                                ),
                              })
                            }
                          />
                          <Button
                            danger
                            type="text"
                            icon={<DeleteOutlined />}
                            disabled={config.hosts.length === 1}
                            onClick={() =>
                              patchConfig({
                                hosts: config.hosts.filter(
                                  (item) => item.id !== host.id,
                                ),
                              })
                            }
                          />
                        </div>
                      ))}
                      <Button
                        size="small"
                        icon={<PlusOutlined />}
                        onClick={() =>
                          patchConfig({
                            hosts: [
                              ...config.hosts,
                              { id: createHostId(), host: '', port: '6379' },
                            ],
                          })
                        }
                      >
                        新增主机
                      </Button>
                    </Card>

                    <Input
                      addonBefore="数据库"
                      placeholder="db 序号，非负整数，可留空"
                      value={config.db}
                      onChange={(e) => patchConfig({ db: e.target.value })}
                    />

                    <Card type="inner" size="small" title="Query 参数">
                      <div className={styles.presetRow}>
                        {QUERY_PRESETS.map((preset) => (
                          <Button
                            key={preset.key}
                            size="small"
                            onClick={() =>
                              patchConfig({
                                query: config.query.some(
                                  (q) => q.key === preset.key,
                                )
                                  ? config.query
                                  : [
                                      ...config.query,
                                      {
                                        id: createQueryId(),
                                        key: preset.key,
                                        value: preset.value,
                                      },
                                    ],
                              })
                            }
                          >
                            {preset.label}
                          </Button>
                        ))}
                      </div>
                      {config.query.map((item) => (
                        <div key={item.id} className={styles.queryRow}>
                          <Input
                            placeholder="参数名"
                            value={item.key}
                            onChange={(e) =>
                              patchConfig({
                                query: config.query.map((q) =>
                                  q.id === item.id
                                    ? { ...q, key: e.target.value }
                                    : q,
                                ),
                              })
                            }
                          />
                          <Input
                            placeholder="参数值"
                            value={item.value}
                            onChange={(e) =>
                              patchConfig({
                                query: config.query.map((q) =>
                                  q.id === item.id
                                    ? { ...q, value: e.target.value }
                                    : q,
                                ),
                              })
                            }
                          />
                          <Button
                            danger
                            type="text"
                            icon={<DeleteOutlined />}
                            onClick={() =>
                              patchConfig({
                                query: config.query.filter(
                                  (q) => q.id !== item.id,
                                ),
                              })
                            }
                          />
                        </div>
                      ))}
                      <Button
                        size="small"
                        icon={<PlusOutlined />}
                        onClick={() =>
                          patchConfig({
                            query: [
                              ...config.query,
                              { id: createQueryId(), key: '', value: '' },
                            ],
                          })
                        }
                      >
                        新增参数
                      </Button>
                    </Card>
                  </Space>
                </Card>

                <Card
                  title="生成的连接 URI"
                  className={styles.card}
                  extra={
                    <Button
                      size="small"
                      icon={<CopyOutlined />}
                      disabled={!builtUri}
                      onClick={() => handleCopy(builtUri)}
                    >
                      复制
                    </Button>
                  }
                >
                  {builtUri ? (
                    <pre className={styles.output}>{builtUri}</pre>
                  ) : (
                    <Alert
                      type="error"
                      showIcon
                      message="当前配置存在错误"
                      description={
                        <ul className={styles.errorList}>
                          {configErrors.map((err) => (
                            <li key={err}>{err}</li>
                          ))}
                        </ul>
                      }
                    />
                  )}
                </Card>
              </div>
            ),
          },
          {
            key: 'parse',
            label: '解析 URI',
            children: (
              <Card title="粘贴 redis:// 或 rediss:// 连接串">
                <TextArea
                  rows={4}
                  value={parseInput}
                  placeholder={SAMPLE_REDIS_URI}
                  onChange={(e) => setParseInput(e.target.value)}
                  className={styles.output}
                />
                <Space style={{ marginTop: 12 }}>
                  <Button type="primary" onClick={handleParse}>
                    解析
                  </Button>
                  <Button
                    onClick={() => {
                      setParseInput(SAMPLE_REDIS_URI);
                      setParseResult(null);
                      setParseFatal(null);
                    }}
                  >
                    填入示例
                  </Button>
                </Space>

                {parseFatal ? (
                  <Alert
                    style={{ marginTop: 12 }}
                    type="error"
                    showIcon
                    message="解析失败"
                    description={parseFatal}
                  />
                ) : null}

                {parseResult ? (
                  <Alert
                    style={{ marginTop: 12 }}
                    type={parseResult.errors.length === 0 ? 'success' : 'warning'}
                    showIcon
                    message={
                      parseResult.errors.length === 0
                        ? '解析成功，配置合法'
                        : '解析完成，但存在校验问题'
                    }
                    description={
                      <div>
                        {parseResult.errors.length > 0 ? (
                          <ul className={styles.errorList}>
                            {parseResult.errors.map((err) => (
                              <li key={err}>{err}</li>
                            ))}
                          </ul>
                        ) : null}
                        <pre className={styles.output}>
                          {JSON.stringify(
                            {
                              scheme: parseResult.config.scheme,
                              username: parseResult.config.username,
                              password: parseResult.config.password,
                              hosts: parseResult.config.hosts,
                              db: parseResult.config.db,
                              query: parseResult.config.query,
                            },
                            null,
                            2,
                          )}
                        </pre>
                        <Button
                          onClick={() => {
                            setConfig(parseResult.config);
                          }}
                        >
                          载入到构建页签
                        </Button>
                      </div>
                    }
                  />
                ) : null}
              </Card>
            ),
          },
        ]}
      />
    </div>
  );
};

export default RedisUriCodec;
