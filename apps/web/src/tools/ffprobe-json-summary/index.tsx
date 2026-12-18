'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Empty,
  Input,
  Select,
  Space,
  Spin,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  ClearOutlined,
  CopyOutlined,
  FileSearchOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { useI18n } from '@/lib/i18n';
import { copyToClipboard } from '@/lib/utils';
import type { ToolComponentProps } from '../loaders';
import { SAMPLE_PROBE_INPUT } from './sample';
import { getToolMessages, type ToolMessages } from './i18n';
import {
  ALL_STREAM_TYPES,
  MAX_PROBE_INPUT_CHARS,
  MAX_PROBE_STREAMS,
  PROBE_STREAM_RENDER_LIMIT,
  activeDispositions,
  commonStreamTags,
  filterStreams,
  formatBitRate,
  formatBytes,
  formatDuration,
  formatFrameRate,
  formatInteger,
  formatNullableText,
  formatSampleRate,
  groupStreams,
  parseProbeJson,
  streamType,
  streamsToCsv,
  summaryToJson,
  type ProbeParseResult,
  type ProbeStream,
  type ProbeWorkerResponse,
} from './utils/probe';
import styles from './index.module.css';

const TYPE_COLORS: Record<string, string> = {
  video: 'blue',
  audio: 'green',
  subtitle: 'orange',
  data: 'purple',
  attachment: 'cyan',
  unknown: 'default',
};

function formatMessage(
  template: string,
  params: Record<string, string | number>,
): string {
  let text = template;
  for (const [key, value] of Object.entries(params)) {
    text = text.replaceAll(`{${key}}`, String(value));
  }
  return text;
}

function TagsView({
  tags,
  emptyText,
  missingText,
}: {
  tags: Record<string, string> | null;
  emptyText: string;
  missingText: string;
}) {
  if (tags === null) {
    return <Typography.Text type="secondary">{missingText}</Typography.Text>;
  }

  const entries = Object.entries(tags);
  if (entries.length === 0) {
    return <Typography.Text type="secondary">{emptyText}</Typography.Text>;
  }

  return (
    <div className={styles.tagGrid}>
      {entries.map(([key, value]) => (
        <div className={styles.tagItem} key={key}>
          <span className={styles.tagKey}>{key}</span>
          <span className={styles.tagValue}>{value}</span>
        </div>
      ))}
    </div>
  );
}

