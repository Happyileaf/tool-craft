'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Segmented,
  Select,
  Slider,
  Space,
  Tag,
  Typography,
  Upload,
  message,
} from 'antd';
import { CopyOutlined, DownloadOutlined, InboxOutlined } from '@ant-design/icons';
import type { UploadFile } from 'antd/es/upload/interface';
import { copyToClipboard } from '@/lib/utils';
import {
  DEFAULT_OPTIONS,
  DEFAULT_RAMP,
  DETAILED_RAMP,
  computeRows,
  downsampleToGrayscale,
  mapGrayscaleToAscii,
  renderColorHtml,
  type AsciiOptions,
} from './utils/ascii';
import {
  ACCEPTED_IMAGE_TYPES,
  ASPECT_PRESETS,
  COLUMN_LIMITS,
  MAX_SOURCE_DIMENSION,
} from './constants';
import styles from './index.module.css';

const { Text, Paragraph } = Typography;
const { Dragger } = Upload;

const RAMPS = [
  { label: '标准 10 字符', value: DEFAULT_RAMP },
  { label: '精细 70 字符', value: DETAILED_RAMP },
];

/** 彩色模式：按降采样格子的平均 RGB 给字符着色 */
function ColorPreview({
  imageData,
  options,
}: {
  imageData: ImageData;
  options: AsciiOptions;
}) {
  const html = useMemo(() => {
    const rows = computeRows(imageData.width, imageData.height, options.columns, options.charAspect);
    const canvas = document.createElement('canvas');
    canvas.width = options.columns;
    canvas.height = rows;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const sourceCanvas = document.createElement('canvas');
    sourceCanvas.width = imageData.width;
    sourceCanvas.height = imageData.height;
    const sourceCtx = sourceCanvas.getContext('2d', { willReadFrequently: true })!;
    sourceCtx.putImageData(imageData, 0, 0);
    ctx.drawImage(sourceCanvas, 0, 0, options.columns, rows);
    const small = ctx.getImageData(0, 0, options.columns, rows);

    const grayscale = downsampleToGrayscale(imageData, options.columns, rows);
    const ascii = mapGrayscaleToAscii(grayscale, options.columns, rows, options);

    const colors: Array<[number, number, number]> = [];
    for (let i = 0; i < small.data.length; i += 4) {
      colors.push([small.data[i]!, small.data[i + 1]!, small.data[i + 2]!]);
    }
    return renderColorHtml(ascii, colors);
  }, [imageData, options]);

  return <pre className={styles.colorPreview} dangerouslySetInnerHTML={{ __html: html }} />;
}

/**
 * 图片转 ASCII 字符画生成器：Canvas 本地解码后按亮度映射字符，
 * 支持宽度、长宽比补偿、色调调节与彩色 HTML 预览，图片不出设备。
 *
 * @param _props - 工具组件属性（本工具使用上传文件作为输入）
 * @returns 工具交互界面
 */
