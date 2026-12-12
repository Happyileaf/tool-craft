import { describe, expect, it } from 'vitest';
import {
  compareOfferAnswer,
  generateSdp,
  parseSdp,
  validateSdp,
  type SdpGenerationConfig,
} from './sdp';

const WEBRTC_OFFER = `v=0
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

const MINIMAL_SDP = `v=0
o=alice 2890844526 2890844526 IN IP4 192.0.2.5
s=Session
t=0 0
m=audio 49170 RTP/AVP 0
c=IN IP4 192.0.2.5
a=sendrecv`;

describe('parseSdp', () => {
  it('按 m= 行会话级与媒体段分层', () => {
    const parsed = parseSdp(WEBRTC_OFFER);
    expect(parsed.medias).toHaveLength(2);
    expect(parsed.medias[0]?.mediaType).toBe('audio');
    expect(parsed.medias[1]?.mediaType).toBe('video');
    expect(parsed.sessionLines.some((line) => line.type === 'o')).toBe(true);
  });

  it('解析端口、协议与格式列表', () => {
    const parsed = parseSdp(WEBRTC_OFFER);
    const audio = parsed.medias[0];
    expect(audio?.port).toBe(49170);
    expect(audio?.protocol).toBe('UDP/TLS/RTP/SAVPF');
    expect(audio?.formats).toEqual(['111', '103']);
  });

  it('提取 rtpmap 与 candidate 计数', () => {
    const withCandidate = `${MINIMAL_SDP}\na=candidate:1 1 UDP 2122252543 192.0.2.5 49170 typ host`;
    const parsed = parseSdp(withCandidate);
    expect(parsed.medias[0]?.candidateCount).toBe(1);
    const video = parseSdp(WEBRTC_OFFER).medias[1];
    expect(video?.payloadNames['96']).toBe('VP8/90000');
  });

  it('忽略空行与不含等号的非法行', () => {
    const parsed = parseSdp(`v=0\n\ngarbage\no=- 1 1 IN IP4 0.0.0.0`);
    expect(parsed.allLines.map((line) => line.type)).toEqual(['v', 'o']);
  });

  it('收集会话级 group 属性', () => {
    const parsed = parseSdp(WEBRTC_OFFER);
    expect(parsed.sessionAttributes['group']?.[0]).toContain('BUNDLE');
  });
});

describe('validateSdp', () => {
  it('完整 WebRTC offer 无 error 级问题', () => {
    const result = validateSdp(WEBRTC_OFFER);
    expect(result.valid).toBe(true);
    expect(result.issues.filter((issue) => issue.level === 'error')).toHaveLength(0);
  });

  it('空内容直接判定非法', () => {
    const result = validateSdp('   \n  ');
    expect(result.valid).toBe(false);
    expect(result.issues[0]?.message).toContain('为空');
  });

  it('缺少必填会话级行时报错', () => {
    const result = validateSdp('v=0\ns=-');
    expect(result.valid).toBe(false);
    expect(result.issues.some((i) => i.message.includes('o='))).toBe(true);
    expect(result.issues.some((i) => i.message.includes('t='))).toBe(true);
  });

  it('v= 非 0 时报错', () => {
    const result = validateSdp(MINIMAL_SDP.replace('v=0', 'v=1'));
    expect(result.issues.some((i) => i.message.includes('协议版本必须为 0'))).toBe(true);
  });

  it('端口越界与未知媒体类型报错', () => {
    const bad = MINIMAL_SDP.replace('m=audio 49170 RTP/AVP 0', 'm=hologram 70000 RTP/AVP 0');
    const result = validateSdp(bad);
    expect(result.issues.some((i) => i.message.includes('未知媒体类型'))).toBe(true);
    expect(result.issues.some((i) => i.message.includes('65535'))).toBe(true);
  });

  it('动态 payload 缺少 rtpmap 给出 warning', () => {
    const sdp = MINIMAL_SDP.replace('RTP/AVP 0', 'RTP/AVP 96');
    const result = validateSdp(sdp);
    expect(result.issues.some((i) => i.level === 'warning' && i.message.includes('rtpmap'))).toBe(true);
  });

  it('行顺序错误被识别', () => {
    const reordered = `o=- 1 1 IN IP4 0.0.0.0