function StreamCard({
  stream,
  messages,
}: {
  stream: ProbeStream;
  messages: ToolMessages;
}) {
  const unknown = messages.unknown;
  const renderText = (value: string | null) => (
    <span className={value === null ? styles.missing : styles.mono}>
      {formatNullableText(value, unknown)}
    </span>
  );
  const renderNumber = (
    value: number | null,
    formatter: (value: number | null, unknown?: string) => string,
  ) => (
    <span className={value === null ? styles.missing : styles.mono}>
      {formatter(value, unknown)}
    </span>
  );

  const items = [
    {
      key: 'index',
      label: messages.index,
      children: renderNumber(stream.index, formatInteger),
    },
    {
      key: 'codec_name',
      label: messages.codecName,
      children: renderText(stream.codecName),
    },
    {
      key: 'codec_long_name',
      label: messages.codecLongName,
      children: renderText(stream.codecLongName),
    },
    {
      key: 'profile',
      label: messages.profile,
      children: renderText(stream.profile),
    },
    {
      key: 'codec_type',
      label: messages.codecType,
      children: renderText(stream.codecType),
    },
    {
      key: 'width',
      label: messages.width,
      children: renderNumber(stream.width, formatInteger),
    },
    {
      key: 'height',
      label: messages.height,
      children: renderNumber(stream.height, formatInteger),
    },
    {
      key: 'pix_fmt',
      label: messages.pixFmt,
      children: renderText(stream.pixFmt),
    },
    {
      key: 'r_frame_rate',
      label: messages.rFrameRate,
      children: renderNumber(stream.rFrameRate, formatFrameRate),
    },
    {
      key: 'avg_frame_rate',
      label: messages.avgFrameRate,
      children: renderNumber(stream.avgFrameRate, formatFrameRate),
    },
    {
      key: 'bit_rate',
      label: messages.bitRate,
      children: renderNumber(stream.bitRate, formatBitRate),
    },
    {
      key: 'duration',
      label: messages.duration,
      children: renderNumber(stream.duration, formatDuration),
    },
    {
      key: 'nb_frames',
      label: messages.nbFrames,
      children: renderNumber(stream.nbFrames, formatInteger),
    },
    {
      key: 'sample_rate',
      label: messages.sampleRate,
      children: renderNumber(stream.sampleRate, formatSampleRate),
    },
    {
      key: 'channels',
      label: messages.channels,
      children: renderNumber(stream.channels, formatInteger),
    },
    {
      key: 'channel_layout',
      label: messages.channelLayout,
      children: renderText(stream.channelLayout),
    },
    {
      key: 'language',
      label: messages.language,
      children: renderText(stream.language),
    },
  ];

  const dispositions = activeDispositions(stream.disposition);
  const commonTags = commonStreamTags(stream.tags);

  return (
    <div className={styles.streamCard}>
      <div className={styles.streamHeader}>
        <div className={styles.streamHeading}>
          <Tag color={TYPE_COLORS[streamType(stream)] ?? 'default'}>
            {streamType(stream)}
          </Tag>
          <strong>{stream.codecName ?? unknown}</strong>
          <Typography.Text type="secondary" className={styles.streamLongName}>
            {stream.codecLongName ?? unknown}
          </Typography.Text>
        </div>
      </div>
      <Descriptions
        size="small"
        bordered
        column={{ xs: 1, sm: 2, lg: 3 }}
        items={items}
      />
      <div className={styles.streamExtra}>
        <div className={styles.dispositionRow}>
          <span className={styles.metaLabel}>{messages.disposition}</span>
          {stream.disposition === null ? (
            <Typography.Text type="secondary">
              {messages.unknown}
            </Typography.Text>
          ) : dispositions.length > 0 ? (
            <Space size={[4, 4]} wrap>
              {dispositions.map((name) => (
                <Tag key={name} color="geekblue" className={styles.flagTag}>
                  {name}
                </Tag>
              ))}
            </Space>
          ) : (
            <Typography.Text type="secondary">
              {messages.noneActive}
            </Typography.Text>
          )}
        </div>
        <div className={styles.tagsSection}>
          <span className={styles.metaLabel}>{messages.commonTags}</span>
          <TagsView
            tags={commonTags}
            emptyText={messages.noCommonTags}
            missingText={messages.unknown}
          />
        </div>
      </div>
    </div>
  );
}

