'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import { Alert, Button, Card, InputNumber, Select, Space, Switch, message } from 'antd';
import { CopyOutlined, ReloadOutlined } from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import {
  alignItemCount,
  buildFlexboxCss,
  createDefaultState,
  MAX_ITEMS,
  MIN_ITEMS,
  type AlignItems,
  type FlexDirection,
  type FlexWrap,
  type JustifyContent,
} from './utils/flexbox';
import styles from './index.module.css';

const DIRECTION_OPTIONS: { label: string; value: FlexDirection }[] = [
  { label: 'row（水平向左→右）', value: 'row' },
  { label: 'row-reverse（水平反向）', value: 'row-reverse' },
  { label: 'column（垂直上→下）', value: 'column' },
  { label: 'column-reverse（垂直反向）', value: 'column-reverse' },
];

const JUSTIFY_OPTIONS: { label: string; value: JustifyContent }[] = [
  { label: 'flex-start（起点）', value: 'flex-start' },
  { label: 'center（居中）', value: 'center' },
  { label: 'flex-end（终点）', value: 'flex-end' },
  { label: 'space-between（两端分布）', value: 'space-between' },
  { label: 'space-around（环绕间隔）', value: 'space-around' },
  { label: 'space-evenly（均匀间隔）', value: 'space-evenly' },
];

const ALIGN_OPTIONS: { label: string; value: AlignItems }[] = [
  { label: 'stretch（拉伸）', value: 'stretch' },
  { label: 'flex-start（顶部对齐）', value: 'flex-start' },
  { label: 'center（居中对齐）', value: 'center' },
  { label: 'flex-end（底部对齐）', value: 'flex-end' },
  { label: 'baseline（基线对齐）', value: 'baseline' },
];

const WRAP_OPTIONS: { label: string; value: FlexWrap }[] = [
  { label: 'nowrap（不换行）', value: 'nowrap' },
  { label: 'wrap（允许换行）', value: 'wrap' },
  { label: 'wrap-reverse（反向换行）', value: 'wrap-reverse' },
];

const WIDTH_OPTIONS = [
  { label: '窄 320px', value: 320 },
  { label: '中 560px', value: 560 },
  { label: '宽 100%', value: 1000 },
];

/**
 * Flexbox 布局可视化生成器：表单配置容器属性与子项覆盖，实时预览并生成可粘贴 CSS。
 *
 * @returns Flexbox 生成器交互界面
 */
