"use client";

import React from "react";
import type { ToolComponentProps } from "../loaders";
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Input,
  Space,
  Tag,
  Typography,
  message,
} from "antd";
import {
  ClearOutlined,
  CopyOutlined,
  ExperimentOutlined,
} from "@ant-design/icons";
import { copyToClipboard } from "@/lib/utils";
import {
  V1_BASES,
  bytesToHex,
  encodeV1Base,
  formatCode,
  parseCid,
  toV0,
} from "./utils/cid";
import styles from "./index.module.css";

const { Text, Paragraph } = Typography;

const V0_SAMPLE = "QmYwAPJzv5CZsnA625s3Xf2nemtYgPpHdWEz79ojWnPbdG";
const V1_SAMPLE = "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi";
const IDENTITY_DEMO = "bafkqaesdjfcca2loonygky3un5zcazdfnvxq";

interface OutputRowProps {
  label: string;
  value: string | null;
  hint?: string | null;
  onUse?: () => void;
}

const OutputRow: React.FC<OutputRowProps> = ({ label, value, hint, onUse }) => (
  <div className={styles.outputRow}>
    <div className={styles.outputLabel}>{label}</div>
    <div className={styles.outputMain}>
      {value ? (
        <Paragraph className={styles.outputValue} copyable={false}>
          {value}
        </Paragraph>
      ) : (
        <Text type="secondary">{hint}</Text>
      )}
    </div>
    {value && (
      <Space size={4} wrap>
        <Button
          size="small"
          type="text"
          icon={<CopyOutlined />}
          onClick={async () => {
            await copyToClipboard(value);
            message.success("已复制到剪贴板");
          }}
        >
          复制
        </Button>
        {onUse && (
          <Button size="small" type="link" onClick={onUse}>
            载入此编码
          </Button>
        )}
      </Space>
    )}
  </div>
);

function codeText(code: bigint): string {
  return `${formatCode(code)}（十进制 ${code.toString()}）`;
}

/**
 * IPFS CID 检查器：在本地解析 CIDv0/v1、查看 multibase 与 multihash，
 * 并在受支持的编码和版本之间转换；不访问 IPFS 网络。
 */
