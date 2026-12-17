'use client';

import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Loader2,
  Upload,
} from 'lucide-react';
import {
  ACCEPTED_IMAGE_TYPES,
  DEFAULT_SELECTED_SIZES,
  FAVICON_SIZE_OPTIONS,
  ICO_FILE_NAME,
  LINK_SNIPPET_FILE_NAME,
  MAX_FILE_BYTES,
  MAX_IMAGE_PIXELS,
  PNG_FILE_NAME_MAP,
  type FaviconSize,
} from './constants';
import { buildIco, type IcoImage } from './utils/ico';
import {
  formatFileSize,
  getSquareCropRect,
  validateImageDimensions,
  validateImageFile,
} from './utils/image';
import { buildFaviconLinks, getIcoCompatibleSizes } from './utils/links';

/** 已通过校验并在本地解码的源图 */
interface LoadedSourceImage {
  image: HTMLImageElement;
  previewUrl: string;
  width: number;
  height: number;
  fileSize: number;
}

/** 一个尺寸对应的已生成 PNG */
interface GeneratedPng {
  size: FaviconSize;
  url: string;
  fileSize: number;
}

/** 已生成的 ICO 下载信息 */
interface GeneratedIco {
  url: string;
  fileSize: number;
}

/** 在浏览器中加载本地对象 URL 对应图片 */
function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('image decode failed'));
    image.src = url;
  });
}

/** 校验并解码用户选择的图片，成功后转移 previewUrl 所有权 */
async function loadSourceImage(file: File): Promise<LoadedSourceImage> {
  validateImageFile(file);
  const previewUrl = URL.createObjectURL(file);

  let image: HTMLImageElement;
  try {
    image = await loadImage(previewUrl);
  } catch {
    URL.revokeObjectURL(previewUrl);
    throw new Error('图片解码失败，文件可能已损坏或不受当前浏览器支持');
  }

  try {
    validateImageDimensions(image.naturalWidth, image.naturalHeight);
  } catch (error) {
    URL.revokeObjectURL(previewUrl);
    throw error;
  }

  return {
    image,
    previewUrl,
    width: image.naturalWidth,
    height: image.naturalHeight,
    fileSize: file.size,
  };
}

/** 将源图居中裁剪为正方形并缩放到指定尺寸，输出保留透明通道的 PNG */
function renderPng(
  source: HTMLImageElement,
  size: FaviconSize,
): Promise<{ blob: Blob; bytes: Uint8Array }> {
  const crop = getSquareCropRect(source.naturalWidth, source.naturalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');

  if (!context) {
    return Promise.reject(new Error('当前浏览器不支持 Canvas 2D'));
  }

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(
    source,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    0,
    0,
    size,
    size,
  );

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('PNG 编码失败，请尝试其他图片或尺寸'));
        return;
      }
      blob
        .arrayBuffer()
        .then((buffer) =>
          resolve({ blob, bytes: new Uint8Array(buffer) }),
        )
        .catch(() => reject(new Error('无法读取生成的 PNG 数据')));
    }, 'image/png');
  });
}