v=0
s=-
t=0 0
m=audio 49170 RTP/AVP 0
c=IN IP4 192.0.2.5`;
    const result = validateSdp(reordered);
    expect(result.issues.some((i) => i.message.includes('行顺序错误'))).toBe(true);
  });

  it('缺少连接数据时报错', () => {
    const noConnection = `v=0
o=alice 1 1 IN IP4 192.0.2.5
s=Session
t=0 0
m=audio 49170 RTP/AVP 0`;
    const result = validateSdp(noConnection);
    expect(result.issues.some((i) => i.message.includes('c= 连接数据'))).toBe(true);
  });

  it('WebRTC 检查识别 ICE / DTLS / rtcp-mux 缺失', () => {
    const result = validateSdp(MINIMAL_SDP);
    const messages = result.webrtc.map((issue) => issue.message).join(' ');
    expect(messages).toContain('ice-ufrag');
    expect(messages).toContain('ice-pwd');
    expect(messages).toContain('rtcp-mux');
  });

  it('完整 WebRTC SDP 不产生 fingerprint 缺失警告', () => {
    const result = validateSdp(WEBRTC_OFFER);
    expect(result.webrtc.some((i) => i.message.includes('fingerprint'))).toBe(false);
  });
});

describe('generateSdp', () => {
  const config: SdpGenerationConfig = {
    username: '-',
    sessionId: '3883943731',
    sessionVersion: '1',
    connectionAddress: '192.0.2.10',
    iceUfrag: 'EsAw',
    icePwd: 'secretpwd',
    dtlsFingerprint: 'sha-256 AA:BB:CC:DD',
    bundle: true,
    rtcpMux: true,
    medias: [
      {
        mediaType: 'audio',
        port: 49170,
        transport: 'DTLS-SRTP',
        direction: 'sendrecv',
        codecs: [
          { payloadType: 111, name: 'opus', clockRate: 48000, channels: 2, fmtp: 'minptime=10' },
        ],
      },
      {
        mediaType: 'video',
        port: 51372,
        transport: 'DTLS-SRTP',
        direction: 'sendonly',
        codecs: [{ payloadType: 96, name: 'VP8', clockRate: 90000, channels: null, fmtp: null }],
      },
    ],
  };

  it('输出含 RFC 8866 必备行且 v= 在首行', () => {
    const sdp = generateSdp(config);
    const lines = sdp.split('\r\n');
    expect(lines[0]).toBe('v=0');
    expect(lines).toContain('s=-');
    expect(lines).toContain('t=0 0');
    expect(lines.some((line) => line.startsWith('o=- 3883943731 1 IN IP4'))).toBe(true);
  });

  it('映射 DTLS-SRTP 协议并输出 BUNDLE / mid / rtcp-mux', () => {
    const sdp = generateSdp(config);
    expect(sdp).toContain('m=audio 49170 UDP/TLS/RTP/SAVPF 111');
    expect(sdp).toContain('a=group:BUNDLE 0 1');
    expect(sdp).toContain('a=mid:1');
    expect(sdp).toContain('a=bundle-only');
    expect(sdp).toContain('a=rtcp-mux');
  });

  it('写出 rtpmap（含 /2 声道）与 fmtp，视频无声道后缀', () => {
    const sdp = generateSdp(config);
    expect(sdp).toContain('a=rtpmap:111 opus/48000/2');
    expect(sdp).toContain('a=fmtp:111 minptime=10');
    expect(sdp).toContain('a=rtpmap:96 VP8/90000');
    expect(sdp).not.toContain('a=rtpmap:96 VP8/90000/');
  });

  it('生成结果可被 parseSdp 重新解析且通过校验', () => {
    const sdp = generateSdp(config);
    const parsed = parseSdp(sdp);
    expect(parsed.medias).toHaveLength(2);
    expect(validateSdp(sdp).valid).toBe(true);
  });

  it('关闭 bundle / ICE / DTLS 时不输出对应属性', () => {
    const plain: SdpGenerationConfig = {
      ...config,
      iceUfrag: '',
      icePwd: '',
      dtlsFingerprint: '',
      bundle: false,
      rtcpMux: false,
      medias: [
        {
          mediaType: 'audio',
          port: 5004,
          transport: 'UDP',
          direction: 'recvonly',
          codecs: [{ payloadType: 0, name: 'PCMU', clockRate: 8000, channels: 1, fmtp: null }],
        },
      ],
    };
    const sdp = generateSdp(plain);
    expect(sdp).toContain('m=audio 5004 RTP/AVP 0');
    expect(sdp).not.toContain('ice-ufrag');
    expect(sdp).not.toContain('fingerprint');
    expect(sdp).not.toContain('BUNDLE');
    expect(sdp).toContain('a=recvonly');
  });
});

describe('compareOfferAnswer', () => {
  const answer = `v=0
