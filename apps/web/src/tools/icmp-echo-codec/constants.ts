import type { IcmpBuildInput } from './utils/icmp';

/** 已知校验和的 Echo Request：identifier=0x1234，sequence=1，payload="abc"。 */
export const SAMPLE_ECHO_REQUEST = '08 00 21 68 12 34 00 01 61 62 63';

/** 已知校验和的 Echo Reply：除 Type 与 Checksum 外与 Request 相同。 */
export const SAMPLE_ECHO_REPLY = '00 00 29 68 12 34 00 01 61 62 63';

export const ECHO_SAMPLES = [
  { label: 'Echo Request', hex: SAMPLE_ECHO_REQUEST },
  { label: 'Echo Reply', hex: SAMPLE_ECHO_REPLY },
];

export const DEFAULT_BUILD: IcmpBuildInput = {
  type: 8,
  code: 0,
  identifier: 0x1234,
  sequence: 1,
  payloadHex: '61 62 63',
  autoChecksum: true,
};