export default function FfprobeJsonSummary({
  defaultInput,
}: ToolComponentProps) {
  const { language } = useI18n();
  const messages = useMemo(() => getToolMessages(language), [language]);
  const [input, setInput] = useState(defaultInput ?? SAMPLE_PROBE_INPUT);
  const [parsed, setParsed] = useState<ProbeParseResult | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [workerFallback, setWorkerFallback] = useState(false);
  const [typeFilter, setTypeFilter] = useState(ALL_STREAM_TYPES);
  const [query, setQuery] = useState('');
  const [messageApi, contextHolder] = message.useMessage();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileReadIdRef = useRef(0);
  const requestIdRef = useRef(0);
  const unknownParseErrorRef = useRef(messages.unknownParseError);

  unknownParseErrorRef.current = messages.unknownParseError;

  useEffect(
    () => () => {
      fileReadIdRef.current += 1;
    },
    [],
  );

  useEffect(() => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    if (input.trim() === '') {
      setParsed(null);
      setParseError(null);
      setIsParsing(false);
      return;
    }

    setIsParsing(true);
    setParseError(null);
    let disposed = false;
    let didFallback = false;
    let settled = false;
    let worker: Worker | null = null;

    const parseOnMainThread = () => {
      if (disposed || didFallback || settled) return;
      didFallback = true;
      worker?.terminate();
      worker = null;
      setWorkerFallback(true);
      try {
        const result = parseProbeJson(input);
        if (disposed) return;
        setParsed(result);
      } catch (error) {
        if (!disposed) {
          setParsed(null);
          setParseError(
            error instanceof Error
              ? error.message
              : unknownParseErrorRef.current,
          );
        }
      } finally {
        if (!disposed) setIsParsing(false);
      }
    };

    const finish = (response: ProbeWorkerResponse) => {
      if (
        disposed ||
        response.id !== requestId ||
        didFallback ||
        settled
      ) {
        return;
      }
      if (response.error || !response.result) {
        parseOnMainThread();
        return;
      }
      settled = true;
      worker?.terminate();
      worker = null;
      setParsed(response.result);
      setIsParsing(false);
    };

    const timer = window.setTimeout(() => {
      try {
        worker = new Worker(new URL('./parser.worker.ts', import.meta.url), {
          type: 'module',
        });
        worker.onmessage = (event: MessageEvent<ProbeWorkerResponse>) =>
          finish(event.data);
        worker.onerror = (event) => {
          event.preventDefault();
          parseOnMainThread();
        };
        worker.postMessage({ id: requestId, input });
      } catch {
        parseOnMainThread();
      }
    }, 180);

    return () => {
      disposed = true;
      window.clearTimeout(timer);
      worker?.terminate();
    };
  }, [input]);

  const summary = parsed?.ok ? parsed.summary : null;
  const streams = summary?.streams ?? [];

  const typeCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const stream of streams) {
      const type = streamType(stream);
      counts.set(type, (counts.get(type) ?? 0) + 1);
    }
    return counts;
  }, [streams]);

  const typeLabel = (type: string): string => {
    const labels: Record<string, string> = {
      video: messages.typeVideo,
      audio: messages.typeAudio,
      subtitle: messages.typeSubtitle,
      data: messages.typeData,
      attachment: messages.typeAttachment,
      unknown: messages.typeUnknown,
    };
    return labels[type] ?? type;
  };

  const availableTypes = useMemo(() => [...typeCounts.keys()], [typeCounts]);
  const effectiveType =
    typeFilter === ALL_STREAM_TYPES || availableTypes.includes(typeFilter)
      ? typeFilter
      : ALL_STREAM_TYPES;

  const filteredStreams = useMemo(
    () => filterStreams(streams, { type: effectiveType, query }),
    [streams, effectiveType, query],
  );
  const groups = useMemo(() => groupStreams(filteredStreams), [filteredStreams]);
  const visibleGroups = useMemo(() => {
    let remaining = PROBE_STREAM_RENDER_LIMIT;
    const visibleCounts: number[] = groups.map((group) => {
      const count = remaining > 0 && group.streams.length > 0 ? 1 : 0;
      remaining -= count;
      return count;
    });

    groups.forEach((group, index) => {
      if (remaining === 0) return;
      const currentCount = visibleCounts[index] ?? 0;
      const extraCount = Math.min(
        group.streams.length - currentCount,
        remaining,
      );
      visibleCounts[index] = currentCount + extraCount;
      remaining -= extraCount;
    });

    return groups.flatMap((group, index) => {
      const count = visibleCounts[index] ?? 0;
      return count > 0
        ? [
            {
              ...group,
              streams: group.streams.slice(0, count),
              totalStreams: group.streams.length,
            },
          ]
        : [];
    });
  }, [groups]);

  const resetFilters = () => {
    setTypeFilter(ALL_STREAM_TYPES);
    setQuery('');
  };

  const replaceInput = (nextInput: string) => {
    fileReadIdRef.current += 1;
    setInput(nextInput);
    resetFilters();
  };

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    const readId = ++fileReadIdRef.current;
    try {
      const text = await file.text();
      if (readId !== fileReadIdRef.current) return;
      replaceInput(text);
    } catch {
      if (readId !== fileReadIdRef.current) return;
      messageApi.error(messages.readFailed);
    }
  };

  const copy = async (content: string, successMessage: string) => {
    try {
      await copyToClipboard(content);
      messageApi.success(successMessage);
    } catch {
      messageApi.error(messages.copyFailed);
    }
  };

  const formatItems = summary
    ? [
        {
          key: 'filename',
          label: messages.filename,
          children: (
            <span className={summary.format.filename === null ? styles.missing : styles.mono}>
              {formatNullableText(summary.format.filename, messages.unknown)}
            </span>
          ),
        },
        {
          key: 'format_name',
          label: messages.formatName,
          children: (
            <span className={summary.format.formatName === null ? styles.missing : styles.mono}>
              {formatNullableText(summary.format.formatName, messages.unknown)}
            </span>
          ),
        },
        {
          key: 'format_long_name',
          label: messages.formatLongName,
          children: (
            <span className={summary.format.formatLongName === null ? styles.missing : undefined}>
              {formatNullableText(summary.format.formatLongName, messages.unknown)}
            </span>
          ),
        },
        {
          key: 'duration',
          label: messages.formatDuration,
          children: (
            <span className={summary.format.duration === null ? styles.missing : styles.mono}>
              {formatDuration(summary.format.duration, messages.unknown)}
            </span>
          ),
        },
        {
          key: 'size',
          label: messages.size,
          children: (
            <span
              className={summary.format.size === null ? styles.missing : styles.mono}
              title={
                summary.format.size === null
                  ? undefined
                  : `${formatInteger(summary.format.size)} B`
              }
            >
              {formatBytes(summary.format.size, messages.unknown)}
            </span>
          ),
        },
        {
          key: 'bit_rate',
          label: messages.formatBitRate,
          children: (
            <span
              className={summary.format.bitRate === null ? styles.missing : styles.mono}
              title={
                summary.format.bitRate === null
                  ? undefined
                  : `${formatInteger(summary.format.bitRate)} bps`
              }
            >
              {formatBitRate(summary.format.bitRate, messages.unknown)}
            </span>
          ),
        },
      ]
    : [];

  return (
    <div className={styles.container}>
      {contextHolder}
      <Typography.Paragraph type="secondary" className={styles.intro}>
        {messages.intro}
      </Typography.Paragraph>

      <Card
        size="small"
        title={messages.inputTitle}
        extra={
          <Space wrap>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.txt,application/json,text/plain"
              className={styles.fileInput}
              onChange={(event) => {
                void readFile(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
            <Button
              size="small"
              icon={<UploadOutlined />}
              onClick={() => fileInputRef.current?.click()}
            >
              {messages.openFile}
            </Button>
            <Button
              size="small"
              icon={<FileSearchOutlined />}
              onClick={() => replaceInput(SAMPLE_PROBE_INPUT)}
            >
              {messages.loadSample}
            </Button>
            <Button
              size="small"
              icon={<ClearOutlined />}
              disabled={input === ''}
              onClick={() => replaceInput('')}
            >
              {messages.clear}
            </Button>
          </Space>
        }
      >
        <div className={styles.inputHint}>
          {formatMessage(messages.inputHint, {
            chars: MAX_PROBE_INPUT_CHARS.toLocaleString('en-US'),
            streams: MAX_PROBE_STREAMS.toLocaleString('en-US'),
          })}
        </div>
        <Input.TextArea
          aria-label={messages.inputAria}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder={messages.inputPlaceholder}
          autoSize={{ minRows: 9, maxRows: 20 }}
          spellCheck={false}
          className={styles.editor}
        />
      </Card>

      {isParsing ? (
        <div className={styles.parsing}>
          <Spin size="small" />
          <Typography.Text type="secondary">{messages.parsing}</Typography.Text>
        </div>
      ) : null}
      {workerFallback ? (
        <Alert type="info" showIcon message={messages.workerFallback} />
      ) : null}

      {input.trim() === '' ? (
        <Alert
          type="info"
          showIcon
          message={messages.waitingTitle}
          description={messages.waitingDescription}
        />
      ) : null}

      {parseError !== null && input.trim() !== '' ? (
        <Alert
          type="error"
          showIcon
          message={messages.invalidTitle}
          description={parseError}
        />
      ) : null}

      {parsed && !parsed.ok && input.trim() !== '' ? (
        <Alert
          type="error"
          showIcon
          message={
            parsed.code === 'input-limit'
              ? messages.inputLimitTitle
              : parsed.code === 'stream-limit'
                ? messages.streamLimitTitle
                : messages.invalidTitle
          }
          description={
            parsed.code === 'invalid-root'
              ? messages.invalidRoot
              : parsed.code === 'input-limit'
                ? formatMessage(messages.inputLimitDescription, {
                    chars: MAX_PROBE_INPUT_CHARS.toLocaleString('en-US'),
                  })
                : parsed.code === 'stream-limit'
                  ? formatMessage(messages.streamLimitDescription, {
                      streams: MAX_PROBE_STREAMS.toLocaleString('en-US'),
                    })
                  : parsed.error
          }
        />
      ) : null}

      {summary ? (
        <>
          {summary.streams.length === 0 ? (
            <Alert
              type="warning"
              showIcon
              message={messages.emptyStreamsTitle}
              description={messages.emptyStreamsDescription}
            />
          ) : null}

          <Card size="small" title={messages.formatTitle}>
            <Descriptions
              size="small"
              bordered
              column={{ xs: 1, sm: 2, lg: 3 }}
              items={formatItems}
            />
            <div className={styles.formatTags}>
              <span className={styles.metaLabel}>{messages.formatTags}</span>
              <TagsView
                tags={summary.format.tags}
                emptyText={messages.noTags}
                missingText={messages.unknown}
              />
            </div>
          </Card>

          <Card size="small" title={messages.filterTitle}>
            <div className={styles.filterBar}>
              <Select
                aria-label={messages.allTypes}
                value={effectiveType}
                onChange={setTypeFilter}
                className={styles.typeSelect}
                options={[
                  {
                    value: ALL_STREAM_TYPES,
                    label: `${messages.allTypes} (${streams.length})`,
                  },
                  ...[...typeCounts.entries()].map(([type, count]) => ({
                    value: type,
                    label: `${typeLabel(type)} (${count})`,
                  })),
                ]}
              />
              <Input.Search
                aria-label={messages.searchPlaceholder}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={messages.searchPlaceholder}
                allowClear
                className={styles.searchInput}
              />
              <Button size="small" onClick={resetFilters}>
                {messages.resetFilters}
              </Button>
            </div>
            <div className={styles.exportBar}>
              <Typography.Text type="secondary">
                {messages.filteredCount} {filteredStreams.length} /{' '}
                {messages.totalCount} {streams.length} {messages.streamsUnit}
              </Typography.Text>
              <Space wrap>
                <Button
                  size="small"
                  icon={<CopyOutlined />}
                  onClick={() =>
                    void copy(
                      summaryToJson(summary, filteredStreams),
                      messages.copyJsonSuccess,
                    )
                  }
                >
                  {messages.copyJson}
                </Button>
                <Button
                  size="small"
                  icon={<CopyOutlined />}
                  onClick={() =>
                    void copy(
                      streamsToCsv(filteredStreams, messages.unknown),
                      `${messages.copyCsvSuccess}${filteredStreams.length}`,
                    )
                  }
                >
                  {messages.copyCsv}
                </Button>
              </Space>
            </div>
            <Typography.Text type="secondary" className={styles.exportScope}>
              {messages.exportScope}
            </Typography.Text>
            {filteredStreams.length > PROBE_STREAM_RENDER_LIMIT ? (
              <Alert
                className={styles.renderLimitAlert}
                type="warning"
                showIcon
                message={formatMessage(messages.renderLimit, {
                  count: PROBE_STREAM_RENDER_LIMIT,
                  total: filteredStreams.length,
                })}
              />
            ) : null}
          </Card>

          {groups.length === 0 ? (
            <Card size="small">
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  streams.length === 0
                    ? messages.noStreams
                    : messages.noMatchingStreams
                }
              />
            </Card>
          ) : null}

          {visibleGroups.map((group) => (
            <Card
              size="small"
              key={group.type}
              title={
                <Space size={8}>
                  <Tag color={TYPE_COLORS[group.type] ?? 'default'}>
                    {typeLabel(group.type)}
                  </Tag>
                  <span>{group.type}</span>
                </Space>
              }
              extra={<Tag>{group.totalStreams}</Tag>}
            >
              <div className={styles.streamList}>
                {group.streams.map((stream) => (
                  <StreamCard
                    key={stream.id}
                    stream={stream}
                    messages={messages}
                  />
                ))}
              </div>
            </Card>
          ))}
        </>
      ) : null}
    </div>
  );
}
