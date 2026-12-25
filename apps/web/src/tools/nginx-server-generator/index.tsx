'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import { Alert, Button, Card, Checkbox, Input, InputNumber, Space, Switch, message } from 'antd';
import { CopyOutlined, ReloadOutlined } from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import { buildNginxConfig, createDefaultState, MAX_PORT, MIN_PORT, type NginxState } from './utils/nginx';
import styles from './index.module.css';

/**
 * nginx server 配置生成器：分组表单 + 实时配置预览，输出可粘贴的 server 块。
 *
 * @returns nginx 配置生成器界面
 */
const NginxServerGenerator: React.FC<ToolComponentProps> = () => {
  const [state, setState] = React.useState<NginxState>(createDefaultState);
  const result = React.useMemo(() => buildNginxConfig(state), [state]);

  const patch = <K extends keyof NginxState>(key: K, value: NginxState[K]): void => {
    setState((previous) => ({ ...previous, [key]: value }));
  };

  const patchHttps = <K extends keyof NginxState['https']>(key: K, value: NginxState['https'][K]): void => {
    setState((previous) => ({ ...previous, https: { ...previous.https, [key]: value } }));
  };

  const patchProxy = <K extends keyof NginxState['proxy']>(key: K, value: NginxState['proxy'][K]): void => {
    setState((previous) => ({ ...previous, proxy: { ...previous.proxy, [key]: value } }));
  };

  const patchStatic = <K extends keyof NginxState['staticSite']>(
    key: K,
    value: NginxState['staticSite'][K],
  ): void => {
    setState((previous) => ({ ...previous, staticSite: { ...previous.staticSite, [key]: value } }));
  };

  const patchGzip = <K extends keyof NginxState['gzip']>(key: K, value: NginxState['gzip'][K]): void => {
    setState((previous) => ({ ...previous, gzip: { ...previous.gzip, [key]: value } }));
  };

  const reset = (): void => {
    setState(createDefaultState());
  };

  const copyConfig = async (): Promise<void> => {
    await copyToClipboard(result.config);
    message.success('nginx 配置已复制到剪贴板');
  };

  return (
    <div className={styles.container}>
      <Card title="基础监听与域名">
        <div className={styles.fieldGrid}>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>监听端口（HTTP 模式，{MIN_PORT}–{MAX_PORT}）</span>
            <InputNumber
              min={MIN_PORT}
              max={MAX_PORT}
              value={state.port}
              disabled={state.https.enabled}
              onChange={(v) => patch('port', v ?? 80)}
              style={{ width: '100%' }}
            />
          </div>
          <div className={styles.field} style={{ gridColumn: 'span 2' }}>
            <span className={styles.fieldLabel}>server_name（多个域名用空格分隔，支持 *.example.com）</span>
            <Input value={state.serverNames} onChange={(event) => patch('serverNames', event.target.value)} />
          </div>
        </div>
      </Card>

      <Card
        title="HTTPS / TLS"
        extra={<Switch checked={state.https.enabled} onChange={(v) => patchHttps('enabled', v)} />}
      >
        {state.https.enabled ? (
          <div className={styles.subPanel}>
            <div className={styles.fieldGrid}>
              <div className={styles.field}>
                <span className={styles.fieldLabel}>ssl_certificate 证书路径</span>
                <Input
                  value={state.https.certificate}
                  onChange={(event) => patchHttps('certificate', event.target.value)}
                />
              </div>
              <div className={styles.field}>
                <span className={styles.fieldLabel}>ssl_certificate_key 私钥路径</span>
                <Input
                  value={state.https.certificateKey}
                  onChange={(event) => patchHttps('certificateKey', event.target.value)}
                />
              </div>
            </div>
            <Checkbox
              checked={state.https.redirectHttp}
              onChange={(event) => patchHttps('redirectHttp', event.target.checked)}
            >
              同时生成 80 → 443 的 301 跳转 server 块
            </Checkbox>
          </div>
        ) : (
          <span className={styles.hint}>关闭时生成普通 HTTP server，监听上方配置的端口。</span>
        )}
      </Card>

      <Card
        title="反向代理 location"
        extra={<Switch checked={state.proxy.enabled} onChange={(v) => patchProxy('enabled', v)} />}
      >
        {state.proxy.enabled ? (
          <div className={styles.subPanel}>
            <div className={styles.fieldGrid}>
              <div className={styles.field}>
                <span className={styles.fieldLabel}>location 路径</span>
                <Input value={state.proxy.location} onChange={(event) => patchProxy('location', event.target.value)} />
              </div>
              <div className={styles.field}>
                <span className={styles.fieldLabel}>proxy_pass 目标</span>
                <Input value={state.proxy.target} onChange={(event) => patchProxy('target', event.target.value)} />
              </div>
            </div>
            <div className={styles.checkGrid}>
              <Checkbox checked={state.proxy.passHost} onChange={(e) => patchProxy('passHost', e.target.checked)}>
                透传 Host
              </Checkbox>
              <Checkbox checked={state.proxy.realIp} onChange={(e) => patchProxy('realIp', e.target.checked)}>
                X-Real-IP
              </Checkbox>
              <Checkbox
                checked={state.proxy.forwardedFor}
                onChange={(e) => patchProxy('forwardedFor', e.target.checked)}
              >
                X-Forwarded-For
              </Checkbox>
              <Checkbox
                checked={state.proxy.forwardedProto}
                onChange={(e) => patchProxy('forwardedProto', e.target.checked)}
              >
                X-Forwarded-Proto
              </Checkbox>
            </div>
          </div>
        ) : (
          <span className={styles.hint}>关闭后不输出反向代理 location 块。</span>
        )}
      </Card>

      <Card
        title="静态站点与缓存"
        extra={<Switch checked={state.staticSite.enabled} onChange={(v) => patchStatic('enabled', v)} />}
      >
        {state.staticSite.enabled ? (
          <div className={styles.subPanel}>
            <div className={styles.fieldGrid}>
              <div className={styles.field}>
                <span className={styles.fieldLabel}>root 根目录</span>
                <Input value={state.staticSite.root} onChange={(event) => patchStatic('root', event.target.value)} />
              </div>
              <div className={styles.field}>
                <span className={styles.fieldLabel}>index 默认首页</span>
                <Input value={state.staticSite.index} onChange={(event) => patchStatic('index', event.target.value)} />
              </div>
              <div className={styles.field}>
                <span className={styles.fieldLabel}>静态资源 expires（如 30d / 12h / off，留空不输出）</span>
                <Input
                  value={state.staticSite.expires}
                  onChange={(event) => patchStatic('expires', event.target.value)}
                />
              </div>
            </div>
          </div>
        ) : (
          <span className={styles.hint}>关闭后不输出 root / index 与资源缓存 location。</span>
        )}
      </Card>

      <Card title="gzip 压缩" extra={<Switch checked={state.gzip.enabled} onChange={(v) => patchGzip('enabled', v)} />}>
        {state.gzip.enabled ? (
          <div className={styles.subPanel}>
            <div className={styles.fieldGrid}>
              <div className={styles.field} style={{ gridColumn: 'span 2' }}>
                <span className={styles.fieldLabel}>gzip_types（空格分隔的 MIME 类型）</span>
                <Input value={state.gzip.types} onChange={(event) => patchGzip('types', event.target.value)} />
              </div>
              <div className={styles.field}>
                <span className={styles.fieldLabel}>gzip_min_length（字节）</span>
                <InputNumber
                  min={0}
                  value={state.gzip.minLength}
                  onChange={(v) => patchGzip('minLength', v ?? 0)}
                  style={{ width: '100%' }}
                />
              </div>
            </div>
          </div>
        ) : null}
      </Card>

      <Card
        title="生成的 nginx 配置"
        extra={
          <Space>
            <Button icon={<ReloadOutlined />} onClick={reset}>
              重置示例
            </Button>
            <Button type="primary" icon={<CopyOutlined />} onClick={copyConfig}>
              复制配置
            </Button>
          </Space>
        }
      >
        <div className={styles.alertStack}>
          {result.errors.map((error) => (
            <Alert key={error} type="error" showIcon message={error} />
          ))}
          {result.warnings.map((warning) => (
            <Alert key={warning} type="warning" showIcon message={warning} />
          ))}
        </div>
        <pre className={styles.output}>{result.config}</pre>
        <p className={styles.hint}>
          生成结果为单向模板配置，建议部署前在目标机器执行 <code>nginx -t</code> 校验；所有配置均在浏览器本地生成。
        </p>
      </Card>
    </div>
  );
};

export default NginxServerGenerator;
