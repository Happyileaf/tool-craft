'use client';

import * as React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  LoaderCircle,
  Play,
  RotateCcw,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import type { ToolComponentProps } from '../loaders';
import {
  DEFAULT_GAP_MS,
  DEFAULT_SAMPLE_INPUT,
  DEFAULT_SAMPLE_RATE,
  DEFAULT_TONE_MS,
  DEFAULT_VOLUME,
  MAX_DTMF_KEYS,
  MAX_GAP_MS,
  MAX_TONE_MS,
  MIN_GAP_MS,
  MIN_TONE_MS,
  SAMPLE_RATE_OPTIONS,
  WAV_MIME_TYPE,
  type DtmfKey,
} from './constants';
import {
  calculateDtmfTiming,
  DTMF_COLUMN_FREQUENCIES,
  DTMF_KEYPAD,
  DTMF_ROW_FREQUENCIES,
  generateDtmfWav,
  getDtmfFrequencies,
  normalizeDtmfOptions,
  validateDtmfSequence,
} from './utils/dtmf';

/** 当前播放位置；sounding 为 false 时表示键间静音 */
interface PlaybackPosition {
  index: number;
  sounding: boolean;
}

/** 一次顺序播放对应的全部资源与时间信息 */
interface PlaybackSession {
  context: AudioContext;
  keys: DtmfKey[];
  startAt: number;
  toneSeconds: number;
  gapSeconds: number;
  totalSeconds: number;
  intervalId: number;
  endTimerId: number;
}

const numberInputClassName =
  'h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition-colors focus:border-slate-400 focus:ring-2 focus:ring-slate-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:ring-slate-700';

/**
 * 格式化字节数，便于查看 WAV 体积。
 *
 * @param bytes - 字节数
 * @returns 带单位的可读文本
 */
function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KiB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

/**
 * 格式化音频时长。
 *
 * @param seconds - 秒数
 * @returns 毫秒、秒或分秒文本
 */
function formatDuration(seconds: number): string {
  if (seconds <= 0) {
    return '0 ms';
  }
  if (seconds < 1) {
    return `${Math.round(seconds * 1000)} ms`;
  }
  if (seconds >= 60) {
    return `${Math.floor(seconds / 60)} 分 ${(seconds % 60).toFixed(1)} 秒`;
  }
  return `${seconds.toFixed(3)} 秒`;
}

/**
 * 通过临时对象 URL 下载 WAV，并在稍后释放 URL。
 *
 * @param bytes - WAV 文件字节
 * @param filename - 下载文件名
 */
