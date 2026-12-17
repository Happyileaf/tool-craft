/**
 * systemd .service 文本生成与基础表单校验（零依赖纯函数）。
 *
 * 安全边界：拒绝 CR/LF/NUL，所有自由文本中的反斜杠与 % 都会倍增；
 * 命令参数逐个按 systemd 双引号规则转义，环境变量名使用白名单校验。
 * 这里不解析已有 unit，也不检查可执行文件、用户、路径或真实 systemd 语义。
 */

export const SERVICE_TYPES = [
  "simple",
  "exec",
  "forking",
  "oneshot",
  "notify",
] as const;
export type ServiceType = (typeof SERVICE_TYPES)[number];

export const RESTART_POLICIES = [
  "no",
  "on-success",
  "on-failure",
  "on-abnormal",
  "on-watchdog",
  "on-abort",
  "always",
] as const;
export type RestartPolicy = (typeof RESTART_POLICIES)[number];

export interface EnvironmentVariable {
  name: string;
  value: string;
}

export interface ExecCommand {
  executable: string;
  args: string[];
}

export type ExecCommandInput = string | readonly string[] | ExecCommand;
export type EnvironmentInput =
  readonly (EnvironmentVariable | string)[] | Readonly<Record<string, string>>;

/** 表单及测试可使用的配置；所有字段均可省略，必填项由 validateConfig 报告。 */
export interface SystemdServiceConfig {
  description?: string;
  after?: string | readonly string[];
  wants?: string | readonly string[];
  type?: ServiceType | "";
  user?: string;
  group?: string;
  workingDirectory?: string;
  execStart?: ExecCommandInput;
  execStop?: ExecCommandInput;
  restart?: RestartPolicy | "";
  restartSec?: string | number;
  environment?: EnvironmentInput;
  environmentFiles?: string | readonly string[];
  wantedBy?: string | readonly string[];
  noNewPrivileges?: boolean;
  privateTmp?: boolean;
}

/** 界面使用的完整表单状态，避免在组件中处理 undefined 集合。 */
export interface SystemdFormState extends SystemdServiceConfig {
  description: string;
  after: string[];
  wants: string[];
  type: ServiceType | "";
  user: string;
  group: string;
  workingDirectory: string;
  execStart: ExecCommand;
  execStop: ExecCommand;
  restart: RestartPolicy | "";
  restartSec: string;
  environment: EnvironmentVariable[];
  environmentFiles: string[];
  wantedBy: string[];
  noNewPrivileges: boolean;
  privateTmp: boolean;
}

interface NormalizedConfig {
  description: string;
  after: string[];
  wants: string[];
  type: string;
  user: string;
  group: string;
  workingDirectory: string;
  execStart: ExecCommand | null;
  execStop: ExecCommand | null;
  restart: string;
  restartSec: string;
  environment: EnvironmentVariable[];
  environmentFiles: string[];
  wantedBy: string[];
  noNewPrivileges: boolean;
  privateTmp: boolean;
}

const ENV_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const FORBIDDEN_TEXT_PATTERN = /[\r\n\0]/;
const RESTART_SEC_TOKEN_PATTERN = /^(?:\d+(?:\.\d*)?|\.\d+)[A-Za-zµ]*$/;

function text(value: string | number | undefined): string {
  return value === undefined ? "" : String(value);
}

function trimmed(value: string | number | undefined): string {
  return text(value).trim();
}

function asArray(
  value: string | readonly string[] | undefined,
): readonly string[] {
  if (value === undefined) {
    return [];
  }
  return typeof value === "string" ? [value] : value;
}

/** 依赖项以空白或逗号分隔；换行已在校验阶段拒绝，不会变成隐式分隔。 */
function unitList(value: string | readonly string[] | undefined): string[] {
  return asArray(value)
    .flatMap((entry) => entry.split(/[\s,]+/))
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
}

function pathList(value: string | readonly string[] | undefined): string[] {
  const entries = typeof value === "string" ? value.split(",") : asArray(value);
  return entries.map((entry) => entry.trim()).filter((entry) => entry !== "");
}

