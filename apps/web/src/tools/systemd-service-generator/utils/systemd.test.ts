import { describe, expect, it } from "vitest";
import {
  STANDARD_OUTPUT_VALUES,
  buildInstallCommands,
  escapeSystemdText,
  generateUnit,
  quoteExecArgument,
  splitCommandLine,
  validateConfig,
  validateServiceFileName,
  type SystemdServiceConfig,
} from "./systemd";

function validConfig(
  overrides: Partial<SystemdServiceConfig> = {},
): SystemdServiceConfig {
  return {
    execStart: "/usr/local/bin/demo",
    ...overrides,
  };
}

describe("generateUnit 固定配置", () => {
  it("按 Unit/Service/Install 固定顺序生成完整快照", () => {
    const config = validConfig({
      description: "Demo Service",
      after: ["network-online.target"],
      wants: ["network-online.target", "redis.service"],
      type: "notify",
      user: "demo",
      group: "demo",
      workingDirectory: "/opt/demo",
      execStart: ["/usr/local/bin/demo", "--config", "/etc/demo/demo.toml"],
      execStop: ["/usr/local/bin/demo-stop", "--graceful"],
      restart: "always",
      restartSec: "5s",
      environment: [
        { name: "NODE_ENV", value: "production" },
        { name: "PORT", value: "8080" },
      ],
      environmentFiles: ["/etc/demo/env"],
      wantedBy: ["multi-user.target"],
      noNewPrivileges: true,
      privateTmp: true,
    });

    expect(generateUnit(config)).toBe(
      [
        "[Unit]",
        "Description=Demo Service",
        "After=network-online.target",
        "Wants=network-online.target redis.service",
        "",
        "[Service]",
        "Type=notify",
        "User=demo",
        "Group=demo",
        "WorkingDirectory=/opt/demo",
        "ExecStart=/usr/local/bin/demo --config /etc/demo/demo.toml",
        "ExecStop=/usr/local/bin/demo-stop --graceful",
        "Restart=always",
        "RestartSec=5s",
        "Environment=NODE_ENV=production",
        "Environment=PORT=8080",
        "EnvironmentFile=/etc/demo/env",
        "NoNewPrivileges=true",
        "PrivateTmp=true",
        "",
        "[Install]",
        "WantedBy=multi-user.target",
        "",
      ].join("\n"),
    );
  });

  it("多选依赖以空格连接，空可选字段、空环境变量和关闭的安全开关均省略", () => {
    const output = generateUnit(
      validConfig({
        description: "   ",
        after: ["network.target", "remote-fs.target"],
        wants: [],
        type: "",
        user: "",
        group: "",
        workingDirectory: "",
        execStop: { executable: "", args: [] },
        restart: "",
        restartSec: "",
        environment: [
          { name: "EMPTY_VALUE", value: "" },
          { name: "", value: "" },
        ],
        environmentFiles: [],
        wantedBy: [],
        noNewPrivileges: false,
        privateTmp: false,
      }),
    );

    expect(output).toBe(
      [
        "[Unit]",
        "After=network.target remote-fs.target",
        "",
        "[Service]",
        "ExecStart=/usr/local/bin/demo",
        "Environment=EMPTY_VALUE=",
        "",
      ].join("\n"),
    );
    expect(output).not.toContain("Description=");
    expect(output).not.toContain("Wants=");
    expect(output).not.toContain("ExecStop=");
    expect(output).not.toContain("Restart=");
    expect(output).not.toContain("RestartSec=");
    expect(output).not.toContain("EnvironmentFile=");
    expect(output).not.toContain("NoNewPrivileges");
    expect(output).not.toContain("PrivateTmp");
    expect(output).not.toContain("[Install]");
  });

  it("接受逗号或换行外的空白分隔依赖字符串", () => {
    const output = generateUnit(
      validConfig({
        after: "network-online.target, redis.service",
        wantedBy: "multi-user.target graphical.target",
      }),
    );
    expect(output).toContain("After=network-online.target redis.service");
    expect(output).toContain("WantedBy=multi-user.target graphical.target");
  });

  it("输出 Requires、ExecReload、StandardOutput 和 RequiredBy", () => {
    const output = generateUnit(
      validConfig({
        requires: ["postgresql.service", "redis.service"],
        execReload: '/bin/kill -HUP "main process"',
        standardOutput: "journal+console",
        wantedBy: ["multi-user.target"],
        requiredBy: ["graphical.target"],
      }),
    );

    expect(output).toContain(
      "Requires=postgresql.service redis.service",
    );
    expect(output).toContain(
      'ExecReload=/bin/kill -HUP "main process"',
    );
    expect(output).toContain("StandardOutput=journal+console");
    expect(output).toContain("[Install]");
    expect(output).toContain(
      ["WantedBy=multi-user.target", "RequiredBy=graphical.target"].join("\n"),
    );
  });

  it("新增字段缺省或为空时全部省略，且不产生空 Install 区块", () => {
    const output = generateUnit(
      validConfig({
        requires: [],
        execReload: { executable: "", args: [""] },
        standardOutput: "   ",
        wantedBy: [],
        requiredBy: [],
      }),
    );

    expect(output).not.toContain("Requires=");
    expect(output).not.toContain("ExecReload=");
    expect(output).not.toContain("StandardOutput=");
    expect(output).not.toContain("RequiredBy=");
    expect(output).not.toContain("[Install]");
  });

  it("StandardOutput 支持常用值和单个自定义值，并拒绝未知或多值输入", () => {
    for (const value of STANDARD_OUTPUT_VALUES) {
      expect(
        generateUnit(validConfig({ standardOutput: value })),
      ).toContain(`StandardOutput=${value}`);
    }
    expect(
      generateUnit(
        validConfig({ standardOutput: "append:/var/log/demo.log" }),
      ),
    ).toContain("StandardOutput=append:/var/log/demo.log");
    expect(
      generateUnit(
        validConfig({ standardOutput: "append:/var/log/demo app.log" }),
      ),
    ).toContain('StandardOutput="append:/var/log/demo app.log"');

    expect(
      validateConfig(validConfig({ standardOutput: "sometimes" })).join(),
    ).toMatch(/StandardOutput/);
    expect(
      validateConfig(validConfig({ standardOutput: "journal null" })).join(),
    ).toMatch(/StandardOutput/);
  });
});