function downloadWav(bytes: Uint8Array, filename: string): void {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  const url = URL.createObjectURL(new Blob([buffer], { type: WAV_MIME_TYPE }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * DTMF 双音多频拨号音生成器。
 * 仅在本地合成 16-bit PCM WAV 并顺序试听，不执行拨号或发送电话信号。
 *
 * @param props - 工具组件属性
 * @param props.defaultInput - 注册表提供的默认样例
 * @returns DTMF 工具界面
 */
export default function DtmfToneGenerator({ defaultInput }: ToolComponentProps) {
  const [input, setInput] = React.useState(defaultInput || DEFAULT_SAMPLE_INPUT);
  const [toneMs, setToneMs] = React.useState<number>(DEFAULT_TONE_MS);
  const [gapMs, setGapMs] = React.useState<number>(DEFAULT_GAP_MS);
  const [sampleRate, setSampleRate] = React.useState<number>(DEFAULT_SAMPLE_RATE);
  const [volume, setVolume] = React.useState<number>(DEFAULT_VOLUME);
  const [playing, setPlaying] = React.useState(false);
  const [position, setPosition] = React.useState<PlaybackPosition | null>(null);
  const [playbackError, setPlaybackError] = React.useState('');
  const [isGenerating, setIsGenerating] = React.useState(false);
  const [downloadMessage, setDownloadMessage] = React.useState('');
  const [downloadError, setDownloadError] = React.useState('');
  const playbackRef = React.useRef<PlaybackSession | null>(null);

  const validation = React.useMemo(() => validateDtmfSequence(input), [input]);
  const options = React.useMemo(
    () => normalizeDtmfOptions({ toneMs, gapMs, sampleRate, volume }),
    [toneMs, gapMs, sampleRate, volume],
  );
  const keys = validation.valid ? validation.keys : [];
  const stats = React.useMemo(
    () => calculateDtmfTiming(keys, options),
    [keys, options],
  );

  /**
   * 清除会话定时器并关闭音频上下文，不更新 React 状态；卸载时也可安全调用。
   *
   * @param session - 待释放的播放会话
   */
  const releaseSession = React.useCallback((session: PlaybackSession) => {
    window.clearInterval(session.intervalId);
    window.clearTimeout(session.endTimerId);
    void session.context.close().catch(() => undefined);
  }, []);

  /** 停止当前顺序播放并清理全部调度资源。 */
  const stopPlayback = React.useCallback(() => {
    const session = playbackRef.current;
    if (!session) {
      setPlaying(false);
      setPosition(null);
      return;
    }
    playbackRef.current = null;
    releaseSession(session);
    setPlaying(false);
    setPosition(null);
  }, [releaseSession]);

  // 输入或音频参数变化后，旧播放的时间与高亮已失效，立即停止。
  React.useEffect(() => {
    stopPlayback();
  }, [input, toneMs, gapMs, sampleRate, volume, stopPlayback]);

  // 仅在真正卸载时释放当前会话，避免卸载后继续播放。
  React.useEffect(() => {
    return () => {
      const session = playbackRef.current;
      if (session) {
        playbackRef.current = null;
        releaseSession(session);
      }
    };
  }, [releaseSession]);

  /**
   * 顺序调度全部按键的双正弦音，并根据 AudioContext 时钟更新当前键与静音状态。
   */
  const handlePlay = () => {
    if (playing) {
      stopPlayback();
      return;
    }
    if (!validation.valid) {
      return;
    }

    const AudioContextConstructor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioContextConstructor) {
      setPlaybackError('当前浏览器不支持 Web Audio，无法试听；仍可下载 WAV 后用本地播放器播放。');
      return;
    }

    stopPlayback();
    setPlaybackError('');
    setDownloadMessage('');
    setDownloadError('');

    let context: AudioContext;
    try {
      context = new AudioContextConstructor();
    } catch {
      setPlaybackError('无法启动音频上下文，请检查浏览器音频权限或输出设备后重试。');
      return;
    }

    const normalized = normalizeDtmfOptions({ toneMs, gapMs, sampleRate, volume });
    const toneSeconds = normalized.toneMs / 1000;
    const gapSeconds = normalized.gapMs / 1000;
    const totalSeconds =
      validation.keys.length * toneSeconds +
      Math.max(0, validation.keys.length - 1) * gapSeconds;
    const startAt = context.currentTime + 0.06;
    const session: PlaybackSession = {
      context,
      keys: validation.keys,
      startAt,
      toneSeconds,
      gapSeconds,
      totalSeconds,
      intervalId: 0,
      endTimerId: 0,
    };

    /** 播放自然结束或上下文无法继续时收尾；过期会话不能影响新播放。 */
    const finish = () => {
      if (playbackRef.current !== session) {
        return;
      }
      playbackRef.current = null;
      releaseSession(session);
      setPlaying(false);
      setPosition(null);
    };

    validation.keys.forEach((key, index) => {
      const frequencies = getDtmfFrequencies(key);
      if (!frequencies) {
        return;
      }
      const begin = startAt + index * (toneSeconds + gapSeconds);
      const end = begin + toneSeconds;
      const fadeSeconds = Math.min(0.008, toneSeconds / 4);
      const gain = context.createGain();
      gain.gain.setValueAtTime(0, begin);
      gain.gain.linearRampToValueAtTime(normalized.volume, begin + fadeSeconds);
      gain.gain.setValueAtTime(
        normalized.volume,
        Math.max(begin + fadeSeconds, end - fadeSeconds),
      );
      gain.gain.linearRampToValueAtTime(0, end);
      gain.connect(context.destination);

      for (const frequency of [frequencies.row, frequencies.column]) {
        const oscillator = context.createOscillator();
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(frequency, begin);
        oscillator.connect(gain);
        oscillator.onended = () => oscillator.disconnect();
        oscillator.start(begin);
        oscillator.stop(end + 0.02);
      }
    });

    const updatePosition = () => {
      if (playbackRef.current !== session) {
        return;
      }
      const elapsed = context.currentTime - startAt;
      if (elapsed < 0) {
        setPosition(null);
        return;
      }
      if (elapsed >= totalSeconds) {
        finish();
        return;
      }

      const keyDuration = toneSeconds + gapSeconds;
      const index = Math.min(
        session.keys.length - 1,
        Math.floor(elapsed / keyDuration),
      );
      const keyElapsed = elapsed - index * keyDuration;
      const nextPosition: PlaybackPosition = {
        index,
        sounding: keyElapsed < toneSeconds,
      };
      setPosition((current) =>
        current?.index === nextPosition.index &&
        current.sounding === nextPosition.sounding
          ? current
          : nextPosition,
      );
    };

    session.intervalId = window.setInterval(updatePosition, 50);
    session.endTimerId = window.setTimeout(finish, (totalSeconds + 0.25) * 1000);
    playbackRef.current = session;
    setPlaying(true);
    setPosition(null);

    void context.resume().catch(() => {
      if (playbackRef.current === session) {
        finish();
        setPlaybackError('音频播放被浏览器阻止，请再次点击“顺序试听”或检查自动播放设置。');
      }
    });
  };

  /** 在点击时才合成完整 WAV，避免每次按键或改参数都阻塞主线程。 */
  const handleDownload = async () => {
    if (!validation.valid || isGenerating) {
      return;
    }

    stopPlayback();
    setDownloadMessage('');
    setDownloadError('');
    setPlaybackError('');
    setIsGenerating(true);

    try {
      // 让“正在生成”状态先绘制一帧，再执行同步合成。
      await new Promise<void>((resolve) => window.setTimeout(resolve, 30));
      const { bytes, stats: generatedStats } = generateDtmfWav(
        validation.keys,
        options,
      );
      downloadWav(
        bytes,
        `dtmf-${generatedStats.keyCount}-keys-${options.sampleRate}hz.wav`,
      );
      setDownloadMessage(
        `已生成 ${generatedStats.keyCount} 个按键的 PCM WAV（${formatBytes(generatedStats.wavBytes)}），下载已开始。`,
      );
    } catch {
      setDownloadError('WAV 生成失败，请缩短序列或降低采样率后重试。');
    } finally {
      setIsGenerating(false);
    }
  };

  const activeKey = position ? keys[position.index] : undefined;
  const activeFrequencies = activeKey ? getDtmfFrequencies(activeKey) : null;
  const totalDurationText = formatDuration(stats.durationSeconds);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <section
        aria-labelledby="dtmf-input-title"
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2
              id="dtmf-input-title"
              className="text-sm font-bold text-slate-900 dark:text-white"
            >
              按键序列
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              支持 0–9、大写 A–D、*、#；空格、换行、英文逗号和半角连字符仅作分隔，不会发声。
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setInput(DEFAULT_SAMPLE_INPUT)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              载入样例
            </button>
            <button
              type="button"
              onClick={() => setInput('')}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Trash2 className="h-3.5 w-3.5" />
              清空
            </button>
          </div>
        </div>

        <textarea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          spellCheck={false}
          aria-invalid={!validation.valid}
          aria-describedby="dtmf-input-help dtmf-validation-message"
          placeholder="例如：123-456-7890，或依次输入 A B C D * #"
          className="min-h-32 w-full resize-y rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 font-mono text-base tracking-[0.18em] text-slate-900 outline-none transition-colors focus:border-slate-400 focus:bg-white focus:ring-2 focus:ring-slate-200 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100 dark:focus:ring-slate-700"
        />
        <div id="dtmf-input-help" className="mt-2 text-[11px] text-slate-400">
          最多 {MAX_DTMF_KEYS} 个发声按键；小写 a–d 与其他字符会严格报错并阻止生成。
        </div>
        <div id="dtmf-validation-message" aria-live="polite">
          {!validation.valid && validation.error ? (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs leading-relaxed text-red-700 dark:border-red-900/70 dark:bg-red-950/30 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{validation.error}</span>
            </div>
          ) : (
            <div className="mt-3 flex items-start gap-2 text-xs text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>序列有效，共 {validation.keyCount} 个按键；分隔符已忽略。</span>
            </div>
          )}
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800">
          <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
            每键发声（ms）
            <input
              type="number"
              min={MIN_TONE_MS}
              max={MAX_TONE_MS}
              step={10}
              value={Number.isFinite(toneMs) ? toneMs : ''}
              onChange={(event) => setToneMs(event.target.valueAsNumber)}
              onBlur={() => setToneMs(options.toneMs)}
              className={numberInputClassName}
            />
            <span className="text-[11px] font-normal text-slate-400">
              {MIN_TONE_MS}–{MAX_TONE_MS} ms
            </span>
          </label>

          <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
            键间静音（ms）
            <input
              type="number"
              min={MIN_GAP_MS}
              max={MAX_GAP_MS}
              step={10}
              value={Number.isFinite(gapMs) ? gapMs : ''}
              onChange={(event) => setGapMs(event.target.valueAsNumber)}
              onBlur={() => setGapMs(options.gapMs)}
              className={numberInputClassName}
            />
            <span className="text-[11px] font-normal text-slate-400">
              {MIN_GAP_MS}–{MAX_GAP_MS} ms，末键后不追加
            </span>
          </label>

          <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
            采样率（Hz）
            <select
              value={options.sampleRate}
              onChange={(event) => setSampleRate(Number(event.target.value))}
              className={numberInputClassName}
            >
              {SAMPLE_RATE_OPTIONS.map((rate) => (
                <option key={rate} value={rate}>
                  {rate} Hz
                </option>
              ))}
            </select>
            <span className="text-[11px] font-normal text-slate-400">
              单声道 · 16-bit PCM
            </span>
          </label>

          <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
            <span className="flex items-center justify-between gap-2">
              音量
              <span className="font-mono text-[11px] text-slate-400">
                {Math.round(options.volume * 100)}%
              </span>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={Math.round(options.volume * 100)}
              onChange={(event) => setVolume(Number(event.target.value) / 100)}
              className="h-9 w-full cursor-pointer accent-slate-800 dark:accent-slate-200"
            />
            <span className="text-[11px] font-normal text-slate-400">
              0–100%，双正弦各取一半振幅
            </span>
          </label>
        </div>
      </section>

      <section
        aria-label="试听、统计与 WAV 下载"
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handlePlay}
            disabled={!playing && !validation.valid}
            className={`inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
              playing
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-slate-900 hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-300'
            }`}
          >
            {playing ? (
              <Square className="h-4 w-4 fill-current" />
            ) : (
              <Play className="h-4 w-4 fill-current" />
            )}
            {playing ? '停止播放' : '顺序试听'}
          </button>
          <button
            type="button"
            onClick={() => void handleDownload()}
            disabled={!validation.valid || isGenerating}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
          >
            {isGenerating ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            {isGenerating ? '正在生成…' : '生成并下载 WAV'}
          </button>
          <div
            aria-live="polite"
            className="flex min-h-6 items-center gap-2 text-xs text-slate-500 dark:text-slate-400"
          >
            <Volume2 className="h-4 w-4 shrink-0" />
            {playing && position && activeKey ? (
              position.sounding && activeFrequencies ? (
                <span>
                  正在发声：第 {position.index + 1} 键 <strong>{activeKey}</strong>
                  （{activeFrequencies.row} + {activeFrequencies.column} Hz）
                </span>
              ) : (
                <span>
                  键间静音：第 {position.index + 1} 键 {activeKey} 已结束
                </span>
              )
            ) : playing ? (
              <span>准备播放…</span>
            ) : (
              <span>{validation.valid ? '就绪：可直接试听或导出。' : '请先修正序列错误。'}</span>
            )}
          </div>
        </div>

        {playbackError ? (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/30 dark:text-amber-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{playbackError}</span>
          </div>
        ) : null}
        {downloadError ? (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/70 dark:bg-red-950/30 dark:text-red-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{downloadError}</span>
          </div>
        ) : null}
        {downloadMessage ? (
          <div className="mt-3 flex items-start gap-2 text-xs text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{downloadMessage}</span>
          </div>
        ) : null}

        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { label: '按键数', value: `${stats.keyCount} 个` },
            { label: '总时长（按样本）', value: totalDurationText },
            { label: 'PCM 样本数', value: stats.totalSamples.toLocaleString('zh-CN') },
            { label: 'WAV 文件大小', value: formatBytes(stats.wavBytes) },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-800/50"
            >
              <div className="text-[11px] text-slate-400">{item.label}</div>
              <div className="mt-1 truncate font-mono text-sm font-semibold text-slate-800 dark:text-slate-100">
                {item.value}
              </div>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
          名义设置时长 {stats.configuredDurationSeconds.toFixed(3)} 秒；实际样本数按每段四舍五入，PCM data {stats.dataBytes.toLocaleString('zh-CN')} 字节，另含 44 字节 WAV 头。最后一键后不添加键间静音。
        </p>

        {keys.length > 0 ? (
          <div className="mt-4">
            <div className="mb-2 text-xs font-medium text-slate-600 dark:text-slate-300">
              解析后的按键序列
            </div>
            <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-slate-100 p-2.5 dark:border-slate-800">
              {keys.map((key, index) => {
                const isActive = position?.index === index;
                const activeClass = position?.sounding
                  ? 'border-emerald-500 bg-emerald-500 text-white'
                  : 'border-amber-400 bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200';
                return (
                  <span
                    key={`${index}-${key}`}
                    className={`inline-flex h-7 min-w-7 items-center justify-center rounded-md border px-1.5 font-mono text-xs font-bold transition-colors ${
                      isActive
                        ? activeClass
                        : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {key}
                  </span>
                );
              })}
            </div>
          </div>
        ) : null}
      </section>

      <section
        aria-label="DTMF 标准频率表"
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
          标准 DTMF 频率表
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          每个键由一个低频行音与一个高频列音叠加而成；本工具仅用于音频合成、测试与教学，不会自动拨号或接入电话网络。
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-center text-xs">
            <thead>
              <tr>
                <th className="rounded-l-lg bg-slate-50 px-3 py-2 font-medium text-slate-400 dark:bg-slate-800/60">
                  行 Hz \ 列 Hz
                </th>
                {DTMF_COLUMN_FREQUENCIES.map((frequency) => (
                  <th
                    key={frequency}
                    className="bg-slate-50 px-3 py-2 font-mono font-semibold text-slate-600 dark:bg-slate-800/60 dark:text-slate-300"
                  >
                    {frequency} Hz
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {DTMF_KEYPAD.map((row, rowIndex) => (
                <tr key={DTMF_ROW_FREQUENCIES[rowIndex]}>
                  <th className="px-3 py-2 font-mono font-semibold text-slate-600 dark:text-slate-300">
                    {DTMF_ROW_FREQUENCIES[rowIndex]} Hz
                  </th>
                  {row.map((key, columnIndex) => {
                    const isActive =
                      position?.sounding === true && activeKey === key;
                    return (
                      <td key={key} className="p-1.5">
                        <div
                          className={`rounded-lg border px-2 py-2 transition-colors ${
                            isActive
                              ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30'
                              : 'border-slate-100 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/40'
                          }`}
                        >
                          <div className="font-mono text-base font-bold text-slate-800 dark:text-slate-100">
                            {key}
                          </div>
                          <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                            {DTMF_ROW_FREQUENCIES[rowIndex]} +{' '}
                            {DTMF_COLUMN_FREQUENCIES[columnIndex]}
                          </div>
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
