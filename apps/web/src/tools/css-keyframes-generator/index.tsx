'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import { Alert, Button, Card, Checkbox, Input, InputNumber, Select, Space, message } from 'antd';
import {
  CopyOutlined,
  DeleteOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import {
  buildKeyframesCss,
  createDefaultState,
  MAX_KEYFRAMES,
  MIN_KEYFRAMES,
  PROPERTY_META,
  type AnimatableProperty,
  type Direction,
  type FillMode,
  type Keyframe,
  type KeyframesState,
  type TimingFunction,
} from './utils/keyframes';
import styles from './index.module.css';

const PROPERTY_KEYS = Object.keys(PROPERTY_META) as AnimatableProperty[];

const TIMING_OPTIONS: { label: string; value: TimingFunction }[] = [
  { label: 'ease（默认缓动）', value: 'ease' },
  { label: 'linear（匀速）', value: 'linear' },
  { label: 'ease-in（淡入加速）', value: 'ease-in' },
  { label: 'ease-out（淡出减速）', value: 'ease-out' },
  { label: 'ease-in-out（两头缓动）', value: 'ease-in-out' },
];

const DIRECTION_OPTIONS: { label: string; value: Direction }[] = [
  { label: 'normal（正向）', value: 'normal' },
  { label: 'reverse（反向）', value: 'reverse' },
  { label: 'alternate（往返交替）', value: 'alternate' },
  { label: 'alternate-reverse（反向往返）', value: 'alternate-reverse' },
];

const FILL_OPTIONS: { label: string; value: FillMode }[] = [
  { label: 'none（不保留）', value: 'none' },
  { label: 'forwards（保留末帧）', value: 'forwards' },
  { label: 'backwards（应用首帧）', value: 'backwards' },
  { label: 'both（前后均保留）', value: 'both' },
];

/**
 * CSS @keyframes 动画生成器：多属性关键帧编辑 + 真实播放预览 + 完整动画 CSS 输出。
 *
 * @returns 关键帧动画生成器界面
 */
const CssKeyframesGenerator: React.FC<ToolComponentProps> = () => {
  const [state, setState] = React.useState<KeyframesState>(createDefaultState);
  const [playing, setPlaying] = React.useState(true);
  const [runId, setRunId] = React.useState(0);
  const idRef = React.useRef(100);

  const result = React.useMemo(() => buildKeyframesCss(state), [state]);

  /** 仅包含 @keyframes 的文本，注入到预览作用域 */
  const keyframesOnlyCss = React.useMemo(() => {
    const marker = '.animated-box';
    const index = result.css.indexOf(marker);
    return index >= 0 ? result.css.slice(0, index).trimEnd() : result.css;
  }, [result.css]);

  const patch = <K extends keyof KeyframesState>(key: K, value: KeyframesState[K]): void => {
    setState((previous) => ({ ...previous, [key]: value }));
  };

  const toggleProperties = (properties: AnimatableProperty[]): void => {
    setState((previous) => {
      const lowestOffset = Math.min(...previous.keyframes.map((frame) => frame.offset));
      const highestOffset = Math.max(...previous.keyframes.map((frame) => frame.offset));
      const keyframes = previous.keyframes.map((frame) => {
        const values = { ...frame.values };
        properties.forEach((property) => {
          if (!(property in values)) {
            // 新启用的属性：首帧给起始值，末帧给结束值，中间帧留空由插值处理
            if (frame.offset === lowestOffset) {
              values[property] = PROPERTY_META[property].start;
            } else if (frame.offset === highestOffset) {
              values[property] = PROPERTY_META[property].end;
            }
          }
        });
        PROPERTY_KEYS.forEach((property) => {
          if (!properties.includes(property)) {
            delete values[property];
          }
        });
        return { ...frame, values };
      });
      return { ...previous, properties, keyframes };
    });
  };

  const updateFrameOffset = (id: number, offset: number | null): void => {
    setState((previous) => ({
      ...previous,
      keyframes: previous.keyframes.map((frame) =>
        frame.id === id ? { ...frame, offset: offset ?? 0 } : frame,
      ),
    }));
  };

  const updateFrameValue = (id: number, property: AnimatableProperty, value: string): void => {
    setState((previous) => ({
      ...previous,
      keyframes: previous.keyframes.map((frame) =>
        frame.id === id ? { ...frame, values: { ...frame.values, [property]: value } } : frame,
      ),
    }));
  };

  const addFrame = (): void => {
    setState((previous) => {
      if (previous.keyframes.length >= MAX_KEYFRAMES) {
        message.warning(`最多支持 ${MAX_KEYFRAMES} 个关键帧`);
        return previous;
      }
      const usedOffsets = new Set(previous.keyframes.map((frame) => frame.offset));
      let offset = 50;
      for (let candidate = 25; candidate <= 75; candidate += 25) {
        if (!usedOffsets.has(candidate)) {
          offset = candidate;
          break;
        }
      }
      const frame: Keyframe = { id: (idRef.current += 1), offset, values: {} };
      return { ...previous, keyframes: [...previous.keyframes, frame] };
    });
  };

  const removeFrame = (id: number): void => {
    setState((previous) => {
      if (previous.keyframes.length <= MIN_KEYFRAMES) {
        message.warning(`至少保留 ${MIN_KEYFRAMES} 个关键帧`);
        return previous;
      }
      return { ...previous, keyframes: previous.keyframes.filter((frame) => frame.id !== id) };
    });
  };

  const reset = (): void => {
    setState(createDefaultState());
    setPlaying(true);
    setRunId((id) => id + 1);
  };

  const replay = (): void => {
    setPlaying(true);
    setRunId((id) => id + 1);
  };

  const copyCss = async (): Promise<void> => {
    await copyToClipboard(result.css);
    message.success('CSS 已复制到剪贴板');
  };

  const previewAnimationStyle: React.CSSProperties = {
    animationName: result.safeName,
    animationDuration: `${state.duration}s`,
    animationTimingFunction: state.timingFunction,
    animationDelay: `${state.delay}s`,
    animationIterationCount: state.iterationCount === 'infinite' ? 'infinite' : state.iterationCount,
    animationDirection: state.direction,
    animationFillMode: state.fillMode,
    animationPlayState: playing ? 'running' : 'paused',
  };

  return (
    <div className={styles.container}>
      <Card title="动画属性与时间参数">
        <div className={styles.field} style={{ marginBottom: 12 }}>
          <span className={styles.fieldLabel}>参与动画的属性（变换类会合并为同一个 transform）</span>
          <Checkbox.Group
            value={state.properties}
            onChange={(values) => toggleProperties(values as AnimatableProperty[])}
            options={PROPERTY_KEYS.map((property) => ({ label: PROPERTY_META[property].label, value: property }))}
          />
        </div>
        <div className={styles.fieldGrid}>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>动画名称</span>
            <Input value={state.name} onChange={(event) => patch('name', event.target.value)} />
          </div>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>duration 时长（秒）</span>
            <InputNumber min={0} step={0.1} value={state.duration} onChange={(v) => patch('duration', v ?? 0)} style={{ width: '100%' }} />
          </div>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>delay 延迟（秒）</span>
            <InputNumber min={0} step={0.1} value={state.delay} onChange={(v) => patch('delay', v ?? 0)} style={{ width: '100%' }} />
          </div>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>iteration-count 次数</span>
            <Space.Compact style={{ width: '100%' }}>
              <InputNumber
                min={1}
                value={state.iterationCount === 'infinite' ? undefined : state.iterationCount}
                disabled={state.iterationCount === 'infinite'}
                onChange={(v) => patch('iterationCount', v ?? 1)}
                style={{ width: '100%' }}
              />
              <Button
                type={state.iterationCount === 'infinite' ? 'primary' : 'default'}
                onClick={() => patch('iterationCount', state.iterationCount === 'infinite' ? 1 : 'infinite')}
              >
                infinite
              </Button>
            </Space.Compact>
          </div>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>timing-function</span>
            <Select value={state.timingFunction} options={TIMING_OPTIONS} onChange={(v) => patch('timingFunction', v)} />
          </div>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>direction</span>
            <Select value={state.direction} options={DIRECTION_OPTIONS} onChange={(v) => patch('direction', v)} />
          </div>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>fill-mode</span>
            <Select value={state.fillMode} options={FILL_OPTIONS} onChange={(v) => patch('fillMode', v)} />
          </div>
        </div>
        <Space style={{ marginTop: 12 }}>
          <Button icon={<ReloadOutlined />} onClick={reset}>
            重置示例
          </Button>
        </Space>
      </Card>

      <Card
        title="关键帧"
        extra={
          <Button type="dashed" icon={<PlusOutlined />} onClick={addFrame} disabled={state.keyframes.length >= MAX_KEYFRAMES}>
            添加关键帧
          </Button>
        }
      >
        <div className={styles.keyframeList}>
          {state.keyframes.map((frame) => (
            <div className={styles.keyframeCard} key={frame.id}>
              <div className={styles.keyframeHeader}>
                <span className={styles.keyframeTitle}>关键帧</span>
                <InputNumber
                  min={0}
                  max={100}
                  addonAfter="%"
                  value={frame.offset}
                  onChange={(v) => updateFrameOffset(frame.id, v)}
                  style={{ width: 130 }}
                />
                <Button
                  danger
                  type="text"
                  icon={<DeleteOutlined />}
                  disabled={state.keyframes.length <= MIN_KEYFRAMES}
                  onClick={() => removeFrame(frame.id)}
                  aria-label="删除关键帧"
                />
              </div>
              {state.properties.length > 0 ? (
                <div className={styles.valueGrid}>
                  {state.properties.map((property) => (
                    <Input
                      key={property}
                      addonBefore={PROPERTY_META[property].label.split(' ')[0]}
                      value={frame.values[property] ?? ''}
                      placeholder={PROPERTY_META[property].unit ? `数值 + ${PROPERTY_META[property].unit}` : '属性值'}
                      onChange={(event) => updateFrameValue(frame.id, property, event.target.value)}
                    />
                  ))}
                </div>
              ) : (
                <span className={styles.hint}>请先在上方勾选至少一个动画属性。</span>
              )}
            </div>
          ))}
        </div>
      </Card>

      <Card
        title="实时预览"
        extra={
          <Space>
            <Button icon={playing ? <PauseCircleOutlined /> : <PlayCircleOutlined />} onClick={() => setPlaying((p) => !p)}>
              {playing ? '暂停' : '播放'}
            </Button>
            <Button icon={<ReloadOutlined />} onClick={replay}>
              重新播放
            </Button>
          </Space>
        }
      >
        <style>{keyframesOnlyCss}</style>
        <div className={styles.previewStage}>
          <div key={runId} className={styles.previewBox} style={previewAnimationStyle} />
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
          预览通过注入 @keyframes 并应用相同 animation 参数实现；所有计算均在浏览器本地完成，零网络请求。
        </p>
      </Card>
    </div>
  );
};

export default CssKeyframesGenerator;
