/**
 * SDP（Session Description Protocol，RFC 8866）纯函数模块。
 *
 * 提供四类确定性能力，均不触碰 DOM / React：
 *   1. parseSdp：把行式 `type=value` 文本解析为会话级字段与媒体段（m= 分段）；
 *   2. validateSdp：按 RFC 8866 校验必填行、行顺序、协议与端口，并针对
 *      WebRTC（ICE / DTLS-SRTP / bundle / rtcp-mux）给出兼容性提示；
 *   3. generateSdp：按结构化配置输出符合 RFC 8866 行序的 SDP 文本；
 *   4. compareOfferAnswer：对两份 SDP 做 offer/answer 差异比对
 *      （媒体方向、codec 交集、端口协商与传输协议）。
 */

/** 单行解析结果 */
export interface SdpLine {
  /** 行类型（= 左侧单字符），如 v、o、m、a */
  type: string;
  /** 行值（= 右侧原文） */
  value: string;
  /** 原始行号（从 1 开始） */
  lineNumber: number;
}

/** m= 媒体段 */
export interface SdpMedia {
  /** 媒体类型：audio / video / application 等 */
  mediaType: string;
  /** 端口（m= 第二段），拒绝时为 null */
  port: number | null;
  /** 传输协议，如 UDP/TLS/RTP/SAVPF、RTP/AVP */
  protocol: string;
  /** 载荷编号 / 格式列表（m= 其余 token） */
  formats: string[];
  /** 该媒体段内的全部原始行（含 m= 本身） */
  lines: SdpLine[];
  /** a=rtpmap 映射：payload 编号 → codec 描述（如 96 → VP8/90000） */
  payloadNames: Record<string, string>;
  /** a= 属性值集合（不含 rtpmap/fmtp/candidate 等长属性，按名称收集单值属性） */
  attributes: Record<string, string[]>;
  /** ICE candidate 数量 */
  candidateCount: number;
}

/** parseSdp 的结构化结果 */
export interface ParsedSdp {
  /** 会话级原始行（首个 m= 之前） */
  sessionLines: SdpLine[];
  /** 媒体段，按出现顺序 */
  medias: SdpMedia[];
  /** 全部原始行（含空行过滤后） */
  allLines: SdpLine[];
  /** 会话级 a= 属性集合 */
  sessionAttributes: Record<string, string[]>;
}

/** 校验 / 提示级别 */
export type IssueLevel = 'error' | 'warning' | 'info';

/** 单条诊断 */
export interface SdpIssue {
  level: IssueLevel;
  /** 关联行号，会话级问题可能为 null */
  lineNumber: number | null;
  message: string;
}

/** 校验结果 */
export interface ValidationResult {
  valid: boolean;
  issues: SdpIssue[];
  /** WebRTC 兼容性提示（info / warning 级别为主） */
  webrtc: SdpIssue[];
}

/** 生成器的 codec 配置 */
export interface CodecSpec {
  /** payload type 编号 */
  payloadType: number;
  /** codec 名称，如 OPUS、VP8 */
  name: string;
  /** 时钟频率，如 48000、90000 */
  clockRate: number;
  /** 音频声道数，视频留 null */
  channels: number | null;
  /** 可选 a=fmtp 参数原文 */
  fmtp: string | null;
}

/** 生成器的单个媒体配置 */
export interface MediaSpec {
  mediaType: 'audio' | 'video';
  port: number;
  /** 传输协议关键字，映射为标准协议串 */
  transport: 'UDP' | 'SRTP' | 'DTLS-SRTP';
  direction: 'sendrecv' | 'sendonly' | 'recvonly' | 'inactive';
  codecs: CodecSpec[];
}

/** 生成器整体配置 */
export interface SdpGenerationConfig {
  /** o= 用户名 */
  username: string;
  /** o= 会话 ID（数字串） */
  sessionId: string;
  /** o= 会话版本（数字串） */
  sessionVersion: string;
  /** c= 连接地址 */
  connectionAddress: string;
  /** ICE ufrag / password，留空则不输出 ICE 属性 */
  iceUfrag: string;
  icePwd: string;
  /** DTLS 指纹（hash 算法 + 十六进制串），留空则不输出 */
  dtlsFingerprint: string;
  /** 是否写入 a=group:BUNDLE 与各段 a=bundle-only */
  bundle: boolean;
  /** 是否在各媒体段写入 a=rtcp-mux */
  rtcpMux: boolean;
  medias: MediaSpec[];
}

