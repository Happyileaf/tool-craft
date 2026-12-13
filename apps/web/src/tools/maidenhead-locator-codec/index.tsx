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
import { decodeMaidenhead, encodeMaidenhead } from './utils/maidenhead';
import {
  DEFAULT_SAMPLE_LATITUDE,
  DEFAULT_SAMPLE_LOCATOR,
  DEFAULT_SAMPLE_LONGITUDE,
  PRECISION_OPTIONS,
} from './constants';
import { copyToClipboard } from '@/lib/utils';
import styles from './index.module.css';

type Mode = 'encode' | 'decode';

/**
 * Maidenhead 网格定位（QTH Locator）编解码器：在 WGS-84 经纬度与业余无线电
 * 通用的网格串之间双向转换。全部为本地确定性数学运算，不发起任何网络请求。
 *
 * @param props - 工具组件属性
 * @returns Maidenhead 编解码界面
 */
const MaidenheadLocatorCodec: React.FC<ToolComponentProps> = () => {
  const [mode, setMode] = React.useState<Mode>('encode');
  const [longitude, setLongitude] = React.useState<string>(DEFAULT_SAMPLE_LONGITUDE);
  const [latitude, setLatitude] = React.useState<string>(DEFAULT_SAMPLE_LATITUDE);
  const [precision, setPrecision] = React.useState<4 | 6 | 8>(6);
  const [locator, setLocator] = React.useState<string>(DEFAULT_SAMPLE_LOCATOR);

  const encodeResult = React.useMemo<{ value: string | null; error: string | null }>(() => {
    const lon = Number(longitude);
    const lat = Number(latitude);
    if (longitude.trim() === '' || latitude.trim() === '') {
      return { value: null, error: null };
    }
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
      return { value: null, error: '经纬度必须为有效数字' };
    }
    try {
      return { value: encodeMaidenhead(lon, lat, precision), error: null };
    } catch (caught) {
      return { value: null, error: caught instanceof Error ? caught.message : '编码失败' };
    }
  }, [longitude, latitude, precision]);

  const decodeResult = React.useMemo(() => {
    if (!locator.trim()) {
      return { value: null, error: null };
    }
    try {
      return { value: decodeMaidenhead(locator), error: null };
    } catch (caught) {
      return { value: null, error: caught instanceof Error ? caught.message : '解码失败' };
    }
  }, [locator]);

  /**
   * 复制网格串到剪贴板
   */
  const handleCopy = async () => {
    if (!encodeResult.value) {
      return;
    }
    await copyToClipboard(encodeResult.value);
    message.success('已复制网格定位串');
  };

  return (
    <div className={styles.container}>
      <Card className={styles.card} title="Maidenhead 网格定位（QTH Locator）编解码器">
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Radio.Group
            value={mode}
            onChange={(event) => setMode(event.target.value as Mode)}
            optionType="button"
            buttonStyle="solid"
            options={[
              { label: '经纬度 → 网格串', value: 'encode' },
              { label: '网格串 → 经纬度', value: 'decode' },
            ]}
          />

          {mode === 'encode' ? (
            <>
              <Space wrap align="start">
                <div>
                  <div style={{ marginBottom: 4 }}>经度 Longitude（-180 ~ 180）</div>
                  <InputNumber
                    value={longitude === '' ? null : Number(longitude)}
                    onChange={(value) => setLongitude(value === null ? '' : String(value))}
                    style={{ width: 220 }}
                    placeholder="如 -0.1"
                    step={0.01}
                  />
                </div>
                <div>
                  <div style={{ marginBottom: 4 }}>纬度 Latitude（-90 ~ 90）</div>
                  <InputNumber
                    value={latitude === '' ? null : Number(latitude)}
                    onChange={(value) => setLatitude(value === null ? '' : String(value))}
                    style={{ width: 220 }}
                    placeholder="如 51.5"
                    step={0.01}
                  />
                </div>
              </Space>
              <div>
                <div style={{ marginBottom: 4 }}>输出精度</div>
                <Radio.Group
                  value={precision}
                  onChange={(event) => setPrecision(event.target.value as 4 | 6 | 8)}
                  options={PRECISION_OPTIONS}
                />
              </div>
              {encodeResult.error && (
                <Alert type="error" showIcon message="输入非法" description={encodeResult.error} />
              )}
              {encodeResult.value && (
                <Descriptions bordered column={1} size="small">
                  <Descriptions.Item label="Maidenhead 网格串（小写）">
                    <Space>
                      <span className={styles.locatorOutput}>{encodeResult.value}</span>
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
              <Input
                value={locator}
                onChange={(event) => setLocator(event.target.value)}
                placeholder="输入 4 / 6 / 8 位网格串，如 IO91wm"
                spellCheck={false}
                className={styles.mono}
                allowClear
              />
              {decodeResult.error && (
                <Alert type="error" showIcon message="输入非法" description={decodeResult.error} />
              )}
              {decodeResult.value && (
                <Descriptions bordered column={1} size="small">
                  <Descriptions.Item label="规范化网格串">
                    <span className={styles.mono}>{decodeResult.value.locator}</span>
                  </Descriptions.Item>
                  <Descriptions.Item label="西南角（南纬 / 西经边界）">
                    {decodeResult.value.latitudeSouth.toFixed(6)}°,{' '}
                    {decodeResult.value.longitudeWest.toFixed(6)}°
                  </Descriptions.Item>
                  <Descriptions.Item label="东北角（北纬 / 东经边界）">
                    {decodeResult.value.latitudeNorth.toFixed(6)}°,{' '}
                    {decodeResult.value.longitudeEast.toFixed(6)}°
                  </Descriptions.Item>
                  <Descriptions.Item label="矩形中心">
                    {decodeResult.value.centerLatitude.toFixed(6)}°,{' '}
                    {decodeResult.value.centerLongitude.toFixed(6)}°
                  </Descriptions.Item>
                  <Descriptions.Item label="精度层级">
                    {decodeResult.value.level} 层（{decodeResult.value.level * 2} 位）
                  </Descriptions.Item>
                </Descriptions>
              )}
            </>
          )}

          <div className={styles.hint}>
            Maidenhead QTH Locator 按「字段（A–R）→ 方格（0–9）→ 子方格（a–x）…」奇偶层交替，
            把地球表面切分为逐级缩小的网格矩形。本工具支持 4 / 6 / 8 位精度，全部在浏览器本地计算，
            不调用任何服务端接口。
          </div>
        </Space>
      </Card>
    </div>
  );
};

export default MaidenheadLocatorCodec;