const IpfsCidInspector: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [input, setInput] = React.useState(defaultInput || V1_SAMPLE);
  const result = React.useMemo(() => parseCid(input), [input]);
  const cid = result.cid;

  const v0Result = React.useMemo(() => (cid ? toV0(cid) : null), [cid]);
  const v1Outputs = React.useMemo(
    () =>
      cid
        ? V1_BASES.map((base) => ({
            ...base,
            value: encodeV1Base(cid, base.name),
          }))
        : [],
    [cid],
  );

  const loadSample = (sample: string) => setInput(sample);

  return (
    <div className={styles.container}>
      <Card title="IPFS CID 检查器">
        <Space direction="vertical" size={12} style={{ width: "100%" }}>
          <Input.TextArea
            className={styles.mono}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            autoSize={{ minRows: 2, maxRows: 6 }}
            spellCheck={false}
            placeholder="输入 Qm 开头的 CIDv0，或 b/B/z/f/F 前缀的 CIDv1"
            aria-label="待解析的 CID"
          />
          <div className={styles.sampleBar}>
            <Space wrap>
              <Button size="small" onClick={() => loadSample(V0_SAMPLE)}>
                常见 CIDv0 样本
              </Button>
              <Button size="small" onClick={() => loadSample(V1_SAMPLE)}>
                常见 CIDv1 样本
              </Button>
              <Button
                size="small"
                icon={<ExperimentOutlined />}
                onClick={() => loadSample(IDENTITY_DEMO)}
              >
                不可转 v0 的本地演示
              </Button>
              <Button
                size="small"
                icon={<ClearOutlined />}
                onClick={() => setInput("")}
              >
                清空
              </Button>
            </Space>
            <Text type="secondary" className={styles.hint}>
              仅在浏览器本地解析，不访问 IPFS 网络，也不请求 PIN 或内容可用性。
            </Text>
          </div>
          <Text type="secondary" className={styles.hint}>
            前两个为常见的 dag-pb 样本，仅用于观察编码结构。演示样本由确定性
            ASCII 字节 “CID inspector demo” 构造，使用 raw codec 与 identity
            multihash；其 digest 就是这些字节本身。样本均不代表已验证对应内容。
          </Text>
        </Space>
      </Card>

      {result.error || !cid ? (
        <Card>
          <Alert
            type="error"
            showIcon
            message="无法解析此 CID"
            description={result.error ?? "未知解析错误"}
          />
        </Card>
      ) : (
        <>
          <Card title="解析结果" className={styles.card}>
            <Alert
              type="success"
              showIcon
              message="CID 结构与 multihash 长度解析通过"
              description="这里只验证输入的编码和字段结构，未重新计算或核对内容哈希，也不表示内容存在、可获取或已固定（PIN）。"
              style={{ marginBottom: 16 }}
            />
            <Descriptions size="small" bordered column={1}>
              <Descriptions.Item label="CID 版本">
                <Tag color={cid.version === 0 ? "gold" : "blue"}>
                  CIDv{cid.version}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label="multibase 前缀">
                <span className={styles.mono}>
                  {cid.multibase.prefix === null
                    ? "无显式前缀（隐式；字符串以 Qm 开头）"
                    : `${cid.multibase.prefix}${cid.multibase.implicit ? "（隐式）" : ""}`}
                </span>
              </Descriptions.Item>
              <Descriptions.Item label="multibase 名称">
                <span className={styles.mono}>{cid.multibase.name}</span>
                {cid.version === 0 && (
                  <Text type="secondary">（CIDv0 隐式使用）</Text>
                )}
              </Descriptions.Item>
              <Descriptions.Item label="content codec">
                <Space wrap size={8}>
                  <Text strong>{cid.codec.name}</Text>
                  <Text className={styles.mono}>
                    {codeText(cid.codec.code)}
                  </Text>
                </Space>
              </Descriptions.Item>
              <Descriptions.Item label="multihash code / 名称">
                <Space wrap size={8}>
                  <Text strong>{cid.multihash.name}</Text>
                  <Text className={styles.mono}>
                    {codeText(cid.multihash.code)}
                  </Text>
                </Space>
              </Descriptions.Item>
              <Descriptions.Item label="hash 长度">
                {cid.multihash.length} 字节（{cid.multihash.length * 8} bit）
              </Descriptions.Item>
              <Descriptions.Item label="digest hex">
                <span className={`${styles.mono} ${styles.breakAll}`}>
                  {cid.multihash.digestHex || "（空 digest）"}
                </span>
              </Descriptions.Item>
              <Descriptions.Item label="原始 CID 字节 hex">
                <Text type="secondary" className={styles.byteNote}>
                  {cid.version === 1
                    ? "CIDv1：版本、codec、multihash（不含 multibase 前缀）"
                    : "CIDv0：原始 multihash（无版本与 codec 前缀）"}
                </Text>
                <div className={`${styles.mono} ${styles.breakAll}`}>
                  {bytesToHex(cid.bytes)}
                </div>
              </Descriptions.Item>
            </Descriptions>
          </Card>

          <Card title="编码与版本转换" className={styles.card}>
            <Text type="secondary" className={styles.hint}>
              所有 CIDv1 输出表示同一份版本化 CID 字节；切换 base 不会改变 codec
              或 digest。
            </Text>
            <div className={styles.outputList}>
              <OutputRow
                label="CIDv0"
                value={v0Result?.value ?? null}
                hint={v0Result?.error}
              />
              {v1Outputs.map((item) => (
                <OutputRow
                  key={item.name}
                  label={`CIDv1 · ${item.name} (${item.prefix})`}
                  value={item.value}
                  onUse={() => loadSample(item.value)}
                />
              ))}
            </div>
            {cid.version === 0 && (
              <Alert
                type="info"
                showIcon
                message="CIDv0 → CIDv1"
                description="已在原始 multihash 前添加版本 01 与 dag-pb codec 70，因此上述 CIDv1 可直接使用。"
                style={{ marginTop: 16 }}
              />
            )}
          </Card>
        </>
      )}
    </div>
  );
};

export default IpfsCidInspector;
