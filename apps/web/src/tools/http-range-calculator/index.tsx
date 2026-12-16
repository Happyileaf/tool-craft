'use client';

import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Info,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { ToolComponentProps } from '../loaders';
import {
  CALCULATOR_NOTES,
  CONTENT_RANGE_EXAMPLES,
  DEFAULT_CONTENT_RANGE,
  DEFAULT_RANGE_HEADER,
  DEFAULT_RESOURCE_SIZE,
  RANGE_EXAMPLES,
  type CalculatorMode,
} from './constants';
import {
  calculateByteRange,
  parseAndValidateContentRange,
} from './utils/range';

const inputClassName =
  'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-sm text-slate-100 outline-none transition placeholder:text-slate-600 focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20';

const exampleButtonClassName =
  'rounded-md border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-xs text-slate-300 transition hover:border-slate-500 hover:bg-slate-700 hover:text-white';

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
      <dt className="text-xs text-slate-400">{label}</dt>
      <dd className="mt-1 break-all font-mono text-lg font-semibold text-cyan-300">{value}</dd>
    </div>
  );
}

function HeaderValue({ name, value }: { name: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
      <div className="text-xs text-slate-500">响应头</div>
      <code className="mt-1 block break-all font-mono text-sm text-emerald-300">
        {name}: {value}
      </code>
    </div>
  );
}

