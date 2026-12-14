'use client';

import { useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  Empty,
  Input,
  Space,
  Tag,
  Typography,
  message,
} from 'antd';
import { CheckCircleTwoTone, CloseCircleTwoTone, CopyOutlined, DownloadOutlined } from '@ant-design/icons';
import {
  PRESET_GROUPS,
  buildDockerignore,
  collectRules,
  findWarnings,
  matchPath,
} from './utils/dockerignore';
import {
  DEFAULT_GROUP_IDS,
  EMPTY_CUSTOM_PLACEHOLDER,
  SAMPLE_CUSTOM_RULES,
  SAMPLE_TEST_PATH,
  TEST_PATH_PLACEHOLDER,
} from './constants';
import styles from './index.module.css';

const { Text, Paragraph } = Typography;

export default function DockerignoreGenerator() {
  const [selected, setSelected] = useState<string[]>(DEFAULT_GROUP_IDS);
  const [customText, setCustomText] = useState('');
  const [testPath, setTestPath] = useState('');
  const [messageApi, contextHolder] = message.useMessage();

  const customRules = useMemo(
    () => customText.split('\n').map((line) => line.trim()).filter((line) => line !== ''),
    [customText],
  );

  const rules = useMemo(() => collectRules(selected, customRules), [selected, customRules]);
  const output = useMemo(() => buildDockerignore(selected, customRules), [selected, customRules]);
  const warnings = useMemo(() => findWarnings(rules), [rules]);
  const pathResult = useMemo(
    () => (testPath.trim() === '' ? null : matchPath(testPath, rules)),
    [testPath, rules],
  );

  const toggleGroup = (id: string, checked: boolean) => {
    setSelected((prev) => (checked ? [...prev, id] : prev.filter((item) => item !== id)));
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(output);
      messageApi.success('已复制 .dockerignore 内容');
    } catch {
      messageApi.error('复制失败，请手动选择文本');
    }
  };

  const handleDownload = () => {
    const blob = new Blob([output], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = '.dockerignore';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className={styles.container}>
      {contextHolder}
      <div className={styles.configSection}>
        <Text strong className={styles.sectionTitle}>
          选择场景与技术栈
        </Text>
        <div className={styles.groupGrid}>
          {PRESET_GROUPS.map((group) => (
            <div key={group.id} className={styles.groupCard}>
              <Checkbox
                checked={selected.includes(group.id)}
                onChange={(event) => toggleGroup(group.id, event.target.checked)}
              >
                <Text strong>{group.label}</Text>
              </Checkbox>
              <div className={styles.ruleChips}>
                {group.rules.map((rule) => (
                  <Tag key={rule} className={styles.ruleTag}>
                    {rule}
                  </Tag>
                ))}
              </div>
            </div>
          ))}
        </div>

        <Text strong className={styles.sectionTitle}>
          自定义规则
        </Text>
        <Input.TextArea
          value={customText}
          onChange={(event) => setCustomText(event.target.value)}
          placeholder={EMPTY_CUSTOM_PLACEHOLDER}
          autoSize={{ minRows: 3, maxRows: 8 }}
          className={styles.textarea}
          spellCheck={false}
          aria-label="自定义 .dockerignore 规则，每行一条"
        />
        <Button size="small" onClick={() => setCustomText(SAMPLE_CUSTOM_RULES)}>
          填充自定义示例
        </Button>
      </div>

      <div className={styles.previewSection}>
        <div className={styles.toolbar}>
          <Space wrap>
            <Button type="primary" icon={<CopyOutlined />} onClick={handleCopy}>
              复制
            </Button>
            <Button icon={<DownloadOutlined />} onClick={handleDownload}>
              下载 .dockerignore
            </Button>
          </Space>
          <Tag color="processing">去重后 {rules.length} 条规则</Tag>
        </div>

        {warnings.length > 0 && (
          <Alert
            type="warning"
            showIcon
            message="冗余 / 安全提示"
            description={
              <ul className={styles.warningList}>
                {warnings.map((tip) => (
                  <li key={tip}>{tip}</li>
                ))}
              </ul>
            }
          />
        )}

        <Paragraph>
          <Text strong>路径命中测试</Text>
        </Paragraph>
        <Input
          value={testPath}
          onChange={(event) => setTestPath(event.target.value)}
          placeholder={TEST_PATH_PLACEHOLDER}
          defaultValue={SAMPLE_TEST_PATH}
          allowClear
          aria-label="待测试的相对路径"
        />
        {pathResult && (
          <Alert
            className={styles.matchAlert}
            type={pathResult.ignored ? 'error' : 'success'}
            showIcon
            icon={
              pathResult.ignored ? (
                <CloseCircleTwoTone twoToneColor="#ff4d4f" />
              ) : (
                <CheckCircleTwoTone twoToneColor="#52c41a" />
              )
            }
            message={
              pathResult.ignored
                ? `该路径会被忽略，命中规则：${pathResult.matchedRule ?? ''}`
                : pathResult.matchedRule
                  ? `该路径被例外规则重新包含：${pathResult.matchedRule}`
                  : '该路径不会被任何规则忽略，将进入构建上下文'
            }
          />
        )}

        <Text strong className={styles.sectionTitle}>
          .dockerignore 预览
        </Text>
        {rules.length === 0 ? (
          <Empty description="尚未选择任何规则" />
        ) : (
          <pre className={styles.preview}>{output}</pre>
        )}
      </div>
    </div>
  );
}
