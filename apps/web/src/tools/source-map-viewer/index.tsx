'use client';

import React from 'react';
import {
  Alert,
  Card,
  Empty,
  Input,
  InputNumber,
  List,
  Table,
  Tag,
  Typography,
} from 'antd';
import type { ToolComponentProps } from '../loaders';
import {
  findOriginalPosition,
  MAX_MAPPING_ENTRIES,
  parseSourceMap,
  type MappingEntry,
  type ParsedSourceMap,
} from './utils/source-map';
import {
  CONTENT_PREVIEW_LIMIT,
  DEFAULT_QUERY_COLUMN,
  DEFAULT_QUERY_LINE,
  MAX_TABLE_ROWS,
  SAMPLE_SOURCE_MAP,
} from './constants';
import styles from './index.module.css';

const { Text } = Typography;

/** 解析成功模型 */
interface SuccessModel {
  map: ParsedSourceMap;
  error: null;
}

/** 解析模型：成功或携带错误 */
type Model = SuccessModel | { map: null; error: string };

/** 把内部 0-based 索引转为 1-based 展示文本，null 显示 — */
function display1Based(value: number | null): string {
  return value === null ? '—' : String(value + 1);
}

/**
 * Source Map（.map）查看器与 VLQ mappings 解码器
 *
 * 纯浏览器本地解析 Source Map JSON，展示元信息、sources/sourcesContent，
 * 并将 Base64 VLQ mappings 解码为生成位置 → 原始位置映射表，支持行列查询。
 * 不上传任何源码或映射数据。
 *
 * @param props - 工具组件属性
 * @param props.defaultInput - 可选默认 map JSON
 * @returns Source Map 查看交互界面
 */