/** offer/answer 单媒体比对结果 */
export interface MediaComparison {
  mediaType: string;
  /** offer 端口 / answer 端口，缺失为 null */
  offerPort: number | null;
  answerPort: number | null;
  /** 协商方向（answer 的方向属性，缺省回退 sendrecv） */
  negotiatedDirection: string;
  /** 双方共同支持的 payload 编号 */
  commonPayloads: string[];
  /** 共同 codec 的可读名称 */
  commonCodecNames: string[];
  /** 传输协议是否一致 */
  protocolMatched: boolean;
  /** answer 是否以端口 0 拒绝该媒体 */
  rejected: boolean;
  notes: string[];
}

/** 传输协议关键字到 SDP 协议串的映射 */
const TRANSPORT_PROTOCOL: Record<MediaSpec['transport'], string> = {
  UDP: 'RTP/AVP',
  SRTP: 'RTP/SAVP',
  'DTLS-SRTP': 'UDP/TLS/RTP/SAVPF',
};

/** RFC 8866 规定的会话级固定行序（出现时必须按此相对顺序） */
const SESSION_ORDER = ['v', 'o', 's', 'i', 'u', 'e', 'p', 'c', 'b', 't', 'r', 'z', 'a'];
/** RFC 8866 规定的媒体段固定行序（m 之后） */
const MEDIA_ORDER = ['m', 'i', 'c', 'b', 'a'];

/** 合法 m= 媒体类型 */
const MEDIA_TYPES = new Set(['audio', 'video', 'text', 'application', 'message']);
/** 常见合法传输协议 */
const KNOWN_PROTOCOLS = new Set([
  'RTP/AVP',
  'RTP/SAVP',
  'RTP/AVPF',
  'RTP/SAVPF',
  'UDP/TLS/RTP/SAVP',
  'UDP/TLS/RTP/SAVPF',
  'TCP/DTLS/RTP/SAVPF',
]);

/**
 * 解析 SDP 文本为结构化对象。
 *
 * @param input - 原始 SDP 文本
 * @returns 分层解析结果
 */
export function parseSdp(input: string): ParsedSdp {
  const allLines: SdpLine[] = [];
  const rawLines = input.split(/\r?\n/);
  rawLines.forEach((raw, index) => {
    const line = raw.trim();
    if (line === '') {
      return;
    }
    const eq = line.indexOf('=');
    if (eq <= 0) {
      return;
    }
    allLines.push({
      type: line.slice(0, eq),
      value: line.slice(eq + 1),
      lineNumber: index + 1,
    });
  });

  const sessionLines: SdpLine[] = [];
  const sessionAttributes: Record<string, string[]> = {};
  const medias: SdpMedia[] = [];
  let current: SdpMedia | null = null;

  for (const line of allLines) {
    if (line.type === 'm') {
      current = buildMedia(line);
      medias.push(current);
      continue;
    }
    if (current === null) {
      sessionLines.push(line);
      if (line.type === 'a') {
        collectAttribute(sessionAttributes, line.value);
      }
    } else {
      current.lines.push(line);
      collectMediaLine(current, line);
    }
  }

  return { sessionLines, medias, allLines, sessionAttributes };
}

/** 由 m= 行构造空媒体段 */
function buildMedia(mLine: SdpLine): SdpMedia {
  const tokens = mLine.value.split(/\s+/);
  const mediaType = tokens[0] ?? '';
  const portToken = tokens[1] ?? '';
  const protocol = tokens[2] ?? '';
  const formats = tokens.slice(3);
  // 端口可能形如 49170 或 49170/2（带复用计数），取斜杠前数字
  const portMatch = portToken.match(/^\d+/);
  const port = portMatch ? Number(portMatch[0]) : null;
  return {
    mediaType,
    port: Number.isNaN(port as number) ? null : port,
    protocol,
    formats,
    lines: [mLine],
    payloadNames: {},
    attributes: {},
    candidateCount: 0,
  };
}

