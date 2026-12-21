'use client';

import React from 'react';
import { Alert, Button, Card, Input, Radio, Switch, Tag, message } from 'antd';
import {
  ClearOutlined,
  CopyOutlined,
  DownloadOutlined,
  FormatPainterOutlined,
  CodeOutlined,
} from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import type { ToolComponentProps } from '../loaders';
import {
  DEFAULT_DART_STYLE,
  DEFAULT_ROOT_NAME,
  DEFAULT_SAMPLE,
  DART_STYLE_OPTIONS,
  MAX_INPUT_LENGTH,
  type DartStyle,
} from './constants';
import { formatJsonObject, generateDartModels } from './utils/dart-gen';
import styles from './index.module.css';

const JsonToDart: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [jsonText, setJsonText] = React.useState(defaultInput || DEFAULT_SAMPLE);
  const [debouncedText, setDebouncedText] = React.useState(jsonText);
  const [rootName, setRootName] = React.useState(DEFAULT_ROOT_NAME);
  const [style, setStyle] = React.useState<DartStyle>(DEFAULT_DART_STYLE);
  const [nullableFields, setNullableFields] = React.useState(true);
  const [actionError, setActionError] = React.useState<string>();

  React.useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedText(jsonText), 180);
    return () => window.clearTimeout(timer);
  }, [jsonText]);

  const result = React.useMemo(
    () => generateDartModels(debouncedText, { rootName, style, nullableFields }),
    [debouncedText, rootName, style, nullableFields],
  );
  const isPending = jsonText !== debouncedText;
  const selectedStyle = DART_STYLE_OPTIONS.find((option) => option.value === style);

  const handleCopy = async () => {
    if (!result.code) {
      message.warning('暂无可复制的 Dart 代码');
      return;
    }
    try {
      await copyToClipboard(result.code);
      message.success('Dart 代码已复制');
    } catch {
      message.error('复制失败，请手动选择代码复制');
    }
  };

  const handleDownload = () => {
    if (!result.code || !result.fileName) {
      message.warning('暂无可下载的 Dart 代码');
      return;
    }
    const url = URL.createObjectURL(new Blob([result.code], { type: 'text/plain;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = result.fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    message.success(`已下载 ${result.fileName}`);
  };

  const handleFormat = () => {
    const formatted = formatJsonObject(jsonText);
    if (formatted.error) {
      setActionError(formatted.error);
      return;
    }
    setActionError(undefined);
    setJsonText(formatted.code);
    setDebouncedText(formatted.code);
  };

  const handleClear = () => {
    setJsonText('');
    setDebouncedText('');
    setActionError(undefined);
  };

  return (
    <div className={styles.container}>
      <Card className={styles.configCard} size="small">
        <div className={styles.configGrid}>
          <label className={styles.rootField}>
            <span className={styles.fieldLabel}>根类名</span>
            <Input
              value={rootName}
              onChange={(event: React.ChangeEvent<HTMLInputElement>) => setRootName(event.target.value)}
              placeholder={DEFAULT_ROOT_NAME}
              maxLength={80}
              aria-label="根类名"
            />
          </label>
          <div className={styles.styleField}>
            <span className={styles.fieldLabel}>生成风格</span>
            <Radio.Group
              value={style}
              onChange={(event) => setStyle(event.target.value as DartStyle)}
              optionType="button"
              buttonStyle="solid"
              className={styles.styleOptions}
              aria-label="生成风格"
            >
              {DART_STYLE_OPTIONS.map((option) => (
                <Radio.Button key={option.value} value={option.value}>
                  {option.label}
                </Radio.Button>
              ))}
            </Radio.Group>
          </div>
          <label className={styles.nullableField}>
            <span>
              <span className={styles.fieldLabel}>可空字段</span>
              <span className={styles.fieldHint}>缺失或 null 生成 T?</span>
            </span>
            <Switch
              checked={nullableFields}
              onChange={setNullableFields}
              aria-label="可空字段"
            />
          </label>
        </div>
        <div className={styles.styleDescription}>{selectedStyle?.description}</div>
      </Card>

      <div className={styles.toolbar}>
        <div className={styles.sampleActions}>
          <Button onClick={() => { setJsonText(DEFAULT_SAMPLE); setActionError(undefined); }}>
            载入示例
          </Button>
          <Button icon={<FormatPainterOutlined />} onClick={handleFormat} disabled={!jsonText.trim()}>
            格式化输入
          </Button>
          <Button icon={<ClearOutlined />} onClick={handleClear} disabled={!jsonText}>
            清空
          </Button>
        </div>
        <div className={styles.outputActions}>
          <Button icon={<CopyOutlined />} onClick={handleCopy} disabled={!result.code}>
            复制代码
          </Button>
          <Button
            type="primary"
            icon={<DownloadOutlined />}
            onClick={handleDownload}
            disabled={!result.code}
          >
            下载 .dart
          </Button>
        </div>
      </div>

      <div className={styles.panels}>
        <Card
          className={styles.panel}
          title={<span className={styles.panelTitle}>JSON 样本 <Tag>仅 object</Tag></span>}
          extra={<span className={styles.counter}>{jsonText.length.toLocaleString()} 字符</span>}
        >
          <Input.TextArea
            value={jsonText}
            onChange={(event: React.ChangeEvent<HTMLTextAreaElement>) => {
              setJsonText(event.target.value);
              setActionError(undefined);
            }}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            aria-label="JSON 输入"
            placeholder={'粘贴 JSON object，例如：\n{\n  "user_name": "Ada",\n  "age": 36\n}'}
            className={styles.editor}
          />
          <div className={styles.panelFooter}>
            最多 {MAX_INPUT_LENGTH.toLocaleString()} 字符；超大 JSON 会在解析前拦截。
          </div>
        </Card>

        <Card
          className={styles.panel}
          title={
            <span className={styles.panelTitle}>
              <CodeOutlined />
              {result.rootClassName ? `${result.rootClassName}.dart` : 'Dart Model'}
              {isPending && <Tag color="processing">等待更新</Tag>}
            </span>
          }
          extra={result.code && <Tag color="green">null-safe</Tag>}
        >
          <pre className={styles.codeBlock} aria-label="生成的 Dart 代码">
            {result.code || '// 在左侧粘贴合法 JSON object 后生成模型…'}
          </pre>
          <div className={styles.panelFooter}>
            {style === 'plain'
              ? '普通风格无第三方依赖，fromJson 使用 as 进行基础类型转换。'
              : style === 'json_serializable'
                ? '需 json_annotation，并运行 build_runner 生成 .g.dart。'
                : '需 freezed_annotation、json_annotation，并运行 build_runner。'}
          </div>
        </Card>
      </div>

      {(result.error || actionError) && (
        <Alert type="error" showIcon message="无法生成" description={result.error || actionError} />
      )}

      {!result.error && result.warnings.length > 0 && (
        <Alert
          type="warning"
          showIcon
          message={`类型与命名提示（${result.warnings.length}）`}
          description={
            <ul className={styles.warningList}>
              {result.warnings.map((warning, index) => (
                <li key={`${index}-${warning}`}>{warning}</li>
              ))}
            </ul>
          }
        />
      )}

      <Alert
        className={styles.notes}
        type="info"
        showIcon
        message="推断边界"
        description={
          <div className={styles.notesContent}>
            <span>同一对象数组按 key 合并，部分对象缺失的字段可空；空数组与混合类型降级为 dynamic，纯 null 字段为 Object?。</span>
            <span>整数使用 int，浮点使用 double；超出安全整数范围或混合数值保守使用 num，不会自动把 num 截断为 int。</span>
            <span>本工具只生成模型，不做 union/sealed class、泛型推断或 JSON Schema 校验，也不会安装依赖。</span>
          </div>
        }
      />
    </div>
  );
};

export default JsonToDart;