describe("安装文件名与命令", () => {
  it("接受默认及常见安全 .service 文件名并生成两条安装命令", () => {
    for (const fileName of [
      "example.service",
      "my-app_2.service",
      "demo@1.service",
    ]) {
      expect(validateServiceFileName(fileName)).toEqual([]);
    }

    expect(buildInstallCommands("example.service")).toEqual({
      daemonReload: "systemctl daemon-reload",
      enableNow: "systemctl enable --now example.service",
    });
  });

  it.each([
    "",
    "   ",
    "../evil.service",
    "/etc/systemd/system/evil.service",
    "evil.service\nExecStart=/bin/evil",
    "evil.service\r",
    "evil.service\0",
    "evil",
    "evil.txt",
    ".service",
    "evil;reboot.service",
  ])("拒绝不安全或不匹配的服务文件名：%j", (fileName) => {
    expect(validateServiceFileName(fileName).length).toBeGreaterThan(0);
    expect(buildInstallCommands(fileName)).toBeNull();
  });
});

describe("命令与自由文本转义", () => {
  it("逐参数保留空格、双引号、反斜杠、空参数与百分号", () => {
    const output = generateUnit(
      validConfig({
        execStart: {
          executable: "/opt/my app/demo",
          args: [
            "hello world",
            'say "hi"',
            "C:\\Program Files\\app",
            "100%",
            "",
            "--x=a;b",
          ],
        },
      }),
    );

    expect(output).toContain(
      "ExecStart=" +
        '"/opt/my app/demo" ' +
        '"hello world" ' +
        '"say \\"hi\\"" ' +
        '"C:\\\\Program Files\\\\app" ' +
        "100%% " +
        '"" ' +
        '"--x=a;b"',
    );
  });

  it("Description、路径与依赖中的反斜杠、引号和百分号不会原样保留", () => {
    const output = generateUnit(
      validConfig({
        description: '100% C:\\temp "quoted"',
        workingDirectory: "/srv/100%\\data",
        after: "foo%bar.service",
      }),
    );
    expect(output).toContain('Description="100%% C:\\\\temp \\"quoted\\""');
    expect(output).toContain("WorkingDirectory=/srv/100%%\\\\data");
    expect(output).toContain("After=foo%%bar.service");
    expect(escapeSystemdText('a\\b%"')).toBe('a\\\\b%%\\"');
    expect(() => escapeSystemdText("a\nExecStart=/bin/evil")).toThrow(/换行/);
    expect(quoteExecArgument("plain")).toBe("plain");
  });

  it("命令字符串支持单双引号与反斜杠，但不调用 shell", () => {
    expect(splitCommandLine(`/bin/app 'a b' "c\\"d" e\\ f`)).toEqual({
      ok: true,
      argv: ["/bin/app", "a b", 'c"d', "e f"],
    });
    expect(splitCommandLine(String.raw`C:\app\demo.exe C:\temp\file`)).toEqual({
      ok: true,
      argv: [String.raw`C:\app\demo.exe`, String.raw`C:\temp\file`],
    });
    expect(splitCommandLine('/bin/app "unclosed')).toMatchObject({ ok: false });
    expect(splitCommandLine("/bin/app \\")).toMatchObject({ ok: false });
  });
});

