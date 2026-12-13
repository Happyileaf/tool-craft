'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  Alert,
  Card,
  ColorPicker,
  Descriptions,
  Space,
  Tag,
} from 'antd';
import { calculateApca, parseColor } from './utils/apca';
import {
  COLOR_PRESETS,
  DEFAULT_BACKGROUND_COLOR,
  DEFAULT_TEXT_COLOR,
} from './constants';
import styles from './index.module.css';

/**
 * APCA（WCAG 3 候选）感知对比度计算器：输入文字色与背景色，输出带符号 Lc
 * 明度对比值、文字极性与可读用途等级，并提供真实配色预览。全部本地计算。
 *
 * @param props - 工具组件属性
 * @returns APCA 对比度计算界面
 */
const ApcaContrastCalculator: React.FC<ToolComponentProps> = () => {
  const [textColor, setTextColor] = React.useState<string>(DEFAULT_TEXT_COLOR);
  const [backgroundColor, setBackgroundColor] = React.useState<string>(
    DEFAULT_BACKGROUND_COLOR,
  );

  const result = React.useMemo(() => {
    try {
      const text = parseColor(textColor);
      const background = parseColor(backgroundColor);
      return { value: calculateApca(text, background), error: null as string | null };
    } catch (caught) {
      return {
        value: null,
        error: caught instanceof Error ? caught.message : '颜色解析失败',
      };
    }
  }, [textColor, backgroundColor]);

  return (
    <div className={styles.container}>
      <Card className={styles.card} title="APCA（WCAG 3）感知对比度计算器">
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <div className={styles.swatchRow}>
            <div className={styles.swatchField}>
              <span>文字颜色 Text</span>
              <ColorPicker
                value={textColor}
                onChange={(color) => setTextColor(color.toHexString())}
                showText
              />
              <div className={styles.swatch} style={{ background: textColor }} />
            </div>
            <div className={styles.swatchField}>
              <span>背景颜色 Background</span>
              <ColorPicker
                value={backgroundColor}
                onChange={(color) => setBackgroundColor(color.toHexString())}
                showText
              />
              <div className={styles.swatch} style={{ background: backgroundColor }} />
            </div>
          </div>

          <Space wrap>
            <span style={{ color: 'rgba(0,0,0,0.45)' }}>快速预设：</span>
            {COLOR_PRESETS.map((preset) => (
              <Tag
                key={preset.label}
                style={{ cursor: 'pointer' }}
                onClick={() => {
                  setTextColor(preset.text);
                  setBackgroundColor(preset.background);
                }}
              >
                {preset.label}
              </Tag>
            ))}
          </Space>

          {result.error && (
            <Alert type="error" showIcon message="颜色非法" description={result.error} />
          )}

          {result.value && (
            <>
              <Descriptions bordered column={1} size="small">
                <Descriptions.Item label="APCA Lc 明度对比值（带符号）">
                  <span className={styles.lcValue}>{result.value.lc.toFixed(2)}</span>
                </Descriptions.Item>
                <Descriptions.Item label="文字极性">
                  {result.value.textIsDarker
                    ? '深色文字（浅底深字，Lc 为正）'
                    : '浅色文字（深底浅字，Lc 为负）'}
                </Descriptions.Item>
                <Descriptions.Item label="可读用途等级">{result.value.grade}</Descriptions.Item>
              </Descriptions>

              <div
                className={styles.preview}
                style={{ color: textColor, background: backgroundColor }}
              >
                敏捷的棕色狐狸跳过懒狗 The quick brown fox jumps over 0123456789。
                <br />
                这是一段使用当前文字色与背景色渲染的实时预览，用于直观判断可读性。
              </div>
            </>
          )}

          <div className={styles.hint}>
            APCA（Accessible Perceptual Contrast Algorithm）是 WCAG 3 的候选对比度标准，
            基于感知亮度的非线性幂函数输出 Lc 值（约 -108 ~ +108），正值表示浅色背景上的深色文字。
            与 WCAG 2.1 的线性比值不同，APCA 还会结合字号、字重给出可读用途等级。所有计算均在浏览器本地完成。
          </div>
        </Space>
      </Card>
    </div>
  );
};

export default ApcaContrastCalculator;