/** 收集会话级 a= 属性 */
function collectAttribute(bucket: Record<string, string[]>, value: string): void {
  const separator = value.search(/[\s:]/);
  const name = separator === -1 ? value : value.slice(0, separator);
  bucket[name] = bucket[name] ?? [];
  bucket[name]?.push(value);
}

/** 把媒体段内的行归类到 rtpmap / 属性 / candidate */
function collectMediaLine(media: SdpMedia, line: SdpLine): void {
  if (line.type !== 'a') {
    return;
  }
  const rtpmapMatch = line.value.match(/^rtpmap:(\d+)\s+(.+)$/);
  if (rtpmapMatch && rtpmapMatch[1] && rtpmapMatch[2]) {
    media.payloadNames[rtpmapMatch[1]] = rtpmapMatch[2];
    return;
  }
  if (line.value.startsWith('candidate')) {
    media.candidateCount += 1;
  }
  collectAttribute(media.attributes, line.value);
}

/**
 * 按 RFC 8866 与 WebRTC 约定校验 SDP。
 *
 * @param input - 原始 SDP 文本
 * @returns 结构合法性结论、规范问题与 WebRTC 兼容性提示
 */
export function validateSdp(input: string): ValidationResult {
  const parsed = parseSdp(input);
  const issues: SdpIssue[] = [];
  const webrtc: SdpIssue[] = [];

  if (parsed.allLines.length === 0) {
    return {
      valid: false,
      issues: [{ level: 'error', lineNumber: null, message: 'SDP 内容为空，请粘贴至少包含 v=/o=/s=/t= 的会话描述' }],
      webrtc,
    };
  }

  validateSessionLevel(parsed, issues);
  validateOrdering(parsed, issues);
  validateMedias(parsed, issues);
  validateWebRtc(parsed, webrtc);

  const valid = !issues.some((issue) => issue.level === 'error');
  return { valid, issues, webrtc };
}

/** 校验会话级必填行与字段形态 */
function validateSessionLevel(parsed: ParsedSdp, issues: SdpIssue[]): void {
  const sessionTypes = new Set(parsed.sessionLines.map((line) => line.type));
  const required: Array<{ type: string; label: string }> = [
    { type: 'v', label: 'v=（协议版本）' },
    { type: 'o', label: 'o=（发起者与会话标识）' },
    { type: 's', label: 's=（会话名）' },
    { type: 't', label: 't=（会话时间）' },
  ];
  for (const item of required) {
    if (!sessionTypes.has(item.type)) {
      issues.push({ level: 'error', lineNumber: null, message: `缺少必填会话级行 ${item.label}` });
    }
  }

  const vLine = parsed.sessionLines.find((line) => line.type === 'v');
  if (vLine && vLine.value.trim() !== '0') {
    issues.push({
      level: 'error',
      lineNumber: vLine.lineNumber,
      message: `v= 协议版本必须为 0，当前为 "${vLine.value.trim()}"`,
    });
  }

  const tLine = parsed.sessionLines.find((line) => line.type === 't');
  if (tLine) {
    const tParts = tLine.value.trim().split(/\s+/);
    const start = tParts[0];
    const stop = tParts[1];
    if (!/^\d+$/.test(start ?? '') || !/^\d+$/.test(stop ?? '')) {
      issues.push({
        level: 'error',
        lineNumber: tLine.lineNumber,
        message: 't= 必须为两个非负整数（开始时间 停止时间）',
      });
    }
  }

  // 会话级或每个媒体段至少需要一处 c=
  const hasSessionConnection = sessionTypes.has('c');
  if (!hasSessionConnection && parsed.medias.length > 0) {
    parsed.medias.forEach((media) => {
      if (!media.lines.some((line) => line.type === 'c')) {
        const mLine = media.lines[0];
        issues.push({
          level: 'error',
          lineNumber: mLine?.lineNumber ?? null,
          message: `媒体段 ${media.mediaType} 缺少 c= 连接数据，且会话级也未提供 c=`,
        });
      }
    });
  }
}

