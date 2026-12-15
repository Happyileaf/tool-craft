'use client';

import { Alert, Button, Card, Col, Divider, Empty, Input, Row, Select, Space, Switch, Typography } from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { useMemo, useState } from 'react';
import {
  DEFAULT_TASK,
  generateCrontab,
  validateTasks,
  type CronFieldName,
  type CronTask,
  type EnvVar,
} from './utils/generator';
import { FIELD_META, SPECIAL_OPTIONS } from './constants';

const { Text, Title } = Typography;

let seq = 1;
const newId = () => `task-${seq++}`;

export default function CrontabGenerator() {
  const [tasks, setTasks] = useState<CronTask[]>([{ ...DEFAULT_TASK, id: newId() }]);
  const [envVars, setEnvVars] = useState<EnvVar[]>([{ key: 'SHELL', value: '/bin/bash' }]);
  const [copied, setCopied] = useState(false);

  const issues = useMemo(() => validateTasks(tasks), [tasks]);
  const output = useMemo(() => generateCrontab(tasks, envVars), [tasks, envVars]);

  const updateTask = (id: string, partial: Partial<CronTask>) =>
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, ...partial } : t)));
  const addTask = () => setTasks((prev) => [...prev, { ...DEFAULT_TASK, id: newId(), comment: '', command: '' }]);
  const removeTask = (id: string) => setTasks((prev) => prev.filter((t) => t.id !== id));

  const issueMap = useMemo(() => {
    const map = new Map<string, Partial<Record<CronFieldName | 'command', string>>>();
    for (const issue of issues) {
      const entry = map.get(issue.taskId) ?? {};
      entry[issue.field] = issue.message;
      map.set(issue.taskId, entry);
    }
    return map;
  }, [issues]);

  const onCopy = async () => {
    await navigator.clipboard.writeText(output);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <Row gutter={[16, 16]}>
      <Col xs={24} lg={13}>
        <Card
          size="small"
          title="环境变量"
          extra={
            <Button
              size="small"
              icon={<PlusOutlined />}
              onClick={() => setEnvVars((prev) => [...prev, { key: '', value: '' }])}
            >
              添加
            </Button>
          }
        >
          <Space direction="vertical" style={{ width: '100%' }} size="small">
            {envVars.map((env, idx) => (
              <Row gutter={8} key={idx}>
                <Col span={9}>
                  <Input
                    placeholder="NAME"
                    value={env.key}
                    onChange={(e) =>
                      setEnvVars((prev) => prev.map((v, i) => (i === idx ? { ...v, key: e.target.value } : v)))
                    }
                  />
                </Col>
                <Col flex="auto">
                  <Input
                    placeholder="value"
                    value={env.value}
                    onChange={(e) =>
                      setEnvVars((prev) => prev.map((v, i) => (i === idx ? { ...v, value: e.target.value } : v)))
                    }
                  />
                </Col>
                <Col>
                  <Button danger icon={<DeleteOutlined />} onClick={() => setEnvVars((prev) => prev.filter((_, i) => i !== idx))} />
                </Col>
              </Row>
            ))}
          </Space>
        </Card>

        <Divider style={{ margin: '12px 0' }} />
        <Title level={5} style={{ marginTop: 0 }}>
          计划任务
        </Title>
        <Space direction="vertical" style={{ width: '100%' }} size="middle">
          {tasks.map((task) => {
            const taskIssues = issueMap.get(task.id) ?? {};
            return (
              <Card key={task.id} size="small">
                <Space direction="vertical" style={{ width: '100%' }} size="small">
                  <Row justify="space-between" align="middle">
                    <Col>
                      <Switch
                        checked={task.enabled}
                        checkedChildren="启用"
                        unCheckedChildren="禁用"
                        onChange={(checked) => updateTask(task.id, { enabled: checked })}
                      />
                    </Col>
                    <Col>
                      <Button danger size="small" icon={<DeleteOutlined />} onClick={() => removeTask(task.id)}>
                        删除
                      </Button>
                    </Col>
                  </Row>

                  <Select
                    style={{ width: '100%' }}
                    value={task.special || ''}
                    options={SPECIAL_OPTIONS}
                    onChange={(value) => updateTask(task.id, { special: value })}
                  />

                  {!task.special && (
                    <Row gutter={8}>
                      {FIELD_META.map((meta) => (
                        <Col span={Math.floor(24 / FIELD_META.length)} key={meta.name}>
                          <Text type="secondary" style={{ fontSize: 12 }}>
                            {meta.label}（{meta.hint}）
                          </Text>
                          <Input
                            size="small"
                            value={task[meta.name]}
                            status={taskIssues[meta.name] ? 'error' : ''}
                            onChange={(e) => updateTask(task.id, { [meta.name]: e.target.value } as Partial<CronTask>)}
                          />
                        </Col>
                      ))}
                    </Row>
                  )}

                  <Input
                    placeholder="要执行的命令，如 /usr/bin/env bash /opt/job.sh"
                    value={task.command}
                    status={taskIssues.command ? 'error' : ''}
                    onChange={(e) => updateTask(task.id, { command: e.target.value })}
                  />
                  <Input
                    placeholder="注释（可选）"
                    value={task.comment}
                    onChange={(e) => updateTask(task.id, { comment: e.target.value })}
                  />
                  {Object.entries(taskIssues).map(([field, message]) => (
                    <Text type="danger" key={field} style={{ fontSize: 12 }}>
                      {field}：{message}
                    </Text>
                  ))}
                </Space>
              </Card>
            );
          })}
          <Button block icon={<PlusOutlined />} onClick={addTask}>
            添加任务
          </Button>
        </Space>
      </Col>

      <Col xs={24} lg={11}>
        <Card
          size="small"
          title="生成的 crontab"
          extra={
            <Button type="primary" size="small" onClick={onCopy} disabled={!output}>
              {copied ? '已复制' : '复制'}
            </Button>
          }
        >
          {issues.length > 0 && (
            <Alert
              style={{ marginBottom: 12 }}
              type="warning"
              showIcon
              message={`${issues.length} 个字段问题，相关任务仍会输出但可能无法被 cron 正确解析`}
            />
          )}
          {output ? (
            <pre
              style={{
                margin: 0,
                padding: 12,
                background: 'var(--color-fill-quaternary, #fafafa)',
                borderRadius: 8,
                fontSize: 12,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-all',
              }}
            >
              {output}
            </pre>
          ) : (
            <Empty description="尚未添加有效任务" />
          )}
          <Text type="secondary" style={{ display: 'block', marginTop: 12, fontSize: 12 }}>
            提示：将内容保存为文件后用 crontab filename 安装；本工具只做文件级拼装与字段校验，不计算下次运行时间。
          </Text>
        </Card>
      </Col>
    </Row>
  );
}
