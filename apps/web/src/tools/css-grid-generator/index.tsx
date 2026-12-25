'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import { Alert, Button, Card, Input, InputNumber, Radio, Space, message } from 'antd';
import { CopyOutlined, DeleteOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import {
  buildGridCss,
  createDefaultState,
  createTrack,
  MAX_TRACKS,
  MIN_TRACKS,
  type GridMode,
  type GridTrack,
} from './utils/grid';
import styles from './index.module.css';

/**
 * CSS Grid 布局可视化生成器：轨道模式 / 命名区域模式双视图，实时预览并生成 CSS。
 *
 * @returns Grid 生成器交互界面
 */
const CssGridGenerator: React.FC<ToolComponentProps> = () => {
  const [state, setState] = React.useState(createDefaultState);
  const idRef = React.useRef(100);

  const result = React.useMemo(() => buildGridCss(state), [state]);

  const nextId = (): number => {
    idRef.current += 1;
    return idRef.current;
  };

  const patch = <K extends keyof typeof state>(key: K, value: (typeof state)[K]): void => {
    setState((previous) => ({ ...previous, [key]: value }));
  };

  const updateTrack = (kind: 'columns' | 'rows', id: number, value: string): void => {
    setState((previous) => ({
      ...previous,
      [kind]: previous[kind].map((track) => (track.id === id ? { ...track, value } : track)),
    }));
  };

  const addTrack = (kind: 'columns' | 'rows'): void => {
    setState((previous) => {
      if (previous[kind].length >= MAX_TRACKS) {
        message.warning(`最多支持 ${MAX_TRACKS} 条轨道`);
        return previous;
      }
      return { ...previous, [kind]: [...previous[kind], createTrack(nextId(), '1fr')] };
    });
  };

  const removeTrack = (kind: 'columns' | 'rows', id: number): void => {
    setState((previous) => {
      if (previous[kind].length <= MIN_TRACKS) {
        message.warning(`至少保留 ${MIN_TRACKS} 条轨道`);
        return previous;
      }
      return { ...previous, [kind]: previous[kind].filter((track) => track.id !== id) };
    });
  };

  const reset = (): void => {
    setState(createDefaultState());
  };

  const copyCss = async (): Promise<void> => {
    await copyToClipboard(result.css);
    message.success('CSS 已复制到剪贴板');
  };

  const renderTrackEditor = (kind: 'columns' | 'rows', label: string): React.ReactNode => (
    <div className={styles.field}>
      <span className={styles.fieldLabel}>{label}</span>
      <div className={styles.trackList}>
        {state[kind].map((track: GridTrack, index: number) => (
          <div className={styles.trackRow} key={track.id}>
            <span className={styles.trackIndex}>
              {kind === 'columns' ? '列' : '行'} {index + 1}
            </span>
            <Input
              value={track.value}
              placeholder="1fr / 120px / auto / minmax(120px, 1fr)"
              onChange={(event) => updateTrack(kind, track.id, event.target.value)}
            />
            <Button
              danger
              type="text"
              icon={<DeleteOutlined />}
              disabled={state[kind].length <= MIN_TRACKS}
              onClick={() => removeTrack(kind, track.id)}
              aria-label={`删除${label}${index + 1}`}
            />
          </div>
        ))}
        <Button type="dashed" icon={<PlusOutlined />} onClick={() => addTrack(kind)}>
          添加{kind === 'columns' ? '列轨道' : '行轨道'}
        </Button>
      </div>
    </div>
  );

  const previewGridStyle: React.CSSProperties =
    state.mode === 'areas' && result.areasValid && result.areaMatrix
      ? {
          gridTemplateColumns: `repeat(${result.areaMatrix[0]?.length ?? 1}, 1fr)`,
          gridTemplateAreas: result.areaMatrix.map((row) => `"${row.join(' ')}"`).join(' '),
          rowGap: state.rowGap,
          columnGap: state.columnGap,
        }
      : {
          gridTemplateColumns: state.columns.map((track) => track.value).join(' '),
          gridTemplateRows: state.rows.length > 0 ? state.rows.map((track) => track.value).join(' ') : undefined,
          rowGap: state.rowGap,
          columnGap: state.columnGap,
        };

  return (
    <div className={styles.container}>
      <Card
        title="配置模式"
        extra={
          <Radio.Group
            value={state.mode}
            optionType="button"
            buttonStyle="solid"
            onChange={(event) => patch('mode', event.target.value as GridMode)}
            options={[
              { label: '轨道模板（columns / rows）', value: 'tracks' },
              { label: '命名区域（grid-template-areas）', value: 'areas' },
            ]}
          />
        }
      >
        {state.mode === 'tracks' ? (
          <div className={styles.fieldGrid}>
            {renderTrackEditor('columns', '列轨道 grid-template-columns')}
            {renderTrackEditor('rows', '行轨道 grid-template-rows（可留空）')}
          </div>
        ) : (
          <div className={styles.field}>
            <span className={styles.fieldLabel}>
              区域矩阵：每行一个字符串，空格分隔区域名，用 . 表示空单元格（可带引号）
            </span>
            <Input.TextArea
              value={state.areasText}
              autoSize={{ minRows: 5, maxRows: 12 }}
              onChange={(event) => patch('areasText', event.target.value)}
              placeholder={'"header header"\n"sidebar main"\n"footer footer"'}
            />
            <div className={styles.alertStack}>
              {result.errors.map((error) => (
                <Alert key={error} type="error" showIcon message={error} />
              ))}
            </div>
          </div>
        )}

        <div className={styles.fieldGrid} style={{ marginTop: 12 }}>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>column-gap 列间距（px）</span>
            <InputNumber
              min={0}
              max={128}
              value={state.columnGap}
              onChange={(v) => patch('columnGap', v ?? 0)}
              style={{ width: '100%' }}
            />
          </div>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>row-gap 行间距（px）</span>
            <InputNumber
              min={0}
              max={128}
              value={state.rowGap}
              onChange={(v) => patch('rowGap', v ?? 0)}
              style={{ width: '100%' }}
            />
          </div>
        </div>
        <Space style={{ marginTop: 12 }}>
          <Button icon={<ReloadOutlined />} onClick={reset}>
            重置示例
          </Button>
        </Space>
      </Card>

      <Card title="实时预览">
        <div className={styles.previewViewport}>
          <div className={styles.previewGrid} style={{ display: 'grid', ...previewGridStyle }}>
            {state.mode === 'areas' && result.areasValid && result.areaMatrix
              ? result.areaNames.map((name) => (
                  <div key={name} className={styles.previewCell} style={{ gridArea: name }}>
                    {name}
                  </div>
                ))
              : state.columns.map((track, index) => (
                  <div className={styles.previewCell} key={track.id}>
                    {index + 1}
                  </div>
                ))}
          </div>
        </div>
      </Card>

      <Card
        title="生成的 CSS"
        extra={
          <Button type="primary" icon={<CopyOutlined />} onClick={copyCss}>
            复制 CSS
          </Button>
        }
      >
        <pre className={styles.output}>{result.css}</pre>
        <div className={styles.alertStack}>
          {result.warnings.map((warning) => (
            <Alert key={warning} type="warning" showIcon message={warning} />
          ))}
        </div>
        <p className={styles.hint}>
          所有校验、预览与 CSS 拼装均在浏览器本地完成；命名区域要求同名单元格构成单个连续矩形。
        </p>
      </Card>
    </div>
  );
};

export default CssGridGenerator;