/** 校验会话级与媒体段内的行相对顺序 */
function validateOrdering(parsed: ParsedSdp, issues: SdpIssue[]): void {
  checkOrder(parsed.sessionLines, SESSION_ORDER, '会话级', issues);
  for (const media of parsed.medias) {
    checkOrder(media.lines, MEDIA_ORDER, `媒体段 ${media.mediaType}`, issues);
  }
}

/** 按给定类型顺序检查实际行序，发现逆序即报错（只比较在顺序表中的类型） */
function checkOrder(
  lines: SdpLine[],
  order: string[],
  scope: string,
  issues: SdpIssue[],
): void {
  let seenMaxIndex = -1;
  let seenLine: SdpLine | null = null;
  for (const line of lines) {
    const index = order.indexOf(line.type);
    if (index === -1) {
      continue;
    }
    if (index < seenMaxIndex) {
      issues.push({
        level: 'error',
        lineNumber: line.lineNumber,
        message: `${scope} 行顺序错误：${line.type}= 出现在 ${seenLine?.type ?? ''}= 之后，RFC 8866 要求按固定顺序排列`,
      });
      return;
    }
    seenMaxIndex = index;
    seenLine = line;
  }
}

/** 校验各媒体段的类型、端口、协议与 payload 引用 */
function validateMedias(parsed: ParsedSdp, issues: SdpIssue[]): void {
  if (parsed.medias.length === 0) {
    issues.push({ level: 'warning', lineNumber: null, message: 'SDP 不包含任何 m= 媒体段，仅描述了会话元数据' });
    return;
  }

  for (const media of parsed.medias) {
    const mLine = media.lines[0];
    if (!MEDIA_TYPES.has(media.mediaType)) {
      issues.push({
        level: 'error',
        lineNumber: mLine?.lineNumber ?? null,
        message: `未知媒体类型 "${media.mediaType}"，合法值为 audio / video / text / application / message`,
      });
    }
    if (media.port === null) {
      issues.push({
        level: 'error',
        lineNumber: mLine?.lineNumber ?? null,
        message: `媒体段 ${media.mediaType} 的 m= 端口不是合法数字`,
      });
    } else if (media.port < 0 || media.port > 65535) {
      issues.push({
        level: 'error',
        lineNumber: mLine?.lineNumber ?? null,
        message: `媒体段 ${media.mediaType} 端口 ${media.port} 超出 0–65535 范围`,
      });
    }
    if (!KNOWN_PROTOCOLS.has(media.protocol)) {
      issues.push({
        level: 'warning',
        lineNumber: mLine?.lineNumber ?? null,
        message: `媒体段 ${media.mediaType} 使用了非常见传输协议 "${media.protocol}"，请确认对端支持`,
      });
    }
    if (media.formats.length === 0) {
      issues.push({
        level: 'error',
        lineNumber: mLine?.lineNumber ?? null,
        message: `媒体段 ${media.mediaType} 的 m= 缺少 payload / 格式列表`,
      });
    }

    // 动态 payload（96–127）应有对应 rtpmap；rtpmap 编号应在 m= 列表中
    const rtpmapPayloads = new Set(Object.keys(media.payloadNames));
    for (const payload of media.formats) {
      const numeric = Number(payload);
      if (numeric >= 96 && numeric <= 127 && !rtpmapPayloads.has(payload)) {
        issues.push({
          level: 'warning',
          lineNumber: mLine?.lineNumber ?? null,
          message: `动态 payload ${payload} 缺少对应的 a=rtpmap 描述`,
        });
      }
    }
    for (const payload of rtpmapPayloads) {
      if (!media.formats.includes(payload)) {
        issues.push({
          level: 'warning',
          lineNumber: mLine?.lineNumber ?? null,
          message: `a=rtpmap 引用的 payload ${payload} 未出现在 m= 格式列表中`,
        });
      }
    }

    // fmtp 编号应在 m= 列表中
    for (const line of media.lines) {
      const fmtpMatch = line.type === 'a' ? line.value.match(/^fmtp:(\d+)/) : null;
      if (fmtpMatch && fmtpMatch[1] && !media.formats.includes(fmtpMatch[1])) {
        issues.push({
          level: 'warning',
          lineNumber: line.lineNumber,
          message: `a=fmtp 引用的 payload ${fmtpMatch[1]} 未出现在 m= 格式列表中`,
        });
      }
    }
  }
}

