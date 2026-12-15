'use client';

import React from 'react';
import { Alert, Button, Card, Empty, Space, Tabs, Tag, Typography } from 'antd';
import { CopyOutlined } from '@ant-design/icons';
import type { ToolComponentProps } from '../loaders';
import { cssToXPath, xPathToCss, type ConvertResult } from './utils/converter';
import {
  CSS_SAMPLES,
  SUPPORTED_SYNTAX,
  UNSUPPORTED_SYNTAX,
  XPATH_SAMPLES,
} from './constants';
import styles from './index.module.css';

const { Paragraph, Text } = Typography;

/**
 * 渲染转换结果：成功显示等宽输出并提供复制，失败显示明确的不支持原因
 *
 * @param result - 转换结果
 * @returns 结果区节点
 */
function renderResult(result: ConvertResult | null) {
  if (!result) {
    return <Empty description="等待输入" />;
  }
  if (!result.ok) {
    return (
      <Alert
        type="warning"
        showIcon
        message="无法等价转换"
        description={result.message}
      />
    );
  }
  return (
    <Space direction="vertical" style={{ width: '100%' }} size={8}>
      <Paragraph className={styles.output} copyable={{ text: result.output }}>
        {result.output}
      </Paragraph>
      <Button
        size="small"
        icon={<CopyOutlined />}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(result.output);
          } catch {
            // 剪贴板不可用时静默失败，用户仍可手动选择复制
          }
        }}
      >
        复制结果
      </Button>
    </Space>
  );
}

/**
 * CSS 选择器 ↔ XPath 双向转换器，覆盖可等价映射的子集；
 * 遇到无法等价表达的写法时显式提示原因，绝不猜测产出错误结果，全程本地字符串处理。
 *
 * @returns 双向转换交互界面
 */
const CssXPathConverter: React.FC<ToolComponentProps> = () => {
  const [activeTab, setActiveTab] = React.useState<string>('css-to-xpath');
  const [cssInput, setCssInput] = React.useState<string>(CSS_SAMPLES[0] ?? '');
  const [xpathInput, setXPathInput] = React.useState<string>(XPATH_SAMPLES[0] ?? '');

  const cssResult = React.useMemo(
    () => (cssInput.trim() === '' ? null : cssToXPath(cssInput)),
    [cssInput],
  );
  const xpathResult = React.useMemo(
    () => (xpathInput.trim() === '' ? null : xPathToCss(xpathInput)),
    [xpathInput],
  );

  return (
    <div className={styles.container}>
      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        items={[
          {
            key: 'css-to-xpath',
            label: 'CSS 选择器 → XPath',
            children: (
              <div className={styles.panels}>
                <Card title="CSS 选择器" className={styles.card}>
                  <Space direction="vertical" style={{ width: '100%' }} size={8}>
                    <textarea
                      className={styles.editor}
                      rows={5}
                      value={cssInput}
                      placeholder="输入 CSS 选择器，例如 div.container > p#main"
                      onChange={(event) => setCssInput(event.target.value)}
                    />
                    <div className={styles.sampleRow}>
                      {CSS_SAMPLES.map((sample) => (
                        <Button
                          key={sample}
                          size="small"
                          onClick={() => setCssInput(sample)}
                        >
                          {sample}
                        </Button>
                      ))}
                    </div>
                  </Space>
                </Card>
                <Card title="XPath 结果" className={styles.card}>
                  {renderResult(cssResult)}
                </Card>
              </div>
            ),
          },
          {
            key: 'xpath-to-css',
            label: 'XPath → CSS 选择器',
            children: (
              <div className={styles.panels}>
                <Card title="XPath 表达式" className={styles.card}>
                  <Space direction="vertical" style={{ width: '100%' }} size={8}>
                    <textarea
                      className={styles.editor}
                      rows={5}
                      value={xpathInput}
                      placeholder="输入以 // 开头的 XPath，例如 //div[@id='x']/span"
                      onChange={(event) => setXPathInput(event.target.value)}
                    />
                    <div className={styles.sampleRow}>
                      {XPATH_SAMPLES.map((sample) => (
                        <Button
                          key={sample}
                          size="small"
                          onClick={() => setXPathInput(sample)}
                        >
                          {sample}
                        </Button>
                      ))}
                    </div>
                  </Space>
                </Card>
                <Card title="CSS 选择器结果" className={styles.card}>
                  {renderResult(xpathResult)}
                </Card>
              </div>
            ),
          },
        ]}
      />

      <Card title="支持与不支持的语法" className={styles.card}>
        <Paragraph>
          <Text strong>可双向等价转换：</Text>
        </Paragraph>
        <Space direction="vertical" size={4} style={{ width: '100%' }}>
          {SUPPORTED_SYNTAX.map((item) => (
            <div key={item.css} className={styles.syntaxRow}>
              <Tag color="green">CSS</Tag>
              <Text code>{item.css}</Text>
              <span className={styles.arrowInline}>→</span>
              <Tag color="blue">XPath</Tag>
              <Text code>{item.xpath}</Text>
            </div>
          ))}
        </Space>
        <Paragraph style={{ marginTop: 12 }}>
          <Text strong>明确不支持（会给出提示而非猜测结果）：</Text>
        </Paragraph>
        <Space wrap>
          {UNSUPPORTED_SYNTAX.map((item) => (
            <Tag key={item} color="orange">
              {item}
            </Tag>
          ))}
        </Space>
      </Card>
    </div>
  );
};

export default CssXPathConverter;
