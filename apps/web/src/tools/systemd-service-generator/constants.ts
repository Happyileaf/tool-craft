import {
  RESTART_POLICIES,
  SERVICE_TYPES,
  type SystemdFormState,
} from "./utils/systemd";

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

/** 空白表单；ExecStart 保留一行，便于直接填写。 */
export function createEmptyConfig(): SystemdFormState {
  return {
    description: "",
    after: [],
    wants: [],
    type: "",
    user: "",
    group: "",
    workingDirectory: "",
    execStart: { executable: "", args: [] },
    execStop: { executable: "", args: [] },
    restart: "",
    restartSec: "",
    environment: [],
    environmentFiles: [],
    wantedBy: [],
    noNewPrivileges: false,
    privateTmp: false,
  };
}

/** 可安全载入并继续编辑的完整示例。 */
export function createSampleConfig(): SystemdFormState {
  return {
    description: "Example Node.js web service",
    after: ["network-online.target"],
    wants: ["network-online.target"],
    type: "simple",
    user: "nodeapp",
    group: "nodeapp",
    workingDirectory: "/opt/example-app",
    execStart: {
      executable: "/usr/bin/node",
      args: ["server.js", "--port", "8080"],
    },
    execStop: { executable: "", args: [] },
    restart: "on-failure",
    restartSec: "5s",
    environment: [
      { name: "NODE_ENV", value: "production" },
      { name: "PORT", value: "8080" },
    ],
    environmentFiles: ["/etc/example-app/env"],
    wantedBy: ["multi-user.target"],
    noNewPrivileges: true,
    privateTmp: true,
  };
}

export const DEFAULT_CONFIG: SystemdFormState = createSampleConfig();
export const SAMPLE_CONFIG = DEFAULT_CONFIG;