const ImageToAsciiArt: React.FC<ToolComponentProps> = (_props) => {
  const [file, setFile] = useState<File | null>(null);
  const [imageData, setImageData] = useState<ImageData | null>(null);
  const [decodeError, setDecodeError] = useState<string | null>(null);

  const [columns, setColumns] = useState<number>(COLUMN_LIMITS.default);
  const [charAspect, setCharAspect] = useState<number>(DEFAULT_OPTIONS.charAspect);
  const [brightness, setBrightness] = useState<number>(0);
  const [contrast, setContrast] = useState<number>(0);
  const [invert, setInvert] = useState<boolean>(false);
  const [ramp, setRamp] = useState<string>(DEFAULT_RAMP);
  const [colorMode, setColorMode] = useState<'mono' | 'color'>('mono');

  const objectUrlRef = useRef<string | null>(null);

  const decodeImage = useCallback(async (next: File) => {
    setDecodeError(null);
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
    }
    const url = URL.createObjectURL(next);
    objectUrlRef.current = url;

    try {
      const image = new Image();
      image.src = url;
      await image.decode();

      if (
        image.naturalWidth > MAX_SOURCE_DIMENSION ||
        image.naturalHeight > MAX_SOURCE_DIMENSION ||
        image.naturalWidth === 0
      ) {
        throw new Error(`图片尺寸超出 ${MAX_SOURCE_DIMENSION}px 上限或无法解码`);
      }

      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        throw new Error('当前浏览器不支持 Canvas 2D 上下文');
      }
      ctx.drawImage(image, 0, 0);
      setImageData(ctx.getImageData(0, 0, canvas.width, canvas.height));
    } catch (err) {
      setImageData(null);
      const reason = err instanceof Error ? err.message : String(err);
      setDecodeError(`图片解码失败：${reason}`);
    }
  }, []);

  useEffect(
    () => () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    },
    [],
  );

  const options = useMemo<AsciiOptions>(
    () => ({ columns, charAspect, brightness, contrast, invert, ramp }),
    [columns, charAspect, brightness, contrast, invert, ramp],
  );

  const asciiResult = useMemo(() => {
    if (!imageData) return null;
    try {
      const computedRows = computeRows(
        imageData.width,
        imageData.height,
        columns,
        charAspect,
      );
      const grayscale = downsampleToGrayscale(imageData, columns, computedRows);
      const ascii = mapGrayscaleToAscii(grayscale, columns, computedRows, options);
      return { ascii, rows: computedRows, cols: columns };
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) };
    }
  }, [imageData, columns, charAspect, options]);

  const handleCopy = async () => {
    if (!asciiResult || !('ascii' in asciiResult) || !asciiResult.ascii) return;
    await copyToClipboard(asciiResult.ascii);
    message.success('ASCII 已复制到剪贴板');
  };

  const handleDownload = () => {
    if (!asciiResult || !('ascii' in asciiResult) || !asciiResult.ascii) return;
    const blob = new Blob([asciiResult.ascii], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'ascii-art.txt';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const beforeUpload = (uploadFile: File) => {
    if (!ACCEPTED_IMAGE_TYPES.includes(uploadFile.type)) {
      message.error('仅支持 PNG / JPEG / WebP / GIF 图片');
      return Upload.LIST_IGNORE;
    }
    setFile(uploadFile);
    void decodeImage(uploadFile);
    return false; // 阻止 antd 自动上传
  };

  return (
    <div className={styles.container}>
      <Tag color="blue">纯浏览器本地处理，图片不会上传，零新增依赖、断网可用</Tag>

      <div className={styles.panels}>
        <Card title="图片与参数" className={styles.card}>
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Dragger
              className={styles.uploader}
              accept={ACCEPTED_IMAGE_TYPES.join(',')}
              beforeUpload={beforeUpload}
              maxCount={1}
              fileList={
                file
                  ? ([
                      {
                        uid: '-1',
                        name: file.name,
                        status: 'done',
                        size: file.size,
                      } as UploadFile,
                    ])
                  : []
              }
            >
              <p className="ant-upload-drag-icon">
                <InboxOutlined />
              </p>
              <p className="ant-upload-text">点击或拖拽图片到此处</p>
              <p className="ant-upload-hint">支持 PNG / JPEG / WebP / GIF，全程本地处理</p>
            </Dragger>

            {decodeError && <Alert type="error" showIcon message={decodeError} />}

            <div>
              <Text>输出宽度（字符列数）：{columns}</Text>
              <Slider
                min={COLUMN_LIMITS.min}
                max={COLUMN_LIMITS.max}
                value={columns}
                onChange={setColumns}
              />
            </div>

            <div>
              <Text>字符长宽比补偿</Text>
              <Select
                style={{ width: '100%', marginTop: 6 }}
                value={charAspect}
                options={ASPECT_PRESETS.map((p) => ({ label: p.label, value: p.value }))}
                onChange={setCharAspect}
              />
            </div>

            <div>
              <Text>亮度：{brightness.toFixed(2)}</Text>
              <Slider min={-1} max={1} step={0.05} value={brightness} onChange={setBrightness} />
            </div>

            <div>
              <Text>对比度：{contrast.toFixed(2)}</Text>
              <Slider min={-1} max={1} step={0.05} value={contrast} onChange={setContrast} />
            </div>

            <Select
              value={ramp}
              options={RAMPS}
              onChange={setRamp}
              placeholder="字符梯度表"
            />

            <Space wrap>
              <Checkbox checked={invert} onChange={(e) => setInvert(e.target.checked)}>
                反相（明暗翻转）
              </Checkbox>
            </Space>

            <Segmented
              block
              value={colorMode}
              onChange={(v) => setColorMode(v as 'mono' | 'color')}
              options={[
                { label: '单色文本', value: 'mono' },
                { label: '彩色 HTML', value: 'color' },
              ]}
            />
          </Space>
        </Card>

        <Card
          title="ASCII 预览"
          className={styles.card}
          extra={
            <Space>
              <Button
                icon={<CopyOutlined />}
                disabled={!asciiResult || 'error' in asciiResult}
                onClick={handleCopy}
              >
                复制
              </Button>
              <Button
                icon={<DownloadOutlined />}
                disabled={!asciiResult || 'error' in asciiResult}
                onClick={handleDownload}
              >
                导出 .txt
              </Button>
            </Space>
          }
        >
          {!imageData && (
            <Alert type="info" showIcon message="请先上传一张图片" />
          )}
          {asciiResult && 'error' in asciiResult && (
            <Alert type="error" showIcon message={asciiResult.error} />
          )}
          {asciiResult && 'ascii' in asciiResult && asciiResult.ascii && (
            <Space direction="vertical" size="middle" style={{ width: '100%' }}>
              <Paragraph className={styles.meta}>
                输出尺寸：{asciiResult.cols} 列 × {asciiResult.rows} 行 ·
                字符数 {asciiResult.ascii.length}
              </Paragraph>
              {colorMode === 'mono' ? (
                <pre className={styles.preview}>{asciiResult.ascii}</pre>
              ) : (
                imageData && <ColorPreview imageData={imageData} options={options} />
              )}
            </Space>
          )}
        </Card>
      </div>
    </div>
  );
};

export default ImageToAsciiArt;
