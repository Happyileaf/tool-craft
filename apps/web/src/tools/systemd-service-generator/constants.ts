import {
  RESTART_POLICIES,
  SERVICE_TYPES,
  STANDARD_OUTPUT_VALUES,
  type CompleteSystemdFormState,
} from "./utils/systemd";

export const DEFAULT_SERVICE_FILE_NAME = "example.service";

const toOptions = (values: readonly string[]) =>
  values.map((value) => ({ value, label: value }));

export const TYPE_OPTIONS = [
  { value: "", label: "不设置（使用 systemd 默认值）" },
  ...toOptions(SERVICE_TYPES),
];

export const RESTART_OPTIONS = [
  { value: "", label: "不设置（使用 systemd 默认值）" },
  ...toOptions(RESTART_POLICIES),
];

export const STANDARD_OUTPUT_OPTIONS = [
  { value: "", label: "不设置（使用 systemd 默认值）" },
  ...toOptions(STANDARD_OUTPUT_VALUES),
];

export const UNIT_TARGET_OPTIONS = [
  "network-online.target",
  "network.target",
  "multi-user.target",
  "graphical.target",
].map((value) => ({ value, label: value }));

export const WANTED_BY_OPTIONS = [
  "multi-user.target",
  "graphical.target",
  "default.target",
  "rescue.target",
].map((value) => ({ value, label: value }));

export const REQUIRED_BY_OPTIONS = WANTED_BY_OPTIONS;

/** 空白表单；ExecStart 保留一行，便于直接填写。 */
export function createEmptyConfig(): CompleteSystemdFormState {
  return {
    description: "",
    after: [],
    wants: [],
    requires: [],
    type: "",
    user: "",
    group: "",
    workingDirectory: "",
    execStart: { executable: "", args: [] },
    execStop: { executable: "", args: [] },
    execReload: { executable: "", args: [] },
    restart: "",
    restartSec: "",
    standardOutput: "",
    environment: [],
    environmentFiles: [],
    wantedBy: [],
    requiredBy: [],
    noNewPrivileges: false,
    privateTmp: false,
  };
}

/** 可安全载入并继续编辑的完整示例。 */
export function createSampleConfig(): CompleteSystemdFormState {
  return {
    description: "Example Node.js web service",
    after: ["network-online.target"],
    wants: ["network-online.target"],
    requires: [],
    type: "simple",
    user: "nodeapp",
    group: "nodeapp",
    workingDirectory: "/opt/example-app",
    execStart: {
      executable: "/usr/bin/node",
      args: ["server.js", "--port", "8080"],
    },
    execStop: { executable: "", args: [] },
    execReload: { executable: "", args: [] },
    restart: "on-failure",
    restartSec: "5s",
    standardOutput: "",
    environment: [
      { name: "NODE_ENV", value: "production" },
      { name: "PORT", value: "8080" },
    ],
    environmentFiles: ["/etc/example-app/env"],
    wantedBy: ["multi-user.target"],
    requiredBy: [],
    noNewPrivileges: true,
    privateTmp: true,
  };
}

export const DEFAULT_CONFIG: CompleteSystemdFormState = createSampleConfig();
export const SAMPLE_CONFIG = DEFAULT_CONFIG;
