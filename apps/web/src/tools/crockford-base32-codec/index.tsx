'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import { Alert, Button, Card, Input, Radio, Space, Switch, message } from 'antd';
import { ClearOutlined, CopyOutlined, ReloadOutlined } from '@ant-design/icons';
import { decodeCrockford, encodeCrockford } from './utils/crockford';
import {
  ALPHABET_TEXT,
  CHECK_SYMBOL_TEXT,
  CodecModeEnum,
  DEFAULT_ENCODED,
  DEFAULT_ENCODED_WITH_CHECK,
  DEFAULT_TEXT,
  MODE_OPTIONS,
} from './constants';
import { copyToClipboard } from '@/lib/utils';
import styles from './index.module.css';

/**
 * Crockford Base32 通用编解码工具
 *
 * 采用 Douglas Crockford 字母表（排除 I/L/O/U），支持 UTF-8 文本双向转换、
 * 易混字符归一化提示、可选末位 check symbol 与错误定位，全部运算在浏览器本地完成。
 *
 * @param props - 工具组件属性
 * @param props.defaultInput - 可选默认输入
 * @returns Crockford Base32 编解码交互界面
 */
const CrockfordBase32Codec: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [mode, setMode] = React.useState<CodecModeEnum>(CodecModeEnum.ENCODE);
  const [input, setInput] = React.useState<string>(defaultInput || DEFAULT_TEXT);
  const [useCheckSymbol, setUseCheckSymbol] = React.useState(false);

  const isEncode = mode === CodecModeEnum.ENCODE;

  const result = React.useMemo<{ output: string; error: string | null; notes: string[] }>(() => {
    if (isEncode) {
      return {
        output: encodeCrockford(input, { checkSymbol: useCheckSymbol }),
        error: null,
        notes: [],
      };
    }
    const decoded = decodeCrockford(input, useCheckSymbol);
    return {
      output: decoded.text ?? '',
      error: decoded.error,
      notes: decoded.notes.map((note) => note.message),
    };
  }, [isEncode, input, useCheckSymbol]);

  /**
   * 根据方向与 check symbol 选项返回对应示例
   *
   * @returns 示例输入
   */
  const resolveSample = React.useCallback((): string => {
    if (isEncode) {
      return DEFAULT_TEXT;
    }
    return useCheckSymbol ? DEFAULT_ENCODED_WITH_CHECK : DEFAULT_ENCODED;
  }, [isEncode, useCheckSymbol]);

  /**
   * 切换编解码方向并载入对应示例
   *
   * @param next - 目标方向
   */
  const handleModeChange = (next: CodecModeEnum) => {
    setMode(next);
    setInput(next === CodecModeEnum.ENCODE ? DEFAULT_TEXT : resolveSample());
  };

  /**
   * 载入当前方向与选项下的默认示例
   */
  const handleLoadSample = () => {
    setInput(resolveSample());
  };

  /**
   * 清空输入
   */
  const handleClear = () => {
    setInput('');
  };

  /**
   * 复制转换结果
   */
  const handleCopy = async () => {
    if (!result.output) {
      return;
    }
    await copyToClipboard(result.output);
    message.success('复制成功');
  };

  return (
    <div className={styles.container}>
      <Card title="Crockford Base32 编解码">
        <div className={styles.toolbar}>
          <Radio.Group
            value={mode}
            onChange={(event) => handleModeChange(event.target.value as CodecModeEnum)}
            options={MODE_OPTIONS}
          />
          <span className={styles.switchLabel}>
            <Switch
              checked={useCheckSymbol}
              onChange={(checked) => {
                setUseCheckSymbol(checked);
                if (!isEncode) {
                  setInput(checked ? DEFAULT_ENCODED_WITH_CHECK : DEFAULT_ENCODED);
                }
              }}
              size="small"
            />
            启用 check symbol（末位校验符）
          </span>
          <Space>
            <Button icon={<ReloadOutlined />} onClick={handleLoadSample}>
              载入示例
            </Button>
            <Button icon={<ClearOutlined />} onClick={handleClear}>
              清空
            </Button>
          </Space>
        </div>

        <div className={styles.toolbar} style={{ marginTop: 16 }}>
          <span className={styles.label}>{isEncode ? '原始文本：' : 'Crockford Base32 字符串：'}</span>
        </div>
        <Input.TextArea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder={isEncode ? '输入要编码的 UTF-8 文本' : '输入要解码的 Crockford Base32 字符串'}
          autoSize={{ minRows: 4, maxRows: 12 }}
        />
        <div className={styles.alphabet}>
          字母表：{ALPHABET_TEXT}
          {useCheckSymbol ? `；check symbol 扩展字符：${CHECK_SYMBOL_TEXT}` : '（默认无 padding）'}
        </div>
      </Card>

      <Card
        title={isEncode ? 'Crockford Base32 结果' : '解码文本'}
        extra={
          <Button
            type="text"
            icon={<CopyOutlined />}
            onClick={handleCopy}
            disabled={Boolean(result.error) || !result.output}
          >
            复制结果
          </Button>
        }
      >
        {result.error ? (
          <Alert type="error" showIcon message={isEncode ? '编码失败' : '解码失败'} description={result.error} />
        ) : (
          <Input.TextArea value={result.output} readOnly autoSize={{ minRows: 4, maxRows: 12 }} />
        )}

        {!isEncode && !result.error && result.notes.length > 0 && (
          <div className={styles.notes}>
            <Alert
              type="info"
              showIcon
              message="归一化提示"
              description={
                <ul style={{ margin: 0, paddingLeft: 18 }}>
                  {result.notes.map((note, index) => (
                    <li key={index}>{note}</li>
                  ))}
                </ul>
              }
            />
          </div>
        )}

        <div className={styles.hint}>
          {isEncode
            ? '按 Crockford 位分组规则编码，默认不输出 padding；启用 check symbol 后末位追加 37 符号扩展字符集中的校验符。'
            : '解码忽略连字符与空白，小写自动转大写，O→0、I/L→1 归一化；启用 check symbol 时末位将按模 37 校验并报告失败原因。'}
        </div>
      </Card>
    </div>
  );
};

export default CrockfordBase32Codec;
