'use client';

import React from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  FileJson,
  Hash,
  Info,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { ToolComponentProps } from '../loaders';
import { copyToClipboard } from '@/lib/utils';
import {
  analyzeAbiJson,
  analyzeSignatures,
  formatSuccessfulEntries,
  type AnalysisEntry,
  type SignatureMode,
  type SignatureResult,
} from './utils/abi';
import {
  ABI_PLACEHOLDER,
  DEFAULT_SIGNATURES,
  SAMPLE_ABI,
  SIGNATURE_MODE_OPTIONS,
  SIGNATURE_PLACEHOLDER,
} from './constants';

const editorClassName =
  'w-full resize-y rounded-xl border border-slate-700/90 bg-slate-950/80 px-4 py-3 font-mono text-[13px] leading-6 text-slate-100 outline-none transition placeholder:font-sans placeholder:text-slate-600 hover:border-slate-600 focus:border-emerald-400/70 focus:ring-2 focus:ring-emerald-400/10';

const secondaryButtonClassName =
  'inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-500 hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 disabled:cursor-not-allowed disabled:opacity-40';

interface CopyValueProps {
  copyKey: string;
  value: string;
  copiedKey: string | null;
  onCopy: (key: string, value: string) => void;
  compact?: boolean;
}

const CopyValue: React.FC<CopyValueProps> = ({
  copyKey,
  value,
  copiedKey,
  onCopy,
  compact = false,
}) => {
  const copied = copiedKey === copyKey;
  return (
    <button
      type="button"
      onClick={() => onCopy(copyKey, value)}
      aria-label={`复制 ${value}`}
      className={`inline-flex shrink-0 items-center gap-1 rounded-md border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 ${
        compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'
      } ${
        copied
          ? 'border-emerald-400/40 bg-emerald-400/10 text-emerald-300'
          : 'border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-500 hover:text-slate-100'
      }`}
    >
      {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
      {copied ? '已复制' : '复制'}
    </button>
  );
};

interface HashFieldProps {
  label: string;
  description: string;
  value: string;
  copyKey: string;
  copiedKey: string | null;
  onCopy: (key: string, value: string) => void;
  accent: 'cyan' | 'violet';
}

const HashField: React.FC<HashFieldProps> = ({
  label,
  description,
  value,
  copyKey,
  copiedKey,
  onCopy,
  accent,
}) => (
  <div
    className={`rounded-xl border p-3.5 ${
      accent === 'cyan'
        ? 'border-cyan-400/20 bg-cyan-400/[0.055]'
        : 'border-violet-400/20 bg-violet-400/[0.055]'
    }`}
  >
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
      <div>
        <span className="text-xs font-semibold text-slate-200">{label}</span>
        <span className="ml-2 text-[11px] text-slate-500">{description}</span>
      </div>
      <CopyValue
        copyKey={copyKey}
        value={value}
        copiedKey={copiedKey}
        onCopy={onCopy}
      />
    </div>
    <code className="block break-all font-mono text-[13px] leading-6 text-slate-100">
      {value}
    </code>
  </div>
);

const ResultCard: React.FC<{
  entry: AnalysisEntry;
  copiedKey: string | null;
  onCopy: (key: string, value: string) => void;
}> = ({ entry, copiedKey, onCopy }) => {
  if (!entry.ok) {
    const unsupported = entry.status === 'unsupported';
    return (
      <article
        className={`rounded-xl border p-4 ${
          unsupported
            ? 'border-amber-400/20 bg-amber-400/[0.045]'
            : 'border-rose-400/20 bg-rose-400/[0.045]'
        }`}
      >
        <div className="flex items-start gap-3">
          <AlertCircle
            size={18}
            className={`mt-0.5 shrink-0 ${unsupported ? 'text-amber-400' : 'text-rose-400'}`}
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="text-slate-500">{entry.location}</span>
              <span className="rounded bg-slate-800/80 px-1.5 py-0.5 text-slate-400">
                {entry.source === 'signature' ? '签名输入' : 'ABI JSON'}
              </span>
              <span className={unsupported ? 'text-amber-300' : 'text-rose-300'}>
                {unsupported ? '不支持' : '解析失败'}
              </span>
            </div>
            <p className="mt-1.5 break-all font-mono text-xs text-slate-300">{entry.label}</p>
            <p className="mt-2 text-sm leading-6 text-slate-300">{entry.message}</p>
          </div>
        </div>
      </article>
    );
  }

  return <SuccessCard entry={entry} copiedKey={copiedKey} onCopy={onCopy} />;
};

const SuccessCard: React.FC<{
  entry: SignatureResult;
  copiedKey: string | null;
  onCopy: (key: string, value: string) => void;
}> = ({ entry, copiedKey, onCopy }) => {
  const isFunction = entry.kind === 'function';
  const accent = isFunction ? 'cyan' : 'violet';

  return (
    <article className="rounded-xl border border-slate-800 bg-slate-950/45 p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2 text-[11px]">
        <span
          className={`rounded-md border px-2 py-0.5 font-semibold ${
            isFunction
              ? 'border-cyan-400/25 bg-cyan-400/10 text-cyan-300'
              : 'border-violet-400/25 bg-violet-400/10 text-violet-300'
          }`}
        >
          {isFunction ? '函数 function' : '事件 event'}
        </span>
        <span className="text-slate-500">{entry.location}</span>
        <span className="rounded bg-slate-800/80 px-1.5 py-0.5 text-slate-400">
          {entry.source === 'signature' ? '签名输入' : 'ABI JSON'}
        </span>
      </div>

      <div className="mb-3 flex items-start justify-between gap-3 rounded-lg bg-slate-900/80 px-3 py-2.5">
        <code className="min-w-0 break-all font-mono text-[13px] leading-6 text-slate-200">
          {entry.canonicalSignature}
        </code>
        <CopyValue
          compact
          copyKey={`${entry.id}:signature`}
          value={entry.canonicalSignature}
          copiedKey={copiedKey}
          onCopy={onCopy}
        />
      </div>

      <div className="space-y-2.5">
        {isFunction && entry.selector ? (
          <HashField
            label="Method selector"
            description="Keccak-256 前 4 字节"
            value={entry.selector}
            copyKey={`${entry.id}:selector`}
            copiedKey={copiedKey}
            onCopy={onCopy}
            accent={accent}
          />
        ) : null}
        <HashField
          label={isFunction ? '完整 Keccak-256' : 'Event topic0'}
          description={
            isFunction
              ? '32 字节 hash；函数 selector 只取前 4 字节'
              : '签名哈希，即日志的 topics[0]'
          }
          value={entry.hash}
          copyKey={`${entry.id}:hash`}
          copiedKey={copiedKey}
          onCopy={onCopy}
          accent={accent}
        />
      </div>

      {entry.warnings.map((warning) => (
        <p key={warning} className="mt-3 flex gap-2 text-xs leading-5 text-amber-300/90">
          <Info size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          {warning}
        </p>
      ))}
    </article>
  );
};

const AbiSelectorTopic0: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [signatures, setSignatures] = React.useState(defaultInput ?? DEFAULT_SIGNATURES);
  const [abiText, setAbiText] = React.useState('');
  const [mode, setMode] = React.useState<SignatureMode>('auto');
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null);
  const [copyStatus, setCopyStatus] = React.useState<{ error: boolean; text: string } | null>(null);

  const signatureEntries = React.useMemo(
    () => analyzeSignatures(signatures, mode),
    [signatures, mode],
  );
  const abiAnalysis = React.useMemo(() => analyzeAbiJson(abiText), [abiText]);
  const entries = React.useMemo(
    () => [...signatureEntries, ...abiAnalysis.entries],
    [signatureEntries, abiAnalysis.entries],
  );
  const successEntries = entries.filter((entry) => entry.ok);
  const issueCount = entries.length - successEntries.length;
  const hasInput = signatures.trim() !== '' || abiText.trim() !== '';
  const allResults = formatSuccessfulEntries(entries);

  const handleCopy = async (key: string, value: string) => {
    try {
      await copyToClipboard(value);
      setCopiedKey(key);
      setCopyStatus({ error: false, text: '已复制到剪贴板' });
    } catch {
      setCopyStatus({ error: true, text: '复制失败，请手动选择并复制文本' });
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl text-slate-100">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-400/25 bg-emerald-400/10 text-emerald-300">
              <Hash size={19} aria-hidden="true" />
            </span>
            <h2 className="text-xl font-semibold tracking-tight text-slate-50">
              ABI Selector / Topic0
            </h2>
          </div>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">
            从规范签名或合约 ABI 计算函数 4 字节选择器、完整 Keccak hash 与事件 topic0。
            全部在浏览器本地完成。
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
          <ShieldCheck size={14} className="text-emerald-400/80" aria-hidden="true" />
          不上传输入 · 不做参数编解码
        </div>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/45 shadow-xl shadow-black/10">
          <header className="border-b border-slate-800/90 px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">规范签名</h3>
                <p className="mt-1 text-xs text-slate-500">每行一个，自动去除空白并规范化类型</p>
              </div>
              <div className="flex gap-1">
                <button
                  type="button"
                  className={secondaryButtonClassName}
                  onClick={() => setSignatures(DEFAULT_SIGNATURES)}
                >
                  示例
                </button>
                <button
                  type="button"
                  className={secondaryButtonClassName}
                  onClick={() => setSignatures('')}
                >
                  <Trash2 size={13} aria-hidden="true" />
                  清空
                </button>
              </div>
            </div>
          </header>
          <div className="p-5">
            <div className="mb-3">
              <span className="mb-2 block text-xs font-medium text-slate-400">签名类型</span>
              <div className="inline-flex rounded-lg border border-slate-700/90 bg-slate-950/70 p-1">
                {SIGNATURE_MODE_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={mode === option.value}
                    onClick={() => setMode(option.value)}
                    className={`rounded-md px-3 py-1.5 text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 ${
                      mode === option.value
                        ? 'bg-slate-700 text-white shadow-sm'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-[11px] leading-5 text-slate-500">
                自动模式按首字母猜测：大写开头通常为事件；也可使用 function / event 前缀明确指定。
              </p>
            </div>
            <label htmlFor="signature-input" className="sr-only">
              函数或事件规范签名，每行一个
            </label>
            <textarea
              id="signature-input"
              value={signatures}
              onChange={(event) => setSignatures(event.target.value)}
              placeholder={SIGNATURE_PLACEHOLDER}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              rows={9}
              className={editorClassName}
            />
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/45 shadow-xl shadow-black/10">
          <header className="border-b border-slate-800/90 px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                  <FileJson size={16} className="text-slate-500" aria-hidden="true" />
                  ABI JSON <span className="font-normal text-slate-500">（可选）</span>
                </h3>
                <p className="mt-1 text-xs text-slate-500">函数 / 事件对象数组，支持 components 元组</p>
              </div>
              <div className="flex gap-1">
                <button
                  type="button"
                  className={secondaryButtonClassName}
                  onClick={() => setAbiText(SAMPLE_ABI)}
                >
                  示例
                </button>
                <button
                  type="button"
                  className={secondaryButtonClassName}
                  onClick={() => setAbiText('')}
                >
                  <Trash2 size={13} aria-hidden="true" />
                  清空
                </button>
              </div>
            </div>
          </header>
          <div className="p-5">
            <label htmlFor="abi-input" className="mb-2 block text-xs font-medium text-slate-400">
              Contract ABI 数组
            </label>
            <textarea
              id="abi-input"
              value={abiText}
              onChange={(event) => setAbiText(event.target.value)}
              placeholder={ABI_PLACEHOLDER}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              rows={13}
              className={editorClassName}
            />
            <p className="mt-2 text-[11px] leading-5 text-slate-500">
              无效对象会逐项报错；receive、fallback、error、constructor 会标记为不支持，不会静默忽略。
            </p>
          </div>
        </section>
      </div>

      <section className="mt-4 overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/45">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/90 px-5 py-4">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-sm font-semibold text-slate-100">逐条结果</h3>
            {entries.length > 0 ? (
              <div className="flex items-center gap-2 text-[11px]">
                <span className="rounded-full bg-emerald-400/10 px-2 py-0.5 text-emerald-300">
                  成功 {successEntries.length}
                </span>
                {issueCount > 0 ? (
                  <span className="rounded-full bg-rose-400/10 px-2 py-0.5 text-rose-300">
                    错误 / 注意 {issueCount}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
          {allResults ? (
            <button
              type="button"
              className={secondaryButtonClassName}
              onClick={() => handleCopy('all', allResults)}
            >
              {copiedKey === 'all' ? <Check size={13} /> : <Copy size={13} />}
              {copiedKey === 'all' ? '已复制全部' : '复制全部成功结果'}
            </button>
          ) : null}
        </header>

        <div className="p-5">
          {copyStatus ? (
            <p
              role={copyStatus.error ? 'alert' : 'status'}
              className={`mb-3 text-xs ${copyStatus.error ? 'text-rose-400' : 'text-emerald-300'}`}
            >
              {copyStatus.text}
            </p>
          ) : null}

          {abiAnalysis.fatalError ? (
            <div role="alert" className="mb-3 flex gap-3 rounded-xl border border-rose-400/25 bg-rose-400/[0.06] p-4">
              <AlertCircle size={18} className="mt-0.5 shrink-0 text-rose-400" />
              <div>
                <p className="text-sm font-medium text-rose-200">ABI JSON 整体无法解析</p>
                <p className="mt-1 break-all font-mono text-xs leading-5 text-rose-300/90">
                  {abiAnalysis.fatalError}
                </p>
                <p className="mt-1 text-xs text-slate-400">签名输入的结果仍会保留在下方。</p>
              </div>
            </div>
          ) : null}

          {entries.length > 0 ? (
            <div className="grid items-start gap-3 xl:grid-cols-2">
              {entries.map((entry) => (
                <ResultCard
                  key={entry.id}
                  entry={entry}
                  copiedKey={copiedKey}
                  onCopy={handleCopy}
                />
              ))}
            </div>
          ) : (
            <div className="flex min-h-36 flex-col items-center justify-center text-center">
              <Hash size={24} className="mb-3 text-slate-700" aria-hidden="true" />
              <p className="text-sm text-slate-400">
                {hasInput ? '没有可显示的条目，空白行会被跳过。' : '输入签名或 ABI 后，结果将在这里逐条显示。'}
              </p>
              <p className="mt-1.5 max-w-xl text-xs leading-5 text-slate-600">
                例如 transfer(address,uint256)。函数看 selector，事件看完整 topic0；两者使用同一 Keccak-256 签名哈希，但截取范围不同。
              </p>
            </div>
          )}
        </div>
      </section>

      <footer className="mt-4 rounded-xl border border-slate-800/80 bg-slate-950/30 px-4 py-3 text-xs leading-6 text-slate-500">
        <span className="font-medium text-slate-400">规范化规则：</span>
        仅使用参数类型，不接受参数名、indexed、returns 或空格；uint / int / byte 等别名会转为规范形式，
        tuple 展开为 <code className="text-slate-400">(type1,type2)</code>，并保留数组后缀。
        本工具不编码或解码参数值；事件日志还可能包含 indexed 参数对应的其他 topic，它们不是签名 topic0。
      </footer>
    </div>
  );
};

export default AbiSelectorTopic0;