/** 针对 WebRTC（RFC 8826 / 8827 / 8843 等）的兼容性检查 */
function validateWebRtc(parsed: ParsedSdp, webrtc: SdpIssue[]): void {
  const hasGroupBundle =
    (parsed.sessionAttributes['group'] ?? []).some((value) => value.includes('BUNDLE')) ||
    parsed.medias.some((media) => (media.attributes['group'] ?? []).some((v) => v.includes('BUNDLE')));
  if (!hasGroupBundle && parsed.medias.length > 1) {
    webrtc.push({
      level: 'info',
      lineNumber: null,
      message: '未发现 a=group:BUNDLE：WebRTC 推荐通过 BUNDLE 在同一传输上复用多路媒体，减少连接数',
    });
  }

  for (const media of parsed.medias) {
    const mLine = media.lines[0];
    const ref = mLine?.lineNumber ?? null;
    const isDtls = media.protocol.includes('TLS') || media.protocol.includes('SAVP');

    if (!media.attributes['ice-ufrag']) {
      webrtc.push({ level: 'warning', lineNumber: ref, message: `媒体 ${media.mediaType} 缺少 a=ice-ufrag，ICE 代理无法进行连通性检查` });
    }
    if (!media.attributes['ice-pwd']) {
      webrtc.push({ level: 'warning', lineNumber: ref, message: `媒体 ${media.mediaType} 缺少 a=ice-pwd，ICE 代理无法进行连通性检查` });
    }
    if (media.candidateCount === 0) {
      webrtc.push({ level: 'info', lineNumber: ref, message: `媒体 ${media.mediaType} 无 a=candidate（trickle ICE 场景可在后续单独交换候选）` });
    }
    if (isDtls && !media.attributes['fingerprint']) {
      webrtc.push({ level: 'warning', lineNumber: ref, message: `媒体 ${media.mediaType} 使用安全传输协议但缺少 a=fingerprint，DTLS 握手将无法验证身份` });
    }
    if (isDtls && !media.attributes['setup']) {
      webrtc.push({ level: 'info', lineNumber: ref, message: `媒体 ${media.mediaType} 缺少 a=setup（actpass / active / passive），DTLS 角色未声明` });
    }
    if (!media.attributes['rtcp-mux'] && (media.mediaType === 'audio' || media.mediaType === 'video')) {
      webrtc.push({ level: 'info', lineNumber: ref, message: `媒体 ${media.mediaType} 未启用 a=rtcp-mux，RTCP 将占用独立端口（WebRTC 普遍要求复用）` });
    }
    if (!media.attributes['mid'] && parsed.medias.length > 1) {
      webrtc.push({ level: 'info', lineNumber: ref, message: `媒体 ${media.mediaType} 缺少 a=mid，BUNDLE 协商依赖稳定的媒体标识` });
    }
  }
}

/**
 * 依据配置生成符合 RFC 8866 行序的 SDP 文本。
 *
 * @param config - 会话与媒体配置
 * @returns SDP 文本（CRLF 换行）
 */
export function generateSdp(config: SdpGenerationConfig): string {
  const lines: string[] = [];
  lines.push('v=0');
  lines.push(
    `o=${config.username} ${config.sessionId} ${config.sessionVersion} IN IP4 ${config.connectionAddress}`,
  );
  lines.push('s=-');
  lines.push(`t=0 0`);
  if (config.bundle && config.medias.length > 0) {
    lines.push(`a=group:BUNDLE ${config.medias.map((_, index) => index).join(' ')}`);
  }

  config.medias.forEach((media, index) => {
    const protocol = TRANSPORT_PROTOCOL[media.transport];
    const payloads = media.codecs.map((codec) => String(codec.payloadType)).join(' ');
    lines.push(`m=${media.mediaType} ${media.port} ${protocol} ${payloads}`);
    lines.push(`c=IN IP4 ${config.connectionAddress}`);
    if (config.iceUfrag) {
      lines.push(`a=ice-ufrag:${config.iceUfrag}`);
    }
    if (config.icePwd) {
      lines.push(`a=ice-pwd:${config.icePwd}`);
    }
    if (config.dtlsFingerprint) {
      lines.push(`a=fingerprint:${config.dtlsFingerprint}`);
      lines.push('a=setup:actpass');
    }
    if (config.bundle) {
      lines.push(`a=mid:${index}`);
      if (index > 0) {
        lines.push('a=bundle-only');
      }
    }
    if (config.rtcpMux && (media.mediaType === 'audio' || media.mediaType === 'video')) {
      lines.push('a=rtcp-mux');
    }
    lines.push(`a=${media.direction}`);
    for (const codec of media.codecs) {
      const channelPart = codec.channels === null ? '' : `/${codec.channels}`;
      lines.push(`a=rtpmap:${codec.payloadType} ${codec.name}/${codec.clockRate}${channelPart}`);
      if (codec.fmtp) {
        lines.push(`a=fmtp:${codec.payloadType} ${codec.fmtp}`);
      }
    }
  });

  return lines.join('\r\n');
}

