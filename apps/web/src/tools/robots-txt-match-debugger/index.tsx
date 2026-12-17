'use client';

import React from 'react';
import { Alert, Button, Card, Empty, Input, Tag } from 'antd';
import {
  CheckCircleFilled,
  CloseCircleFilled,
  ReloadOutlined,
  RobotOutlined,
} from '@ant-design/icons';
import {
  DEFAULT_ROBOTS_TXT,
  DEFAULT_URL_OR_PATH,
  DEFAULT_USER_AGENT,
} from './constants';
import { matchRobots } from './utils/matcher';
import styles from './index.module.css';

interface RobotsTxtMatchDebuggerProps {
  defaultInput?: string;
}

/**
 * robots.txt 匹配调试器：本地解析 User-agent 组与 Allow / Disallow，
 * 判定 URL 的 path + query 是否可抓取，并展示组选择及规则优先级链。
 *
 * @param props - 工具组件属性
 * @param props.defaultInput - 可选默认 robots.txt 文本
 * @returns robots.txt 匹配调试界面
 */
const RobotsTxtMatchDebugger: React.FC<RobotsTxtMatchDebuggerProps> = ({ defaultInput }) => {
  const initialRobots = defaultInput || DEFAULT_ROBOTS_TXT;
  const [robotsTxt, setRobotsTxt] = React.useState(initialRobots);
  const [userAgent, setUserAgent] = React.useState(DEFAULT_USER_AGENT);
  const [urlOrPath, setUrlOrPath] = React.useState(DEFAULT_URL_OR_PATH);

  const evaluation = React.useMemo(() => {
    if (urlOrPath.trim() === '') {
      return { result: null, error: null };
    }
    try {
      return {
        result: matchRobots(robotsTxt, userAgent, urlOrPath),
        error: null,
      };
    } catch (caught) {
      return {
        result: null,
        error: caught instanceof Error ? caught.message : '无法解析测试目标。',
      };
    }
  }, [robotsTxt, userAgent, urlOrPath]);

  const resetSample = (): void => {
    setRobotsTxt(initialRobots);
    setUserAgent(DEFAULT_USER_AGENT);
    setUrlOrPath(DEFAULT_URL_OR_PATH);
  };

  const { result, error } = evaluation;
  const allowed = result?.allowed ?? false;

  return (
    <div className={styles.container}>
      <div className={styles.workspaceGrid}>
        <Card
          title={
            <span>
              <RobotOutlined /> 1. 粘贴 robots.txt
            </span>
          }
          extra={
            <Button size="small" icon={<ReloadOutlined />} onClick={resetSample}>
              载入示例
            </Button>
          }
        >
          <Input.TextArea
            id="robots-txt-input"
            className={styles.codeInput}
            value={robotsTxt}
            onChange={(event) => setRobotsTxt(event.target.value)}
            autoSize={{ minRows: 18, maxRows: 30 }}
            spellCheck={false}
            placeholder={'User-agent: *\nDisallow: /admin\nAllow: /admin/public'}
          />
          <div className={styles.hint}>
            支持 User-agent 分组、连续多个 UA、Allow / Disallow、# 注释与空行；Sitemap
            等无关指令会被忽略。
          </div>
        </Card>

        <Card title="2. 输入请求并查看结论">
          <div className={styles.field}>
            <label className={styles.label} htmlFor="robots-user-agent">
              User-Agent
            </label>
            <Input
              id="robots-user-agent"
              value={userAgent}
              onChange={(event) => setUserAgent(event.target.value)}
              placeholder="例如 Googlebot"
              spellCheck={false}
            />
            <div className={styles.hint}>
              {userAgent.trim() === ''
                ? '当前 UA 为空：只会回退到 * 组；若不存在 * 组则默认允许。'
                : '按 UA 产品 token 的完整前缀匹配，最长具体 User-agent 优先，其次 *。'}
            </div>
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="robots-url-path">
              URL 或 path?query
            </label>
            <Input
              id="robots-url-path"
              value={urlOrPath}
              onChange={(event) => setUrlOrPath(event.target.value)}
              status={error ? 'error' : undefined}
              placeholder="https://example.com/path?query 或 /path?query"
              spellCheck={false}
            />
            <div className={styles.hint}>
              完整 URL 仅提取 path + query；相对路径直接使用，fragment 不参与匹配。
            </div>
          </div>

          {error ? <Alert type="error" showIcon message={error} /> : null}

          {!error && result === null ? (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="输入 URL 或路径后显示判定"
            />
          ) : null}

          {result ? (
            <div
              className={`${styles.verdict} ${allowed ? styles.allow : styles.disallow}`}
              aria-live="polite"
            >
              <div className={styles.verdictHeading}>
                {allowed ? (
                  <CheckCircleFilled className={styles.verdictIcon} />
                ) : (
                  <CloseCircleFilled className={styles.verdictIcon} />
                )}
                <strong>{allowed ? '允许抓取' : '禁止抓取'}</strong>
                <Tag color={allowed ? 'green' : 'red'}>
                  {result.isDefaultAllow
                    ? '默认允许'
                    : result.matchedRule?.directive === 'Allow'
                      ? 'Allow 生效'
                      : 'Disallow 生效'}
                </Tag>
              </div>
              <div className={styles.verdictMeta}>
                匹配目标 <code>{result.path}</code>
              </div>
              <div className={styles.verdictMeta}>
                {result.selection
                  ? `第 ${result.selection.group.index} 组 · User-agent: ${result.selection.matchedAgent}`
                  : '未选中 User-agent 组'}
              </div>
            </div>
          ) : null}
        </Card>
      </div>

      {result ? (
        <Card
          title="命中组与规则链"
          extra={<Tag>{result.matchedRules.length} 条路径规则命中</Tag>}
        >
          <ol className={styles.chain}>
            {result.chain.map((item, index) => (
              <li
                key={`${item.stage}-${index}`}
                className={`${styles.chainItem} ${
                  item.stage === 'decision'
                    ? item.decision === 'allow'
                      ? styles.chainAllow
                      : styles.chainDisallow
                    : ''
                }`}
              >
                <div className={styles.chainIndex}>{index + 1}</div>
                <div className={styles.chainContent}>
                  <div className={styles.chainTitle}>
                    <span>{item.message}</span>
                    {item.stage === 'rule' && item.lineNumber ? (
                      <Tag>{`第 ${item.lineNumber} 行`}</Tag>
                    ) : null}
                  </div>
                  <div className={styles.chainDetail}>{item.detail}</div>
                  {item.stage === 'rule' && item.raw ? (
                    <pre className={styles.ruleRaw}>{item.raw}</pre>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        </Card>
      ) : null}

      <Card size="small" title="判定口径与隐私">
        <div className={styles.rulesNote}>
          命中规则按「规则值长度最长优先」排序；长度相同时 Allow 优先于
          Disallow。普通路径按前缀匹配，<code>*</code> 匹配任意字符序列，规则末尾的{' '}
          <code>$</code> 要求与目标末尾一致。没有规则命中时默认允许。
        </div>
        <div className={styles.privacyNote}>
          所有解析与判定均在当前浏览器内存中完成，不会抓取 robots.txt，也不会请求你输入的
          URL。
        </div>
      </Card>
    </div>
  );
};

export default RobotsTxtMatchDebugger;
