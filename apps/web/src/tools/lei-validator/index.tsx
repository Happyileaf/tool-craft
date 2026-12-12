'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import { Alert, Button, Card, Descriptions, Input, Space, Tag, message } from 'antd';
import { AuditOutlined, ClearOutlined, CopyOutlined } from '@ant-design/icons';
import { normalizeLei, validateLei } from './utils/lei';
import { DEFAULT_LEI, LEI_EXAMPLES } from './constants';
import styles from './index.module.css';

/**
 * LEI 全球法人识别编码校验与解析（ISO 17442）：校验 20 位结构、字符集与
 * Luhn mod-25（ISO/IEC 7064 MOD 25-31）校验位，并拆解 LOU 代码、国家 / 地区
 * 码与实体标识部分，全部在浏览器本地完成。
 *
 * @param props - 工具组件属性
 * @param props.defaultInput - 可选默认输入
 * @returns LEI 校验交互界面
 */
const LeiValidator: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [raw, setRaw] = React.useState<string>(defaultInput || DEFAULT_LEI);

  const normalized = React.useMemo(() => normalizeLei(raw), [raw]);
  const result = React.useMemo(() => validateLei(raw), [raw]);
  const hasInput = normalized.length > 0;

  const copyText = (text: string, label: string) => {
    if (!text) {
      message.warning('暂无可复制的内容');
      return;
    }
    navigator.clipboard
      .writeText(text)
      .then(() => message.success(`${label}已复制`))
      .catch(() => message.error('复制失败，请手动选择复制'));
  };

  return (
    <div className={styles.container}>
      <Card title="LEI 全球法人识别编码校验与解析（ISO 17442）">
        <p className={styles.hint}>
          输入 20 位 LEI 后自动去除空格与连字符并转大写，依次校验长度、字符集、国家 / 地区码
          与 Luhn mod-25（ISO/IEC 7064 MOD 25-31）校验位；编码仅在浏览器本地校验，不会上传。
        </p>
        <Input
          size="large"
          value={raw}
          onChange={(event) => setRaw(event.target.value)}
          placeholder="输入 20 位 LEI，可含空格或连字符，如 5493 001K JTI IGC8 Y1R0B"
          prefix={<AuditOutlined />}
          className={styles.leiInput}
          allowClear
        />
        <Space wrap style={{ marginTop: 12 }}>
          <span className={styles.label}>示例：</span>
          {LEI_EXAMPLES.map((example) => (
            <Button
              key={example.label}
              size="small"
              onClick={() => setRaw(example.value)}
              danger={example.invalid}
            >
              {example.label}
            </Button>
          ))}
          <Button size="small" icon={<ClearOutlined />} onClick={() => setRaw('')}>
            清空
          </Button>
        </Space>

        <div style={{ marginTop: 16 }}>
          {!hasInput ? (
            <Alert type="info" showIcon message="请输入 LEI 编码" />
          ) : result.valid ? (
            <Alert
              type="success"
              showIcon
              message="LEI 校验通过"
              description={`编码合法，LOU 本地运营机构代码 ${result.louCode}（国家 / 地区码 ${result.countryCode}）。`}
            />
          ) : (
            <Alert type="error" showIcon message="LEI 校验失败" description={result.reason} />
          )}
        </div>
      </Card>

      <Card title="结构拆解">
        <Descriptions size="small" bordered column={1}>
          <Descriptions.Item label="结论">
            <Tag color={result.valid ? 'success' : 'error'}>{result.valid ? '合法' : '非法'}</Tag>
          </Descriptions.Item>
          <Descriptions.Item label="规范化编码（无空格大写）">
            <Space className={styles.copyRow} wrap>
              <span className={styles.mono}>{normalized || '—'}</span>
              <Button
                size="small"
                type="link"
                icon={<CopyOutlined />}
                disabled={!hasInput}
                onClick={() => copyText(normalized, '规范化编码')}
              >
                复制
              </Button>
            </Space>
          </Descriptions.Item>
          <Descriptions.Item label="LOU 代码（第 1–4 位）">
            {result.louCode ?? <span className={styles.muted}>—</span>}
          </Descriptions.Item>
          <Descriptions.Item label="国家 / 地区码（第 1–2 位）">
            {result.countryCode ? (
              <>
                <Tag color="blue">{result.countryCode}</Tag>
              </>
            ) : (
              <span className={styles.muted}>—</span>
            )}
          </Descriptions.Item>
          <Descriptions.Item label="实体标识（第 5–18 位）">
            <span className={styles.mono}>{result.entityPart ?? '—'}</span>
          </Descriptions.Item>
          <Descriptions.Item label="校验位（第 19–20 位）">
            {result.actualCheckDigits ? (
              <Space size="small" wrap>
                <span className={styles.mono}>输入 {result.actualCheckDigits}</span>
                {!result.valid && result.expectedCheckDigits && (
                  <span className={styles.errorText}>
                    应为 {result.expectedCheckDigits}
                  </span>
                )}
              </Space>
            ) : (
              <span className={styles.muted}>—</span>
            )}
          </Descriptions.Item>
          <Descriptions.Item label="失败原因">
            {result.reason ? (
              <span className={result.valid ? styles.muted : styles.errorText}>{result.reason}</span>
            ) : (
              <span className={styles.muted}>无</span>
            )}
          </Descriptions.Item>
        </Descriptions>
      </Card>
    </div>
  );
};

export default LeiValidator;
