import { describe, expect, it } from "vitest";
import {
  V1_BASES,
  bytesToHex,
  decodeBase32,
  decodeBase58Btc,
  decodeVarInt,
  encodeBase32,
  encodeBase58Btc,
  encodeVarInt,
  encodeV1Base,
  formatCode,
  hexToBytes,
  normalizeCidBytes,
  parseCid,
  toV0,
  toV1Bytes,
  type ParsedCid,
} from "./cid";

const V0 = "QmYwAPJzv5CZsnA625s3Xf2nemtYgPpHdWEz79ojWnPbdG";
const V0_MH =
  "12209d6c2be50f706953479ab9df2ce3edca90b68053c00b3004b7f0accbe1e8eedf";
const V1 = "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi";
const V1_RAW =
  "01701220c3c4733ec8affd06cf9e9ff50ffc6bcd2ec85a6170004bb709669c31de94391a";
const V1_DIGEST =
  "c3c4733ec8affd06cf9e9ff50ffc6bcd2ec85a6170004bb709669c31de94391a";

function parseOk(input: string): ParsedCid {
  const result = parseCid(input);
  expect(result.error, result.error ?? undefined).toBeNull();
  expect(result.cid).not.toBeNull();
  return result.cid as ParsedCid;
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((total, part) => total + part.length, 0);
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

function makeV1(
  codec: bigint | number,
  hashCode: bigint | number,
  digest: Uint8Array,
  declaredLength?: bigint | number,
): string {
  const bytes = concat(
    Uint8Array.from([1]),
    encodeVarInt(codec),
    encodeVarInt(hashCode),
    encodeVarInt(declaredLength ?? digest.length),
    digest,
  );
  return `f${bytesToHex(bytes)}`;
}

describe("CIDv0 已知向量", () => {
  it("精确解析 Qm 样本的隐式 base58btc、dag-pb 与 SHA-256 multihash", () => {
    const cid = parseOk(V0);

    expect(cid.version).toBe(0);
    expect(cid.multibase).toEqual({
      prefix: null,
      name: "base58btc",
      implicit: true,
    });
    expect(cid.codec).toMatchObject({
      code: BigInt(0x70),
      name: "dag-pb",
      known: true,
    });
    expect(cid.multihash).toMatchObject({
      code: BigInt(0x12),
      name: "sha2-256",
      known: true,
      length: 32,
      digestHex: V0_MH.slice(4),
    });
    expect(bytesToHex(cid.multihash.digest)).toBe(V0_MH.slice(4));
    expect(bytesToHex(cid.multihash.bytes)).toBe(V0_MH);
    expect(bytesToHex(cid.bytes)).toBe(V0_MH);
    expect(bytesToHex(normalizeCidBytes(`  ${V0}\n`))).toBe(V0_MH);
    expect(encodeBase58Btc(cid.bytes)).toBe(V0);
  });
});

describe("CIDv1 已知向量与 multicodec 映射", () => {
  it("精确解析官方常见 base32lower 样本", () => {
    const cid = parseOk(V1);

    expect(cid.version).toBe(1);
    expect(cid.multibase).toEqual({
      prefix: "b",
      name: "base32lower",
      implicit: false,
    });
    expect(cid.codec).toMatchObject({
      code: BigInt(0x70),
      name: "dag-pb",
      known: true,
    });
    expect(cid.multihash).toMatchObject({
      code: BigInt(0x12),
      name: "sha2-256",
      known: true,
      length: 32,
      digestHex: V1_DIGEST,
    });
    expect(bytesToHex(cid.bytes)).toBe(V1_RAW);
    expect(bytesToHex(cid.multihash.bytes)).toBe(`1220${V1_DIGEST}`);
    expect(cid.multihash.digest).toHaveLength(32);
  });

  it.each([
    [0x55, "raw"],
    [0x70, "dag-pb"],
    [0x71, "dag-cbor"],
    [0x0129, "dag-json"],
  ])("识别 content codec 0x%x => %s", (code, name) => {
    const cid = parseOk(makeV1(code, 0x12, Uint8Array.from([0xaa])));
    expect(cid.codec.code).toBe(BigInt(code));
    expect(cid.codec.name).toBe(name);
    expect(cid.codec.known).toBe(true);
  });

  it.each([
    [0x00, "identity"],
    [0x12, "sha2-256"],
    [0x13, "sha2-512"],
    [0xb220, "blake2b-256"],
  ])("识别 multihash code 0x%x => %s", (code, name) => {
    const cid = parseOk(makeV1(0x55, code, Uint8Array.from([0xbb])));
    expect(cid.multihash.code).toBe(BigInt(code));
    expect(cid.multihash.name).toBe(name);
    expect(cid.multihash.known).toBe(true);
    expect(cid.multihash.length).toBe(1);
    expect(cid.multihash.digestHex).toBe("bb");
  });

  it("未知 codec/hash 显示 code，identity 支持空 digest", () => {
    const cid = parseOk(makeV1(0x1234, 0x9999, new Uint8Array()));
    expect(cid.codec).toMatchObject({
      code: BigInt(0x1234),
      name: "code 0x1234",
      known: false,
    });
    expect(cid.multihash).toMatchObject({
      code: BigInt(0x9999),
      name: "code 0x9999",
      known: false,
      length: 0,
      digestHex: "",
    });
    expect(formatCode(BigInt(0x0129))).toBe("0x0129");
    expect(formatCode(BigInt(0xb220))).toBe("0xb220");
    expect(formatCode(BigInt(0x55))).toBe("0x55");
  });
});

describe("五种 CIDv1 multibase 固定向量与往返", () => {
  const expected = [
    ["base32lower", `b${V1.slice(1)}`],
    ["base32upper", `B${V1.slice(1).toUpperCase()}`],
    ["base58btc", "zdj7Wic6KcJAfWz1c9o4M6kq9Lwd5BfbxkVafnrojaaGiSFxM"],
    ["base16lower", `f${V1_RAW}`],
    ["base16upper", `F${V1_RAW.toUpperCase()}`],
  ] as const;

  it.each(expected)("%s 命中独立计算的固定输出", (name, encoded) => {
    const cid = parseOk(encoded);
    expect(cid.multibase.name).toBe(name);
    expect(cid.version).toBe(1);
    expect(bytesToHex(cid.bytes)).toBe(V1_RAW);
    expect(encodeV1Base(cid, name)).toBe(encoded);
    expect(bytesToHex(normalizeCidBytes(encoded))).toBe(V1_RAW);

    for (const base of V1_BASES) {
      const converted = encodeV1Base(cid, base.name);
      const reparsed = parseOk(converted);
      expect(reparsed.multibase.name).toBe(base.name);
      expect(bytesToHex(reparsed.bytes)).toBe(V1_RAW);
      expect(reparsed.multihash.digestHex).toBe(V1_DIGEST);
    }
  });

  it("CIDv0 转换到五种 base 时共享同一份 0170+multihash 字节", () => {
    const cid = parseOk(V0);
    const expectedRaw = `0170${V0_MH}`;
    expect(bytesToHex(toV1Bytes(cid))).toBe(expectedRaw);
    expect(encodeV1Base(cid, "base32lower")).toBe(
      "bafybeie5nqv6kd3qnfjupgvz34woh3oksc3iau6abmyajn7qvtf6d2ho34",
    );
    expect(encodeV1Base(cid, "base32upper")).toBe(
      "BAFYBEIE5NQV6KD3QNFJUPGVZ34WOH3OKSC3IAU6ABMYAJN7QVTF6D2HO34",
    );
    expect(encodeV1Base(cid, "base58btc")).toBe(
      "zdj7Wg2Qkk4mYgAkVU1kppfQ2sMGz5zPwERVpeWmxCQLDxVoC",
    );
    expect(encodeV1Base(cid, "base16lower")).toBe(`f${expectedRaw}`);
    expect(encodeV1Base(cid, "base16upper")).toBe(
      `F${expectedRaw.toUpperCase()}`,
    );
  });
});

describe("CIDv0 ↔ CIDv1 转换条件", () => {
  it("v1 dag-pb + sha2-256/32 可无损回到对应 v0", () => {
    expect(toV0(parseOk(V1))).toEqual({
      value: "QmbWqxBEKC3P8tqsKc98xmWNzrzDtRLMiMPL8wBuTGsMnR",
      error: null,
    });

    const roundTripV1 = parseOk(encodeV1Base(parseOk(V0), "base32lower"));
    expect(toV0(roundTripV1)).toEqual({ value: V0, error: null });
  });

  it("raw + identity 同时报告 codec、算法与长度三项原因", () => {
    const cid = parseOk("bafkqaesdjfcca2loonygky3un5zcazdfnvxq");
    const result = toV0(cid);
    expect(result.value).toBeNull();
    expect(result.error).toContain("dag-pb (0x70)");
    expect(result.error).toContain("sha2-256 (0x12)");
    expect(result.error).toContain("32 字节，当前为 18 字节");
  });

  it("分别报告错误 codec、错误 hash 算法和错误 digest 长度", () => {
    const digest32 = new Uint8Array(32);
    expect(toV0(parseOk(makeV1(0x55, 0x12, digest32))).error).toContain(
      "content codec",
    );
    expect(
      toV0(parseOk(makeV1(0x70, 0x13, new Uint8Array(64)))).error,
    ).toContain("multihash 必须");
    expect(
      toV0(parseOk(makeV1(0x70, 0x12, new Uint8Array(31)))).error,
    ).toContain("digest 长度必须为 32 字节，当前为 31 字节");
  });
});

describe("纯字节 varint", () => {
  it.each([
    [BigInt(0), "00"],
    [BigInt(1), "01"],
    [BigInt(127), "7f"],
    [BigInt(128), "8001"],
    [BigInt(255), "ff01"],
    [BigInt(300), "ac02"],
    [BigInt(16384), "808001"],
    [BigInt(0x0129), "a902"],
    [BigInt(0xb220), "a0e402"],
    [(BigInt(1) << BigInt(64)) - BigInt(1), "ffffffffffffffffff01"],
  ])("编码 %s => %s 并精确解码", (value, hex) => {
    const encoded = encodeVarInt(value);
    expect(bytesToHex(encoded)).toBe(hex);
    expect(decodeVarInt(encoded)).toEqual({ value, bytesRead: encoded.length });
  });

  it("支持指定偏移并报告消费字节数", () => {
    const bytes = Uint8Array.from([0xaa, 0xac, 0x02, 0xbb]);
    expect(decodeVarInt(bytes, 1)).toEqual({
      value: BigInt(300),
      bytesRead: 2,
    });
  });

  it("拒绝截断、冗余编码、超过 10 字节和 uint64 溢出", () => {
    expect(() => decodeVarInt(hexToBytes("80"))).toThrow(/截断/);
    expect(() => decodeVarInt(hexToBytes("8000"))).toThrow(/不规范/);
    expect(() => decodeVarInt(hexToBytes("8080808080808080808001"))).toThrow(
      /10 字节|uint64/,
    );
    expect(() => decodeVarInt(hexToBytes("ffffffffffffffffff02"))).toThrow(
      /uint64/,
    );
    expect(() => encodeVarInt(-1)).toThrow(/不能为负/);
    expect(() => encodeVarInt(BigInt(1) << BigInt(64))).toThrow(/uint64/);
  });
});

describe("base32、base58btc、hex 的字节级边界", () => {
  it("RFC4648 内容编码为无 padding 的 lower/upper base32", () => {
    const bytes = new TextEncoder().encode("foobar");
    expect(encodeBase32(bytes, "lower")).toBe("mzxw6ytboi");
    expect(encodeBase32(bytes, "upper")).toBe("MZXW6YTBOI");
    expect(decodeBase32("mzxw6ytboi", "lower")).toEqual(bytes);
    expect(decodeBase32("MZXW6YTBOI", "upper")).toEqual(bytes);
  });

  it("base58btc 保留前导零字节，hex 保留前导零且限制大小写由 CID 前缀检查", () => {
    const bytes = Uint8Array.from([0, 0, 1, 0xab]);
    expect(encodeBase58Btc(bytes)).toBe("118N");
    expect(decodeBase58Btc("118N")).toEqual(bytes);
    expect(bytesToHex(bytes)).toBe("000001ab");
    expect(hexToBytes("000001aB")).toEqual(bytes);
    expect(encodeBase58Btc(new Uint8Array())).toBe("");
    expect(bytesToHex(new Uint8Array())).toBe("");
  });

  it("拒绝空数据、非法字符、padding、错误长度与非零尾随位", () => {
    expect(() => decodeBase32("", "lower")).toThrow(/为空/);
    expect(() => decodeBase32("mzxw6!", "lower")).toThrow(/位置 6/);
    expect(() => decodeBase32("MZXW6", "lower")).toThrow(/非法 Base32 字符/);
    expect(() => decodeBase32("mzxw6=", "lower")).toThrow(/padding/);
    expect(() => decodeBase32("m", "lower")).toThrow(/长度非法/);
    expect(() => decodeBase32("ab", "lower")).toThrow(/非零填充位/);
    expect(() => decodeBase58Btc("")).toThrow(/为空/);
    expect(() => decodeBase58Btc("0OIl")).toThrow(/位置 1/);
    expect(() => hexToBytes("abc")).toThrow(/偶数/);
    expect(() => hexToBytes("0x12")).toThrow(/只能包含/);
  });
});

describe("无效 CID 给出具体错误", () => {
  it.each([
    ["", /不能为空/],
    ["   \n", /不能为空/],
    ["hello", /multibase 前缀 “h”/],
    ["中cid", /multibase 前缀 “中”/],
    ["b", /前缀 “b” 后缺少/],
    [`B${V1.slice(1)}`, /非法 Base32 字符 “a”/],
    [`b${V1.slice(1).toUpperCase()}`, /非法 Base32 字符 “A”/],
    [`z0${V1.slice(2)}`, /非法 Base58BTC 字符 “0”/],
    ["f0", /偶数/],
    [`f${V1_RAW.slice(0, -1)}`, /偶数/],
    [`F${V1_RAW}`, /只允许大写/],
    [`f${V1_RAW.toUpperCase()}`, /只允许小写/],
    ["fxyz", /十六进制/],
    [`${V1}=`, /padding/],
    [`${V1.slice(0, 8)} ${V1.slice(8)}`, /非法 Base32 字符 “ ”/],
    ["b😀", /非法 Base32 字符 “😀”/],
    ["Qm123", /长度必须为 46/],
    [`Qm0${"1".repeat(43)}`, /非法 Base58BTC 字符 “0”/],
    [`Qm${"1".repeat(43)}`, /长度必须为 46/],
    ["f8000", /VarInt 编码不规范/],
    ["f025500", /不支持的 CID 版本：2/],
    ["f00701220", /CIDv0 应是/],
    ["f0155", /缺少 multihash/],
    ["f015512", /VarInt 在字节偏移 3 处截断/],
  ])("拒绝 %s", (input, pattern) => {
    const result = parseCid(input);
    expect(result.cid).toBeNull();
    expect(result.error).toMatch(pattern);
  });

  it("multihash 声明长度与截断或多余 digest 不一致", () => {
    const truncated = `f${V1_RAW.slice(0, -2)}`;
    expect(parseCid(truncated).error).toContain(
      "声明 digest 为 32 字节，但只剩 31 字节",
    );

    const extra = `f${V1_RAW}00`;
    expect(parseCid(extra).error).toContain(
      "声明 digest 为 32 字节，实际为 33 字节",
    );

    const declared33 = `${V1_RAW.slice(0, 6)}21${V1_DIGEST}`;
    expect(parseCid(`f${declared33}`).error).toContain(
      "声明 digest 为 33 字节，但只剩 32 字节",
    );
  });

  it("拒绝 varint 溢出与缺少 codec 的畸形输入", () => {
    const overflow = `f01${"80".repeat(9)}02`;
    expect(parseCid(overflow).error).toMatch(/uint64|10 字节/);
    expect(parseCid("f01").error).toMatch(/VarInt|codec/);
  });
});