const SourceMapViewer: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [raw, setRaw] = React.useState<string>(defaultInput || SAMPLE_SOURCE_MAP);
  const [activeSource, setActiveSource] = React.useState<number>(0);
  const [queryLine, setQueryLine] = React.useState<number>(DEFAULT_QUERY_LINE);
  const [queryColumn, setQueryColumn] = React.useState<number>(DEFAULT_QUERY_COLUMN);

  const model = React.useMemo<Model>(() => {
    try {
      const map = parseSourceMap(raw);
      return { map, error: null };
    } catch (caught) {
      return { map: null, error: caught instanceof Error ? caught.message : '解析失败' };
    }
  }, [raw]);

  const queryHit = React.useMemo<MappingEntry | null>(() => {
    if (model.map === null) return null;
    if (!Number.isInteger(queryLine) || queryLine < 1 || !Number.isInteger(queryColumn) || queryColumn < 1) {
      return null;
    }
    return findOriginalPosition(model.map, queryLine, queryColumn);
  }, [model, queryLine, queryColumn]);

  const activeContent =
    model.map && activeSource < model.map.sourcesContent.length
      ? model.map.sourcesContent[activeSource]
      : undefined;

  const columns = [
    { title: '生成行', dataIndex: 'generatedLine', key: 'gl', render: (v: number) => v + 1 },
    { title: '生成列', dataIndex: 'generatedColumn', key: 'gc', render: (v: number) => v + 1 },
    {
      title: 'Source',
      key: 'source',
      render: (_: unknown, record: MappingEntry) =>
        record.sourceIndex === null ? (
          <Text type="secondary">—</Text>
        ) : (
          <Text code>{model.map?.sources[record.sourceIndex] ?? record.sourceIndex}</Text>
        ),
    },
    { title: '原始行', key: 'ol', render: (_: unknown, record: MappingEntry) => display1Based(record.originalLine) },
    { title: '原始列', key: 'oc', render: (_: unknown, record: MappingEntry) => display1Based(record.originalColumn) },
    {
      title: 'Name',
      key: 'name',
      render: (_: unknown, record: MappingEntry) =>
        record.nameIndex === null ? (
          <Text type="secondary">—</Text>
        ) : (
          <Tag color="purple">{model.map?.names[record.nameIndex] ?? record.nameIndex}</Tag>
        ),
    },
  ];

  return (
    <div className={styles.container}>
      <Card title="Source Map（.map）查看器与 VLQ mappings 解码器">
        <div className={styles.formColumn}>
          <span className={styles.label}>粘贴 .map JSON（version / sources / sourcesContent / names / mappings）</span>
          <Input.TextArea
            className={styles.inputArea}
            value={raw}
            onChange={(event) => setRaw(event.target.value)}
            autoSize={{ minRows: 6, maxRows: 16 }}
          />
        </div>
        {model.error !== null ? (
          <Alert type="error" showIcon message="解析失败" description={model.error} />
        ) : (
          <>
            {model.map.truncated ? (
              <Alert
                type="warning"
                showIcon
                style={{ marginBottom: 12 }}
                message={`mappings 条目超过上限，已仅解码前 ${MAX_MAPPING_ENTRIES} 条（表格最多展示 ${MAX_TABLE_ROWS} 行）`}
              />
            ) : null}
            <div className={styles.layout}>
              <div>
                <Card size="small" title="基本信息" className={styles.infoCard}>
                  <div className={styles.infoRow}>
                    <span className={styles.infoKey}>version</span>
                    <span className={styles.infoValue}>{model.map.version}</span>
                  </div>
                  <div className={styles.infoRow}>
                    <span className={styles.infoKey}>file</span>
                    <span className={styles.infoValue}>{model.map.file ?? '—'}</span>
                  </div>
                  <div className={styles.infoRow}>
                    <span className={styles.infoKey}>sourceRoot</span>
                    <span className={styles.infoValue}>{model.map.sourceRoot || '—'}</span>
                  </div>
                  <div className={styles.infoRow}>
                    <span className={styles.infoKey}>sources 数量</span>
                    <span className={styles.infoValue}>{model.map.sources.length}</span>
                  </div>
                  <div className={styles.infoRow}>
                    <span className={styles.infoKey}>names 数量</span>
                    <span className={styles.infoValue}>{model.map.names.length}</span>
                  </div>
                  <div className={styles.infoRow}>
                    <span className={styles.infoKey}>映射条目</span>
                    <span className={styles.infoValue}>{model.map.mappings.length}</span>
                  </div>
                  <div className={styles.infoRow}>
                    <span className={styles.infoKey}>含 sourcesContent</span>
                    <span className={styles.infoValue}>
                      {model.map.sourcesContent.some((c) => c !== null) ? '是' : '否'}
                    </span>
                  </div>
                </Card>

                <Card size="small" title="sources" style={{ marginTop: 12 }}>
                  <List
                    size="small"
                    dataSource={model.map.sources}
                    locale={{
                      emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="无 sources" />,
                    }}
                    renderItem={(source, index) => (
                      <div
                        className={`${styles.sourceItem} ${index === activeSource ? styles.sourceItemActive : ''}`}
                        onClick={() => setActiveSource(index)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') setActiveSource(index);
                        }}
                        role="button"
                        tabIndex={0}
                      >
                        <Text code>{source}</Text>
                        {model.map.sourcesContent[index] === null ||
                        model.map.sourcesContent[index] === undefined ? (
                          <Tag style={{ marginLeft: 8 }}>无内容</Tag>
                        ) : null}
                      </div>
                    )}
                  />
                </Card>
              </div>

              <div>
                <Card size="small" title="按生成位置查询原始位置（行/列为 1-based）">
                  <div className={styles.queryRow}>
                    <span className={styles.label}>生成行</span>
                    <InputNumber min={1} value={queryLine} onChange={(v) => setQueryLine(Number(v) || 1)} />
                    <span className={styles.label}>生成列</span>
                    <InputNumber min={1} value={queryColumn} onChange={(v) => setQueryColumn(Number(v) || 1)} />
                  </div>
                  {queryHit === null ? (
                    <Alert type="info" showIcon message="该生成位置没有可生效的映射条目" />
                  ) : (
                    <Alert
                      type="success"
                      showIcon
                      message={
                        queryHit.sourceIndex === null
                          ? '该位置只有生成列记录，无原始位置信息'
                          : `映射到 ${model.map.sources[queryHit.sourceIndex ?? 0]} 第 ${display1Based(queryHit.originalLine)} 行第 ${display1Based(queryHit.originalColumn)} 列${
                              queryHit.nameIndex !== null
                                ? `（name: ${model.map.names[queryHit.nameIndex] ?? queryHit.nameIndex}）`
                                : ''
                            }`
                      }
                    />
                  )}
                </Card>

                <Card size="small" title={`mappings 映射表（${model.map.mappings.length} 条）`} style={{ marginTop: 12 }}>
                  <Table
                    size="small"
                    rowKey={(record) => `${record.generatedLine}-${record.generatedColumn}`}
                    columns={columns}
                    dataSource={model.map.mappings.slice(0, MAX_TABLE_ROWS)}
                    pagination={{ pageSize: 10 }}
                    scroll={{ x: true }}
                  />
                </Card>
              </div>
            </div>

            <Card size="small" title={`sourcesContent：${model.map.sources[activeSource] ?? '—'}`} style={{ marginTop: 12 }}>
              {activeContent === null || activeContent === undefined ? (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="该 source 无 sourcesContent" />
              ) : (
                <pre className={styles.codePreview}>
                  {activeContent.length > CONTENT_PREVIEW_LIMIT
                    ? `${activeContent.slice(0, CONTENT_PREVIEW_LIMIT)}\n…（已截断，共 ${activeContent.length} 字符）`
                    : activeContent}
                </pre>
              )}
            </Card>
          </>
        )}
        <p className={styles.hint}>
          <Tag color="blue">本地解析</Tag>
          mappings 使用 Source Map 专用 Base64 VLQ（5 位分组 + continuation bit + 符号位），
          全部解码在浏览器本地完成，源码与映射不会上传。
        </p>
      </Card>
    </div>
  );
};

export default SourceMapViewer;