describe("环境变量", () => {
  it("支持记录与多项数组，名称校验后对完整赋值安全引用", () => {
    const output = generateUnit(
      validConfig({
        environment: [
          "PLAIN=abc",
          { name: "MESSAGE", value: 'hello "world"' },
          { name: "WINDOWS", value: "C:\\tmp\\100%" },
        ],
      }),
    );
    expect(output).toContain("Environment=PLAIN=abc");
    expect(output).toContain('Environment="MESSAGE=hello \\"world\\""');
    expect(output).toContain('Environment="WINDOWS=C:\\\\tmp\\\\100%%"');
  });

  it("拒绝非法变量名、空名称以及换行注入", () => {
    expect(
      validateConfig(
        validConfig({ environment: [{ name: "1BAD", value: "x" }] }),
      ).join(),
    ).toMatch(/非法/);
    expect(
      validateConfig(
        validConfig({ environment: [{ name: "BAD-NAME", value: "x" }] }),
      ),
    ).toHaveLength(1);
    expect(
      validateConfig(
        validConfig({ environment: [{ name: "", value: "x" }] }),
      ).join(),
    ).toMatch(/不能为空/);

    const newlineEnv = validateConfig(
      validConfig({
        environment: [{ name: "GOOD", value: "x\nExecStart=/bin/evil" }],
      }),
    );
    expect(newlineEnv.join()).toMatch(/换行/);
    expect(() =>
      generateUnit(
        validConfig({ environment: [{ name: "GOOD", value: "x\nEvil=1" }] }),
      ),
    ).toThrow(/校验失败/);
  });
});

describe("配置校验", () => {
  it("要求 ExecStart，并检查枚举与 RestartSec", () => {
    expect(validateConfig({}).join()).toMatch(/ExecStart/);
    expect(
      validateConfig(validConfig({ type: "bad" as never })).join(),
    ).toMatch(/Type/);
    expect(
      validateConfig(validConfig({ restart: "sometimes" as never })).join(),
    ).toMatch(/Restart/);
    expect(validateConfig(validConfig({ restartSec: "-1" })).join()).toMatch(
      /RestartSec/,
    );
    expect(validateConfig(validConfig({ restartSec: "1min 30s" }))).toEqual([]);
  });

  it.each([
    ["Description", { description: "x\nWants=evil.service" }],
    ["After", { after: ["network.target\nWants=evil.service"] }],
    ["Requires", { requires: "network.target\rWants=evil.service" }],
    ["RequiredBy", { requiredBy: ["multi-user.target\nWantedBy=evil"] }],
    ["StandardOutput", { standardOutput: "journal\nExecStart=/bin/evil" }],
    ["WorkingDirectory", { workingDirectory: "/tmp\nExecStart=/bin/evil" }],
    ["EnvironmentFile", { environmentFiles: "/etc/env\nExecStart=/bin/evil" }],
    ["ExecStart", { execStart: "/bin/app\nExecStart=/bin/evil" }],
    [
      "ExecStop",
      { execStop: { executable: "/bin/stop\nPrivateTmp=false", args: [] } },
    ],
    [
      "ExecReload",
      { execReload: ["/bin/reload\nExecStart=/bin/evil"] },
    ],
  ])("拒绝 %s 中的换行指令注入", (field, overrides) => {
    const errors = validateConfig(validConfig(overrides));
    expect(errors.join()).toMatch(/换行/);
    expect(() => generateUnit(validConfig(overrides))).toThrow(field);
  });

  it("拒绝命令参数中的 CR 与 NUL", () => {
    expect(
      validateConfig(
        validConfig({ execStart: ["/bin/app", "ok\rEvil=1"] }),
      ).join(),
    ).toMatch(/换行/);
    expect(
      validateConfig(
        validConfig({ execStart: ["/bin/app", "ok\0Evil=1"] }),
      ).join(),
    ).toMatch(/NUL/);
  });
});