const FlexboxGenerator: React.FC<ToolComponentProps> = () => {
  const [state, setState] = React.useState(createDefaultState);
  const [previewWidth, setPreviewWidth] = React.useState<number>(1000);

  const result = React.useMemo(() => buildFlexboxCss(state), [state]);

  const patch = React.useCallback(<K extends keyof typeof state>(key: K, value: (typeof state)[K]) => {
    setState((previous) => ({ ...previous, [key]: value }));
  }, []);

  const changeItemCount = (count: number | null): void => {
    setState((previous) => alignItemCount(previous, count ?? MIN_ITEMS));
  };

  const patchItem = (index: number, key: 'order' | 'grow' | 'shrink' | 'basis', value: number | string | null): void => {
    setState((previous) => ({
      ...previous,
      items: previous.items.map((item, itemIndex) => {
        if (itemIndex !== index) {
          return item;
        }
        if (key === 'basis') {
          return { ...item, basis: typeof value === 'string' ? value : '' };
        }
        return { ...item, [key]: typeof value === 'number' ? value : 0 };
      }),
    }));
  };

  const reset = (): void => {
    setState(createDefaultState());
    setPreviewWidth(1000);
  };

  const copyCss = async (): Promise<void> => {
    await copyToClipboard(result.css);
    message.success('CSS 已复制到剪贴板');
  };

  return (
    <div className={styles.container}>
      <Card title="容器属性（display: flex）">
        <div className={styles.fieldGrid}>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>flex-direction 主轴方向</span>
            <Select value={state.direction} options={DIRECTION_OPTIONS} onChange={(v) => patch('direction', v)} />
          </div>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>justify-content 主轴对齐</span>
            <Select value={state.justifyContent} options={JUSTIFY_OPTIONS} onChange={(v) => patch('justifyContent', v)} />
          </div>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>align-items 交叉轴对齐</span>
            <Select value={state.alignItems} options={ALIGN_OPTIONS} onChange={(v) => patch('alignItems', v)} />
          </div>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>flex-wrap 换行</span>
            <Select value={state.wrap} options={WRAP_OPTIONS} onChange={(v) => patch('wrap', v)} />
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
            <span className={styles.fieldLabel}>子项数量（{MIN_ITEMS}–{MAX_ITEMS}）</span>
            <InputNumber
              min={MIN_ITEMS}
              max={MAX_ITEMS}
              value={state.itemCount}
              onChange={changeItemCount}
              style={{ width: '100%' }}
            />
          </div>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>逐子项覆盖（order / grow / shrink / basis）</span>
            <Switch checked={state.itemOverrides} onChange={(v) => patch('itemOverrides', v)} />
          </div>
        </div>
        <Space style={{ marginTop: 12 }}>
          <Button icon={<ReloadOutlined />} onClick={reset}>
            重置示例
          </Button>
        </Space>
      </Card>

      {state.itemOverrides ? (
        <Card title="逐子项覆盖（仅非默认值会输出到 CSS）">
          <div className={styles.itemGrid}>
            {state.items.map((item, index) => (
              <div className={styles.itemCard} key={item.id}>
                <span className={styles.itemTitle}>子项 {index + 1}</span>
                <InputNumber
                  addonBefore="order"
                  value={item.order}
                  onChange={(v) => patchItem(index, 'order', v)}
                  style={{ width: '100%' }}
                />
                <InputNumber
                  addonBefore="grow"
                  min={0}
                  value={item.grow}
                  onChange={(v) => patchItem(index, 'grow', v)}
                  style={{ width: '100%' }}
                />
                <InputNumber
                  addonBefore="shrink"
                  min={0}
                  value={item.shrink}
                  onChange={(v) => patchItem(index, 'shrink', v)}
                  style={{ width: '100%' }}
                />
                <InputNumber
                  addonBefore="basis"
                  value={item.basis === 'auto' ? undefined : Number.parseFloat(item.basis) || undefined}
                  placeholder="auto"
                  onChange={(v) => patchItem(index, 'basis', v === null ? 'auto' : `${v}px`)}
                  style={{ width: '100%' }}
                />
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      <Card title="实时预览">
        <Space className={styles.widthSwitch}>
          <span className={styles.fieldLabel}>容器宽度</span>
          <Select value={previewWidth} options={WIDTH_OPTIONS} onChange={setPreviewWidth} style={{ width: 160 }} />
        </Space>
        <div className={styles.previewViewport}>
          <div
            className={styles.previewBox}
            style={{
              width: previewWidth >= 1000 ? '100%' : `${previewWidth}px`,
              display: 'flex',
              flexDirection: state.direction,
              justifyContent: state.justifyContent,
              alignItems: state.alignItems,
              flexWrap: state.wrap,
              rowGap: state.rowGap,
              columnGap: state.columnGap,
            }}
          >
            {state.items.map((item, index) => (
              <div
                key={item.id}
                className={styles.previewItem}
                style={
                  state.itemOverrides
                    ? {
                        order: item.order,
                        flexGrow: item.grow,
                        flexShrink: item.shrink,
                        flexBasis: item.basis,
                      }
                    : undefined
                }
              >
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
        {result.warnings.map((warning) => (
          <Alert key={warning} className={styles.warning} type="warning" showIcon message={warning} />
        ))}
        <p className={styles.hint}>
          所有配置与计算均在浏览器本地完成，不发起任何网络请求；生成结果可直接粘贴到样式表中使用。
        </p>
      </Card>
    </div>
  );
};

export default FlexboxGenerator;
