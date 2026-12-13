'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Input,
  Space,
  message,
} from 'antd';
import { CopyOutlined, DeploymentUnitOutlined } from '@ant-design/icons';
import { computeCreate2, type Create2Result } from './utils/create2';
import { DEFAULT_DEPLOYER, DEFAULT_INIT_CODE, DEFAULT_SALT } from './constants';
import { copyToClipboard } from '@/lib/utils';
import styles from './index.module.css';

/**
 * EVM CREATE2 合约地址预测器：依据 EIP-1014 由 deployer、salt、initcode
 * 在部署前确定性推导合约地址，并展示 initcode hash、preimage hash 等中间结果。
 * 全部计算在浏览器本地完成，零网络依赖。
 *
 * @param props - 工具组件属性
 * @returns CREATE2 地址预测界面
 */
const EvmCreate2Address: React.FC<ToolComponentProps> = () => {
  const [deployer, setDeployer] = React.useState<string>(DEFAULT_DEPLOYER);
  const [salt, setSalt] = React.useState<string>(DEFAULT_SALT);
  const [initCode, setInitCode] = React.useState<string>(DEFAULT_INIT_CODE);

  const result = React.useMemo<{ value: Create2Result | null; error: string | null }>(
    () => {
      try {
        return {
          value: computeCreate2(deployer, salt, initCode),
          error: null,
        };
      } catch (caught) {
        return {
          value: null,
          error: caught instanceof Error ? caught.message : '计算失败',
        };
      }
    },
    [deployer, salt, initCode],
  );

  /**
   * 复制文本并提示
   */
  const handleCopy = async (text: string, label: string) => {
    await copyToClipboard(text);
    message.success(`已复制${label}`);
  };

  return (
    <div className={styles.container}>
      <Card
        className={styles.card}
        title={
          <Space>
            <DeploymentUnitOutlined />
            EVM CREATE2 合约地址预测器（EIP-1014）
          </Space>
        }
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <div>
            <div style={{ marginBottom: 4 }}>部署者地址 deployer（20 字节 hex，可含 0x）</div>
            <Input
              value={deployer}
              onChange={(event) => setDeployer(event.target.value)}
              spellCheck={false}
              className={styles.mono}
              allowClear
            />
          </div>

          <div>
            <div style={{ marginBottom: 4 }}>salt（32 字节，支持 0x 十六进制或十进制，自动右侧对齐补齐）</div>
            <Input
              value={salt}
              onChange={(event) => setSalt(event.target.value)}
              spellCheck={false}
              className={styles.mono}
              allowClear
            />
          </div>

          <div>
            <div style={{ marginBottom: 4 }}>initcode 初始化字节码（hex，可含 constructor 参数）</div>
            <Input.TextArea
              value={initCode}
              onChange={(event) => setInitCode(event.target.value)}
              autoSize={{ minRows: 3, maxRows: 10 }}
              spellCheck={false}
              className={styles.mono}
              allowClear
            />
          </div>

          {result.error && (
            <Alert type="error" showIcon message="输入非法" description={result.error} />
          )}

          {result.value && (
            <>
              <Descriptions bordered column={1} size="small">
                <Descriptions.Item label="预测合约地址（EIP-55）">
                  <Space>
                    <span className={styles.addressOutput}>
                      {result.value.checksumAddress}
                    </span>
                    <Button
                      size="small"
                      icon={<CopyOutlined />}
                      onClick={() =>
                        handleCopy(result.value!.checksumAddress, '合约地址')
                      }
                    >
                      复制
                    </Button>
                  </Space>
                </Descriptions.Item>
                <Descriptions.Item label="全小写地址">
                  <Space>
                    <span className={styles.hashBlock}>0x{result.value.address}</span>
                    <Button
                      size="small"
                      icon={<CopyOutlined />}
                      onClick={() =>
                        handleCopy('0x' + result.value!.address, '小写地址')
                      }
                    >
                      复制
                    </Button>
                  </Space>
                </Descriptions.Item>
                <Descriptions.Item label="规范化 salt（32 字节）">
                  <span className={styles.hashBlock}>0x{result.value.normalizedSalt}</span>
                </Descriptions.Item>
                <Descriptions.Item label="keccak256(initcode)">
                  <span className={styles.hashBlock}>0x{result.value.initCodeHash}</span>
                </Descriptions.Item>
                <Descriptions.Item label="keccak256(0xff ‖ deployer ‖ salt ‖ initcodeHash)">
                  <span className={styles.hashBlock}>0x{result.value.preimageHash}</span>
                </Descriptions.Item>
              </Descriptions>
            </>
          )}

          <div className={styles.hint}>
            CREATE2（EIP-1014）按
            {' '}
            <code>keccak256(0xff ‖ deployer ‖ salt ‖ keccak256(initcode))</code>
            {' '}
            取末 20 字节得到确定性合约地址，地址只取决于部署者、salt 与 initcode，与部署时间无关，
            适用于确定性部署、反事实钱包与离线工厂。Keccak-256 为零依赖本地实现，输入不会上传服务器。
          </div>
        </Space>
      </Card>
    </div>
  );
};

export default EvmCreate2Address;
