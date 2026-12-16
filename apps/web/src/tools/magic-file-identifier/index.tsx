'use client';

import {
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FC,
} from 'react';
import {
  AlertTriangle,
  Check,
  Fingerprint,
  HelpCircle,
  Upload,
  X,
} from 'lucide-react';
import type { ToolComponentProps } from '../loaders';
import { HEADER_READ_BYTES } from './constants';
import {
  compareFileNameExtension,
  formatHexBytes,
  identifyMagicBytes,
  parseHexInput,
  type ExtensionComparison,
  type MagicMatch,
} from './utils/magic';

type InputMode = 'file' | 'hex';

const EMPTY_BYTES = new Uint8Array(0);

const EXTENSION_STYLES: Record<
  ExtensionComparison['status'],
  { className: string; icon: typeof Check }
> = {
  match: {
    className:
      'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/30 dark:text-emerald-400',
    icon: Check,
  },
  mismatch: {
    className:
      'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/70 dark:bg-rose-950/30 dark:text-rose-400',
    icon: AlertTriangle,
  },
  missing: {
    className:
      'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400',
    icon: HelpCircle,
  },
  unknown: {
    className:
      'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/70 dark:bg-amber-950/30 dark:text-amber-400',
    icon: HelpCircle,
  },
};

function formatOffset(offset: number): string {
  return `${offset}（0x${offset.toString(16).padStart(2, '0').toUpperCase()}）`;
}

