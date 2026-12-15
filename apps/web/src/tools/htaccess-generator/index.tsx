'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Select,
  Space,
  Switch,
  Tag,
} from 'antd';
import { CopyOutlined, DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import type { ToolComponentProps } from '../loaders';
import {
  DURATION_PRESETS,
  FRAME_OPTIONS,
  MIME_PRESETS,
  REFERRER_PRESETS,
  WWW_MODE_OPTIONS,
} from './constants';
import {
  createDefaultConfig,
  createId,
  generateHtaccess,
  validateConfig,
  type HtaccessConfig,
} from './utils/htaccess';
import styles from './index.module.css';

/**
 * Apache .htaccess 配置片段生成器：按场景勾选并填写参数，实时汇总带分区注释、
 * IfModule 守卫与单次 RewriteEngine 声明的完整 .htaccess 文本，全程本地字符串拼装。
 *
 * @returns htaccess 生成器交互界面
 */
const HtaccessGenerator: React.FC<ToolComponentProps> = () => {
  const [config, setConfig] = React.useState<HtaccessConfig>(() =>
    createDefaultConfig(),
  );

  const errors = React.useMemo(() => validateConfig(config), [config]);
  const output = React.useMemo(
    () => (errors.length === 0 ? generateHtaccess(config) : ''),
    [config, errors],
  );

  const patch = (partial: Partial<HtaccessConfig>) =>
    setConfig((prev) => ({ ...prev, ...partial }));

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(output);
    } catch {
      // 剪贴板不可用时静默失败，用户仍可手动选择复制
    }
  };

  return (
    <div className={styles.container}>
      <div className={styles.panels}>
        <Card title="场景与参数" className={styles.card}>
          <div className={styles.block}>
            <div className={styles.blockTitle}>
              <span>强制 HTTPS</span>
              <Switch
                checked={config.forceHttps}
                onChange={(forceHttps) => patch({ forceHttps })}
              />
            </div>
          </div>

          <div className={styles.block}>
            <div className={styles.blockTitle}>
              <span>www 规范化</span>
              <Select
                style={{ width: 180 }}
                value={config.wwwMode}
                options={WWW_MODE_OPTIONS}
                onChange={(wwwMode) => patch({ wwwMode })}
              />
            </div>
            {config.wwwMode !== 'none' ? (
              <Input
                addonBefore="裸域名"
                placeholder="example.com（不含协议与路径）"
                value={config.domain}
                onChange={(e) => patch({ domain: e.target.value })}
              />
            ) : null}
          </div>

          <div className={styles.block}>
            <div className={styles.blockTitle}>
              <span>自定义 301/302 跳转</span>
              <Button
                size="small"
                icon={<PlusOutlined />}
                onClick={() =>
                  patch({
                    redirects: [
                      ...config.redirects,
                      { id: createId('r'), from: '', to: '', status: 301 },
                    ],
                  })
                }
              >
                新增
              </Button>
            </div>
            {config.redirects.map((rule) => (
              <div key={rule.id} className={styles.row}>
                <Input
                  placeholder="/old-path"
                  value={rule.from}
                  onChange={(e) =>
                    patch({
                      redirects: config.redirects.map((item) =>
                        item.id === rule.id
                          ? { ...item, from: e.target.value }
                          : item,
                      ),
                    })
                  }
                />
                <Input
                  placeholder="/new-path 或完整 URL"
                  value={rule.to}
                  onChange={(e) =>
                    patch({
                      redirects: config.redirects.map((item) =>
                        item.id === rule.id
                          ? { ...item, to: e.target.value }
                          : item,
                      ),
                    })
                  }
                />
                <Space>
                  <Select
                    style={{ width: 90 }}
                    value={rule.status}
                    options={[
                      { label: '301', value: 301 },
                      { label: '302', value: 302 },
                    ]}
                    onChange={(status) =>
                      patch({
                        redirects: config.redirects.map((item) =>
                          item.id === rule.id ? { ...item, status } : item,
                        ),
                      })
                    }
                  />
                  <Button
                    danger
                    type="text"
                    icon={<DeleteOutlined />}
                    onClick={() =>
                      patch({
                        redirects: config.redirects.filter(
                          (item) => item.id !== rule.id,
                        ),
                      })
                    }
                  />
                </Space>
              </div>
            ))}
          </div>

          <div className={styles.block}>
            <div className={styles.blockTitle}>
              <span>静态资源缓存（mod_expires）</span>
              <Switch
                checked={config.cacheEnabled}
                onChange={(cacheEnabled) => patch({ cacheEnabled })}
              />
            </div>
            {config.cacheEnabled ? (
              <>
                {config.cacheEntries.map((entry) => (
                  <div key={entry.id} className={styles.cacheRow}>
                    <Select
                      showSearch
                      value={entry.mimeType || undefined}
                      placeholder="MIME 类型"
                      options={MIME_PRESETS.map((mime) => ({
                        label: mime,
                        value: mime,
                      }))}
                      onChange={(mimeType) =>
                        patch({
                          cacheEntries: config.cacheEntries.map((item) =>
                            item.id === entry.id ? { ...item, mimeType } : item,
                          ),
                        })
                      }
                    />
                    <Select
                      showSearch
                      value={entry.duration || undefined}
                      placeholder="缓存时长"
                      options={DURATION_PRESETS.map((duration) => ({
                        label: duration,
                        value: duration,
                      }))}
                      onChange={(duration) =>
                        patch({
                          cacheEntries: config.cacheEntries.map((item) =>
                            item.id === entry.id ? { ...item, duration } : item,
                          ),
                        })
                      }
                    />
                    <Button
                      danger
                      type="text"
                      icon={<DeleteOutlined />}
                      onClick={() =>
                        patch({
                          cacheEntries: config.cacheEntries.filter(
                            (item) => item.id !== entry.id,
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
                    patch({
                      cacheEntries: [
                        ...config.cacheEntries,
                        { id: createId('c'), mimeType: '', duration: '' },
                      ],
                    })
                  }
                >
                  新增缓存类型
                </Button>
              </>
            ) : null}
          </div>

          <div className={styles.block}>
            <div className={styles.blockTitle}>
              <span>基础安全响应头（mod_headers）</span>
              <Switch
                checked={config.securityHeaders.enabled}
                onChange={(enabled) =>
                  patch({ securityHeaders: { ...config.securityHeaders, enabled } })
                }
              />
            </div>
            {config.securityHeaders.enabled ? (
              <Space direction="vertical" style={{ width: '100%' }}>
                <Space>
                  <Switch
                    size="small"
                    checked={config.securityHeaders.contentTypeOptions}
                    onChange={(contentTypeOptions) =>
                      patch({
                        securityHeaders: {
                          ...config.securityHeaders,
                          contentTypeOptions,
                        },
                      })
                    }
                  />
                  <Tag>X-Content-Type-Options: nosniff</Tag>
                </Space>
                <Select
                  style={{ width: '100%' }}
                  allowClear
                  placeholder="X-Frame-Options"
                  value={config.securityHeaders.frameOptions || undefined}
                  options={FRAME_OPTIONS.map((value) => ({ label: value, value }))}
                  onChange={(frameOptions) =>
                    patch({
                      securityHeaders: {
                        ...config.securityHeaders,
                        frameOptions: frameOptions ?? '',
                      },
                    })
                  }
                />
                <Select
                  style={{ width: '100%' }}
                  showSearch
                  allowClear
                  placeholder="Referrer-Policy"
                  value={config.securityHeaders.referrerPolicy || undefined}
                  options={REFERRER_PRESETS.map((value) => ({
                    label: value,
                    value,
                  }))}
                  onChange={(referrerPolicy) =>
                    patch({
                      securityHeaders: {
                        ...config.securityHeaders,
                        referrerPolicy: referrerPolicy ?? '',
                      },
                    })
                  }
                />
              </Space>
            ) : null}
          </div>

          <div className={styles.block}>
            <div className={styles.blockTitle}>
              <span>关闭目录浏览（Options -Indexes）</span>
              <Switch
                checked={config.disableDirectoryListing}
                onChange={(disableDirectoryListing) =>
                  patch({ disableDirectoryListing })
                }
              />
            </div>
          </div>

          <div className={styles.block}>
            <div className={styles.blockTitle}>
              <span>自定义错误页</span>
              <Button
                size="small"
                icon={<PlusOutlined />}
                onClick={() =>
                  patch({
                    errorPages: [
                      ...config.errorPages,
                      { id: createId('p'), code: '', path: '' },
                    ],
                  })
                }
              >
                新增
              </Button>
            </div>
            {config.errorPages.map((entry) => (
              <div key={entry.id} className={styles.row}>
                <Input
                  placeholder="状态码，如 404"
                  value={entry.code}
                  onChange={(e) =>
                    patch({
                      errorPages: config.errorPages.map((item) =>
                        item.id === entry.id
                          ? { ...item, code: e.target.value }
                          : item,
                      ),
                    })
                  }
                />
                <Input
                  placeholder="/404.html"
                  value={entry.path}
                  onChange={(e) =>
                    patch({
                      errorPages: config.errorPages.map((item) =>
                        item.id === entry.id
                          ? { ...item, path: e.target.value }
                          : item,
                      ),
                    })
                  }
                />
                <Button
                  danger
                  type="text"
                  icon={<DeleteOutlined />}
                  onClick={() =>
                    patch({
                      errorPages: config.errorPages.filter(
                        (item) => item.id !== entry.id,
                      ),
                    })
                  }
                />
              </div>
            ))}
          </div>
        </Card>

        <Card
          title=".htaccess 文件预览"
          className={styles.card}
          extra={
            <Button
              size="small"
              icon={<CopyOutlined />}
              disabled={!output}
              onClick={handleCopy}
            >
              复制
            </Button>
          }
        >
          {errors.length > 0 ? (
            <Alert
              type="error"
              showIcon
              message="配置存在错误，已暂停生成"
              description={
                <ul className={styles.errorList}>
                  {errors.map((err) => (
                    <li key={err}>{err}</li>
                  ))}
                </ul>
              }
            />
          ) : output ? (
            <pre className={styles.output}>{output}</pre>
          ) : (
            <Empty description="未启用任何片段" />
          )}
        </Card>
      </div>
    </div>
  );
};

export default HtaccessGenerator;
