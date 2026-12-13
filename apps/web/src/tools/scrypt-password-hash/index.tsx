'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  Select,
  Space,
  Tabs,
  Tag,
  Typography,
  message,
} from 'antd';
import { CopyOutlined, LockOutlined, SafetyOutlined } from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import {
  hashScrypt,
  randomBytes,
  validateScryptParams,
  verifyScrypt,
  type ScryptParams,
} from './utils/scrypt';
import type { ScryptWorkerRequest, ScryptWorkerResponse } from './utils/scrypt.worker';
import {
  DEFAULT_PARAMS,
  KEY_LENGTH_OPTIONS,
  N_OPTIONS,
  P_OPTIONS,
  R_OPTIONS,
  SALT_LENGTH_OPTIONS,
} from './constants';
import styles from './index.module.css';

const { Text } = Typography;

/**
 * scrypt 密码哈希生成与校验器（RFC 7914）
 *
 * 派生计算优先放入 Web Worker 避免阻塞界面；Worker 不可用时回退到主线程。
 * 所有密码与盐均不离开浏览器。
 *
 * @param _props - 工具组件属性
 * @returns 工具交互界面
 */
const ScryptPasswordHash: React.FC<ToolComponentProps> = (_props) => {
  // ---------- 生成 Tab 状态 ----------
  const [password, setPassword] = React.useState('');
  const [saltHex, setSaltHex] = React.useState('');
  const [params, setParams] = React.useState<ScryptParams>({ ...DEFAULT_PARAMS });
  const [phc, setPhc] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [usedWorker, setUsedWorker] = React.useState<boolean | null>(null);

  // ---------- 校验 Tab 状态 ----------
  const [verifyPassword, setVerifyPassword] = React.useState('');
  const [verifyPhc, setVerifyPhc] = React.useState('');
  const [verifyResult, setVerifyResult] = React.useState<null | { valid: boolean; error: string | null }>(null);
  const [verifying, setVerifying] = React.useState(false);

  const workerRef = React.useRef<Worker | null>(null);
  const requestIdRef = React.useRef(0);

  // 懒加载 Worker，失败时返回 null（回退主线程）
  const getWorker = React.useCallback((): Worker | null => {
    if (workerRef.current) {
      return workerRef.current;
    }
    if (typeof window === 'undefined' || typeof Worker === 'undefined') {
      return null;
    }
    try {
      workerRef.current = new Worker(new URL('./utils/scrypt.worker.ts', import.meta.url), {
        type: 'module',
      });
      return workerRef.current;
    } catch {
      return null;
    }
  }, []);

  React.useEffect(
    () => () => {
      workerRef.current?.terminate();
    },
    [],
  );

  /** 通过 Worker 发送请求并等待响应 */
  const runInWorker = React.useCallback(
    (
      request:
        | { type: 'hash'; password: string; salt: Uint8Array; params: ScryptParams }
        | { type: 'verify'; password: string; phc: string },
    ): Promise<ScryptWorkerResponse> =>
      new Promise((resolve, reject) => {
        const worker = getWorker();
        if (!worker) {
          reject(new Error('worker unavailable'));
          return;
        }
        const requestId = (requestIdRef.current += 1);
        const handler = (event: MessageEvent<ScryptWorkerResponse>) => {
          if (event.data.requestId !== requestId) {
            return;
          }
          worker.removeEventListener('message', handler);
          resolve(event.data);
        };
        worker.addEventListener('message', handler);
        worker.postMessage({ ...request, requestId } as ScryptWorkerRequest);
      }),
    [getWorker],
  );

  const handleGenerateSalt = () => {
    const salt = randomBytes(16);
    setSaltHex(
      Array.from(salt)
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join(''),
    );
  };

  const handleHash = async () => {
    setError(null);
    if (password === '') {
      setError('请输入密码');
      return;
    }
    let salt: Uint8Array;
    if (saltHex.trim() === '') {
      salt = randomBytes(16);
      setSaltHex(Array.from(salt).map((b) => b.toString(16).padStart(2, '0')).join(''));
    } else {
      const parsed = new Uint8Array(
        saltHex
          .trim()
          .match(/../g)
          ?.map((pair) => parseInt(pair, 16)) ?? [],
      );
      if (parsed.length === 0 || /[^0-9a-fA-F]/.test(saltHex.trim()) || saltHex.trim().length % 2 !== 0) {
        setError('盐必须是偶数位十六进制字符串，或留空自动生成随机盐');
        return;
      }
      salt = parsed;
    }
    const paramErrors = validateScryptParams(params, salt.length);
    if (paramErrors.length > 0) {
      setError(paramErrors[0] ?? '参数不合法');
      return;
    }

    setBusy(true);
    try {
      const response = await runInWorker({ type: 'hash', password, salt, params });
      if (response.type === 'hash') {
        setPhc(response.phc);
        setUsedWorker(true);
      } else if (response.type === 'error') {
        throw new Error(response.message);
      }
    } catch {
      // Worker 不可用或失败：回退主线程计算
      const result = hashScrypt(password, salt, params);
      setPhc(result.phc);
      setUsedWorker(false);
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async () => {
    setVerifyResult(null);
    if (verifyPassword === '' || verifyPhc.trim() === '') {
      setVerifyResult({ valid: false, error: '请同时填写密码与 PHC 哈希字符串' });
      return;
    }
    setVerifying(true);
    try {
      const response = await runInWorker({
        type: 'verify',
        password: verifyPassword,
        phc: verifyPhc.trim(),
      });
      if (response.type === 'verify') {
        setVerifyResult({ valid: response.valid, error: response.error });
      } else if (response.type === 'error') {
        setVerifyResult({ valid: false, error: response.message });
      }
    } catch {
      setVerifyResult(verifyScrypt(verifyPassword, verifyPhc.trim()));
    } finally {
      setVerifying(false);
    }
  };

  const hashTab = (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Alert
        type="info"
        showIcon
        message="所有计算均在浏览器本地完成，密码与盐不会上传；派生优先使用 Web Worker，避免页面卡顿。"
      />
      <Form layout="vertical">
        <Form.Item label="密码" required>
          <Input.Password
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="输入待哈希的密码"
            prefix={<LockOutlined />}
          />
        </Form.Item>
        <Form.Item label="盐（十六进制，留空自动生成 16 字节随机盐）">
          <Input
            value={saltHex}
            onChange={(event) => setSaltHex(event.target.value)}
            placeholder="例如 00112233..."
            className={styles.mono}
            addonAfter={<Button size="small" type="link" onClick={handleGenerateSalt}>生成随机盐</Button>}
          />
        </Form.Item>
        <div className={styles.paramGrid}>
          <Form.Item label="N（CPU/内存代价，2 的幂）">
            <Select
              value={params.N}
              onChange={(value) => setParams((prev) => ({ ...prev, N: value }))}
              options={[...N_OPTIONS]}
            />
          </Form.Item>
          <Form.Item label="r（块大小）">
            <Select
              value={params.r}
              onChange={(value) => setParams((prev) => ({ ...prev, r: value }))}
              options={[...R_OPTIONS]}
            />
          </Form.Item>
          <Form.Item label="p（并行度）">
            <Select
              value={params.p}
              onChange={(value) => setParams((prev) => ({ ...prev, p: value }))}
              options={[...P_OPTIONS]}
            />
          </Form.Item>
          <Form.Item label="输出长度">
            <Select
              value={params.keyLength}
              onChange={(value) => setParams((prev) => ({ ...prev, keyLength: value }))}
              options={[...KEY_LENGTH_OPTIONS]}
            />
          </Form.Item>
        </div>
        <Form.Item>
          <Button type="primary" icon={<SafetyOutlined />} loading={busy} onClick={handleHash}>
            生成 scrypt 哈希
          </Button>
        </Form.Item>
      </Form>

      {error && <Alert type="error" showIcon message={error} />}

      {phc && (
        <div className={styles.resultBox}>
          <span className={styles.resultLabel}>
            PHC 格式哈希（$scrypt$ln=..,r=..,p=..$salt$hash）
            {usedWorker !== null && (
              <Tag color={usedWorker ? 'green' : 'orange'} style={{ marginInlineStart: 8 }}>
                {usedWorker ? 'Web Worker 计算' : '主线程回退'}
              </Tag>
            )}
          </span>
          <span className={styles.resultValue}>{phc}</span>
          <div>
            <Button size="small" icon={<CopyOutlined />} onClick={() => copyToClipboard(phc).then(() => message.success('已复制'))}>
              复制哈希
            </Button>
          </div>
          <Text className={styles.hint}>
            盐（Base64 URL 无填充）: {phc.split('$')[3]}；内存占用约 {((128 * params.r * params.N) / 1024 / 1024).toFixed(1)} MiB
          </Text>
        </div>
      )}
    </Space>
  );

  const verifyTab = (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Form layout="vertical">
        <Form.Item label="待校验密码" required>
          <Input.Password
            value={verifyPassword}
            onChange={(event) => setVerifyPassword(event.target.value)}
            placeholder="输入需要验证的密码"
          />
        </Form.Item>
        <Form.Item label="PHC 哈希字符串" required>
          <Input.TextArea
            value={verifyPhc}
            onChange={(event) => setVerifyPhc(event.target.value)}
            placeholder="$scrypt$ln=14,r=8,p=1$...."
            className={styles.mono}
            rows={3}
          />
        </Form.Item>
        <Form.Item>
          <Button type="primary" loading={verifying} onClick={handleVerify}>
            校验密码
          </Button>
        </Form.Item>
      </Form>
      {verifyResult && (
        <Alert
          type={verifyResult.error ? 'error' : verifyResult.valid ? 'success' : 'warning'}
          showIcon
          message={
            verifyResult.error
              ? verifyResult.error
              : verifyResult.valid
                ? '密码匹配：校验通过'
                : '密码不匹配：校验失败'
          }
        />
      )}
    </Space>
  );

  return (
    <div className={styles.container}>
      <Card className={styles.card} title="scrypt 密码哈希（RFC 7914，完全本地计算）">
        <Tabs
          items={[
            { key: 'hash', label: '生成哈希', children: hashTab },
            { key: 'verify', label: '校验密码', children: verifyTab },
          ]}
        />
      </Card>
    </div>
  );
};

export default ScryptPasswordHash;