/** 触发浏览器下载已经生成的对象 URL */
function triggerDownload(url: string, fileName: string): void {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

/** Favicon 生成器：本地裁切、缩放并导出多尺寸 PNG 与 ICO。 */
function FaviconGenerator() {
  const [source, setSource] = useState<LoadedSourceImage | null>(null);
  const [selectedSizes, setSelectedSizes] =
    useState<FaviconSize[]>(DEFAULT_SELECTED_SIZES);
  const [pngs, setPngs] = useState<GeneratedPng[]>([]);
  const [ico, setIco] = useState<GeneratedIco | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>(
    'idle',
  );

  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);
  const pngUrlsRef = useRef<string[]>([]);
  const icoUrlRef = useRef<string | null>(null);
  const fileRequestIdRef = useRef(0);
  const copyResetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      fileRequestIdRef.current += 1;
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      if (copyResetTimerRef.current !== null) {
        window.clearTimeout(copyResetTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    if (!source) {
      setPngs([]);
      setIco(null);
      setIsGenerating(false);
      return;
    }

    const sizes = FAVICON_SIZE_OPTIONS.map((option) => option.size).filter(
      (size) => selectedSizes.includes(size),
    );
    const icoSizes = getIcoCompatibleSizes(sizes);
    const icoInputs: IcoImage[] = [];

    setPngs([]);
    setIco(null);
    setErrorMessage(null);
    setCopyState('idle');
    setIsGenerating(sizes.length > 0);

    async function generate() {
      if (!source || sizes.length === 0) return;

      try {
        const renderedPngs: GeneratedPng[] = [];

        for (const size of sizes) {
          const { blob, bytes } = await renderPng(source.image, size);
          if (cancelled) return;

          const url = URL.createObjectURL(blob);
          pngUrlsRef.current.push(url);
          const png: GeneratedPng = {
            size,
            url,
            fileSize: blob.size,
          };
          renderedPngs.push(png);
          setPngs([...renderedPngs]);
          if (icoSizes.includes(size)) {
            icoInputs.push({ size, png: bytes });
          }
        }

        if (icoInputs.length > 0) {
          const bytes = buildIco(icoInputs);
          const blob = new Blob([bytes.buffer as ArrayBuffer], {
            type: 'image/x-icon',
          });
          const url = URL.createObjectURL(blob);
          icoUrlRef.current = url;
          if (cancelled) {
            URL.revokeObjectURL(url);
            icoUrlRef.current = null;
            return;
          }
          setIco({ url, fileSize: blob.size });
        }

        setIsGenerating(false);
      } catch (error) {
        if (cancelled) return;
        for (const url of pngUrlsRef.current) URL.revokeObjectURL(url);
        pngUrlsRef.current = [];
        if (icoUrlRef.current) URL.revokeObjectURL(icoUrlRef.current);
        icoUrlRef.current = null;
        setPngs([]);
        setIco(null);
        setIsGenerating(false);
        setErrorMessage(
          error instanceof Error ? error.message : '图标生成失败，请重试',
        );
      }
    }

    void generate();

    return () => {
      cancelled = true;
      for (const url of pngUrlsRef.current) URL.revokeObjectURL(url);
      pngUrlsRef.current = [];
      if (icoUrlRef.current) URL.revokeObjectURL(icoUrlRef.current);
      icoUrlRef.current = null;
    };
  }, [source, selectedSizes]);

  async function handleFile(file: File) {
    const requestId = fileRequestIdRef.current + 1;
    fileRequestIdRef.current = requestId;
    setErrorMessage(null);

    try {
      setIsLoading(true);
      const nextSource = await loadSourceImage(file);
      if (requestId !== fileRequestIdRef.current) {
        URL.revokeObjectURL(nextSource.previewUrl);
        return;
      }

      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = nextSource.previewUrl;
      setSource(nextSource);
    } catch (error) {
      if (requestId !== fileRequestIdRef.current) return;
      setErrorMessage(
        error instanceof Error ? error.message : '图片读取失败，请重试',
      );
    } finally {
      if (requestId === fileRequestIdRef.current) setIsLoading(false);
    }
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) void handleFile(file);
    event.target.value = '';
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  }

  function toggleSize(size: FaviconSize) {
    setSelectedSizes((previous) =>
      previous.includes(size)
        ? previous.filter((item) => item !== size)
        : [...previous, size],
    );
  }

  async function copyText(text: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      let copied = false;
      try {
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      }
      textarea.remove();
      return copied;
    }
  }

  async function handleCopyLinks(snippet: string) {
    if (!snippet) return;
    const copied = await copyText(snippet);
    setCopyState(copied ? 'copied' : 'error');
    if (copyResetTimerRef.current !== null) {
      window.clearTimeout(copyResetTimerRef.current);
    }
    copyResetTimerRef.current = window.setTimeout(
      () => setCopyState('idle'),
      2500,
    );
  }

  function handleDownloadLinks(snippet: string) {
    if (!snippet) return;
    const blob = new Blob([snippet], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    triggerDownload(url, LINK_SNIPPET_FILE_NAME);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const snippet = buildFaviconLinks(
    pngs.map((png) => png.size),
    ico !== null,
  );
  const canUseSnippet = snippet.length > 0 && !isGenerating;

  return (
    <div
      className="flex flex-col gap-5"
      onDragOver={(event) => {
        event.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_IMAGE_TYPES.join(',')}
        className="hidden"
        onChange={handleInputChange}
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3 text-sm font-semibold text-slate-900 dark:border-slate-800 dark:text-white">
            <ImageIcon className="h-4 w-4" />
            1. 选择源图
          </div>

          <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row">
            <div
              className={`flex h-36 w-36 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed ${
                isDragging
                  ? 'border-slate-700 bg-slate-100 dark:border-slate-300 dark:bg-slate-800'
                  : 'border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950'
              }`}
              style={
                source
                  ? {
                      backgroundImage:
                        'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)',
                      backgroundSize: '16px 16px',
                      backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0',
                    }
                  : undefined
              }
            >
              {isLoading ? (
                <Loader2 className="h-7 w-7 animate-spin text-slate-400" />
              ) : source ? (
                <img
                  src={source.previewUrl}
                  alt="Favicon 源图预览"
                  className="h-full w-full object-contain"
                />
              ) : (
                <ImageIcon className="h-8 w-8 text-slate-400" />
              )}
            </div>

            <div className="flex min-w-0 flex-1 flex-col items-center text-center sm:items-start sm:text-left">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                {source ? '源图已在本地载入' : '拖入图片，或选择本地图片'}
              </p>
              <p className="mt-1.5 text-xs leading-5 text-slate-500 dark:text-slate-400">
                PNG / JPEG / WebP / GIF / AVIF
                <br />
                文件 ≤ {formatFileSize(MAX_FILE_BYTES)}，解码后 ≤{' '}
                {MAX_IMAGE_PIXELS.toLocaleString('zh-CN')} 像素
              </p>
              {source ? (
                <p className="mt-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  {source.width} × {source.height} ·{' '}
                  {formatFileSize(source.fileSize)}
                </p>
              ) : null}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isLoading}
                className="mt-3 flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
              >
                <Upload className="h-4 w-4" />
                {source ? '更换图片' : '选择图片'}
              </button>
            </div>
          </div>

          <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-[11px] leading-5 text-slate-500 dark:bg-slate-950/60 dark:text-slate-400">
            非方形图片会从中心裁成正方形；透明通道会保留，GIF 仅处理当前首帧。
          </p>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3 text-sm font-semibold text-slate-900 dark:border-slate-800 dark:text-white">
            <Check className="h-4 w-4" />
            2. 选择尺寸
          </div>
          <div className="mt-3 flex flex-col gap-1">
            {FAVICON_SIZE_OPTIONS.map((option) => (
              <label
                key={option.size}
                className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <input
                  type="checkbox"
                  checked={selectedSizes.includes(option.size)}
                  onChange={() => toggleSize(option.size)}
                  className="h-4 w-4 accent-slate-900 dark:accent-slate-100"
                />
                <span className="w-20 font-mono text-xs text-slate-700 dark:text-slate-200">
                  {option.size} × {option.size}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {option.hint}
                  {option.ico ? ' · ICO' : ''}
                </span>
              </label>
            ))}
          </div>
          <p className="mt-2 text-[11px] leading-5 text-slate-400 dark:text-slate-500">
            ICO 自动包含已选择的 16 / 32 / 48 / 64 尺寸；180 / 192 / 512
            仅导出独立 PNG。
          </p>
        </section>
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-xs leading-5 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <Download className="h-4 w-4" />
            3. 下载图标
          </div>
          {isGenerating ? (
            <span className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              正在本地缩放与编码…
            </span>
          ) : null}
        </div>

        {!source ? (
          <p className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">
            选择本地图片后，将在这里显示各尺寸预览和下载按钮。
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {pngs.map((png) => (
              <div
                key={png.size}
                className="flex min-w-0 flex-col items-center rounded-lg border border-slate-200 p-3 dark:border-slate-700"
              >
                <div className="flex h-16 w-full items-center justify-center">
                  <img
                    src={png.url}
                    alt={`${png.size} × ${png.size} 图标预览`}
                    width={Math.min(png.size, 64)}
                    height={Math.min(png.size, 64)}
                    className="max-h-16 max-w-full object-contain"
                  />
                </div>
                <span className="mt-2 font-mono text-xs text-slate-700 dark:text-slate-200">
                  {png.size}px
                </span>
                <span className="mt-0.5 text-[10px] text-slate-400">
                  {formatFileSize(png.fileSize)}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    triggerDownload(
                      png.url,
                      PNG_FILE_NAME_MAP[png.size],
                    )
                  }
                  className="mt-2 flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <Download className="h-3 w-3" />
                  PNG
                </button>
              </div>
            ))}

            {ico ? (
              <div className="flex min-w-0 flex-col items-center rounded-lg border-2 border-slate-800 p-3 dark:border-slate-300">
                <div className="flex h-16 w-full items-center justify-center">
                  <ImageIcon className="h-10 w-10 text-slate-500 dark:text-slate-300" />
                </div>
                <span className="mt-2 font-mono text-xs text-slate-700 dark:text-slate-200">
                  .ico
                </span>
                <span className="mt-0.5 text-[10px] text-slate-400">
                  {formatFileSize(ico.fileSize)}
                </span>
                <button
                  type="button"
                  onClick={() => triggerDownload(ico.url, ICO_FILE_NAME)}
                  className="mt-2 flex items-center gap-1 rounded-md bg-slate-900 px-2 py-1 text-[11px] text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
                >
                  <Download className="h-3 w-3" />
                  ICO
                </button>
              </div>
            ) : null}
          </div>
        )}

        {source && !isGenerating && pngs.length === 0 && !errorMessage ? (
          <p className="py-6 text-center text-xs text-slate-400">
            至少选择一个 PNG 尺寸后即可生成。
          </p>
        ) : null}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              4. 复制 link 声明
            </h2>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              将下载的文件放到网站 public / 静态资源根目录，并把以下内容加入
              HTML 的 head。
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyLinks(snippet)}
              disabled={!canUseSnippet}
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {copyState === 'copied' ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copyState === 'copied'
                ? '已复制'
                : copyState === 'error'
                  ? '复制失败，请手动选择'
                  : '复制片段'}
            </button>
            <button
              type="button"
              onClick={() => handleDownloadLinks(snippet)}
              disabled={!canUseSnippet}
              className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
            >
              <Download className="h-3.5 w-3.5" />
              下载 HTML 片段
            </button>
          </div>
        </div>
        <pre className="mt-4 max-h-64 overflow-auto rounded-lg bg-slate-950 p-4 font-mono text-[11px] leading-6 text-slate-100">
          <code>{snippet || '生成图标后，这里会出现对应的 link 声明。'}</code>
        </pre>
        {copyState === 'error' ? (
          <p className="mt-2 text-[11px] text-red-600 dark:text-red-400">
            浏览器未允许自动复制，请直接选中上方代码手动复制。
          </p>
        ) : null}
      </section>

      <p className="text-center text-[11px] text-slate-400 dark:text-slate-500">
        所有解码、裁剪、缩放与 ICO 打包均在当前浏览器完成，图片不会上传。
      </p>
    </div>
  );
}

export default FaviconGenerator;
