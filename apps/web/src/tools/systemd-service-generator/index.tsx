"use client";

import React from "react";
import type { ToolComponentProps } from "../loaders";
import {
  Alert,
  AutoComplete,
  Button,
  Card,
  Checkbox,
  Input,
  Select,
  message,
} from "antd";
import {
  CopyOutlined,
  DeleteOutlined,
  DownloadOutlined,
  PlusOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import { copyToClipboard } from "@/lib/utils";
import {
  DEFAULT_SERVICE_FILE_NAME,
  REQUIRED_BY_OPTIONS,
  RESTART_OPTIONS,
  STANDARD_OUTPUT_OPTIONS,
  TYPE_OPTIONS,
  UNIT_TARGET_OPTIONS,
  WANTED_BY_OPTIONS,
  createEmptyConfig,
  createSampleConfig,
} from "./constants";
import {
  buildInstallCommands,
  generateUnit,
  validateConfig,
  validateServiceFileName,
  type CompleteSystemdFormState,
  type ExecCommand,
} from "./utils/systemd";
import styles from "./index.module.css";

interface FieldProps {
  label: string;
  hint?: string;
  required?: boolean;
  full?: boolean;
  children: React.ReactNode;
}

const Field: React.FC<FieldProps> = ({
  label,
  hint,
  required,
  full,
  children,
}) => (
  <div className={`${styles.field}${full ? ` ${styles.fieldFull}` : ""}`}>
    <label className={styles.fieldLabel}>
      {required ? <span className={styles.required}>*</span> : null}
      {label}
    </label>
    {children}
    {hint ? <span className={styles.fieldHint}>{hint}</span> : null}
  </div>
);

interface CommandFieldsProps {
  value: ExecCommand;
  onChange: (value: ExecCommand) => void;
  required?: boolean;
  executablePlaceholder: string;
  argumentLabel: string;
}

const CommandFields: React.FC<CommandFieldsProps> = ({
  value,
  onChange,
  required,
  executablePlaceholder,
  argumentLabel,
}) => {
  const updateArg = (index: number, nextArg: string) => {
    onChange({
      ...value,
      args: value.args.map((arg, argIndex) =>
        argIndex === index ? nextArg : arg,
      ),
    });
  };

  return (
    <div className={styles.commandFields}>
      <Input
        value={value.executable}
        onChange={(event) =>
          onChange({ ...value, executable: event.target.value })
        }
        placeholder={executablePlaceholder}
        aria-label={`${argumentLabel}可执行文件`}
        aria-required={required}
      />
      {value.args.map((arg, index) => (
        <div className={styles.argumentRow} key={index}>
          <Input
            value={arg}
            onChange={(event) => updateArg(index, event.target.value)}
            placeholder={`${argumentLabel}参数 ${index + 1}（原样保留空格）`}
            aria-label={`${argumentLabel}参数 ${index + 1}`}
          />
          <Button
            danger
            type="text"
            icon={<DeleteOutlined />}
            aria-label={`删除${argumentLabel}参数 ${index + 1}`}
            onClick={() =>
              onChange({
                ...value,
                args: value.args.filter((_, i) => i !== index),
              })
            }
          />
        </div>
      ))}
      <Button
        type="dashed"
        size="small"
        icon={<PlusOutlined />}
        onClick={() => onChange({ ...value, args: [...value.args, ""] })}
      >
        添加参数
      </Button>
    </div>
  );
};

const SystemdServiceGenerator: React.FC<ToolComponentProps> = () => {
  const [form, setForm] = React.useState<CompleteSystemdFormState>(() =>
    createSampleConfig(),
  );
  const [serviceFileName, setServiceFileName] = React.useState(
    DEFAULT_SERVICE_FILE_NAME,
  );

  const errors = React.useMemo(() => validateConfig(form), [form]);
  const unit = React.useMemo(
    () => (errors.length === 0 ? generateUnit(form) : ""),
    [form, errors],
  );
  const fileNameErrors = React.useMemo(
    () => validateServiceFileName(serviceFileName),
    [serviceFileName],
  );
  const installCommands = React.useMemo(
    () => buildInstallCommands(serviceFileName),
    [serviceFileName],
  );

  const update = <K extends keyof CompleteSystemdFormState>(
    key: K,
    value: CompleteSystemdFormState[K],
  ) => {
    setForm((previous) => ({ ...previous, [key]: value }));
  };

  const updateCommand = (
    key: "execStart" | "execStop" | "execReload",
    value: ExecCommand,
  ) => update(key, value);

  const updateEnvironment = (
    index: number,
    field: "name" | "value",
    next: string,
  ) => {
    update(
      "environment",
      form.environment.map((env, envIndex) =>
        envIndex === index ? { ...env, [field]: next } : env,
      ),
    );
  };

  const updateEnvironmentFile = (index: number, next: string) => {
    update(
      "environmentFiles",
      form.environmentFiles.map((file, fileIndex) =>
        fileIndex === index ? next : file,
      ),
    );
  };

  const copyText = async (text: string, successMessage: string) => {
    if (!text) return;
    try {
      await copyToClipboard(text);
      message.success(successMessage);
    } catch {
      message.error("复制失败，请手动选择并复制");
    }
  };

  const copy = () => copyText(unit, "Unit 文本已复制");

  const copyInstallCommand = (command: string) =>
    copyText(command, "命令已复制");

  const download = () => {
    if (!unit || fileNameErrors.length > 0) return;
    const url = URL.createObjectURL(
      new Blob([unit], { type: "text/plain;charset=utf-8" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = serviceFileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    message.success("已下载 .service 文件");
  };

  return (
    <div className={styles.container}>
      <Alert
        type="info"
        showIcon
        message="仅生成 Unit / Service / Install 文本"
        description="不解析已有 unit、不连接 systemd、不检查可执行文件或路径，也不会执行任何命令。反斜杠和 % 会被转义，换行、非法环境变量名等会被拒绝。"
      />

      <div className={styles.workspace}>
        <div className={styles.formColumn}>
          <Card
            title="基础信息与 Unit 依赖"
            extra={
              <div className={styles.cardActions}>
                <Button
                  size="small"
                  icon={<ReloadOutlined />}
                  onClick={() => setForm(createSampleConfig())}
                >
                  载入示例
                </Button>
                <Button
                  size="small"
                  onClick={() => setForm(createEmptyConfig())}
                >
                  清空
                </Button>
              </div>
            }
          >
            <div className={styles.grid}>
              <Field label="Description 描述" full>
                <Input.TextArea
                  value={form.description}
                  onChange={(event) =>
                    update("description", event.target.value)
                  }
                  placeholder="例如：Example Web Service"
                  autoSize={{ minRows: 2, maxRows: 4 }}
                />
              </Field>
              <Field
                label="After 启动顺序"
                hint="可多选或输入 unit 名称；输出为空格分隔。"
              >
                <Select
                  mode="tags"
                  value={form.after}
                  onChange={(value) => update("after", value)}
                  options={UNIT_TARGET_OPTIONS}
                  tokenSeparators={[",", " "]}
                  placeholder="network-online.target"
                />
              </Field>
              <Field
                label="Wants 弱依赖"
                hint="可选；多个 unit 会合并到同一行。"
              >
                <Select
                  mode="tags"
                  value={form.wants}
                  onChange={(value) => update("wants", value)}
                  options={UNIT_TARGET_OPTIONS}
                  tokenSeparators={[",", " "]}
                  placeholder="network-online.target"
                />
              </Field>
              <Field
                label="Requires 强依赖"
                hint="可选；多个 unit 会合并到同一行，依赖启动失败可能影响本服务。"
              >
                <Select
                  mode="tags"
                  value={form.requires}
                  onChange={(value) => update("requires", value)}
                  options={UNIT_TARGET_OPTIONS}
                  tokenSeparators={[",", " "]}
                  placeholder="network.target"
                />
              </Field>
            </div>
          </Card>

          <Card title="Service 启动、重启与身份">
            <div className={styles.grid}>
              <Field label="Type 服务类型">
                <Select
                  value={form.type}
                  onChange={(value) => update("type", value)}
                  options={TYPE_OPTIONS}
                />
              </Field>
              <Field label="Restart 重启策略">
                <Select
                  value={form.restart}
                  onChange={(value) => update("restart", value)}
                  options={RESTART_OPTIONS}
                />
              </Field>
              <Field label="User 运行用户">
                <Input
                  value={form.user}
                  onChange={(event) => update("user", event.target.value)}
                  placeholder="例如：www-data"
                />
              </Field>
              <Field label="Group 运行用户组">
                <Input
                  value={form.group}
                  onChange={(event) => update("group", event.target.value)}
                  placeholder="例如：www-data"
                />
              </Field>
              <Field label="WorkingDirectory 工作目录" full>
                <Input
                  value={form.workingDirectory}
                  onChange={(event) =>
                    update("workingDirectory", event.target.value)
                  }
                  placeholder="/opt/example-app"
                />
              </Field>
              <Field
                label="ExecStart 启动命令"
                required
                full
                hint="每个参数独立转义；不要在这里填写 shell 管道、重定向或变量赋值前缀。"
              >
                <CommandFields
                  value={form.execStart}
                  onChange={(value) => updateCommand("execStart", value)}
                  required
                  executablePlaceholder="/usr/bin/node"
                  argumentLabel="启动"
                />
              </Field>
              <Field label="ExecStop 停止命令（可选）" full>
                <CommandFields
                  value={form.execStop}
                  onChange={(value) => updateCommand("execStop", value)}
                  executablePlaceholder="留空则不生成 ExecStop，例如 /usr/bin/node"
                  argumentLabel="停止"
                />
              </Field>
              <Field label="ExecReload 重载命令（可选）" full>
                <CommandFields
                  value={form.execReload}
                  onChange={(value) => updateCommand("execReload", value)}
                  executablePlaceholder="留空则不生成 ExecReload，例如 /bin/kill"
                  argumentLabel="重载"
                />
              </Field>
              <Field
                label="RestartSec 重启间隔"
                hint="例如 5、100ms、1min 30s；仅检查基础格式。"
              >
                <Input
                  value={form.restartSec}
                  onChange={(event) => update("restartSec", event.target.value)}
                  placeholder="5s"
                />
              </Field>
              <Field
                label="StandardOutput 标准日志输出"
                hint="可选择常用值或输入单个合法值；留空不设置。自定义文件可用 file:/var/log/app.log 等形式。"
              >
                <AutoComplete
                  value={form.standardOutput}
                  onChange={(value) => update("standardOutput", value)}
                  options={STANDARD_OUTPUT_OPTIONS.filter(
                    (option) => option.value !== "",
                  )}
                  placeholder="默认（通常为 journal）"
                  allowClear
                />
              </Field>
            </div>
          </Card>

          <Card
            title="环境变量与 EnvironmentFile"
            extra={
              <Button
                size="small"
                icon={<PlusOutlined />}
                onClick={() =>
                  update("environment", [
                    ...form.environment,
                    { name: "", value: "" },
                  ])
                }
              >
                添加变量
              </Button>
            }
          >
            <div className={styles.stack}>
              {form.environment.length === 0 ? (
                <span className={styles.emptyHint}>
                  尚未添加 Environment 键值对。
                </span>
              ) : null}
              {form.environment.map((env, index) => (
                <div className={styles.environmentRow} key={index}>
                  <Input
                    value={env.name}
                    onChange={(event) =>
                      updateEnvironment(index, "name", event.target.value)
                    }
                    placeholder="变量名，如 NODE_ENV"
                    aria-label={`环境变量 ${index + 1} 名称`}
                  />
                  <Input
                    value={env.value}
                    onChange={(event) =>
                      updateEnvironment(index, "value", event.target.value)
                    }
                    placeholder="变量值，空格、引号和反斜杠会安全转义"
                    aria-label={`环境变量 ${index + 1} 值`}
                  />
                  <Button
                    danger
                    type="text"
                    icon={<DeleteOutlined />}
                    aria-label={`删除环境变量 ${index + 1}`}
                    onClick={() =>
                      update(
                        "environment",
                        form.environment.filter(
                          (_, envIndex) => envIndex !== index,
                        ),
                      )
                    }
                  />
                </div>
              ))}
            </div>

            <div className={styles.filesSection}>
              <div className={styles.sectionHeading}>
                <span>EnvironmentFile 路径（可选，多项）</span>
                <Button
                  size="small"
                  type="dashed"
                  icon={<PlusOutlined />}
                  onClick={() =>
                    update("environmentFiles", [...form.environmentFiles, ""])
                  }
                >
                  添加文件
                </Button>
              </div>
              <div className={styles.stack}>
                {form.environmentFiles.map((file, index) => (
                  <div className={styles.fileRow} key={index}>
                    <Input
                      value={file}
                      onChange={(event) =>
                        updateEnvironmentFile(index, event.target.value)
                      }
                      placeholder="/etc/example-app/env"
                      aria-label={`EnvironmentFile ${index + 1}`}
                    />
                    <Button
                      danger
                      type="text"
                      icon={<DeleteOutlined />}
                      aria-label={`删除 EnvironmentFile ${index + 1}`}
                      onClick={() =>
                        update(
                          "environmentFiles",
                          form.environmentFiles.filter(
                            (_, fileIndex) => fileIndex !== index,
                          ),
                        )
                      }
                    />
                  </div>
                ))}
              </div>
            </div>
          </Card>

          <Card title="Install 与可选安全加固">
            <div className={styles.grid}>
              <Field
                label="WantedBy 安装目标"
                hint="启用开机自启通常选择 multi-user.target。"
              >
                <Select
                  mode="tags"
                  value={form.wantedBy}
                  onChange={(value) => update("wantedBy", value)}
                  options={WANTED_BY_OPTIONS}
                  tokenSeparators={[",", " "]}
                  placeholder="multi-user.target"
                />
              </Field>
              <Field
                label="RequiredBy 必需安装目标"
                hint="与 WantedBy 可同时输出；留空则省略对应指令。"
              >
                <Select
                  mode="tags"
                  value={form.requiredBy}
                  onChange={(value) => update("requiredBy", value)}
                  options={REQUIRED_BY_OPTIONS}
                  tokenSeparators={[",", " "]}
                  placeholder="multi-user.target"
                />
              </Field>
              <div className={`${styles.securityOptions} ${styles.fieldFull}`}>
                <Checkbox
                  checked={form.noNewPrivileges}
                  onChange={(event) =>
                    update("noNewPrivileges", event.target.checked)
                  }
                >
                  NoNewPrivileges=true（禁止服务进程获取新权限）
                </Checkbox>
                <Checkbox
                  checked={form.privateTmp}
                  onChange={(event) =>
                    update("privateTmp", event.target.checked)
                  }
                >
                  PrivateTmp=true（使用独立的 /tmp 与 /var/tmp）
                </Checkbox>
                <span className={styles.fieldHint}>
                  这两项是额外的安全加固，可能影响依赖共享临时目录或提权的应用；生成器不会检查兼容性。
                </span>
              </div>
            </div>
          </Card>

          <Card title="安装与启用命令提示">
            <div className={styles.stack}>
              <Field
                label="服务文件名"
                hint={
                  fileNameErrors[0] ??
                  "默认 example.service；只能填写当前目录下的单个安全文件名。"
                }
              >
                <Input
                  value={serviceFileName}
                  onChange={(event) => setServiceFileName(event.target.value)}
                  placeholder="example.service"
                  aria-label="服务文件名"
                  aria-invalid={fileNameErrors.length > 0}
                  status={fileNameErrors.length > 0 ? "error" : undefined}
                  className={styles.fileNameInput}
                />
              </Field>
              <span className={styles.fieldHint}>
                请先将下载的 Unit 文件复制到管理员确认的系统单元目录（例如
                /etc/systemd/system/）。以下命令仅供复制，通常需要 root 或
                sudo 权限；本工具不会执行任何命令。
              </span>
              {installCommands ? (
                <div className={styles.installCommands}>
                  <div className={styles.commandRow}>
                    <code>{installCommands.daemonReload}</code>
                    <Button
                      size="small"
                      icon={<CopyOutlined />}
                      aria-label="复制 daemon-reload 命令"
                      onClick={() =>
                        copyInstallCommand(installCommands.daemonReload)
                      }
                    >
                      复制
                    </Button>
                  </div>
                  <div className={styles.commandRow}>
                    <code>{installCommands.enableNow}</code>
                    <Button
                      size="small"
                      icon={<CopyOutlined />}
                      aria-label="复制 enable --now 命令"
                      onClick={() =>
                        copyInstallCommand(installCommands.enableNow)
                      }
                    >
                      复制
                    </Button>
                  </div>
                </div>
              ) : (
                <Alert
                  type="error"
                  showIcon
                  message="服务文件名不合法，暂不生成安装命令"
                  description={fileNameErrors.join("；")}
                />
              )}
            </div>
          </Card>
        </div>

        <div className={styles.previewColumn}>
          <Card
            className={styles.previewCard}
            title="实时预览"
            extra={
              <div className={styles.cardActions}>
                <Button
                  size="small"
                  icon={<CopyOutlined />}
                  disabled={!unit}
                  onClick={copy}
                >
                  复制
                </Button>
                <Button
                  size="small"
                  type="primary"
                  icon={<DownloadOutlined />}
                  disabled={!unit || fileNameErrors.length > 0}
                  onClick={download}
                >
                  下载 .service
                </Button>
              </div>
            }
          >
            {errors.length > 0 ? (
              <Alert
                className={styles.errorAlert}
                type="error"
                showIcon
                message={`请先修正 ${errors.length} 项配置`}
                description={
                  <ul className={styles.errorList}>
                    {errors.map((error, index) => (
                      <li key={`${index}-${error}`}>{error}</li>
                    ))}
                  </ul>
                }
              />
            ) : null}
            <Input.TextArea
              className={styles.codeInput}
              value={unit}
              readOnly
              spellCheck={false}
              wrap="off"
              aria-label="生成的 systemd service Unit 文本"
              placeholder="修正配置后，这里会显示可复制的 Unit 文本。"
              autoSize={{ minRows: 24, maxRows: 36 }}
            />
            <div className={styles.previewFooter}>
              下载文件名：
              {fileNameErrors.length === 0
                ? serviceFileName
                : "请先修正服务文件名"}
              <br />
              转义仅保证文本结构安全，不代表服务可启动或已通过 systemd 校验。
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default SystemdServiceGenerator;