/**
 * 对 offer / answer 两份 SDP 做协商比对。
 *
 * @param offerText - offer 方 SDP
 * @param answerText - answer 方 SDP
 * @returns 逐媒体的协商结果与整体备注
 */
export function compareOfferAnswer(
  offerText: string,
  answerText: string,
): { comparisons: MediaComparison[]; notes: string[] } {
  const offer = parseSdp(offerText);
  const answer = parseSdp(answerText);
  const notes: string[] = [];
  const comparisons: MediaComparison[] = [];

  for (const offerMedia of offer.medias) {
    const answerMedia = answer.medias.find((candidate) => candidate.mediaType === offerMedia.mediaType);
    if (!answerMedia) {
      comparisons.push({
        mediaType: offerMedia.mediaType,
        offerPort: offerMedia.port,
        answerPort: null,
        negotiatedDirection: '（缺失）',
        commonPayloads: [],
        commonCodecNames: [],
        protocolMatched: false,
        rejected: true,
        notes: ['answer 中未找到同类型媒体段，视为拒绝该媒体'],
      });
      continue;
    }

    const commonPayloads = offerMedia.formats.filter((payload) =>
      answerMedia.formats.includes(payload),
    );
    const commonCodecNames = commonPayloads.map(
      (payload) =>
        offerMedia.payloadNames[payload] ??
        answerMedia.payloadNames[payload] ??
        `PT ${payload}`,
    );
    const direction = answerMedia.attributes['direction']?.[0] ?? readDirection(answerMedia);
    const rejected = answerMedia.port === 0;
    const mediaNotes: string[] = [];

    if (commonPayloads.length === 0) {
      mediaNotes.push('双方 m= 格式列表无交集，缺少可协商的共同 payload / codec');
    }
    if (offerMedia.protocol !== answerMedia.protocol) {
      mediaNotes.push(
        `传输协议不一致：offer=${offerMedia.protocol}，answer=${answerMedia.protocol}`,
      );
    }
    if (rejected) {
      mediaNotes.push('answer 端口为 0，明确拒绝该媒体（RFC 8866 端口拒绝语义）');
    }

    comparisons.push({
      mediaType: offerMedia.mediaType,
      offerPort: offerMedia.port,
      answerPort: answerMedia.port,
      negotiatedDirection: direction,
      commonPayloads,
      commonCodecNames,
      protocolMatched: offerMedia.protocol === answerMedia.protocol,
      rejected,
      notes: mediaNotes,
    });
  }

  if (answer.medias.length > offer.medias.length) {
    notes.push('answer 含比 offer 更多的媒体段；RFC 3264 规定 answer 不得新增 offer 中不存在的媒体流');
  }
  if (comparisons.every((item) => item.rejected)) {
    notes.push('全部媒体均被拒绝，本次协商未建立任何媒体会话');
  }

  return { comparisons, notes };
}

/** 从媒体段的 a=sendrecv 等属性读取方向，缺省为 sendrecv */
function readDirection(media: SdpMedia): string {
  const directions = ['sendrecv', 'sendonly', 'recvonly', 'inactive'];
  for (const direction of directions) {
    if (media.attributes[direction]) {
      return direction;
    }
  }
  return 'sendrecv（缺省）';
}