function normalizeEnvironment(
  value: EnvironmentInput | undefined,
): EnvironmentVariable[] {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    return Object.entries(value).map(([name, envValue]) => ({
      name,
      value: String(envValue),
    }));
  }

  const result: EnvironmentVariable[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") {
      if (entry.name.trim() === "" && entry.value === "") {
        continue;
      }
      result.push({ name: entry.name, value: entry.value });
      continue;
    }
    if (entry.trim() === "") {
      continue;
    }
    const equalsIndex = entry.indexOf("=");
    if (equalsIndex < 0) {
      result.push({ name: entry, value: "" });
    } else {
      result.push({
        name: entry.slice(0, equalsIndex),
        value: entry.slice(equalsIndex + 1),
      });
    }
  }
  return result;
}

/**
 * 把命令字符串切分为 argv，支持单引号、双引号与反斜杠转义。
 * 仅用于表单命令到参数的映射，不调用 shell，也不执行任何内容。
 */
export function splitCommandLine(
  input: string,
): { ok: true; argv: string[] } | { ok: false; error: string } {
  const argv: string[] = [];
  let current = "";
  let hasToken = false;
  let quote: '"' | "'" | null = null;
  let index = 0;

  const pushToken = () => {
    if (hasToken) {
      argv.push(current);
      current = "";
      hasToken = false;
    }
  };

  while (index < input.length) {
    const char = input[index]!;
    if (quote !== null) {
      if (char === quote) {
        quote = null;
        hasToken = true;
        index += 1;
        continue;
      }
      if (char === "\\" && index + 1 < input.length) {
        const next = input[index + 1]!;
        if (next === quote || next === "\\") {
          current += next;
          index += 2;
          continue;
        }
      }
      current += char;
      hasToken = true;
      index += 1;
      continue;
    }

    if (/\s/.test(char)) {
      pushToken();
      index += 1;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      hasToken = true;
      index += 1;
      continue;
    }
    if (char === "\\") {
      const next = input[index + 1];
      if (next === undefined) {
        return { ok: false, error: "命令末尾存在未完成的反斜杠转义" };
      }
      if (/\s|["'\\]/.test(next)) {
        current += next;
        index += 2;
      } else {
        current += char;
        index += 1;
      }
      hasToken = true;
      continue;
    }
    current += char;
    hasToken = true;
    index += 1;
  }

  if (quote !== null) {
    return { ok: false, error: "命令中存在未闭合的引号" };
  }
  pushToken();
  return { ok: true, argv };
}

function normalizeCommand(
  value: ExecCommandInput | undefined,
): ExecCommand | null {
  if (value === undefined) {
    return null;
  }
  if (typeof value === "object" && "executable" in value) {
    return { executable: value.executable.trim(), args: [...value.args] };
  }

  if (typeof value === "string") {
    const parsed = splitCommandLine(value);
    if (!parsed.ok) {
      // validateConfig 已报告具体语法错误；这里仅在通过校验后调用。
      return { executable: value.trim(), args: [] };
    }
    return { executable: parsed.argv[0] ?? "", args: parsed.argv.slice(1) };
  }
  return { executable: value[0]?.trim() ?? "", args: value.slice(1) };
}

/** 校验配置并返回中文错误列表；空数组表示通过基础文本校验。 */
export function validateConfig(config: SystemdServiceConfig): string[] {
  const errors: string[] = [];
  const add = (message: string) => errors.push(message);

  const checkSingleLine = (field: string, raw: string | number | undefined) => {
    const value = text(raw);
    if (FORBIDDEN_TEXT_PATTERN.test(value)) {
      add(`${field} 不能包含换行、回车或 NUL 字符`);
    }
  };

  checkSingleLine("Description", config.description);
  checkSingleLine("User", config.user);
  checkSingleLine("Group", config.group);
  checkSingleLine("WorkingDirectory", config.workingDirectory);
  checkSingleLine("RestartSec", config.restartSec);

  for (const [field, value] of [
    ["After", config.after],
    ["Wants", config.wants],
    ["WantedBy", config.wantedBy],
  ] as const) {
    for (const entry of asArray(value)) {
      if (FORBIDDEN_TEXT_PATTERN.test(entry)) {
        add(`${field} 不能包含换行、回车或 NUL 字符`);
      }
    }
  }

  for (const file of pathList(config.environmentFiles)) {
    if (FORBIDDEN_TEXT_PATTERN.test(file)) {
      add("EnvironmentFile 路径不能包含换行、回车或 NUL 字符");
    }
  }

  if (
    config.type !== undefined &&
    config.type !== "" &&
    !SERVICE_TYPES.includes(config.type)
  ) {
    add(`Type 必须是 ${SERVICE_TYPES.join(" / ")} 之一`);
  }
  if (
    config.restart !== undefined &&
    config.restart !== "" &&
    !RESTART_POLICIES.includes(config.restart)
  ) {
    add(`Restart 必须是 ${RESTART_POLICIES.join(" / ")} 之一`);
  }

  const restartSec = trimmed(config.restartSec);
  if (restartSec !== "") {
    const tokens = restartSec.split(/\s+/);
    if (tokens.some((token) => !RESTART_SEC_TOKEN_PATTERN.test(token))) {
      add("RestartSec 应为非负时间值，例如 5、100ms 或 1min 30s");
    }
  }

  const validateCommand = (
    field: "ExecStart" | "ExecStop",
    input: ExecCommandInput | undefined,
    required: boolean,
  ) => {
    if (input === undefined) {
      if (required) add(`${field} 可执行文件不能为空`);
      return;
    }

    if (typeof input === "string") {
      if (FORBIDDEN_TEXT_PATTERN.test(input)) {
        add(`${field} 不能包含换行、回车或 NUL 字符`);
      }
      if (input.trim() === "") {
        if (required) add(`${field} 可执行文件不能为空`);
        return;
      }
      const parsed = splitCommandLine(input);
      if (!parsed.ok) {
        add(`${field}：${parsed.error}`);
      } else if ((parsed.argv[0] ?? "") === "" && required) {
        add(`${field} 可执行文件不能为空`);
      }
      return;
    }

    if ("executable" in input) {
      if (FORBIDDEN_TEXT_PATTERN.test(input.executable)) {
        add(`${field} 可执行文件不能包含换行、回车或 NUL 字符`);
      }
      input.args.forEach((arg, index) => {
        if (FORBIDDEN_TEXT_PATTERN.test(arg)) {
          add(`${field} 第 ${index + 1} 个参数不能包含换行、回车或 NUL 字符`);
        }
      });
      const hasStopContent =
        input.executable.trim() !== "" || input.args.some((arg) => arg !== "");
      if (required && input.executable.trim() === "") {
        add(`${field} 可执行文件不能为空`);
      }
      if (!required && input.executable.trim() === "" && hasStopContent) {
        add(`${field} 填写参数时也必须填写可执行文件`);
      }
      return;
    }

    input.forEach((arg, index) => {
      if (FORBIDDEN_TEXT_PATTERN.test(arg)) {
        add(`${field} 第 ${index + 1} 个参数不能包含换行、回车或 NUL 字符`);
      }
    });
    if ((input[0] ?? "").trim() === "" && required) {
      add(`${field} 可执行文件不能为空`);
    }
  };

  validateCommand("ExecStart", config.execStart, true);
  validateCommand("ExecStop", config.execStop, false);

  normalizeEnvironment(config.environment).forEach((env, index) => {
    const label = `第 ${index + 1} 个环境变量`;
    if (
      FORBIDDEN_TEXT_PATTERN.test(env.name) ||
      FORBIDDEN_TEXT_PATTERN.test(env.value)
    ) {
      errors.push(`${label}的名称或值不能包含换行、回车或 NUL 字符`);
    }
    if (env.name.trim() === "") {
      errors.push(`${label}名称不能为空`);
    } else if (!ENV_NAME_PATTERN.test(env.name.trim())) {
      errors.push(
        `${label}名称「${env.name}」非法，应匹配 [A-Za-z_][A-Za-z0-9_]*`,
      );
    }
  });

  return errors;
}

/** validateConfig 的语义化别名。 */
export const validateUnitConfig = validateConfig;

function normalize(config: SystemdServiceConfig): NormalizedConfig {
  return {
    description: trimmed(config.description),
    after: unitList(config.after),
    wants: unitList(config.wants),
    type: trimmed(config.type),
    user: trimmed(config.user),
    group: trimmed(config.group),
    workingDirectory: trimmed(config.workingDirectory),
    execStart: normalizeCommand(config.execStart),
    execStop: normalizeCommand(config.execStop),
    restart: trimmed(config.restart),
    restartSec: trimmed(config.restartSec),
    environment: normalizeEnvironment(config.environment),
    environmentFiles: pathList(config.environmentFiles),
    wantedBy: unitList(config.wantedBy),
    noNewPrivileges: config.noNewPrivileges === true,
    privateTmp: config.privateTmp === true,
  };
}

/**
 * 转义会被 systemd 解析的字符：反斜杠倍增，% 倍增以禁止 specifier 展开，
 * 双引号前加反斜杠。CR/LF 等注入字符应由 validateConfig 拒绝。
 */
export function escapeSystemdText(value: string): string {
  if (FORBIDDEN_TEXT_PATTERN.test(value)) {
    throw new Error("systemd 文本不能包含换行、回车或 NUL 字符");
  }
  return value.replace(/\\/g, "\\\\").replace(/%/g, "%%").replace(/"/g, '\\"');
}

function quoteScalar(value: string): string {
  const escaped = escapeSystemdText(value);
  if (/\s|["']/.test(value)) {
    return `"${escaped}"`;
  }
  return escaped;
}

/** 逐参数生成 systemd 命令行 token；空参数也必须保留为 ""。 */
export function quoteExecArgument(value: string): string {
  const escaped = escapeSystemdText(value);
  const needsQuotes =
    value === "" || /\s|["'\\]/.test(value) || /[;|&<>()`$]/.test(value);
  return needsQuotes ? `"${escaped}"` : escaped;
}

function commandLine(command: ExecCommand): string {
  return [command.executable, ...command.args].map(quoteExecArgument).join(" ");
}

function emitOptional(lines: string[], key: string, value: string): void {
  if (value !== "") {
    lines.push(`${key}=${quoteScalar(value)}`);
  }
}

function emitDescription(lines: string[], value: string): void {
  if (value === "") return;
  const formatted = /["']/.test(value)
    ? quoteScalar(value)
    : escapeSystemdText(value);
  lines.push(`Description=${formatted}`);
}

/**
 * 生成完整 Unit/Service/Install 文本。
 * 校验失败时抛错，避免调用方误把包含非法换行的配置当作安全结果。
 */
export function generateUnit(config: SystemdServiceConfig): string {
  const errors = validateConfig(config);
  if (errors.length > 0) {
    throw new Error(`systemd 配置校验失败：\n${errors.join("\n")}`);
  }

  const model = normalize(config);
  const unitLines: string[] = ["[Unit]"];
  emitDescription(unitLines, model.description);
  if (model.after.length > 0) {
    unitLines.push(`After=${model.after.map(quoteScalar).join(" ")}`);
  }
  if (model.wants.length > 0) {
    unitLines.push(`Wants=${model.wants.map(quoteScalar).join(" ")}`);
  }

  const serviceLines: string[] = ["[Service]"];
  emitOptional(serviceLines, "Type", model.type);
  emitOptional(serviceLines, "User", model.user);
  emitOptional(serviceLines, "Group", model.group);
  emitOptional(serviceLines, "WorkingDirectory", model.workingDirectory);
  if (model.execStart !== null && model.execStart.executable !== "") {
    serviceLines.push(`ExecStart=${commandLine(model.execStart)}`);
  }
  if (model.execStop !== null && model.execStop.executable !== "") {
    serviceLines.push(`ExecStop=${commandLine(model.execStop)}`);
  }
  emitOptional(serviceLines, "Restart", model.restart);
  emitOptional(serviceLines, "RestartSec", model.restartSec);
  for (const env of model.environment) {
    if (env.name.trim() === "") continue;
    const assignment = `${env.name.trim()}=${env.value}`;
    serviceLines.push(`Environment=${quoteExecArgument(assignment)}`);
  }
  for (const file of model.environmentFiles) {
    serviceLines.push(`EnvironmentFile=${quoteScalar(file)}`);
  }
  if (model.noNewPrivileges) {
    serviceLines.push("NoNewPrivileges=true");
  }
  if (model.privateTmp) {
    serviceLines.push("PrivateTmp=true");
  }

  const blocks = [unitLines.join("\n"), serviceLines.join("\n")];
  if (model.wantedBy.length > 0) {
    blocks.push(
      [
        "[Install]",
        `WantedBy=${model.wantedBy.map(quoteScalar).join(" ")}`,
      ].join("\n"),
    );
  }
  return `${blocks.join("\n\n")}\n`;
}

export const generateUnitText = generateUnit;
