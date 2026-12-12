/** SDP 解析与生成工具的静态样例、选项与文案 */

/** 解析方向默认 SDP 样例（含 BUNDLE、ICE、DTLS 指纹的 WebRTC offer） */
export const DEFAULT_SDP = `v=0
o=- 3883943731 1 IN IP4 192.0.2.10
s=-
t=0 0
a=group:BUNDLE 0 1
m=audio 49170 UDP/TLS/RTP/SAVPF 111 103
c=IN IP4 192.0.2.10
a=ice-ufrag:EsAw
a=ice-pwd:P2uYro0UCOQ4zxjKXaWCBui1
a=fingerprint:sha-256 11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00
a=setup:actpass
a=mid:0
a=rtcp-mux
a=sendrecv
a=rtpmap:111 opus/48000/2
a=rtpmap:103 ISAC/16000
m=video 51372 UDP/TLS/RTP/SAVPF 96
c=IN IP4 192.0.2.10
a=ice-ufrag:EsAw
a=ice-pwd:P2uYro0UCOQ4zxjKXaWCBui1
a=fingerprint:sha-256 11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00
a=setup:actpass
a=mid:1
a=rtcp-mux
a=sendrecv
a=rtpmap:96 VP8/90000
a=fmtp:96 max-fs=12288`;

/** offer/answer 比对标签页的默认 answer 样例（拒绝视频、保留 opus） */
export const DEFAULT_ANSWER = `v=0
o=- 3883943731 2 IN IP4 192.0.2.20
s=-
t=0 0
a=group:BUNDLE 0 1
m=audio 49200 UDP/TLS/RTP/SAVPF 111
c=IN IP4 192.0.2.20
a=ice-ufrag:EsAw
a=ice-pwd:P2uYro0UCOQ4zxjKXaWCBui1
a=fingerprint:sha-256 AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99
a=setup:active
a=mid:0
a=rtcp-mux
a=sendrecv
a=rtpmap:111 opus/48000/2
m=video 0 UDP/TLS/RTP/SAVPF 96
c=IN IP4 192.0.2.20
a=mid:1
a=sendonly
a=rtpmap:96 VP8/90000`;

/** 输入框占位提示 */
export const SDP_PLACEHOLDER = '粘贴 SDP 文本（RFC 8866 行式 type=value，支持 \\n 或 \\r\\n 换行）';

/** 传输协议选项（值对应 SdpGenerationConfig.MediaSpec.transport） */
export const TRANSPORT_OPTIONS: ReadonlyArray<{ label: string; value: 'UDP' | 'SRTP' | 'DTLS-SRTP' }> = [
  { label: 'UDP（RTP/AVP，明文）', value: 'UDP' },
  { label: 'SRTP（RTP/SAVP）', value: 'SRTP' },
  { label: 'DTLS-SRTP（WebRTC，UDP/TLS/RTP/SAVPF）', value: 'DTLS-SRTP' },
];

/** 媒体方向选项 */
export const DIRECTION_OPTIONS: ReadonlyArray<{ label: string; value: 'sendrecv' | 'sendonly' | 'recvonly' | 'inactive' }> = [
  { label: 'sendrecv（双向）', value: 'sendrecv' },
  { label: 'sendonly（仅发送）', value: 'sendonly' },
  { label: 'recvonly（仅接收）', value: 'recvonly' },
  { label: 'inactive（停用）', value: 'inactive' },
];

/** 生成器的 codec 预设 */
export const CODEC_PRESETS: ReadonlyArray<{
  label: string;
  mediaType: 'audio' | 'video';
  payloadType: number;
  name: string;
  clockRate: number;
  channels: number | null;
  fmtp: string | null;
}> = [
  { label: 'Opus（111）', mediaType: 'audio', payloadType: 111, name: 'opus', clockRate: 48000, channels: 2, fmtp: 'minptime=10;useinbandfec=1' },
  { label: 'PCMU（0）', mediaType: 'audio', payloadType: 0, name: 'PCMU', clockRate: 8000, channels: 1, fmtp: null },
  { label: 'VP8（96）', mediaType: 'video', payloadType: 96, name: 'VP8', clockRate: 90000, channels: null, fmtp: 'max-fs=12288' },
  { label: 'H.264（102）', mediaType: 'video', payloadType: 102, name: 'H264', clockRate: 90000, channels: null, fmtp: 'level-asymmetry-allowed=1;packetization-mode=1' },
];

/** 生成器默认配置 */
export const DEFAULT_GENERATION_CONFIG = {
  username: '-',
  sessionId: '3883943731',
  sessionVersion: '1',
  connectionAddress: '192.0.2.10',
  iceUfrag: 'EsAw',
  icePwd: 'P2uYro0UCOQ4zxjKXaWCBui1',
  dtlsFingerprint:
    'sha-256 11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00',
  bundle: true,
  rtcpMux: true,
};
