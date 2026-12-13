'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Input,
  InputNumber,
  Radio,
  Space,
  message,
} from 'antd';
import { CopyOutlined } from '@ant-design/icons';
import { Sqids } from './utils/sqids';
import {
  DEFAULT_ALPHABET_INPUT,
  DEFAULT_DECODE_INPUT,
  DEFAULT_ENCODE_INPUT,
  DEFAULT_MIN_LENGTH,
} from './constants';
import { copyToClipboard } from '@/lib/utils';
import styles from './index.module.css';

type Mode = 'encode' | 'decode';

/**
 * Sqids 短 ID 编解码器：把多个非负整数编码为短字符串并可无损还原，
 * 支持自定义字母表、最小长度，自动应用官方黑名单过滤。全程本地计算。
 *
 * @param props - 工具组件属性
 * @returns Sqids 编解码界面
 */
const SqidsCodec: React.FC<ToolComponentProps> = () => {
  const [mode, setMode] = React.useState<Mode>('encode');
  const [alphabet, setAlphabet] = React.useState<string>(DEFAULT_ALPHABET_INPUT);
  const [minLength, setMinLength] = React.useState<number>(DEFAULT_MIN_LENGTH);
  const [encodeInput, setEncodeInput] = React.useState<string>(DEFAULT_ENCODE_INPUT);
  const [decodeInput, setDecodeInput] = React.useState<string>(DEFAULT_DECODE_INPUT);

  // 编解码器只依赖字母表与最小长度，配置不变时复用同一实例
  const codec = React.useMemo(() => {
    try {
      return { value: new Sqids({ alphabet, minLength }), error: null as string | null };
    } catch (caught) {
      return { value: null, error: caught instanceof Error ? caught.message : '配置非法' };
    }
  }, [alphabet, minLength]);

  const encodeResult = React.useMemo(() => {
    if (!codec.value) {
      return { value: null, error: codec.error };
    }
    const numbers = encodeInput
      .split(/[\s,]+/)
      .filter((part) => part !== '')
      .map((part) => Number(part));
    if (numbers.some((num) => !Number.isInteger(num) || num < 0)) {
      return { value: null, error: '请输入逗号分隔的非负整数，如 1, 2, 3' };
    }
    try {
      return { value: codec.value.encode(numbers), error: null };
    } catch (caught) {
      return { value: null, error: caught instanceof Error ? caught.message : '编码失败' };
    }
  }, [codec, encodeInput]);

  const decodeResult = React.useMemo(() => {
    if (!codec.value) {
      return { value: null, error: codec.error };
    }
    if (!decodeInput.trim()) {
      return { value: null, error: null };
    }
    try {
      const numbers = codec.value.decode(decodeInput.trim());
      return { value: numbers, error: null };
    } catch (caught) {
      return { value: null, error: caught instanceof Error ? caught.message : '解码失败' };
    }
  }, [codec, decodeInput]);

  /**
   * 复制编码结果到剪贴板
   */
  const handleCopy = async () => {
    if (!encodeResult.value) {
      return;
    }
    await copyToClipboard(encodeResult.value);
    message.success('已复制 Sqid');
  };

  return (
    <div className={styles.container}>
      <Card className={styles.card} title="Sqids / Hashids 短 ID 编解码器">
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Radio.Group
            value={mode}
            onChange={(event) => setMode(event.target.value as Mode)}
            optionType="button"
            buttonStyle="solid"
            options={[
              { label: '整数 → Sqid', value: 'encode' },
              { label: 'Sqid → 整数', value: 'decode' },
            ]}
          />

          <Space wrap align="start">
            <div>
              <div style={{ marginBottom: 4 }}>自定义字母表（至少 3 个唯一字符）</div>
              <Input
                value={alphabet}
                onChange={(event) => setAlphabet(event.target.value)}
                style={{ width: 380 }}
                spellCheck={false}
                className={styles.mono}
              />
            </div>
            <div>
              <div style={{ marginBottom: 4 }}>最小长度（0–255）</div>
              <InputNumber
                value={minLength}
                onChange={(value) => setMinLength(value ?? 0)}
                min={0}
                max={255}
                style={{ width: 140 }}
              />
            </div>
          </Space>

          {codec.error && (
            <Alert type="error" showIcon message="配置非法" description={codec.error} />
          )}

          {mode === 'encode' ? (
            <>
              <div>
                <div style={{ marginBottom: 4 }}>待编码非负整数（逗号分隔）</div>
                <Input
                  value={encodeInput}
                  onChange={(event) => setEncodeInput(event.target.value)}
                  placeholder="1, 2, 3"
                  spellCheck={false}
                  className={styles.mono}
                  allowClear
                />
              </div>
              {encodeResult.error && (
                <Alert type="error" showIcon message="输入非法" description={encodeResult.error} />
              )}
              {encodeResult.value !== null && !encodeResult.error && (
                <Descriptions bordered column={1} size="small">
                  <Descriptions.Item label="Sqid">
                    <Space>
                      <span className={styles.idOutput}>{encodeResult.value}</span>
                      <Button size="small" icon={<CopyOutlined />} onClick={handleCopy}>
                        复制
                      </Button>
                    </Space>
                  </Descriptions.Item>
                </Descriptions>
              )}
            </>
          ) : (
            <>
              <div>
                <div style={{ marginBottom: 4 }}>待解码 Sqid</div>
                <Input
                  value={decodeInput}
                  onChange={(event) => setDecodeInput(event.target.value)}
                  placeholder="如 86Rf07"
                  spellCheck={false}
                  className={styles.mono}
                  allowClear
                />
              </div>
              {decodeResult.error && (
                <Alert type="error" showIcon message="输入非法" description={decodeResult.error} />
              )}
              {decodeResult.value !== null && !decodeResult.error && (
                <Descriptions bordered column={1} size="small">
                  <Descriptions.Item label="还原的整数数组">
                    <span className={styles.mono}>
                      [{decodeResult.value.join(', ')}]
                    </span>
                  </Descriptions.Item>
                </Descriptions>
              )}
            </>
          )}

          <div className={styles.hint}>
            Sqids 是 Hashids 的现代后继，把一个或多个非负整数映射为短而可逆的字符串，
            适合对外暴露的 URL ID、分片编号等场景。它不是哈希（可解码还原），也不提供加密安全性。
            本实现严格遵循 sqids.org 官方算法并内置 560 条黑名单自动过滤，全部在浏览器本地完成。
          </div>
        </Space>
      </Card>
    </div>
  );
};

export default SqidsCodec;