export default function HttpRangeCalculator({ defaultInput }: ToolComponentProps) {
  const [mode, setMode] = useState<CalculatorMode>('request');
  const [requestSize, setRequestSize] = useState(DEFAULT_RESOURCE_SIZE);
  const [rangeHeader, setRangeHeader] = useState(defaultInput ?? DEFAULT_RANGE_HEADER);
  const [responseSize, setResponseSize] = useState(DEFAULT_RESOURCE_SIZE);
  const [contentRange, setContentRange] = useState(DEFAULT_CONTENT_RANGE);

  const requestResult = useMemo(
    () => calculateByteRange(requestSize, rangeHeader),
    [requestSize, rangeHeader],
  );
  const responseResult = useMemo(
    () => parseAndValidateContentRange(contentRange, responseSize),
    [contentRange, responseSize],
  );

  return (
    <div className="min-h-full rounded-2xl border border-slate-800 bg-slate-950 p-4 text-slate-100 shadow-2xl shadow-black/20 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
            HTTP Range 计算器
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            计算单区间 206 / 416 响应，并反向严格校验 Content-Range
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-800 bg-emerald-950/60 px-3 py-1 text-xs font-medium text-emerald-300">
          <ShieldCheck className="h-3.5 w-3.5" />
          纯本地计算 · 不发请求
        </span>
      </div>

      <div className="mt-5 inline-flex rounded-lg border border-slate-800 bg-slate-900 p-1">
        <button
          type="button"
          onClick={() => setMode('request')}
          aria-pressed={mode === 'request'}
          className={`rounded-md px-3 py-2 text-xs font-medium transition sm:text-sm ${
            mode === 'request'
              ? 'bg-cyan-500 text-slate-950'
              : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
          }`}
        >
          Range 请求计算
        </button>
        <button
          type="button"
          onClick={() => setMode('response')}
          aria-pressed={mode === 'response'}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium transition sm:text-sm ${
            mode === 'response'
              ? 'bg-cyan-500 text-slate-950'
              : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
          }`}
        >
          <ArrowRightLeft className="h-3.5 w-3.5" />
          Content-Range 反向校验
        </button>
      </div>

      {mode === 'request' ? (
        <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
          <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
            <h2 className="text-sm font-semibold text-slate-200">请求参数</h2>
            <div className="mt-4 space-y-4">
              <div>
                <label htmlFor="range-resource-size" className="mb-1.5 block text-xs font-medium text-slate-400">
                  资源总字节数 size
                </label>
                <input
                  id="range-resource-size"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  spellCheck={false}
                  value={requestSize}
                  onChange={(event) => setRequestSize(event.target.value)}
                  placeholder="例如 10000（非负安全整数）"
                  className={inputClassName}
                />
              </div>
              <div>
                <label htmlFor="range-request-header" className="mb-1.5 block text-xs font-medium text-slate-400">
                  单个 Range 请求头值
                </label>
                <input
                  id="range-request-header"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  value={rangeHeader}
                  onChange={(event) => setRangeHeader(event.target.value)}
                  placeholder="bytes=0-499"
                  className={inputClassName}
                />
              </div>
            </div>

            <div className="mt-4">
              <div className="mb-2 text-xs text-slate-500">点击填入示例</div>
              <div className="flex flex-wrap gap-2">
                {RANGE_EXAMPLES.map((example) => (
                  <button
                    key={example.label}
                    type="button"
                    title={`${example.header}，size=${example.size}`}
                    onClick={() => {
                      setRequestSize(example.size);
                      setRangeHeader(example.header);
                    }}
                    className={exampleButtonClassName}
                  >
                    {example.label}
                  </button>
                ))}
              </div>
            </div>
            <p className="mt-4 rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-xs leading-5 text-slate-500">
              支持 bytes=start-end、bytes=start-、bytes=-N。区间位置从 0 开始，起止端点均包含。
            </p>
          </section>

          <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-slate-200">计算结果</h2>
              {requestResult.status === 206 ? (
                <span className="rounded-md bg-emerald-500/10 px-2 py-1 font-mono text-xs font-bold text-emerald-300">
                  206 Partial Content
                </span>
              ) : null}
              {requestResult.status === 416 ? (
                <span className="rounded-md bg-amber-500/10 px-2 py-1 font-mono text-xs font-bold text-amber-300">
                  416 Range Not Satisfiable
                </span>
              ) : null}
              {requestResult.status === null ? (
                <span className="rounded-md bg-rose-500/10 px-2 py-1 text-xs font-bold text-rose-300">
                  输入或格式错误
                </span>
              ) : null}
            </div>

            {requestResult.kind === 'satisfiable' ? (
              <div className="mt-4 space-y-3">
                <dl className="grid grid-cols-2 gap-3">
                  <Metric label="start（含）" value={requestResult.start} />
                  <Metric label="end（含，截断后）" value={requestResult.end} />
                  <Metric label="长度（字节）" value={requestResult.length} />
                  <Metric label="Content-Length" value={requestResult.contentLength} />
                </dl>
                <HeaderValue name="Content-Range" value={requestResult.contentRange} />
                <HeaderValue name="Content-Length" value={requestResult.contentLength} />
                <p className="text-xs leading-5 text-slate-500">
                  仅表示该单区间响应的主体长度；本工具不会实际读取或下载资源。
                </p>
              </div>
            ) : null}

            {requestResult.kind === 'unsatisfiable' ? (
              <div className="mt-4 space-y-3">
                <div className="flex gap-2.5 rounded-lg border border-amber-800/70 bg-amber-950/40 p-3 text-sm leading-6 text-amber-200">
                  <AlertTriangle className="mt-1 h-4 w-4 shrink-0" />
                  <span>{requestResult.reason}</span>
                </div>
                <HeaderValue name="Content-Range" value={requestResult.contentRange} />
                <p className="text-xs leading-5 text-slate-500">
                  416 响应不返回该请求的区间主体，因此这里不生成 Content-Length。
                </p>
              </div>
            ) : null}

            {requestResult.kind === 'invalid' ? (
              <div className="mt-4 flex gap-2.5 rounded-lg border border-rose-800/70 bg-rose-950/40 p-3 text-sm leading-6 text-rose-200">
                <XCircle className="mt-1 h-4 w-4 shrink-0" />
                <div>
                  <div className="font-semibold">无法按单个 bytes Range 计算</div>
                  <p className="mt-1 text-rose-300/90">{requestResult.reason}</p>
                </div>
              </div>
            ) : null}
          </section>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
          <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
            <h2 className="text-sm font-semibold text-slate-200">响应头与期望总大小</h2>
            <div className="mt-4 space-y-4">
              <div>
                <label htmlFor="content-range-size" className="mb-1.5 block text-xs font-medium text-slate-400">
                  期望资源总字节数 size
                </label>
                <input
                  id="content-range-size"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  spellCheck={false}
                  value={responseSize}
                  onChange={(event) => setResponseSize(event.target.value)}
                  placeholder="例如 10000"
                  className={inputClassName}
                />
              </div>
              <div>
                <label htmlFor="content-range-header" className="mb-1.5 block text-xs font-medium text-slate-400">
                  Content-Range 响应头值
                </label>
                <input
                  id="content-range-header"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  value={contentRange}
                  onChange={(event) => setContentRange(event.target.value)}
                  placeholder="bytes 0-499/10000"
                  className={inputClassName}
                />
              </div>
            </div>

            <div className="mt-4">
              <div className="mb-2 text-xs text-slate-500">点击填入正例或反例</div>
              <div className="flex flex-wrap gap-2">
                {CONTENT_RANGE_EXAMPLES.map((example) => (
                  <button
                    key={example.label}
                    type="button"
                    title={`${example.header}，期望 size=${example.size}`}
                    onClick={() => {
                      setResponseSize(example.size);
                      setContentRange(example.header);
                    }}
                    className={exampleButtonClassName}
                  >
                    {example.label}
                  </button>
                ))}
              </div>
            </div>
            <p className="mt-4 rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-xs leading-5 text-slate-500">
              可只粘贴 bytes start-end/size，也可粘贴完整的 Content-Range: ... 字段。
            </p>
          </section>

          <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-slate-200">校验结果</h2>
              {responseResult.valid ? (
                <span className="rounded-md bg-emerald-500/10 px-2 py-1 text-xs font-bold text-emerald-300">
                  格式与范围有效
                </span>
              ) : (
                <span className="rounded-md bg-rose-500/10 px-2 py-1 text-xs font-bold text-rose-300">
                  校验未通过
                </span>
              )}
            </div>

            {responseResult.kind === 'valid' ? (
              <div className="mt-4 space-y-3">
                <div className="flex gap-2.5 rounded-lg border border-emerald-800/70 bg-emerald-950/40 p-3 text-sm leading-6 text-emerald-200">
                  <CheckCircle2 className="mt-1 h-4 w-4 shrink-0" />
                  <span>{responseResult.reason}</span>
                </div>
                <dl className="grid grid-cols-2 gap-3">
                  <Metric label="start（含）" value={responseResult.range.start} />
                  <Metric label="end（含）" value={responseResult.range.end} />
                  <Metric label="区间长度" value={responseResult.range.length} />
                  <Metric label="响应声明的总大小" value={responseResult.range.size} />
                </dl>
                <HeaderValue name="Content-Range" value={responseResult.range.contentRange} />
              </div>
            ) : (
              <div className="mt-4 flex gap-2.5 rounded-lg border border-rose-800/70 bg-rose-950/40 p-3 text-sm leading-6 text-rose-200">
                <XCircle className="mt-1 h-4 w-4 shrink-0" />
                <div>
                  <div className="font-semibold">响应头不满足严格校验</div>
                  <p className="mt-1 text-rose-300/90">{responseResult.reason}</p>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      <section className="mt-5 rounded-xl border border-slate-800 bg-slate-900/70 p-4 sm:p-5">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <Info className="h-4 w-4 text-cyan-400" />
          计算规则与本地说明
        </h2>
        <ul className="mt-3 grid grid-cols-1 gap-2 text-xs leading-5 text-slate-400 lg:grid-cols-2">
          {CALCULATOR_NOTES.map((note) => (
            <li key={note} className="flex gap-2 rounded-lg bg-slate-950/40 p-3">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-cyan-500" />
              <span>{note}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-slate-600">
          参考 RFC 9110：Range 请求与 206 Content-Range 单区间语义。size 限定为 Number.MAX_SAFE_INTEGER
          以内，避免显示和长度计算丢失精度。
        </p>
      </section>
    </div>
  );
}
