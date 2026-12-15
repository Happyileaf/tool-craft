'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Select,
  Space,
  Tabs,
  Tag,
} from 'antd';
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  CopyOutlined,
  DeleteOutlined,
  PlusOutlined,
} from '@ant-design/icons';
import type { ToolComponentProps } from '../loaders';
import {
  CRON_FIELDS,
  DEFAULT_CRONTAB,
  QUICK_SCHEDULES,
  SPECIAL_OPTIONS,
} from './constants';
import {
  createDefaultEnvVar,
  createDefaultTask,
  generateCrontab,
  parseCrontab,
  validateTask,
  type CrontabTask,
  type EnvVar,
} from './utils/crontab';
import styles from './index.module.css';

const { TextArea } = Input;

/**
 * crontab 文件生成器，可视化编辑环境变量与计划任务并实时产出可安装文本，
 * 另支持把现有 crontab 文本反向解析回结构化列表；全部运算在浏览器本地完成。
 *
 * @param props.defaultInput - 可选的初始 crontab 文本
 * @returns crontab 生成器交互界面
 */
const CrontabGenerator: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [envVars, setEnvVars] = React.useState<EnvVar[]>([
    { id: 'e-shell', key: 'SHELL', value: '/bin/bash' },
    { id: 'e-path', key: 'PATH', value: '/usr/local/bin:/usr/bin:/bin' },
  ]);
  const [tasks, setTasks] = React.useState<CrontabTask[]>(() => {
    const initial = createDefaultTask();
    return [
      {
        ...initial,
        minute: '30',
        hour: '2',
        command: '/usr/bin/backup.sh',
        comment: '每天凌晨 2:30 执行备份',
      },
    ];
  });
  const [parseText, setParseText] = React.useState<string>(
    defaultInput || DEFAULT_CRONTAB,
  );
  const [parseError, setParseError] = React.useState<string | null>(null);

  const output = React.useMemo(
    () => generateCrontab(envVars, tasks),
    [envVars, tasks],
  );

  /**
   * 更新指定任务的某个字段
   */
  const patchTask = (id: string, patch: Partial<CrontabTask>) => {
    setTasks((prev) =>
      prev.map((task) => (task.id === id ? { ...task, ...patch } : task)),
    );
  };

  /**
   * 应用快捷时间粒度到任务的五个标准字段
   */
  const applyQuickSchedule = (id: string, fields: string[]) => {
    const [minute, hour, dayOfMonth, month, dayOfWeek] = fields;
    patchTask(id, {
      special: '',
      minute,
      hour,
      dayOfMonth,
      month,
      dayOfWeek,
    });
  };

  const moveTask = (index: number, direction: -1 | 1) => {
    setTasks((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const current = next[index];
      const swapped = next[target];
      if (!current || !swapped) return prev;
      next[target] = current;
      next[index] = swapped;
      return next;
    });
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(output);
    } catch {
      // 剪贴板不可用时静默失败，用户仍可手动选择复制
    }
  };

  const handleParse = () => {
    try {
      const parsed = parseCrontab(parseText);
      setEnvVars(parsed.envVars.length > 0 ? parsed.envVars : envVars);
      setTasks(parsed.tasks.length > 0 ? parsed.tasks : tasks);
      setParseError(null);
    } catch (caught) {
      setParseError(caught instanceof Error ? caught.message : '解析失败');
    }
  };

  return (
    <div className={styles.container}>
      <Tabs
        defaultActiveKey="builder"
        items={[
          {
            key: 'builder',
            label: '可视化构建',
            children: (
              <div className={styles.panels}>
                <Card title="环境变量与任务" className={styles.card}>
                  <Card
                    type="inner"
                    size="small"
                    title="环境变量（NAME=value）"
                    extra={
                      <Button
                        size="small"
                        icon={<PlusOutlined />}
                        onClick={() =>
                          setEnvVars((prev) => [...prev, createDefaultEnvVar()])
                        }
                      >
                        新增
                      </Button>
                    }
                  >
                    {envVars.map((env) => (
                      <div key={env.id} className={styles.envRow}>
                        <Input
                          placeholder="NAME"
                          value={env.key}
                          onChange={(event) =>
                            setEnvVars((prev) =>
                              prev.map((item) =>
                                item.id === env.id
                                  ? { ...item, key: event.target.value }
                                  : item,
                              ),
                            )
                          }
                        />
                        <Input
                          placeholder="value"
                          value={env.value}
                          onChange={(event) =>
                            setEnvVars((prev) =>
                              prev.map((item) =>
                                item.id === env.id
                                  ? { ...item, value: event.target.value }
                                  : item,
                              ),
                            )
                          }
                        />
                        <Button
                          danger
                          type="text"
                          icon={<DeleteOutlined />}
                          onClick={() =>
                            setEnvVars((prev) =>
                              prev.filter((item) => item.id !== env.id),
                            )
                          }
                        />
                      </div>
                    ))}
                  </Card>

                  <div style={{ marginTop: 16 }}>
                    <Space style={{ marginBottom: 8 }}>
                      <Button
                        type="primary"
                        icon={<PlusOutlined />}
                        onClick={() =>
                          setTasks((prev) => [...prev, createDefaultTask()])
                        }
                      >
                        新增任务
                      </Button>
                    </Space>
                    {tasks.length === 0 ? (
                      <Empty description="暂无任务" />
                    ) : (
                      tasks.map((task, index) => {
                        const errors = validateTask(task);
                        return (
                          <div key={task.id} className={styles.taskCard}>
                            <div className={styles.taskHead}>
                              <Tag color="blue">任务 {index + 1}</Tag>
                              <Space>
                                <Button
                                  size="small"
                                  icon={<ArrowUpOutlined />}
                                  disabled={index === 0}
                                  onClick={() => moveTask(index, -1)}
                                />
                                <Button
                                  size="small"
                                  icon={<ArrowDownOutlined />}
                                  disabled={index === tasks.length - 1}
                                  onClick={() => moveTask(index, 1)}
                                />
                                <Button
                                  size="small"
                                  danger
                                  icon={<DeleteOutlined />}
                                  onClick={() =>
                                    setTasks((prev) =>
                                      prev.filter((item) => item.id !== task.id),
                                    )
                                  }
                                />
                              </Space>
                            </div>

                            <Select
                              style={{ width: '100%', marginBottom: 8 }}
                              value={task.special}
                              options={SPECIAL_OPTIONS}
                              onChange={(value) =>
                                patchTask(task.id, { special: value })
                              }
                            />

                            {!task.special ? (
                              <>
                                <div className={styles.quickRow}>
                                  {QUICK_SCHEDULES.map((quick) => (
                                    <Button
                                      key={quick.label}
                                      size="small"
                                      onClick={() =>
                                        applyQuickSchedule(task.id, quick.fields)
                                      }
                                    >
                                      {quick.label}
                                    </Button>
                                  ))}
                                </div>
                                <div className={styles.fieldGrid}>
                                  {CRON_FIELDS.map((field) => (
                                    <div
                                      key={field.key}
                                      className={styles.fieldItem}
                                    >
                                      <span className={styles.fieldLabel}>
                                        {field.label}（{field.hint}）
                                      </span>
                                      <Input
                                        size="small"
                                        value={
                                          task[
                                            field.key as keyof CrontabTask
                                          ] as string
                                        }
                                        onChange={(event) =>
                                          patchTask(task.id, {
                                            [field.key]: event.target.value,
                                          })
                                        }
                                      />
                                    </div>
                                  ))}
                                </div>
                              </>
                            ) : null}

                            <Input
                              placeholder="要执行的命令，如 /usr/bin/backup.sh"
                              value={task.command}
                              onChange={(event) =>
                                patchTask(task.id, { command: event.target.value })
                              }
                              style={{ marginBottom: 8 }}
                            />
                            <Input
                              placeholder="可选注释（输出为 # 行）"
                              value={task.comment}
                              onChange={(event) =>
                                patchTask(task.id, { comment: event.target.value })
                              }
                            />
                            {errors.length > 0 ? (
                              <p className={styles.errorText}>{errors.join('；')}</p>
                            ) : null}
                          </div>
                        );
                      })
                    )}
                  </div>
                </Card>

                <Card
                  title="crontab 文件预览"
                  className={styles.card}
                  extra={
                    <Button
                      size="small"
                      icon={<CopyOutlined />}
                      onClick={handleCopy}
                      disabled={!output}
                    >
                      复制
                    </Button>
                  }
                >
                  {output ? (
                    <pre className={styles.output}>{output}</pre>
                  ) : (
                    <Empty description="暂无可输出内容" />
                  )}
                </Card>
              </div>
            ),
          },
          {
            key: 'parser',
            label: '解析现有 crontab',
            children: (
              <Card title="粘贴 crontab 文本反向解析">
                <TextArea
                  rows={12}
                  value={parseText}
                  onChange={(event) => setParseText(event.target.value)}
                  className={styles.output}
                />
                <Space style={{ marginTop: 12 }}>
                  <Button type="primary" onClick={handleParse}>
                    解析并载入构建器
                  </Button>
                  <Button onClick={() => setParseText('')}>清空</Button>
                </Space>
                {parseError ? (
                  <Alert
                    style={{ marginTop: 12 }}
                    type="error"
                    showIcon
                    message="解析失败"
                    description={parseError}
                  />
                ) : null}
              </Card>
            ),
          },
        ]}
      />
    </div>
  );
};

export default CrontabGenerator;