function ExtensionNotice({
  comparison,
}: {
  comparison: ExtensionComparison | null;
}) {
  if (!comparison) {
    return null;
  }

  const style = EXTENSION_STYLES[comparison.status];
  const Icon = style.icon;
  return (
    <div
      className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-[11px] leading-5 sm:text-xs ${style.className}`}
    >
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>{comparison.message}</span>
    </div>
  );
}

function MatchCard({
  match,
  fileName,
}: {
  match: MagicMatch;
  fileName: string;
}) {
  const comparison = compareFileNameExtension(fileName, match);

  return (
    <article className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {match.name}
          </h3>
          <code className="break-all font-mono text-[11px] text-slate-500 dark:text-slate-400">
            {match.mimeType}
          </code>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {match.extensions.map((extension) => (
            <span
              key={extension}
              className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300"
            >
              .{extension}
            </span>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        {match.evidence.map((evidence) => (
          <div
            key={`${evidence.offset}-${evidence.signature}`}
            className="rounded-lg bg-slate-50 px-3 py-2.5 dark:bg-slate-800/60"
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                字节偏移 {formatOffset(evidence.offset)}
              </span>
              <code className="break-all select-all font-mono text-[11px] text-slate-800 dark:text-slate-200">
                {evidence.signature}
              </code>
            </div>
            <p className="mt-1 text-[11px] leading-5 text-slate-400 dark:text-slate-500">
              {evidence.description}
            </p>
          </div>
        ))}
      </div>

      {match.note ? (
        <p className="flex items-start gap-2 text-[11px] leading-5 text-amber-700 dark:text-amber-400">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{match.note}</span>
        </p>
      ) : null}

      <ExtensionNotice comparison={comparison} />
    </article>
  );
}

const MagicFileIdentifier: FC<ToolComponentProps> = () => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<InputMode>('file');
  const [hexInput, setHexInput] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileBytes, setFileBytes] = useState<Uint8Array | null>(null);
  const [fileSize, setFileSize] = useState<number | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isReading, setIsReading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const parsedInput = useMemo(() => {
    if (mode === 'file') {
      return { bytes: fileBytes ?? EMPTY_BYTES, error: null as string | null };
    }
    try {
      return { bytes: parseHexInput(hexInput), error: null };
    } catch (error) {
      return {
        bytes: EMPTY_BYTES,
        error: error instanceof Error ? error.message : '十六进制输入解析失败。',
      };
    }
  }, [fileBytes, hexInput, mode]);

  const matches = useMemo(
    () => identifyMagicBytes(parsedInput.bytes),
    [parsedInput.bytes],
  );
  const previewBytes = parsedInput.bytes.subarray(0, HEADER_READ_BYTES);
  const unknownComparison =
    parsedInput.bytes.length > 0 && matches.length === 0
      ? compareFileNameExtension(fileName)
      : null;
  const error = mode === 'file' ? fileError : parsedInput.error;
  const canClear =
    hexInput.length > 0 || fileBytes !== null || fileName.length > 0 || fileError !== null;

  async function readFile(file: File) {
    if (isReading) return;
    setMode('file');
    setIsReading(true);
    setFileError(null);
    setFileName(file.name);
    setFileSize(file.size);
    setFileBytes(null);
    try {
      // 只请求头部 64 字节，避免把整个文件读入浏览器内存。
      const buffer = await file.slice(0, HEADER_READ_BYTES).arrayBuffer();
      setFileBytes(new Uint8Array(buffer));
    } catch {
      setFileBytes(null);
      setFileError('读取文件前 64 字节失败，请确认文件可访问后重试。');
    } finally {
      setIsReading(false);
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) void readFile(file);
    event.target.value = '';
  }

  function handleDrop(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files[0];
    if (file) void readFile(file);
  }

  function clearAll() {
    setHexInput('');
    setFileName('');
    setFileBytes(null);
    setFileSize(null);
    setFileError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <Fingerprint className="h-4 w-4 text-slate-500 dark:text-slate-400" />
            文件签名输入
          </label>
          <span className="rounded-full bg-white px-2.5 py-1 text-[10px] text-slate-500 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-700">
            本地处理 · 仅分析前 {HEADER_READ_BYTES} 字节
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-800">
            {(
              [
                ['file', '选择文件'],
                ['hex', '粘贴 Hex'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={mode === value}
                onClick={() => setMode(value)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  mode === value
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={clearAll}
            disabled={!canClear || isReading}
            className="flex cursor-pointer items-center gap-1 text-xs text-slate-400 transition-colors hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-500 dark:hover:text-rose-400"
          >
            <X className="h-3.5 w-3.5" />
            清空
          </button>
        </div>

        {mode === 'file' ? (
          <>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isReading}
              onDragOver={(event) => {
                event.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`flex min-h-36 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center transition-colors disabled:cursor-wait ${
                isDragging
                  ? 'border-slate-700 bg-white dark:border-slate-300 dark:bg-slate-800'
                  : 'border-slate-300 bg-white hover:border-slate-500 hover:bg-slate-100/60 dark:border-slate-700 dark:bg-slate-800/50 dark:hover:border-slate-500 dark:hover:bg-slate-800'
              }`}
            >
              <Upload className="h-6 w-6 text-slate-400 dark:text-slate-500" />
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300 sm:text-sm">
                {isReading ? '正在读取文件头……' : '点击选择文件，或将文件拖到此处'}
              </span>
              <span className="max-w-lg text-[11px] leading-5 text-slate-400 dark:text-slate-500">
                不上传文件，也不读取完整内容；仅通过 slice(0, {HEADER_READ_BYTES}
                ).arrayBuffer() 读取文件头。
              </span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={handleFileChange}
            />
          </>
        ) : (
          <div className="flex flex-col gap-2">
            <label htmlFor="magic-hex-input" className="sr-only">
              十六进制文件头
            </label>
            <textarea
              id="magic-hex-input"
              value={hexInput}
              onChange={(event) => setHexInput(event.target.value)}
              placeholder={
                '粘贴文件头 Hex，例如：\n89 50 4E 47 0D 0A 1A 0A\n也支持 0x89 0x50 等写法、连续 Hex 与换行。'
              }
              spellCheck={false}
              autoComplete="off"
              className="h-32 w-full resize-y rounded-lg border border-slate-300 bg-white p-3 font-mono text-xs leading-6 text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-slate-800 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-600 dark:focus:border-slate-500 sm:text-sm"
            />
            <p className="text-[11px] leading-5 text-slate-400 dark:text-slate-500">
              每两位表示一个字节；忽略空格、制表符、换行及各段前的 0x。非法字符或奇数个数字会明确提示。
            </p>
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="magic-file-name"
            className="text-[11px] font-medium text-slate-500 dark:text-slate-400"
          >
            文件名（可选）
          </label>
          <input
            id="magic-file-name"
            type="text"
            value={fileName}
            onChange={(event) => setFileName(event.target.value)}
            placeholder="例如 photo.png，仅用于扩展名一致性对照"
            spellCheck={false}
            autoComplete="off"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-800 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-600 dark:focus:border-slate-500 sm:text-sm"
          />
        </div>

        {mode === 'file' && fileSize !== null ? (
          <p className="break-all text-[11px] text-slate-500 dark:text-slate-400">
            {fileName} · 原文件 {fileSize.toLocaleString()} 字节
            {fileBytes ? ` · 已读取 ${fileBytes.length} 字节` : ''}
          </p>
        ) : null}

        {error ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs leading-5 text-rose-700 dark:border-rose-900/70 dark:bg-rose-950/30 dark:text-rose-400"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}
      </section>

      <section className="flex flex-col gap-3" aria-live="polite">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <Fingerprint className="h-4 w-4 text-slate-500 dark:text-slate-400" />
            识别结果
          </h2>
          {parsedInput.bytes.length > 0 && !parsedInput.error ? (
            <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500">
              {parsedInput.bytes.length} 字节输入 · 分析前 {previewBytes.length} 字节
            </span>
          ) : null}
        </div>

        {error ? null : parsedInput.bytes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-xs leading-6 text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-500">
            暂无待分析字节。选择文件或粘贴 Hex 后显示候选格式；空输入不会报错。
          </div>
        ) : (
          <>
            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-slate-900">
              <span className="mb-1.5 block text-[10px] font-medium text-slate-400 dark:text-slate-500">
                本次分析的文件头（Hex）
              </span>
              <code className="break-all select-all font-mono text-[11px] leading-5 text-slate-600 dark:text-slate-300">
                {formatHexBytes(previewBytes)}
                {parsedInput.bytes.length > HEADER_READ_BYTES ? ' …' : ''}
              </code>
            </div>

            {matches.length === 0 ? (
              <div className="flex flex-col gap-3 rounded-xl border border-dashed border-amber-300 bg-amber-50/60 p-4 dark:border-amber-900/70 dark:bg-amber-950/20">
                <div className="flex items-start gap-2">
                  <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div>
                    <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">
                      未知：未命中内置签名
                    </p>
                    <p className="mt-1 text-[11px] leading-5 text-amber-700/80 dark:text-amber-400/80">
                      这不代表文件一定无法识别或不安全，也可能是头部被截断、格式不在规则范围内，或签名不在文件开头。
                    </p>
                  </div>
                </div>
                <ExtensionNotice comparison={unknownComparison} />
              </div>
            ) : (
              <>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  命中 {matches.length} 个候选格式，以下结果仅表示文件头特征相符。
                </p>
                {matches.map((match) => (
                  <MatchCard key={match.id} match={match} fileName={fileName} />
                ))}
              </>
            )}
          </>
        )}
      </section>

      <p className="rounded-lg bg-slate-100 px-3 py-2.5 text-[11px] leading-5 text-slate-500 dark:bg-slate-900 dark:text-slate-500">
        说明：本工具只做常见固定位置签名与关联标记检查，不是完整格式解析或取证工具；未知不等于安全，候选命中也不能证明整个文件有效、未损坏或不含恶意内容。
      </p>
    </div>
  );
};

export default MagicFileIdentifier;
