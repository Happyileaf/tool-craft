'use client';

import { Alert, Card, Col, Input, Row, Segmented, Space, Tag, Typography } from 'antd';
import { useMemo, useState } from 'react';
import { cssToXpath, xpathToCss, type ConvertResult } from './utils/converter';
import { SAMPLE_CSS, SAMPLE_XPATH, SUPPORTED_FEATURES, UNSUPPORTED_HINTS } from './constants';

const { Paragraph, Text } = Typography;
const { TextArea } = Input;

type Direction = 'css2xpath' | 'xpath2css';

export default function CssXpathConverter() {
  const [direction, setDirection] = useState<Direction>('css2xpath');
  const [css, setCss] = useState(SAMPLE_CSS);
  const [xpath, setXpath] = useState(SAMPLE_XPATH);

  const input = direction === 'css2xpath' ? css : xpath;
  const output: ConvertResult = useMemo(() => {
    if (!input.trim()) return { ok: false, error: '请输入待转换的表达式' };
    return direction === 'css2xpath' ? cssToXpath(input) : xpathToCss(input);
  }, [direction, input]);

  const onUseSample = () => {
    if (direction === 'css2xpath') setCss(SAMPLE_CSS);
    else setXpath(SAMPLE_XPATH);
  };

  return (
    <Row gutter={[16, 16]}>
      <Col span={24}>
        <Card size="small">
          <Space direction="vertical" size="small" style={{ width: '100%' }}>
            <Segmented
              block
              value={direction}
              onChange={(value) => setDirection(value as Direction)}
              options={[
                { label: 'CSS 选择器 → XPath', value: 'css2xpath' },
                { label: 'XPath → CSS 选择器', value: 'xpath2css' },
              ]}
            />
            <Row gutter={16}>
              <Col xs={24} md={12}>
                <Text strong>{direction === 'css2xpath' ? 'CSS 选择器（输入）' : 'XPath（输入）'}</Text>
                <TextArea
                  value={input}
                  onChange={(e) =>
                    direction === 'css2xpath' ? setCss(e.target.value) : setXpath(e.target.value)
                  }
                  autoSize={{ minRows: 4, maxRows: 10 }}
                  style={{ fontFamily: 'monospace', marginTop: 8 }}
                  placeholder={direction === 'css2xpath' ? '例如 div.card > li:first-child' : '例如 //div[@id="app"]/ul/li'}
                />
              </Col>
              <Col xs={24} md={12}>
                <Text strong>{direction === 'css2xpath' ? 'XPath（输出）' : 'CSS 选择器（输出）'}</Text>
                {output.ok ? (
                  <Paragraph
                    copyable={{ text: output.result }}
                    style={{
                      marginTop: 8,
                      marginBottom: 0,
                      padding: 12,
                      background: 'var(--color-fill-quaternary, #fafafa)',
                      borderRadius: 8,
                      fontFamily: 'monospace',
                      minHeight: 96,
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-all',
                    }}
                  >
                    {output.result}
                  </Paragraph>
                ) : (
                  <Alert
                    style={{ marginTop: 8 }}
                    type="warning"
                    showIcon
                    message="无法转换"
                    description={
                      <Space direction="vertical" size={0}>
                        <Text>{output.error}</Text>
                        {output.token ? <Text type="secondary">片段：{output.token}</Text> : null}
                      </Space>
                    }
                  />
                )}
              </Col>
            </Row>
            <a onClick={onUseSample}>填入示例</a>
          </Space>
        </Card>
      </Col>

      <Col xs={24} md={12}>
        <Card size="small" title="支持的语法子集">
          <Space size={[4, 8]} wrap>
            {SUPPORTED_FEATURES.map((item) => (
              <Tag color="blue" key={item.zh}>
                {item.zh}
              </Tag>
            ))}
          </Space>
        </Card>
      </Col>
      <Col xs={24} md={12}>
        <Card size="small" title="暂不支持（会明确报错）">
          <Space size={[4, 8]} wrap>
            {UNSUPPORTED_HINTS.map((item) => (
              <Tag color="default" key={item.zh}>
                {item.zh}
              </Tag>
            ))}
          </Space>
        </Card>
      </Col>
    </Row>
  );
}