o=- 3883943731 2 IN IP4 192.0.2.20
s=-
t=0 0
a=group:BUNDLE 0 1
m=audio 49200 UDP/TLS/RTP/SAVPF 111
c=IN IP4 192.0.2.20
a=mid:0
a=sendrecv
a=rtpmap:111 opus/48000/2
m=video 0 UDP/TLS/RTP/SAVPF 96
c=IN IP4 192.0.2.20
a=mid:1
a=sendonly
a=rtpmap:96 VP8/90000`;

  it('计算共同 payload 与 codec 名称', () => {
    const { comparisons } = compareOfferAnswer(WEBRTC_OFFER, answer);
    const audio = comparisons.find((c) => c.mediaType === 'audio');
    expect(audio?.commonPayloads).toEqual(['111']);
    expect(audio?.commonCodecNames[0]).toContain('opus');
    expect(audio?.rejected).toBe(false);
    expect(audio?.protocolMatched).toBe(true);
  });

  it('answer 端口 0 标记为拒绝', () => {
    const { comparisons } = compareOfferAnswer(WEBRTC_OFFER, answer);
    const video = comparisons.find((c) => c.mediaType === 'video');
    expect(video?.rejected).toBe(true);
    expect(video?.answerPort).toBe(0);
    expect(video?.negotiatedDirection).toBe('sendonly');
  });

  it('answer 缺失媒体段时给出拒绝备注', () => {
    const audioOnly = `v=0
o=- 1 2 IN IP4 192.0.2.20
s=-
t=0 0
m=audio 49200 RTP/AVP 0
c=IN IP4 192.0.2.20`;
    const { comparisons } = compareOfferAnswer(WEBRTC_OFFER, audioOnly);
    const video = comparisons.find((c) => c.mediaType === 'video');
    expect(video?.rejected).toBe(true);
    expect(video?.notes[0]).toContain('未找到');
  });

  it('协议不一致时记录备注', () => {
    const udpAnswer = answer.replace('UDP/TLS/RTP/SAVPF 111', 'RTP/AVP 111');
    const { comparisons } = compareOfferAnswer(WEBRTC_OFFER, udpAnswer);
    const audio = comparisons.find((c) => c.mediaType === 'audio');
    expect(audio?.protocolMatched).toBe(false);
    expect(audio?.notes.join(' ')).toContain('传输协议不一致');
  });

  it('无共同 codec 时提示空交集', () => {
    const incompatible = answer
      .replace('UDP/TLS/RTP/SAVPF 111', 'UDP/TLS/RTP/SAVPF 120')
      .replace('a=rtpmap:111 opus/48000/2', 'a=rtpmap:120 L16/16000/2');
    const { comparisons } = compareOfferAnswer(WEBRTC_OFFER, incompatible);
    const audio = comparisons.find((c) => c.mediaType === 'audio');
    expect(audio?.commonPayloads).toHaveLength(0);
    expect(audio?.notes.join(' ')).toContain('无交集');
  });
});
