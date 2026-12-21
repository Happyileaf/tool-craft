# apps/web 变更日志

> 变更日志填写规范见 [docs/guide/changelog-guide.md](../../docs/guide/changelog-guide.md)。

## 日志

## 2026-12-21 ：【Agent自主迭代】新增 10 个研发诊断与数据处理工具（含 Git 状态、CSV、冲突扫描、测试报告、OpenAPI 与 GitHub Actions）

- **新增**：OpenAPI 有限破坏性变更检查器（openapi-breaking-change-checker）— 比较两份 OpenAPI 3.x JSON 的操作删除、新增必填参数及可选改必填，合并路径级与操作级参数并解析同文件局部 `$ref`，导出 Markdown/JSON；不支持 YAML、Swagger 2.0、外部引用、请求体或响应 Schema 兼容性判断
- **新增**：GitHub Actions needs 依赖与循环检查器（github-actions-needs-checker）— 解析字符串与数组 `needs`，展示依赖边、最长路径层级、入口/汇聚/孤立 Job，定位缺失、重复、自依赖及多节点环；不执行 workflow、不展开矩阵，也不把 `if`、reusable 或结果表达式误作依赖
- **新增**：GitHub Actions Matrix 组合展开器（github-actions-matrix-expander）— 展开对象及数组变量的笛卡尔积，按官方规则处理 `exclude` 与顺序 `include`，输出最终组合数、逐组变量表和 JSON；不解析表达式、不运行 Actions，也不读取远端配置
- **新增**：JUnit XML 测试报告汇总器（junit-xml-summary）— 合并粘贴或批量选择的多份 JUnit XML，统计用例状态、耗时、通过率、套件/类分布与最慢用例，集中检索 failure/error 消息及堆栈并导出 JSON/Markdown；耗时为报告求和而非墙钟时间，不执行测试或上传报告
- **新增**：Git numstat 历史变更热点分析器（git-numstat-hotspots）— 按提交边界聚合文件提交频次、新增/删除行与 churn，识别二进制及重命名记录，保留异常行号并支持搜索、排序、最小提交数筛选和 CSV/JSON 导出；不执行 Git、不访问仓库或跨提交追溯重命名
- **新增**：Git Status Porcelain 解析器（git-status-porcelain-parser）— 解析 porcelain v1 的 XY 状态、重命名/复制、未跟踪、忽略与冲突项，保留原始行号并提供逐行诊断、筛选及 JSON/CSV 导出；不执行 Git、不读取仓库
- **新增**：CSV 列选择与顺序重排器（csv-column-projector）— 按名称或序号选择、搜索、去重并拖动排序列，输出保留字段文本的合法 CSV；支持引号、CRLF、字段内换行和异常行诊断，大文本在 Worker 中处理
- **新增**：Git 合并冲突标记扫描器（conflict-marker-scanner）— 粘贴或批量选择文本文件，定位冲突标记、ours/theirs 区段与上下文，检测未闭合、缺失分隔、嵌套及乱序异常并导出 JSON/CSV；不执行三路合并
- **新增**：Jest JSON 测试报告摘要器（jest-json-summary）— 汇总单次 Jest 报告的套件、用例状态、耗时与快照，检索失败名称、testExecError、断言消息和堆栈，支持筛选及 JSON/CSV 导出；不启动 Jest、不合并多次运行
- **新增**：CSV 分组汇总器（csv-group-aggregate）— 按 1–3 个字段分组并执行计数、非空计数、求和、均值、最小值和最大值，区分空值与非数值，支持排序及完整 CSV/JSON 导出；解析与聚合在 Worker 中完成

## 2026-12-20 ：【Agent自主迭代】新增环境变量契约、时间区间、WebAuthn、Git 引用、hosts、CUE、UF2、FAT32、CSV 安全、DTMF，以及 Go/Python/Maven/strace/Server-Timing 等 20 个工具

- **新增**：Go panic 与 goroutine 崩溃栈摘要器（go-panic-goroutine-summary）— 解析 panic/fatal error、多 goroutine、created by 与省略栈帧，统计状态和崩溃协程，提取顶部业务帧并按稳定签名分组相似栈；支持混杂日志诊断、筛选、完整 JSON 与当前筛选 CSV 导出，不执行 Go 或读取源码
- **新增**：Python requirements / constraints 约束审计器（python-requirements-audit）— 解析续行、extras、marker、hash、选项及 URL/VCS/本地依赖，检查重复包、跨文件 pin 与版本约束冲突并定位行号；支持筛选、统计和完整 JSON/CSV 导出，不递归 include、不判断 marker 真假、不联网下载或校验 hash
- **新增**：Maven 依赖树冲突摘要器（maven-dependency-tree-summary）— 解析多模块 dependency:tree、scope、classifier、optional、omitted 与 managed-from，按 GA 聚合多版本并保留完整依赖路径、来源行号和警告；支持筛选及完整 JSON/CSV 导出，不执行 Maven、不下载 POM
- **新增**：strace 系统调用日志聚合器（strace-log-summary）— 按 syscall、PID、errno 和返回值统计调用、错误与显式耗时，支持 unfinished/resumed 配对、慢调用及错误筛选、稳定排序、分页和完整 JSON/CSV 导出；不执行 strace，缺失耗时不按 0 或时间差补算，导出不含调用参数和原始整行
- **新增**：HTTP Server-Timing 响应头解析器（server-timing-parser）— 解析多字段、metric、dur、desc、quoted-string 转义及扩展参数，定位行列和偏移诊断，提供同名聚合、筛选及完整 JSON/CSV 导出；不发送请求，不处理 HTTP 折叠续行或完整响应
- **新增**：CUE Sheet 音轨索引解析与校验器（cue-sheet-parser）— 按 FILE/TRACK/INDEX 层级展示标题、表演者、轨道类型和索引时间，检查非法编号、重复索引、75fps 时间码、缺失层级及时间倒退警告，支持摘要与 JSON 导出；不切分音频或读取实际媒体文件
- **新增**：UF2 固件块解析与校验器（uf2-firmware-block-parser）— 逐块读取 magic、地址、载荷长度、块序号、family 与 flags，汇总地址范围和缺失/重复/乱序块，定位非 512 倍数、越界及头部异常；不执行、烧录或转换固件
- **新增**：FAT32 引导扇区与 BPB 只读解析器（fat32-bpb-parser）— 读取 FAT32 基础与扩展参数字段，计算布局、簇数和容量，校验签名、簇大小、FAT 尺寸、根簇及边界，并可检查可选 FSInfo；不遍历 FAT/目录，不支持 FAT12/16/exFAT
- **新增**：CSV 公式注入风险单元格扫描器（csv-formula-injection-scanner）— 识别前导空白或控制字符后的 `= + - @`，定位物理行、逻辑记录、列名及原始内容，支持忽略列、前缀/风险筛选和 JSON 导出；仅标记需人工确认的潜在风险，不执行或自动清洗单元格
- **新增**：DTMF 双音多频拨号音生成器（dtmf-tone-generator）— 支持 16 个标准按键、自定义音长/间隔/采样率/音量、浏览器试听与停止，并导出单声道 16-bit PCM WAV；仅在本地合成音频，不拨号或发送电话信号
- **新增**：环境变量契约差异检查器（env-contract-diff）— 比较模板与当前配置的键集合、空值、重复和无效行，报告仅含变量名、状态、侧别与行号，编辑值始终遮蔽且不进入复制或导出；不读取进程环境、不验证密钥有效性
- **新增**：时间区间集合计算器（time-interval-set-calculator）— 对两组带时区的 ISO 半开区间执行合并、交集、双向差集、对称差与指定范围空档计算，输出 UTC ISO 时间、时长及 JSON/CSV；不引入时区数据库、重复日程或工作日历
- **新增**：WebAuthn authenticatorData 解码器（webauthn-authdata-decoder）— 从 Hex 或 Base64URL 解析 rpIdHash、flags、signCount，AT 存在时继续解析 AAGUID、credentialId 及其长度，并定位截断、长度越界和剩余字节；不验签、不解析完整 COSE、attestationObject 或 extensions
- **新增**：Git 引用名称批量校验器（git-ref-name-validator）— 按 branch、tag 或完整 ref 模式逐行定位非法字符、连续点、`.lock`、路径段及 `@{` 等问题，检查重复引用与 `foo`/`foo/bar` 文件目录冲突并导出报告；不执行 Git、不访问远端
- **新增**：Hosts 语法与地址冲突诊断器（hosts-file-conflict-checker）— 严格校验 IPv4、IPv6 与主机名，汇总完全重复映射、同主机多地址及重复 IP/主机名，保留来源行号并支持筛选和导出；不做 DNS 查询、不读取或修改系统 hosts 文件
- **新增**：COBS 帧编解码器（cobs-codec）— 在 Hex 字节与 Consistent Overhead Byte Stuffing 编码间双向转换，支持可选追加 00 帧分隔符并定位截断码块、帧内 00 等错误；不处理串口收发，所有数据留在浏览器本地
- **新增**：Python .pyc 文件头解析器（pyc-header-parser）— 读取本地文件或 Hex 的前 16 字节，解析 magic、flags、时间戳或 PEP 552 哈希失效字段，提示截断头部、非法 flags 与异常 magic；不反序列化 marshal、不执行字节码
- **新增**：IPv4 最长前缀路由查找器（ipv4-longest-prefix-router）— 解析静态路由表并按前缀长度、管理距离和输入顺序选择最终路由，展示全部匹配项、来源行、下一跳及主机位归一化警告；不运行 BGP/OSPF、不转发真实报文
- **新增**：.gitmodules 与 git submodule status 一致性检查器（gitmodules-status-checker）— 检查重复名称/路径、缺失必填字段、绝对路径与目录逃逸，并关联未初始化、提交不一致和合并冲突状态；不执行 Git、不访问远端
- **新增**：JSON 数字精度审计器（json-number-precision-auditor）— 保留 number 原始词法，定位超出 JS 安全整数范围的整数字面量，输出 JSON Pointer、行列和原始值，支持指数及小数形式的整数值；不改写 JSON、不执行 BigInt 转换，也不检查普通小数的全部浮点误差

## 2026-12-19 ：【Agent自主迭代】新增 15 个研发诊断、配置检查、日志处理、CSV 分析与国际化校验工具

- **新增**：.gitignore 命中与忽略状态调试器（gitignore-match-debugger）— 逐行演示规则匹配、取反、目录继承与父目录排除阻断，展示来源行号、完整命中链和最终忽略状态；不扫描真实仓库、不查询 Git 跟踪状态
- **新增**：CSV 拆分与合并（保留表头）（csv-split-merge）— 按数据行拆分或按顺序合并结构一致的 CSV，支持引号内逗号与换行、转义双引号、BOM、重复表头及行级错误定位；仅处理 UTF-8 逗号分隔文本，所有数据留在浏览器本地
- **新增**：CSV 数据画像与质量检查表（csv-profile）— 统计各列缺失率、唯一值、类型、数值与日期范围及高频值，识别重复行和异常列数，支持分隔符配置、筛选和导出；不修正原始数据，并对字符数、行数和单元格数设置处理上限
- **新增**：Nginx location 匹配优先级推演器（nginx-location-tester）— 推演精确、最长前缀、^~ 与有序正则的选择过程，展示最终 location、命中行号、匹配类型及候选淘汰原因；不执行 nginx、rewrite、try_files 或代理请求
- **新增**：npm scripts 调用链与缺失命令检查器（npm-scripts-graph）— 区分显式 npm 调用与 pre/post 生命周期关联，展示缺失脚本、可达路径、直接/间接循环和动态命令警告；不执行脚本、不读取其他项目文件或分析外部 workspace
- **新增**：多语言消息占位符一致性检查器（i18n-placeholder-checker）— 比较最多 8 种扁平 JSON 语言资源的键集合及花括号、printf 占位符，定位缺键、多键、变量与位置参数差异，提供 JSON Pointer、筛选及报告导出；不展开嵌套资源、不执行 ICU 语义解析，22 个 Vitest 用例
- **新增**：跨平台文件名可移植性检查器（filename-portability-checker）— 检查 Windows 非法字符、保留设备名、尾点空格、路径长度及绝对路径/穿越风险，识别同目录大小写与 Unicode 规范化冲突，支持筛选及 CSV 导出；不访问文件系统或自动改名，14 个 Vitest 用例
- **新增**：JSON-RPC 2.0 消息校验器（json-rpc-message-validator）— 校验单条与批量请求、通知、响应及错误对象，提供消息级统计、JSON Pointer、语法错误行列、标准错误码说明及报告导出；不发送请求、不验证业务参数 Schema，28 个 Vitest 用例
- **新增**：大文本日志随机抽样器（log-line-sampler）— 支持固定种子随机无放回与等距抽样，保留原始行号、空行策略及两种输出格式，按原行号排序并支持复制下载；相同输入与配置可复现，不使用 Math.random，15 个 Vitest 用例
- **新增**：ANSI 终端控制序列清理器（ansi-control-sequence-cleaner）— 移除 SGR、CSI、OSC 等终端控制序列并分类统计，保留可见文本与换行，对不完整或未知 ESC 序列保留原文并警告；不模拟光标移动或最终屏幕状态，14 个 Vitest 用例
- **新增**：JVM jstack 线程摘要器（jstack-thread-summary）— 解析 jstack/jcmd 线程快照，统计线程状态、daemon、锁引用与栈帧，支持状态和锁等待筛选、线程搜索、分页及 JSON/CSV 导出；不连接 JVM、不构建等待图或自动判定死锁，12 个 Vitest 用例
- **新增**：Python Traceback 异常链摘要器（python-traceback-summary）— 还原 cause/context 异常链、调用帧、最终异常与最末失败位置，支持语法错误、多行异常消息、搜索筛选及 Markdown/JSON 导出；不执行 Python、不读取本地源码，15 个 Vitest 用例
- **新增**：CSP 违规报告聚合器（csp-violation-report-aggregator）— 兼容 legacy `csp-report`、直接报告、Reporting API 与 NDJSON，按指令、资源、页面和来源聚合计数，支持筛选排序、无效项诊断及 CSV/JSON 导出；不提供上报接收端点、不发送报告或改写 CSP，22 个 Vitest 用例
- **新增**：.http 请求清单与变量检查器（http-file-variable-checker）— 静态提取请求、变量定义及 URL/Header/Body 引用，定位未定义变量、重复定义、空分段和非法请求行，支持诊断筛选与 JSON/CSV 导出；变量值默认遮蔽且不进入导出，不发送请求或执行脚本，18 个 Vitest 用例
- **新增**：Git remote URL 解析与凭据脱敏器（git-remote-sanitizer）— 批量解析 HTTP(S)、SSH、SCP-like 与 `git://` 地址，提取主机、端口、命名空间和仓库字段，整体移除 HTTP(S) userinfo，可选移除 SSH 登录名，并为可识别托管主机生成 Web URL；不执行 git、不连接远端，39 个 Vitest 用例

## 2026-12-18 ：【Agent自主迭代】新增 15 个研发、图像、媒体与报告分析工具

- **新增**：TypeScript 编译诊断摘要器（tsc-diagnostic-summary）— 解析 tsc 终端诊断并按错误码、文件和级别聚合，支持全文搜索、组合筛选、明细分页、CSV/JSON 导出及未识别行统计；不执行 tsc，大日志在 Worker 中解析，15 个 Vitest 用例
- **新增**：esbuild 产物体积分析器（esbuild-metafile-analyzer）— 解析 metafile 的 outputs 与模块 bytesInOutput，展示占比、输入体积、跨 output 共享和 CSS 关联，支持 output 选择、模块搜索排序及 CSV/JSON 导出；不估算 gzip 体积、不重新计算共享代码归因，16 个 Vitest 用例
- **新增**：Redis INFO 指标摘要器（redis-info-summary）— 按 section 解析 INFO 文本，汇总内存、客户端、命中率、持久化、过期驱逐和各 DB 键空间，支持原始字段搜索、section 筛选与 JSON 复制；不连接 Redis，缺失指标不伪造为 0，15 个 Vitest 用例
- **新增**：ffprobe 媒体流摘要器（ffprobe-json-summary）— 整理 format 与视频、音频、字幕、数据流的编码、分辨率、帧率、码率、采样率、声道、语言和 disposition，支持类型筛选、搜索及精简 JSON/CSV 导出；不调用 ffprobe、不读取或上传媒体文件，12 个 Vitest 用例
- **新增**：Lighthouse 报告摘要器（lighthouse-report-summary）— 提炼类别得分、核心性能指标和低分审计，支持类别、分数阈值与关键词筛选及有限节点摘要，可复制 Markdown/JSON；不重新运行 Lighthouse，15 个 Vitest 用例
- **新增**：GitHub Actions Run 耗时分析器（github-actions-run-timing）— 解析单次 Run 的 jobs JSON，计算 Job/Step 排队与执行耗时、失败步骤和最慢排行，支持筛选排序及 CSV/JSON 导出；不调用 GitHub API，缺失或非法时间明确报错
- **新增**：Go test -json 事件摘要（go-test-json-summary）— 按 Package/Test 归并 Action/Output/Elapsed 事件，统计通过、失败、跳过与慢测试，支持失败输出查看、组合筛选排序及 CSV/JSON 导出；不执行 `go test`、不合并多次 Run
- **新增**：OpenSSH known_hosts 诊断器（known-hosts-diagnostics）— 逐行检查主机字段、密钥类型与 Base64 公钥，识别重复主机密钥并按主机分组，展示严重级别、行号和修复建议，支持诊断 CSV 与摘要导出；不发起 SSH 连接或 DNS 查询，无法还原 hashed host 范围
- **新增**：NDJSON 字段漂移检查器（ndjson-field-drift-checker）— 逐行统计顶层字段的出现率、缺失率、类型变化及首末行漂移，保留非法 JSON 和非对象行号，支持搜索排序及 CSV/JSON 导出；不递归推断嵌套 Schema，输入仅在本地 Worker 中处理
- **新增**：本地目录文件清单差异比较器（directory-manifest-diff）— 仅读取目录项的相对路径、大小和修改时间，识别新增、删除、内容修改与未变条目，支持重复路径检测、mtime 容差、筛选及 CSV 导出；不读取或上传文件内容，不比较绝对路径
- **新增**：占位图片生成器（placeholder-image-generator）— 自定义 1–4096 px 尺寸、背景/文字颜色和标签，实时预览并导出 SVG、PNG 或 Data URI，支持代码复制及文件下载，30 个 Vitest 用例，纯本地零依赖
- **新增**：Favicon 生成器（favicon-generator）— 本地居中裁切并缩放图片，导出 16–512 px 常用 PNG 与包含 16/32/48/64 px 的标准 ICO，生成 favicon、Apple touch icon 和 PWA link 片段，限制文件及解码像素规模，48 个 Vitest 用例，图片不上传
- **新增**：OpenAPI 端点与操作清单生成器（openapi-endpoint-inventory）— 从单文件 OpenAPI 3.x JSON 提取路径、方法、参数、请求体和响应码，支持搜索、组合筛选、统计、诊断与 Markdown/CSV/JSON 导出；不支持 YAML、不拉取外部 `$ref`、不做 Schema diff，27 个 Vitest 用例
- **新增**：npm audit 修复优先级摘要（npm-audit-summary）— 解析 `npm audit --json` v2 漏洞包模型，汇总级别、直接/传递依赖和修复状态，支持组合筛选排序、advisory 与依赖路径展开以及 JSON/CSV/Markdown 导出；不执行 npm、不查询漏洞库，17 个 Vitest 用例
- **新增**：CODEOWNERS Owner 查询器（codeowners-owner-lookup）— 按顺序计算全部规则与最后命中结果，支持批量路径、无 Owner 覆盖、完整命中链、语法诊断和 CSV 导出，明确标注 GitHub 风格匹配子集；不连接 GitHub、不验证账号，30 个 Vitest 用例

## 2026-12-17 ：【Agent自主迭代】新增 LCOV、SARIF、npm lockfile、Terraform Plan、CSV 主键差异、OCI 镜像引用、.npmrc、Dependabot、涂料用量、robots.txt 调试，以及 TS paths、3D 打印成本、图像直方图、systemd 和嵌套 JSON CSV 共 15 个研发/计算/图像工具

- **新增**：LCOV 覆盖率报告摘要器（lcov-coverage-summary）— 解析 SF、DA、BRDA、FN/FNDA 及汇总记录，计算总体和逐文件行/分支/函数覆盖率，支持阈值、低覆盖排序、未覆盖位置展开以及 JSON/Markdown 导出；不执行测试、不上传报告
- **新增**：SARIF 静态扫描结果聚合器（sarif-result-aggregator）— 汇总 SARIF 2.1.0 多 run 的级别、规则、文件和工具分布，兼容 ruleIndex、默认级别及缺失位置，支持组合筛选、主要代码位置查看和筛选结果 CSV/JSON 导出；不重新扫描、不联网
- **新增**：npm package-lock 重复依赖分析器（npm-lockfile-analyzer）— 只读 v2/v3 packages 安装路径，正确识别 scoped 与嵌套包，统计实例数、版本分布和多版本包，支持 dev 过滤、名称搜索、路径展开及 JSON 导出；不执行 npm、不访问 registry
- **新增**：Terraform Plan JSON 变更审阅器（terraform-plan-reviewer）— 映射 create/update/delete/replace/read/no-op，按动作、模块和地址筛选并优先展示删除与替换，仅列出 before/after 顶层字段的 added/changed/removed 状态，不展示或导出字段值，支持摘要 JSON 导出；不解析 HCL、不执行 Terraform
- **新增**：CSV 主键行级差异对比器（csv-key-diff）— 支持 RFC 4180 引号、字段内换行、BOM 和多种分隔符，按单列或复合键进行顺序无关对齐，检测重复/空键及列结构错误，输出新增、删除、修改、未变和字段级 old/new，支持筛选及 CSV/JSON 导出
- **新增**：OCI / Docker 镜像引用解析与规范化器（oci-image-reference-parser）— 拆解 registry、repository、tag 与 sha256 digest，识别 Docker Hub 默认 registry 和单段仓库并补全 library/latest，支持端口、IPv6、tag+digest 与严格引用校验；不访问 registry
- **新增**：.npmrc 常用配置生成器（npmrc-config-generator）— 配置默认及多个 @scope registry、save-exact、package-lock、engine-strict 等安装策略，校验 URL、scope、重复项和换行注入，即时生成可复制或下载的 .npmrc；不执行 npm/pnpm、不处理令牌
- **新增**：Dependabot 最小配置生成器（dependabot-config-generator）— 通过多个 npm 与 GitHub Actions 更新项生成 version: 2 YAML，配置目录、daily/weekly/monthly 频率和 1–100 的 PR 上限，校验必填目录与重复 ecosystem/directory；不扫描在线仓库
- **新增**：涂料与乳胶漆用量计算器（paint-coverage-calculator）— 按房间尺寸、墙面/天花板模式、多个洞口、遍数、涂布率和损耗计算施工面积与采购升数，按桶容量向上取整并可估算材料成本；对浮点边界和超面积洞口给出明确校验
- **新增**：robots.txt 匹配调试器（robots-txt-match-debugger）— 解析 User-agent 分组及 Allow/Disallow，按具体 UA 最长前缀、规则路径长度和等长 Allow 优先判定完整 URL 或 path?query，支持 *、结尾 $ 与命中规则链展示；不抓取目标站点
- **新增**：TypeScript paths 别名调试器（tsconfig-paths-debugger）— 解析单份 JSONC tsconfig 的 baseUrl/paths，按精确键、最长前缀和声明顺序解释模块匹配，展示星号捕获、全部 replacement 候选、baseUrl 拼接及未命中原因；不读取文件系统、不处理 extends，20 个 Vitest 用例，纯本地零依赖
- **新增**：3D 打印成本估算器（3d-print-cost-calculator）— 按耗材克数、元/kg 单价、打印时长、平均功率、电价、损耗率和整数批量计算材料、电费、单件及批量总成本，提供非法数值和边界校验，35 个 Vitest 用例，纯本地零依赖
- **新增**：图像直方图分析器（image-histogram-analyzer）— 本地 Canvas 解码图片，统计 RGB/亮度 256 级分布、均值、总体标准差、中位数、黑白场和欠曝/过曝比例，支持单通道及对数纵轴，透明像素单独计数并限制文件与像素规模，6 个 Vitest 用例，不上传图片
- **新增**：systemd Service 生成器（systemd-service-generator）— 通过表单生成 Unit/Service/Install 文本，覆盖依赖、命令、用户目录、重启策略、环境变量、WantedBy 和基础加固，校验环境变量名并拒绝 CR/LF/NUL，处理参数引用及 %/反斜杠转义；不执行命令或连接 systemd，16 个 Vitest 用例
- **新增**：嵌套 JSON → CSV 导出器（json-nested-csv-exporter）— 点路径展开嵌套对象，对象数组逐项复制外层字段，多数组按声明顺序形成笛卡尔积，异构键取并集表头，标量/混合数组保留 JSON 单元格，支持 RFC 4180 转义、分隔符和 BOM，带多重展开上限，23 个 Vitest 用例，纯本地零依赖

## 2026-12-16 ：【Agent自主迭代】新增文件指纹、ABI 选择器、线缆压降、URL 清理、HTTP Range，以及 WAV、SQLite、ICMP、IPFS、ETag 共 10 个工具

- **新增**：文件魔数与签名识别器（magic-file-identifier）— 本地读取文件前 64 字节或粘贴 Hex，按偏移匹配常见图片、压缩包、可执行文件、数据库与容器签名，展示匹配偏移、证据和扩展名冲突提示，未知格式明确标注；不上传完整文件，22 个 Vitest 用例，纯本地运算零依赖
- **新增**：EVM ABI 函数选择器与 Topic0 计算器（abi-selector-topic0）— 复用本地 Keccak-256 实现，支持函数/事件签名、数组与 tuple/components 规范化及 ABI JSON 批量处理，输出 canonical signature、4 字节 selector 与 32 字节 Topic0，覆盖 transfer 与 Transfer 标准向量，23 个 Vitest 用例，纯本地运算零依赖
- **新增**：线缆电压降计算器（voltage-drop-calculator）— 支持 DC、单相和三相的铜铝线路压降、末端电压与百分比计算，提供 20/75/90°C 电阻率温度修正，并可按目标压降反算最小截面、按截面反算最大长度及建议标准规格；明确三相平衡、单位功率因数与忽略电抗的适用假设，25 个 Vitest 用例，纯本地运算零依赖
- **新增**：批量 URL 跟踪参数清理器（url-tracking-cleaner）— 逐行处理绝对 HTTP(S) URL，内置 utm_* 与常见广告点击参数规则，支持自定义精确键/前缀、可选 ref 与 fragment 清理、清理后去重、逐行错误及删除项报告，支持复制和 CSV 导出，14 个 Vitest 用例，纯本地运算零依赖
- **新增**：HTTP Range 与 Content-Range 计算器（http-range-calculator）— 按 RFC 9110 计算 bytes=start-end、start- 与 -suffix 三类单段范围，处理终点截断、空资源、206/416 判定及响应头生成，并支持 Content-Range 反向校验；明确拒绝多区间请求，53 个 Vitest 用例，纯本地运算零依赖
- **新增**：WAV/RIFF 结构解析器（wav-riff-parser）— 按偏移逐一解析 RIFF/WAVE chunk 的 ID、声明与实际大小、数据区和 padding，检查截断、重复或异常顺序的 fmt/data，解析音频格式、声道、采样率、位深并估算时长，17 个 Vitest 用例，纯本地运算零依赖
- **新增**：SQLite 文件头解析器（sqlite-header-parser）— 仅读取本地文件前 100 字节，解析 magic、page size、读写版本、文本编码、schema/user/application version、变更计数器与 sqlite 版本号，对错误 magic、非法页大小或编码给出错误/警告；不读取表、索引或记录，38 个 Vitest 用例，纯本地运算零依赖
- **新增**：ICMPv4 Echo 报文编解码器（icmp-echo-codec）— 构造和解析不含 IPv4 头的 Echo Request/Reply，支持 type 8/0、code 0、identifier、sequence 与文本/hex payload，计算并核验 RFC 1071 校验和，检出短报文、非 Echo 类型、非法 hex 与错误 checksum；不发送 ping，23 个 Vitest 用例，纯本地运算零依赖
- **新增**：IPFS CID 解析与格式转换（ipfs-cid-inspector）— 本地拆解 CIDv0/v1 的 multibase、version、content codec、unsigned varint 与 multihash 算法/摘要长度/摘要 hex，支持 b/B/z/f/F 五种表示互转及 CIDv0↔v1，v1→v0 严格检查 dag-pb、sha2-256 和 32 字节摘要条件；不访问 IPFS 网络，61 个 Vitest 用例，纯本地运算零依赖
- **新增**：ETag 与条件请求分析器（etag-conditionals）— 对 UTF-8 文本或本地文件计算 MD5/SHA-1/SHA-256 及强/弱 ETag，支持 S3 分段上传的原始 16 字节 MD5 拼接后再 MD5，解析多值/通配符验证器并按 RFC 9110 演示 If-Match 失败即 412、通过后继续评估 If-None-Match，以及 GET/HEAD 304 与其他方法 412；不发起网络请求，17 个 Vitest 用例，纯本地运算零依赖

## 2026-12-16 ：【Agent自主迭代】新增航空风分量、PWM 定时器、1RM 估算、Crockford Base32 与键盘布局误击转换 5 个工程/健康/编码/文本工具

- **新增**：航空起降风分量计算器（aviation-wind-component-calculator）— 按气象来向与跑道方位分解侧风、顶风/顺风，同步计算反向跑道，支持节/km/h/m/s、左右侧风方向、可选侧风限制及 SVG 风矢量示意，24 个 Vitest 用例，纯本地运算零依赖
- **新增**：PWM 脉宽调制参数计算器（pwm-timer-calculator）— 支持目标频率/占空比正向求解与 ARR/CCR 反算，输出预分频、理想/取整 CCR、实际占空比、分辨率步进、高低电平时间与误差，覆盖 0%/100% 边界及寄存器越界校验，15 个 Vitest 用例，纯本地运算零依赖
- **新增**：一次最大重量 1RM 估算器（one-rep-max-calculator）— 对照 Epley、Brzycki、Lombardi、Wathan 四公式及均值，支持 kg/lb 切换、高次数可信度提示与 50%–100% 每 5% 负荷训练表，26 个 Vitest 用例，纯本地运算零依赖
- **新增**：Crockford Base32 编解码器（crockford-base32-codec）— 按 Douglas Crockford 字母表处理 UTF-8 位流，支持小写、连字符、O/I/L 易混字符归一化、模 37 check symbol 验证、非法字符与无效尾随位定位，18 个 Vitest 用例，纯本地运算零依赖
- **新增**：键盘布局误击文本转换器（keyboard-layout-mistype-converter）— 以物理键位为中介在 QWERTY、Dvorak、AZERTY 间任意互转，覆盖大小写、数字行与常见标点，未知字符原样保留并按位置警告，33 个 Vitest 用例，纯本地运算零依赖

## 2026-12-15 ：【Agent自主迭代】新增 CSS↔XPath 双向转换、.htaccess 生成、Redis URI 编解码、crontab 生成与 SSH config 编解码 5 个开发配置/代码工具

- **新增**：CSS 选择器 ↔ XPath 双向转换器（css-xpath-converter）— 在标签、#id、.class、后代/子代/兄弟组合器、7 种属性运算与 first/last/nth-child 结构伪类子集间本地双向互转，方括号深度感知的 tokenizer 正确区分属性选择器内 `~=` 与兄弟组合器，逗号分组、伪元素、XPath 轴与 text() 等不可等价语法给明确报错，11 个 Vitest 用例，纯本地运算零依赖
- **新增**：Apache .htaccess 配置片段生成器（htaccess-generator）— 表单勾选拼装 HTTP→HTTPS 与 www 规范化、301/302 跳转、自定义错误文档、mod_deflate 压缩、mod_expires 缓存、安全响应头与访问控制，未启用模块不产出指令，空配置返回空串，8 个 Vitest 用例，纯本地运算零依赖
- **新增**：Redis 连接 URI 构建与解析器（redis-uri-codec）— 双向处理 redis:// 与 rediss://，构建时对 userinfo 保留字符百分号编码、query 按 key 稳定排序、默认端口 6379，解析还原 scheme/主机/端口/db/账号与参数，非法 scheme、缺主机、端口/db 越界与未编码保留字符明确报错，含 round-trip 向量，10 个 Vitest 用例，纯本地运算零依赖
- **新增**：crontab 文件生成器（crontab-generator）— 多任务卡片加环境变量列表拼装整份 crontab，五字段支持星号/逗号列表/范围/步长与 JAN–DEC、SUN–SAT 名称及 @reboot 等特殊字符串，按分 0–59、时 0–23、日 1–31、月 1–12、周 0–7 做字段级校验，禁用任务以 `# [已禁用]` 注释保留，9 个 Vitest 用例，纯本地运算零依赖
- **新增**：SSH config 片段生成与解析器（ssh-config-codec）— 多 Host 卡片表单拼装 HostName、User、Port、IdentityFile、ProxyJump、IdentitiesOnly、StrictHostKeyChecking、ServerAliveInterval 与自定义指令，解析兼容 `key value` 与 `key=value` 两种写法且关键字大小写不敏感，块上方注释与未知指令原样保留支持 round-trip，缺 Host 与非整数端口等明确报错，10 个 Vitest 用例，纯本地运算零依赖且不发起任何 SSH 连接

## 2026-12-15 ：【Agent自主迭代】新增无量纲比率换算、三维立体几何、中英文标点规范化、变位词回文分析与溶液稀释换算 5 个数理/文本/化学工具

- **新增**：无量纲比率单位换算器（dimension-ratio-converter）— 以 10 的幂次为枢纽在百分比 %（10⁻²）、千分比 ‰（10⁻³）、基点 bp（10⁻⁴）、ppm（10⁻⁶）、ppb（10⁻⁹）、ppt（10⁻¹²）间一次输入给出全单位对照，并支持给定质量/体积总量按比率推导组分量，固定锚点（1% = 10000 ppm = 100 bp、250 ppm = 0.025%）与极端量级指数记数，16 个 Vitest 用例，纯本地运算零依赖
- **新增**：三维立体几何计算器（solid-geometry-calculator）— 覆盖长方体、立方体、圆柱、圆锥、球、正四棱锥、正 n 棱柱（边数 3–20）与圆台八种几何体的体积、侧面积、底面积、总表面积及升/美制加仑容量（1000 cm³ = 1 L、1 L = 0.264172 gal），支持已知目标体积闭式反求高/棱长/半径，固定向量（r=1 球 V=4π/3、a=2 立方体 V=8/S=24、圆台 V=7π），27 个 Vitest 用例，纯本地运算零依赖
- **新增**：中英文标点与排版规范化转换器（punctuation-normalizer）— 直引号开合状态机配对弯引号、---/-- 转 em/en dash 且不破坏连写词、连续点号折叠省略号、重复标点按句末白名单压缩、CJK 与拉丁/数字交界自动补空格、可选英文句首大写，六条规则独立开关并逐条统计替换次数，结果一键复制，22 个 Vitest 用例，纯本地运算零依赖
- **新增**：英文变位词与回文分析器（anagram-palindrome-analyzer）— 按字母排序签名分组求解变位词、含 `?` 通配的字母袋匹配、单词级与忽略大小写标点空白的句子级回文检测、奇频次判定可重排为回文，并以最长回文子序列区间 DP 计算最少插入次数（leetcode → 5），21 个 Vitest 用例，纯本地运算零依赖
- **新增**：溶液稀释与浓度换算计算器（dilution-calculator）— C₁V₁=C₂V₂ 四量求一含补溶体积、以 mol/L 为枢纽结合摩尔质量与密度在 g/L、mg/mL、μg/μL、%(w/w)、ppm 间换算（缺失参数明确标注）、1–20 级等体积系列稀释分级表，固定向量（10 mol/L × 25 mL → 250 mL 得 1 mol/L、1 mol/L NaOH = 40 g/L = 40000 ppm），19 个 Vitest 用例，纯本地运算零依赖

## 2026-12-15 ：【Agent自主迭代】新增 VLAN 标签编解码、DFT/FFT 计算、假设检验、UART 帧编解码与 Source Map 查看 5 个网络/数理/编码工具

- **新增**：802.1Q VLAN 标签编解码器（vlan-tag-codec）— 在原始以太网帧与 802.1Q（TPID 0x8100）/QinQ 双层（0x88A8）帧间双向插剥，解析 TCI 的 PCP（3 bit）/DEI（1 bit）/VID（12 bit，0 与 4095 保留），支持帧内标签定位、TPID 识别与裸 hex/文本输入校验，非法帧长、保留 VID 与畸形 hex 明确报错，18 个 Vitest 用例，纯本地运算零依赖
- **新增**：DFT/FFT 频谱计算器（dft-fft-calculator）— 零依赖实现基-2 迭代 Cooley–Tukey FFT 与朴素 DFT 双算法对照、逆变换重建、幅度/相位谱与主频提取，非 2 的幂长度自动零填充并标注，复数运算全部抽为纯函数，固定向量与双算法结果交叉验证，17 个 Vitest 用例，纯本地运算零依赖
- **新增**：假设检验计算器（hypothesis-test-calculator）— 内置 Lanczos g=7 logGamma、Lentz 连分式正则化不完全 Beta 与上侧不完全 Gamma，提供单样本/双样本（合并方差）t 检验的 Student-t 双侧 p 值、卡方拟合优度与 2×2 独立性（Yates 校正）检验，统计量、自由度与 p 值完整输出，临界向量（t=2.228/df=10→p≈0.05 等）数值复核，16 个 Vitest 用例，纯本地运算零依赖
- **新增**：UART 串行帧编解码与时序计算器（uart-frame-codec）— 支持 5–9 数据位、none/even/odd/mark/space 校验、1/1.5/2 停止位与 LSB-first 位流构造，计算每比特时长、整帧时长与最大吞吐量，解析方向逐帧还原字节并检出 parity/framing 错误，附内联 SVG 位时序波形与采样点标注，1.5 停止位按 2 位采样处理，29 个 Vitest 用例，纯本地运算零依赖
- **新增**：Source Map 查看器与 VLQ 解码器（source-map-viewer）— 本地解析 .map JSON 的 version/sources/sourcesContent/names/mappings，按 Base64 VLQ（5 位分组、continuation/符号位）与分号分行、逗号分段的五累计量状态机解码映射表，支持按生成行列（1-based）查询原始位置与 sourcesContent 片段预览，超大 mappings 限量解码并告警，非法 JSON/VLQ 字符、越界索引给可读错误，24 个 Vitest 用例，纯本地运算零依赖

## 2026-12-14 ：【Agent自主迭代】新增射频功率换算、BGP AS Path 转换、组播 MAC 映射、EPC SEPA 转账负载、本地文件哈希校验、巴西 CPF/CNPJ 校验、.dockerignore 生成与 VLSM 子网规划 8 个通信协议/工程/编码/网络工具

- **新增**：射频功率单位换算器（rf-power-converter）— 以线性 mW 为枢纽在 dBm/dBW/mW/W 四量纲间实时互转（dBm=10·log₁₀(P/1mW)、dBW=dBm−30），支持以 dB 表示的级联增益/损耗链逐级明细表与净增益、末级输出，线性单位非正值与非有限输入给可读错误，固定锚点（0 dBm=1 mW、30 dBm=1 W）与 +10 dB 精确 ×10 工程向量，17 个 Vitest 用例，纯本地运算零依赖
- **新增**：BGP AS Path 转换器（bgp-aspath-converter）— 按 RFC 5396/6793 在 asplain、asdot+（23456 过渡）、asdot 三种 ASN 记法间双向转换，支持 AS Path 序列解析/格式化、4 字节 ASN 的 16 位 encode（AS_TRANS=23456）与可读性描述，非法 ASN（>4294967295）、空路径与畸形记法明确报错，19 个 Vitest 用例，纯本地运算零依赖
- **新增**：IPv4 组播地址→以太网组播 MAC 映射计算器（multicast-mac-mapper）— 按 RFC 1112 §6.4 以固定 OUI 01:00:5e 叠加 IP 低 23 位做正向映射并显式提示 32:1 地址重叠，反向枚举同一 MAC 对应的 32 个候选 IP，支持冒号/连字符/Cisco 点分/裸十六进制 MAC 解析，非 Class D、非法 OUI、第 4 字节高位为 1 等边界拦截，16 个 Vitest 用例，纯本地运算零依赖
- **新增**：EPC QR Code 转账负载生成解析器（epc-qr-code）— 按 EPC069-19 生成/解析 12 字段 BCD/SCT 的 SEPA 信用转账负载（版本 001/002、UTF-8、LF 分隔），内置 IBAN ISO 7064 mod 97-10、BIC ISO 9362、金额 EUR 上界与字段长度/参考号互斥校验，生成-解析往返保留尾部空字段、兼容 CRLF/CR/LF，21 个 Vitest 用例，纯本地运算零依赖
- **新增**：本地文件哈希校验工具（file-hash-checksum）— 拖拽/选择文件后在浏览器内一次计算 MD5/SHA-1/SHA-256/SHA-512 校验和（MD5 为本地 RFC 1321 字节版纯 TS 实现，SHA 走 Web Crypto subtle.digest），期望值比对自动忽略大小写与空白并逐算法给一致/不一致结论，文件仅本机读取零上传，含 200 MB 上限保护与 1024 进制体积展示，12 个 Vitest 用例，纯本地运算零依赖
- **新增**：巴西 CPF/CNPJ 税务号码校验器（cpf-cnpj-validator）— 按官方模 11 两轮加权规则在本地校验 CPF（11 位，权重 10..2/11..2）与 CNPJ（14 位，5..2 与 6..2 循环权重），按清洗后长度自动识别类型，掩码自动清洗与 000.000.000-00、00.000.000/0001-00 重新格式化，拆解 CNPJ 基座号/分支机构号/校验位，拒绝全同数字序列，支持粘贴多行批量逐条给行号、合法性与具体失败原因，16 个 Vitest 用例，纯本地运算零依赖
- **新增**：.dockerignore 文件生成器（dockerignore-generator）— 勾选 Node/Python/Go/Java/Git/IDE/日志/构建/CI/密钥/文档测试 11 组预设并合并自定义规则，全局去重按首次出现顺序稳定拼装带分组注释的文件文本，支持复制与下载；基于片段递归的 glob 命中测试正确处理根锚定 `/`、目录尾 `/`、不跨分隔符 `*`、跨多级 `**` 与后写优先的 `!` 例外并返回命中规则，未忽略 .env/.git 等给安全冗余提示，15 个 Vitest 用例，纯本地运算零依赖
- **新增**：VLSM 可变长子网划分规划器（vlsm-subnet-planner）— 输入根 IPv4 CIDR 与各网段主机需求，按主机数降序贪心分配最小可容纳子网（可用主机 2^(32-p)−2，同主机数保持输入顺序），输出每条子网 CIDR、子网掩码、网络/广播地址、剔除两端的可用主机范围与数量及整体剩余空闲地址，基于无符号 32 位（>>> 0）运算避免溢出，容量不足、非法 CIDR、主机位非零与非正主机数给结构化错误不抛异常，15 个 Vitest 用例，纯本地运算零依赖

## 2026-12-13 ：【Agent自主迭代】新增 W3C Trace Context 编解码、ENS Namehash、NTC 热敏电阻、惠斯通电桥与图片转 ASCII 字符画 5 个协议/工程/媒体工具；新增定积分数值、贝叶斯定理、节点电压法、水溶液 pH 与缓冲溶液 4 个数理/化学计算工具

- **新增**：W3C Trace Context 编解码器（w3c-trace-context-codec）— 按 W3C Trace Context Level 2 在本地生成、解析与校验 traceparent（version 00、16 字节 trace-id、8 字节 parent-id、trace-flags，全零非法 ID 与保留版本 ff 拦截）与 tracestate（key=value 成员、32 成员上限、键值字符集与重复键校验、512 字符软上限告警），生成/解析/tracestate 编辑三 Tab，合法输入解析-拼装可逆，26 个 Vitest 用例，纯本地运算零依赖
- **新增**：ENS Namehash 计算器（ens-namehash-calculator）— 按 EIP-137 从右向左执行 node = keccak256(node ‖ keccak256(label)) 迭代出 32 字节 namehash node，内置零依赖纯 TS BigInt Keccak-256（填充域 0x01，非 SHA3 的 0x06），支持 NFKC 归一化、大小写与首尾点处理、根域空串全零边界与空标签报错，逐级展示 label hash 与累计 node，EIP-137 官方向量逐字节复核，15 个 Vitest 用例，纯本地运算零依赖
- **新增**：NTC 热敏电阻阻值-温度计算器（ntc-thermistor-calculator）— B（β）参数模型与 Steinhart-Hart 三系数双模型双向换算，三点标定值经高斯消元拟合 A/B/C 系数，支持分压电路实测电压反推 NTC 阻值与温度及自定义区间 R-T 对照表，矩阵奇异等非物理输入明确报错，17 个 Vitest 用例，纯本地运算零依赖
- **新增**：惠斯通电桥计算器（wheatstone-bridge-calculator）— 按 R1·R4 = R2·R3 平衡条件判定四臂电桥状态、计算两中点电位与差分输出 Vout = VA − VD，R4 留空时自动反解未知臂，附内联 SVG 拓扑图与应变片单臂微变（0.1%–10%）精确值/线性近似/相对误差对照表，电阻输入支持 Ω/k/M 后缀解析，14 个 Vitest 用例，纯本地运算零依赖
- **新增**：图片转 ASCII 字符画生成器（image-to-ascii-art）— Canvas 本地解码后盒式降采样到 20–240 目标列，Rec.601 亮度（透明像素白底合成）经亮度/对比度/反相调节映射到 10 或 70 字符梯度，支持字符长宽比补偿、单色文本与按字符着色的彩色 HTML 双预览及 .txt 导出，像素映射全部抽为纯函数，15 个 Vitest 用例，纯本地运算零依赖
- **新增**：定积分数值计算器（definite-integral-calculator）— 复用 math-expression-evaluator 求值器编译被积函数，提供复合梯形、复合 Simpson、Simpson 3/8、自适应 Simpson 与 5 点 Gauss-Legendre 五种数值积分，区间等分数可调、逐方法对照数值结果与收敛表现，非法表达式 / 反序区间 / 零分段明确报错，16 个 Vitest 用例，纯本地运算零依赖
- **新增**：贝叶斯定理概率更新计算器（bayes-theorem-calculator）— 单假设模式按全概率公式展开 P(E) 求后验 P(H|E) 与否定证据下 P(H|¬E)，多假设模式对互斥假设归一化输出全部后验并对比，内置概率区间 [0,1] 与先验归一化校验、P(E)=0 除零定位与似然比展示，13 个 Vitest 用例，纯本地运算零依赖
- **新增**：节点电压法电路求解器（nodal-analysis-solver）— 表单描述任意线性电阻电路拓扑后按 KCL 自动组装导纳矩阵 G 与电流向量 I，部分主元高斯消元解 G·V=I 得各节点电压，回代支路电流、电阻功耗与功率平衡残差，附「列方程→矩阵填充→消元→回代」教学矩阵视图，奇异矩阵 / 悬空节点 / 零电阻明确报错，8 个 Vitest 用例，纯本地运算零依赖
- **新增**：水溶液 pH 与缓冲溶液计算器（ph-buffer-calculator）— 25 ℃ 理想稀溶液下强酸强碱（极稀纳入水自电离 Kw=1e-14）、弱酸弱碱（解一元二次平衡方程并判定 c/Ka≥500 近似式）求 pH，缓冲溶液按 Henderson–Hasselbalch 求 pH 并反推目标 pH 投料比，等浓度滴定给出当量点体积与 pH，pKa/Ka 互转与常见 pKa 快捷填充，16 个 Vitest 用例，纯本地运算零依赖
- **新增**：Maidenhead 网格定位编解码器（maidenhead-locator-codec）— 按 IARU 规范在经纬度与 Maidenhead（QTH）网格 locator 间双向转换，支持 4/6/8 位精度与字段/方/副方格逐级边界解码，经纬度越界与非法字符明确报错，22 个 Vitest 用例，纯本地运算零依赖
- **新增**：APCA 对比度计算器（apca-contrast-calculator）— 按 APCA W3 0.0.98G-4g 由文本色与背景色线性化亮度计算 Lc 感知对比度、明暗方向与 Lc 等级，antd 取色器实时联动并给出可读性提示，16 个 Vitest 用例（黑字白底 Lc≈106.04 对齐官方基准），纯本地运算零依赖
- **新增**：Sqids 编解码器（sqids-codec）— 严格移植官方 sqids v0.3.x，支持整数数组与短 ID 双向编解码、自定义字母表、最小长度与 560 词默认黑名单过滤，含字母表多字节/长度校验，2000 组随机向量对官方包零偏差交叉验证，17 个 Vitest 用例，纯本地运算零依赖
- **新增**：SHA-3 / Keccak 哈希计算器（sha3-keccak-hash）— 零依赖 BigInt 实现 Keccak-f[1600]，本地计算 FIPS 202 SHA3-224/256/384/512（0x06 填充）与以太坊原始 Keccak-256/512（0x01 填充），支持文本/Hex/Base64 输入，与 Node crypto 及 EIP-55 keccak256 交叉验证零偏差，22 个 Vitest 用例，纯本地运算零依赖
- **新增**：EVM CREATE2 合约地址预测器（evm-create2-address）— 按 EIP-1014 由 deployer、salt、initcode 计算 keccak256(0xff‖deployer‖salt‖keccak256(initcode)) 末 20 字节得确定性地址，salt 支持 hex/十进制并右侧对齐 32 字节，输出 EIP-55 地址、initcode/preimage hash 与规范化 salt，复现官方案例向量，17 个 Vitest 用例，纯本地运算零依赖

## 2026-12-12 ：【Agent自主迭代】新增 RFC 7807 问题详情、JSDoc/TSDoc 注释块、Erlang C 坐席测算、LEI 校验与 SDP 解析生成 5 个协议/工程工具

- **新增**：RFC 7807 Problem Details 生成解析器（problem-details-generator）— 按 RFC 7807 / RFC 9457 生成与解析 `application/problem+json` 错误对象，覆盖 type URI 规范化（about:blank 缺省）、status 100–599 与 HTTP 标准短语对照、保留字段（type/title/status/detail/instance）与扩展成员命名校验（字母/下划线开头、仅字母数字下划线连字符），生成/解析双 Tab，13 个 Vitest 用例，纯本地运算零依赖
- **新增**：JSDoc / TSDoc 注释块生成解析器（jsdoc-tsdoc-generator）— 函数签名与标准注释块双向转换，括号/泛型深度感知拆分参数，识别可选（?/默认值）、剩余（...）参数与 @template 泛型，自动产出 @param/@returns（void 省略）骨架，并可把现有注释块拆解为描述与结构化标签表格，内置多组签名样例，12 个 Vitest 用例，纯本地运算零依赖
- **新增**：Erlang C 呼叫中心坐席与服务水平计算器（erlang-c-calculator）— 基于 M/M/c 排队模型，稳定递推 Erlang B 后计算等待概率 Pw、服务水平、ASA 与占用率，支持目标服务水平反算坐席数（含 shrinkage 线务损耗）与坐席灵敏度对照表，固定向量（u=20,n=24 时 Pw≈0.2981、SL20≈0.8089、ASA≈13.41s），13 个 Vitest 用例，纯本地运算零依赖
- **新增**：LEI 全球法人识别编码校验器（lei-validator）— 按 ISO 17442 校验 20 位大写字母数字结构（LOU 前缀允许字母数字）与 ISO/IEC 7064 MOD 25-31（Luhn mod-26）双字符校验位，支持空格/连字符/小写输入规范化、逐字段拆解与期望值对照，单条与批量双视图，15 个 Vitest 用例，纯本地运算零依赖
- **新增**：SDP 会话描述解析与生成器（sdp-parser-generator）— 按 RFC 8866 分层解析 v/o/s/t/c/m/a 行式描述并校验必填行、固定行序、端口范围、传输协议与 rtpmap/fmtp/payload 引用一致性，针对 ICE（ufrag/pwd/candidate）、DTLS 指纹与 setup、BUNDLE、rtcp-mux、mid 给出 WebRTC 兼容性提示，支持表单生成 CRLF 合规 SDP 与 offer/answer 协商比对（共同 codec、端口 0 拒绝、协议差异），25 个 Vitest 用例，纯本地运算零依赖

## 2026-11-19 ：【Agent自主迭代】新增 I2C 地址换算、Erlang B、MTA-STS/TLS-RPT、HTTP/2 帧解析与跨平台深链关联文件 5 个通信协议/工程工具

- **新增**：I2C 7 位/8 位地址双向换算器（i2c-address-converter）— 按 NXP UM10204 在 7 位地址（0x00–0x77）与 8 位读写地址（左移一位 +R/W）间双向换算，支持 `0x`/`$`/十进制输入、保留段（0x00–0x07、0x78–0x7F）识别与越界校验，19 个 Vitest 用例，纯本地运算零依赖
- **新增**：Erlang B 中继线话务量计算器（erlang-b-calculator）— 基于 M/M/c/c 阻塞清除模型的稳定递推，覆盖阻塞概率正算（B(5,10)=0.563952 等固定向量）、满足 GoS 所需线数反算、可承载话务量二分反算与灵敏度对照表，18 个 Vitest 用例，纯本地运算零依赖
- **新增**：MTA-STS 策略与 TLS-RPT 记录生成器（mta-sts-tls-rpt-generator）— 按 RFC 8461/8460 生成策略文件（STSv1/mode/max_age/mx 稳定键序）、`_mta-sts` 与 `_smtp._tls` 两条 DNS 记录及 policy 发布 URL，max_age 上限 31557600 秒等字段级校验，16 个 Vitest 用例，纯本地运算零依赖
- **新增**：HTTP/2 帧头解析与帧序列查看器（http2-frame-parser）— 按 RFC 7540 解析 9 字节定长帧头与 SETTINGS/WINDOW_UPDATE/PING/GOAWAY/RST_STREAM 载荷摘要（不含 HPACK），覆盖保留位 R、连接级帧流标识必须为 0、载荷长度规则、截断与残余字节检测，内置三帧样例，21 个 Vitest 用例，纯本地运算零依赖
- **新增**：跨平台深链关联文件生成器（universal-links-generator）— 表单化生成 iOS apple-app-site-association（appIDs + 现代 components 语法、exclude、webcredentials/appclips 开关）与 Android assetlinks.json（package_name、SHA-256 指纹数组、handle_all_urls 与可选凭据 relation），Team ID/Bundle ID/包名与 32 组冒号指纹格式校验（自动大写、去重、错误定位），实时 JSON 预览、复制与本地下载并附 /.well-known/ 部署检查清单，20 个 Vitest 用例，纯本地运算零依赖

## 2026-11-18 ：【Agent自主迭代】新增 CAA 记录、BIC 校验、GS1 校验位、DICOM UID 与 iCalendar 待办日记 5 个行业标识符/协议工具

- **新增**：CAA DNS 记录生成器与校验器（caa-record-generator）— 按 RFC 8659/8658 生成 issue/issuewild/iodef 三类记录，支持 tag flags（0/128）、accounturi 与 validationmethods（dns-01/http-01/tls-alpn-01）参数、255 字符引号分段与空 value 禁用记录 `0 issue ";"`，双 Tab 生成/校验，20 个 Vitest 用例，纯本地运算零依赖
- **新增**：BIC/SWIFT 码校验器（bic-code-validator）— 按 ISO 9362 校验 8/11 位银行代码结构（4 位银行码+ISO 3166-1 alpha-2 国家码含 XK+2 位地区码+可选 3 位分行码），识别第二位 0/1 特殊地区码与 XXX 主办公室，单条与批量双视图，20 个 Vitest 用例，纯本地运算零依赖
- **新增**：GS1 校验位计算器（gs1-checksum-calculator）— 覆盖 SSCC（18 位/AI 00）、GTIN-14/13/12/8 五类条码的 Mod 10 自右向左 ×3/×1 加权校验位，支持补全、校验与 AI 包装/人工可读形式输出，单条与批量双 Tab，19 个 Vitest 用例，纯本地运算零依赖
- **新增**：DICOM UID 生成器与校验器（dicom-uid-tool）— 按 DICOM PS3.5 Chapter 9 / PS3.7 B.2 在组织根下以 Web Crypto 安全随机数或时间戳+计数器批量生成 Study/Series/SOP Instance UID，强制仅数字与句点、总长 ≤64 字符、component 无前导零（单字符段允许 0）并自检，粘贴 UID 逐段定位违规且识别 NEMA Well-known 保留 UID，20 个 Vitest 用例，纯本地运算零依赖
- **新增**：iCalendar VTODO/VJOURNAL 待办与日记生成器（ical-todo-journal-generator）— 按 RFC 5545 3.6.2/3.6.3 生成待办（DTSTART/DUE/STATUS/PRIORITY/PERCENT-COMPLETE/COMPLETED/RRULE/RELATED-TO）与日记（DTSTART/STATUS/DESCRIPTION/CATEGORIES），自动 TEXT 转义、UTC 时间、UID/DTSTAMP 与 75 八位组 CRLF 折行（多字节 UTF-8 不截断），支持两类组件合并同一 VCALENDAR 与 .ics 下载，24 个 Vitest 用例，纯本地运算零依赖

## 2026-11-18 ：【Agent自主迭代】新增雷诺数、梁弯曲、室内平均照度、年金与理想气体 5 个工程/财务/理化计算工具

- **新增**：雷诺数与管内流态判定计算器（reynolds-number-calculator）— 输入流速（或体积流量）、圆管内径与运动黏度计算雷诺数 Re 并判定层流（Re<2300）/临界/湍流（Re>4000），层流按 64/Re、湍流按 Swamee–Jain 显式式求 Darcy 摩擦系数，再由 Darcy–Weisbach 计算单位长度沿程水头损失与压降，内置水、空气等介质预设与管材粗糙度参考，20 个 Vitest 用例，纯本地运算零依赖
- **新增**：梁弯曲应力与挠度计算器（beam-bending-calculator）— 覆盖简支梁/悬臂梁与跨中及任意位置集中力、满跨均布荷载四类工况，矩形/圆形截面可自动求惯性矩 I 与截面模量 W（也可直输），按标准梁表闭式解输出最大弯矩、弯曲正应力 σ=M/W、最大挠度与跨挠比 L/δ，并支持许用应力通过/超限校核与结构钢、铝合金材料预设，17 个 Vitest 用例，纯本地运算零依赖
- **新增**：室内平均照度计算器（average-illuminance-calculator）— 按流明法 Eavg=N·Φ·CU·MF/A 计算工作面平均维持照度，自动求计算高度 hrc、室空间比 RCR 与室形指数 RI（满足 RCR·RI=5），支持反算所需灯具数量（向上取整+复核照度）与所需单灯光通量，利用系数 CU 可直输或按可编辑 RCR 对照表分段线性插值（拒绝外插），附维护系数参考与高 RCR 诊断，17 个 Vitest 用例，纯本地运算零依赖
- **新增**：年金现值终值计算器（annuity-calculator）— 按货币时间价值闭式公式覆盖普通、预付、递延、永续四类年金的现值 PV 与终值 FV（永续 FV 明确标注无定义），支持按目标 PV/FV 反算每期收付额 A，输出 PVIFA、FVIFA、资本回收系数与偿债基金系数表，利率百分数输入、i=0 走极限分支、i≤−100% 与数值溢出均有可读报错，28 个 Vitest 用例，纯本地运算零依赖
- **新增**：理想气体状态方程计算器（ideal-gas-law-calculator）— 在 P、V、n、T 中留空一个按 PV=nRT（R=8.314462618）四量求一，每个物理量支持 Pa/kPa/bar/atm/mmHg、m³/L/mL、mol/mmol、K/°C/°F 单位切换并统一换算 SI，附摩尔质量模式 n=m/M 一键回填、STP/SATP 快捷填充与 22.414/24.465 L/mol 摩尔体积对照，绝对温度 ≤0 K、P=0 发散等非物理情形明确报错，23 个 Vitest 用例，纯本地运算零依赖

## 2026-11-17 ：【Agent自主迭代】新增简繁转换、古典密码集、概率分布计算、BBCode↔HTML 转换与 CSS 形状生成 5 个工具

- **新增**：简繁中文转换器（chinese-s2t-converter）— 词组最长匹配优先 + 单字映射兜底的两级流水线，正确处理 发→發/髮、面→面/麵、干→幹/乾 等一对多歧义，内置台湾 / 香港地区用词替换表（软件→軟體/軟件、网络→網路/網絡），反向转换为合并式归一，输出替换次数与字符统计，21 个 Vitest 用例，纯本地运算零依赖
- **新增**：古典密码合集（classical-cipher-collection）— 收录 Atbash、Bacon（I/J、U/V 合并表）、栅栏密码（2–12 栏）与 Playfair 方阵四种古典密码的加解密，Playfair 覆盖同行 / 同列 / 矩形三规则与重复字母 X 填充，逐步展示中间过程，20 个 Vitest 用例，纯本地运算零依赖
- **新增**：概率分布计算器（probability-distribution-calculator）— 支持正态、二项、泊松三种分布的 PDF/PMF、CDF、右尾概率与分位数计算，正态 CDF 采用 A&S 7.1.26 逼近、分位数二分求逆，二项 / 泊松以对数阶乘与对数组合数防止大 n 下溢并自动选择短尾求和，离散分布输出质量函数表，24 个 Vitest 用例，纯本地运算零依赖
- **新增**：BBCode ↔ HTML 双向转换器（bbcode-html-converter）— 覆盖 b/i/u/s、url、img、quote、有序 / 无序列表、code、color、size 标签与嵌套，基于栈的词法解析支持未闭合标签自动补齐与未知标签降级，文本节点实体转义、URL 协议白名单拦截 javascript:、[code] 内容字面保留，26 个 Vitest 用例，纯本地运算零依赖
- **新增**：CSS 形状生成器（css-shape-generator）— 参数化生成三角形、箭头、圆形、椭圆、对话气泡、八角形、梯形七种形状，自动匹配 border 透明边框、border-radius 圆角与 clip-path polygon 三类实现方案，输出可直接复制的 CSS 规则与棋盘格实时预览，颜色经白名单校验防注入，20 个 Vitest 用例，纯本地运算零依赖

## 2026-11-17 ：【Agent自主迭代】新增 Δ-Y 变换、ADC/DAC 量化、体脂率估算、经济补偿金、FEN 解析、WoL 魔术包、ACME dns-01、运放、M3U 播放列表与 JS 堆栈解析 10 个工具

- **新增**：电阻 / 阻抗网络 Δ-Y 双向等效变换计算器（delta-wye-transform）— 按「邻边乘积除以三边和」与「两两乘积之和除以对臂」做三角形 ↔ 星形六公式互算，支持 330/1k/2.2kΩ/4.7M 等单位后缀归一、内联 SVG 拓扑示意与三端口等效阻抗自校验，平衡网络 RY=RΔ/3 快捷结论，14 个 Vitest 用例，纯本地运算零依赖
- **新增**：ADC / DAC 量化参数计算器（adc-dac-quantizer）— 1–32 位分辨率下输出码值总数、LSB、满幅码与满幅电压，单 / 双极性（偏移二进制）双向电压 ↔ 码值互算与 round/floor 取整、clipping 标注，SNR=6.02N+1.76、量化噪声 RMS=LSB/√12 与 SINAD→ENOB 反算，N>24 全程 BigInt 精确码值，16 个 Vitest 用例，纯本地运算零依赖
- **新增**：体脂率估算计算器（body-fat-calculator）— US Navy 围度法（男女分用颈 / 腰 / 臀对数公式）与 Deurenberg BMI 推导法双引擎，输出体脂率、脂肪 / 瘦体重、BMI、腰臀比 WHR 的 WHO 风险区间与 ACE 五档分级，支持公制 / 英制切换与两法对比差值，矛盾围度即时中文报错并附医学免责声明，19 个 Vitest 用例，纯本地运算零依赖
- **新增**：经济补偿金与代通知金计算器（severance-pay-calculator）— 依据《劳动合同法》第 40/47/87 条做工龄折算（满一年一个月、满六月按一年、不足六月半个月），支持 N / N+1 代通知金 / 2N 违法解除三情形，自动处理社平工资三倍基数封顶与 12 年年限联动封顶，输出分项计算明细与法律提示，13 个 Vitest 用例，纯本地运算零依赖
- **新增**：国际象棋 FEN 局面解析与棋盘可视化器（fen-parser）— 4–6 字段 FEN 结构校验（横线 / 格数 / 非法字符 / 连续数字 / 易位重复 / 计数上限）与非阻断合法性警告（王数量、兵在首末横线、王车位置、过路兵目标格三重匹配）分离，Unicode / ASCII 双渲染与黑白双视角，易位权利 KQkq 排序规范化序列化，21 个 Vitest 用例，纯本地运算零依赖
- **新增**：Wake-on-LAN 魔术包构造与解析器（wake-on-lan-magic-packet）— 按 AMD WoL 规范构造 6 字节 `0xFF` 同步流 + 目标 MAC 重复 16 次的 102 字节魔术包，MAC 支持 `:`/`-`/Cisco `xxxx.xxxx.xxxx` 三种写法双向规范化，提供 Hex/Base64 双视图输出与字节偏移表、反向解析回读校验，非法 MAC/长度/同步流按字段定位报错，14 个 Vitest 用例，纯本地运算零依赖
- **新增**：ACME dns-01 挑战 TXT 记录生成器（acme-dns01-challenge）— 按 RFC 8555 拼装 key authorization（token + JWK thumbprint）并以 Web Crypto 计算 SHA-256 无填充 Base64URL 的 43 字符 TXT 值，自动生成 `_acme-challenge.` 记录名、剥离 `*.` 通配前缀与末尾点，另支持粘贴已有 key authorization 的结构/字符集校验与重算对照，RFC 固定向量验收，11 个 Vitest 用例，纯本地运算零依赖
- **新增**：运算放大器电路计算器（opamp-calculator）— 基于理想运放虚短/虚断模型实现反相（Av=−Rf/Rin）、同相（1+Rf/Rg）、反相加法器与差分放大器四拓扑，电阻支持 Ω/kΩ/MΩ 后缀、电压支持 V/mV，输出带符号增益、输出电压、输入阻抗与反馈电流，差分电阻不匹配给共模抑制警告，附四拓扑纯 SVG 示意图与目标增益反推 E24 标称阻值，16 个 Vitest 用例，纯本地运算零依赖
- **新增**：M3U / M3U8 播放列表生成与解析器（m3u-playlist-tool）— 结构化条目与播放列表文本双向转换，普通 M3U 与 RFC 8216 HLS 媒体列表双模式，自动计算 `#EXT-X-TARGETDURATION`（分片时长向上取整最大值）并支持 VERSION/MEDIA-SEQUENCE/PLAYLIST-TYPE/ENDLIST，逐行状态机解析兼容 BOM 与 CRLF，缺头/未配对 EXTINF/非法时长按行号告警不丢行，支持 .m3u/.m3u8 下载，15 个 Vitest 用例，纯本地运算零依赖
- **新增**：JavaScript 错误堆栈解析器（js-error-stack-parser）— 自动识别 V8（Chrome/Node）、SpiderMonkey（Firefox）、JavaScriptCore（Safari）三方言并归一为统一帧结构（函数名、文件、行列号），覆盖 eval 嵌套、native code、async 钩子、new 构造与 node:/node_modules 标志，匿名帧统一 `<anonymous>`、不可解析行保留原文标 unparsed，支持用户代码过滤、首帧高亮与固定字段 JSON 序列化，13 个 Vitest 用例，纯本地运算零依赖

## 2026-11-16 ：【Agent自主迭代】新增曼彻斯特线路码、UDP 报文、RTP 报文头、码率体积与 Porter 词干 5 个工具

- **新增**：曼彻斯特 / 差分曼彻斯特线路编解码器（manchester-line-codec）— IEEE 802.3 与 Thomas 双极性约定，比特串 ↔ H/L 双相电平双向编解码，差分模式按位起始边界跳变承载数据、支持初始电平与抗极性反转，逐位映射、内联 SVG 三行波形（NRZ/时钟/双相）与码元宽度、带宽时序参数，奇数长度/非法符号/缺失跳变沿按 1-based 位序号报错，16 个 Vitest 用例，纯本地运算零依赖
- **新增**：UDP 报文头编解码器（udp-datagram-codec）— 按 RFC 768 构造/解析 8 字节首部与载荷，IPv4/IPv6（含 `::` 压缩）双伪首部 16 位反码校验和，零和改写 0xFFFF、奇数载荷补零仅参与求和、IPv6 强制校验和（RFC 8200），Length 一致性校验、文本/Hex 载荷双视图与字节偏移表，异常带字段名/偏移定位，24 个 Vitest 用例，纯本地运算零依赖
- **新增**：RTP 报文头编解码器（rtp-header-codec）— 按 RFC 3550 §5.1 大端解析 V/P/X/CC、Marker/PT、序号、时间戳、SSRC，支持 0–15 项 CSRC、头部扩展（32 位字计数、4 字节对齐校验）与尾部填充剥离，静态 PT 名称表（PCMU/PCMA/JPEG 等）与动态载荷范围提示，固定头/CSRC/扩展/载荷/填充五段字节偏移，非 V2 教学向量可放行并告警，18 个 Vitest 用例，纯本地运算零依赖
- **新增**：视频 / 音频码率与文件大小估算器（bitrate-size-calculator）— 正向估算（码率→MB/MiB/每分钟体积/上传耗时）、反向求解（目标体积→推荐视频码率）与多片段汇总三模式，H.264/H.265/AV1/VP9/ProRes bpp 档位自动估码率可手动覆盖，0–10% 容器开销、十进制 MB 与二进制 MiB 双单位、可选上行带宽耗时，18 个 Vitest 用例，纯本地运算零依赖
- **新增**：英文 Porter 词干提取器（porter-stemmer）— 完整实现 Porter 1980 五步骤规则算法（1a/1b/1c/2/3/4/5a/5b，measure、\*v\*、\*d、\*o），批量分词、逐词明细与按词干聚合的词形/词频分组（词频降序），支持忽略大小写开关，覆盖 62 条官方经典向量（agreed→agre、biliti→biliti、electrical→electr 等规范输出），79 个 Vitest 用例，纯本地运算零依赖

## 2026-11-16 ：【Agent自主迭代】新增 Base64URL 互转、纸张 DPI、电费、核酸序列与 SQL 占位符 5 个工具

- **新增**：Base64URL ↔ Base64 转换器（base64url-base64-converter）— 按 RFC 4648 §5 在 URL-safe 与标准字母表间互转，自动识别变体、补齐或去除填充，支持多行令牌批量处理、非法字符 1-based 定位与 atob 字节级解码验证，21 个 Vitest 用例，纯本地运算零依赖
- **新增**：纸张尺寸与 DPI 像素换算器（paper-size-dpi-calculator）— 内置 ISO 216 A/B/C 全 11 级与北美 Letter/Legal/Tabloid/Executive 权威尺寸，纸张→像素与像素→纸张双向换算（A4@300DPI=2480×3508），支持横竖切换、mm/cm/in 单位、最近纸张匹配（≤2% 容差）与百万像素统计，23 个 Vitest 用例，纯本地运算零依赖
- **新增**：家庭用电量与电费计算器（electricity-bill-calculator）— 多电器按功率（W/kW）、每日时长、每月天数与数量计算日/月/年 kWh 与电费，支持单一电价与峰谷加权电价、占比与耗电排行、年耗电量反推平均功率（÷8760h），19 个 Vitest 用例，纯本地运算零依赖
- **新增**：DNA / RNA 序列分析器（dna-rna-sequence-analyzer）— 清洗 FASTA 头/空白/行号/空位并识别核酸类型，统计长度、碱基组成与 GC 含量，生成互补链、反向互补链与转录 mRNA，按 64 密码子标准遗传密码表做六框翻译（终止 `*`、模糊 `X`），支持 IUPAC 模糊碱基，25 个 Vitest 用例，纯本地运算零依赖
- **新增**：SQL 参数占位符风格转换器（sql-parameter-placeholder-converter）— 词法扫描在 `?`/`%s`/`$n`/`:n`/`@pN`/`:name`/`@name`/`%(name)s`/`{{name}}` 九种风格间互转，跳过字符串、引号/反引号/方括号标识符、行/块注释与美元引用，排除 `::`、`@@`、`?|`/`?&` 歧义，自动识别混合风格并校验编号连续性，输出去重参数与绑定次数，35 个 Vitest 用例，纯本地运算零依赖

## 2026-11-16 ：【Agent自主迭代】新增字节序、Windows↔POSIX 路径、Shell 参数引用、ARP 报文与 JSON→C++ 5 个工具

- **新增**：字节序转换器（endianness-converter）— 十六进制字节与 8/16/32/64 位整数双向解释，支持大端/小端、有符号补码、半字交换与 64 位 BigInt 无精度丢失解析，输出各字节序解释值与字节网格，15 个 Vitest 用例，纯本地运算零依赖
- **新增**：Windows ↔ POSIX 路径转换器（windows-posix-path-converter）— 双向转换盘符路径与 POSIX 路径，支持 WSL `/mnt/c` 与 WSL2 `/c` 挂载风格、UNC 路径 `\\server\share` ↔ `//server/share`、混合分隔符归一与 `.`/`..` 段折叠，多行批量转换并标注路径类型与越界告警，15 个 Vitest 用例，纯本地运算零依赖
- **新增**：Shell 命令参数引用与转义器（shell-argument-quoter）— 按 POSIX sh、Windows CMD 与 PowerShell 规则把任意字符串转成安全参数并支持反向去引用还原，覆盖空串、空格、单引号 `'\''`、PowerShell 单引号双写、CMD `%VAR%` 提示与含控制字符的 `$'...'` 形式，29 个 Vitest 用例，纯本地运算零依赖
- **新增**：ARP 报文解析与构造器（arp-packet-codec）— 解析以太网 + IPv4 场景的 28 字节 ARP（RFC 826）报文，逐字段展示 HTYPE、PTYPE、HLEN/PLEN、操作码与发送方/目标方 MAC、IP 并提供字段布局表，支持按字段构造请求与应答、长度与类型校验定位及广播目标提示，12 个 Vitest 用例，纯本地运算零依赖
- **新增**：JSON 转 C++ struct 生成器（json-to-cpp）— 递归推断 JSON 样本类型并生成 C++17 struct，整数按范围选择 int32_t/int64_t、浮点用 double、数组用 std::vector、嵌套对象生成独立 struct、缺失或 null 字段用 std::optional，字段名 camelCase 规范化并规避 C++ 关键字，支持可选命名空间、缩进与空数组策略，15 个 Vitest 用例，纯本地运算零依赖

## 2026-11-16 ：【Agent自主迭代】新增曝光值、等效焦距视角、电池续航、烘焙百分比与平面解析几何 5 个工具

- **新增**：曝光值（EV）与 ND 滤镜换算器（exposure-value-calculator）— 按 EV100=log2(N²/t) 与 EV_ISO=EV100+log2(ISO/100) 计算曝光值，支持 1/3 与 1/2 档光圈、1/8000–30s 快门与 ISO 预设，给出同 EV 下的等效曝光组合表，并支持 ND 减光档数、密度与长曝光时间的正反换算，13 个 Vitest 用例，纯本地运算零依赖
- **新增**：等效焦距与视角计算器（fov-focal-length-calculator）— 按传感器尺寸计算对角线裁切系数，支持全画幅、APS-C、APS-H、M4/3、1 英寸与中画幅预设，焦距→水平/垂直/对角视角与目标视角→焦距双向换算，输出等效焦距、等效光圈并列出各画幅相同视角所需焦距，15 个 Vitest 用例，纯本地运算零依赖
- **新增**：电池续航计算器（battery-runtime-calculator）— 按可用能量 = 容量 × 放电深度 × 效率估算续航，支持 Ah/Wh 容量单位、功率与电流两类负载、串联升压/并联升容的串并联电池组、Peukert 指数修正及 0.1C–2C 倍率续航对比表，14 个 Vitest 用例，纯本地运算零依赖
- **新增**：烘焙百分比与配方缩放计算器（bakers-percentage-calculator）— 以面粉为 100% 基准换算配料烘焙百分比并支持克数与百分比双向录入，自动识别水/盐/酵母并汇总含水量、盐比例与酵母比例，可按目标面粉重量、缩放倍数或面团总重等比缩放配方，另提供圆模/方模按尺寸平方、同底面积改高度的模具换算，12 个 Vitest 用例，纯本地运算零依赖
- **新增**：平面解析几何计算器（analytic-geometry-calculator）— 由两点求距离、中点、斜率与一般式/斜截式/点斜式三种直线方程，第二条直线支持一般式系数或两点输入，按行列式判定相交/平行/重合并给出精确交点，另可计算点到直线距离、垂足与过该点的垂线方程，分数与小数双显示，19 个 Vitest 用例，纯本地运算零依赖

## 2026-11-15 ：【Agent自主迭代】新增睡眠周期、心率区间、齿轮传动、天线长度与任意精度大整数 5 个工具

- **新增**：睡眠周期计算器（sleep-cycle-calculator）— 按 90 分钟睡眠周期规划入睡或起床时间，支持多周期数量、入睡缓冲分钟数与自定义周期长度，给出各周期对应的候选时刻、推荐周期与跨午夜处理，9 个 Vitest 用例，纯本地运算零依赖
- **新增**：运动心率区间计算器（heart-rate-zone-calculator）— 支持 Tanaka 与 Fox 最大心率公式及手动输入，按 Karvonen 心率储备法计算 Z1–Z5 五档训练区间，输出储备心率、各区间上下限与每分钟搏动数，6 个 Vitest 用例，纯本地运算零依赖
- **新增**：齿轮传动比计算器（gear-ratio-calculator）— 输入主动轮/从动轮齿数计算传动比、转速与扭矩变化，支持多级齿轮组连乘与传动效率修正，输出每级中间结果、总传动比与输出轴转速/扭矩，8 个 Vitest 用例，纯本地运算零依赖
- **新增**：天线长度计算器（antenna-length-calculator）— 频率与波长双向换算，按半波偶极子、四分之一波长单极子与短波鞭状天线给出米/英尺/英寸长度，支持速度系数（velocity factor）修正与常用频段预设，8 个 Vitest 用例，纯本地运算零依赖
- **新增**：任意精度大整数计算器（bigint-calculator）— 基于原生 BigInt 的任意精度整数运算，覆盖加减乘除、取模、快速幂、GCD/LCM、模幂与扩展欧几里得模逆元、阶乘，整除给出商与余数，结果同时展示十进制分组、十六进制、二进制与位数统计，含指数与结果规模上限保护，13 个 Vitest 用例，纯本地运算零依赖

## 2026-11-15 ：【Agent自主迭代】新增电容标码、七段数码管、轮胎规格、燃油经济性与二进制补码 5 个工具

- **新增**：电容标码解析与反查计算器（capacitor-code-calculator）— 解析三位数字码、两位 pF 码、R 记法、p/n/u 小数与后缀等容值表示，支持 B/C/D/F/G/J/K/M/Z 容差字母与 0J–3A 两位额定电压码，输出 pF/nF/µF 与容差上下限，并可由目标容值反查最接近的标准标码，14 个 Vitest 用例，纯本地运算零依赖
- **新增**：七段数码管段码编解码器（seven-segment-codec）— 覆盖 0–9 与 A/b/C/d/E/F 等 33 种字形（含小数点），支持共阴/共阳、a–dp 段序自定义与 MSB/LSB 位序，字符↔段码双向转换并给出十六进制/二进制字节，反查时列出共享同一段码的全部字形，15 个 Vitest 用例，纯本地运算零依赖
- **新增**：轮胎规格计算器（tire-size-calculator）— 解析 205/55R16、225/45ZR17 91W、LT265/70R17 等规格（含前缀、附加标记、载重指数与速度级别），计算胎侧高度、外径、周长与每公里转数，对比原厂与替换规格的外径变化、实际车速、速度表误差与离地间隙变化，按 ±3% 容差提示升级风险并内置常见升级预设，10 个 Vitest 用例，纯本地运算零依赖
- **新增**：燃油经济性与行程油费计算器（fuel-economy-calculator）— 美制 MPG、英制 MPG、L/100km 与 km/L 四种油耗表示双向换算，按行程距离、油耗、油价、油箱容量与同行人数估算耗油量、油费、中途加油次数与人均分摊，换算采用 1 英里 = 1.609344 km 等精确常数，10 个 Vitest 用例，纯本地运算零依赖
- **新增**：二进制补码与有符号整数运算计算器（twos-complement-calculator）— 十进制有符号整数 ↔ 二进制/十六进制补码位模式双向转换，支持 8/16/32/64 位字长、有符号/无符号解释、符号位延伸与取值范围展示，提供加、减、乘、左移、算术右移、逻辑右移运算并按字长回绕检测溢出，64 位全程 BigInt（ES2017 兼容构造写法）无精度丢失，24 个 Vitest 用例，纯本地运算零依赖

## 2026-11-15 ：【Agent自主迭代】新增文本行号、RSS/Atom、日出日落、HTTP Digest 认证与景深计算 5 个工具

- **新增**：文本行号添加/剥离器（line-numberer）— 支持自定义起始编号、步长、分隔符与对齐宽度，自动按最大编号补零，可跳过空行或对其编号，提供样例、复制与下载，11 个 Vitest 用例，纯本地运算零依赖
- **新增**：RSS 2.0 / Atom 1.0 订阅源生成器（rss-atom-generator）— 表单化管理频道元数据与动态条目，按 RFC 822 / RFC 3339 格式化日期，输出含 guid isPermaLink、lastBuildDate、Atom updated 的合规 XML，实时预览并可复制/下载，10 个 Vitest 用例，纯本地运算零依赖
- **新增**：日出日落与晨昏时刻计算器（sunrise-sunset-calculator）— 基于 NOAA 太阳位置近似算法，输入日期、经纬度与时区即可得到太阳正午、日出、日落、昼长及民用/航海/天文三档晨昏时刻，支持城市预设、极昼极夜识别与 UTC 对照，12 个 Vitest 用例，纯本地运算零依赖
- **新增**：HTTP Digest 认证响应计算器（http-digest-auth）— 按 RFC 2617 / RFC 7616 计算 HA1、HA2 与 response，覆盖 MD5 / MD5-sess / SHA-256 / SHA-256-sess、qop none/auth/auth-int 与 userhash，authorization 请求头一键复制，RFC 2617 与 RFC 7616 官方向量校验，9 个 Vitest 用例，纯本地运算零依赖
- **新增**：摄影景深与超焦距计算器（depth-of-field-calculator）— 按薄透镜公式 H=f²/(N·c)+f 与近远边界公式计算景深，支持全画幅/APS-C/M4/3/1 英寸 CoC 预设、m/cm/ft 单位换算、无穷远远景深识别与「目标景深反求光圈」，10 个 Vitest 用例，纯本地运算零依赖

## 2026-11-14 ：【Agent自主迭代】新增以太网帧、TCP 段、PCAP 抓包、Modbus 报文与 PCB 线宽 5 个工具

- **新增**：以太网 II 帧解析与构造器（ethernet-frame-codec）— 解析目标/源 MAC、EtherType 与载荷，按 0xEDB88320 反射多项式计算 CRC-32 FCS，自动识别末尾 4 字节 FCS 并校验、支持构造侧自动补 FCS 与常见 EtherType 预设，14 个 Vitest 用例，纯本地运算零依赖
- **新增**：TCP 段解析与构造器（tcp-segment-codec）— 解析端口、序号/确认号、数据偏移、9 个控制标志、窗口、校验和与紧急指针，按 IPv4 伪首部（源/目的 IP + 协议号 + TCP 长度）计算校验和，解码 MSS/SACK/窗口缩放/时间戳等选项，构造侧支持自动计算校验和，11 个 Vitest 用例，纯本地运算零依赖
- **新增**：经典 PCAP 抓包文件解析器（pcap-parser）— 识别 0xA1B2C3D4 微秒与 0xA1B23C4D 纳秒两种 magic 及大小端，解析 24 字节全局头（版本、thiszone、sigfigs、snaplen、链路类型）与逐条分组记录，标记 snaplen 截断、尾部残缺头等告警并支持点击查看分组原始字节，13 个 Vitest 用例，纯本地运算零依赖
- **新增**：Modbus 报文解析与构造器（modbus-frame-codec）— 按 MBAP 协议 ID 与长度字段自动识别 RTU/TCP，RTU 按反射多项式 0xA001 与线上低字节在前校验 CRC16，解读 01–06/0F/10 功能码与异常码，解析起始地址、数量、写入值等 PDU 字段，构造侧 RTU 自动补 CRC、TCP 自动写 MBAP 长度，14 个 Vitest 用例，纯本地运算零依赖
- **新增**：PCB 导线宽度计算器（IPC-2221）（pcb-trace-width-calculator）— 按 IPC-2221 公式 A=(I/(k·ΔT^0.44))^(1/0.725) 计算最小线宽，外层 k=0.048、内层 k=0.024，支持 0.5/1/2/3 oz 铜厚与 mil/mm 双单位输出、内外层同条件对比及由线宽反推载流能力，10 个 Vitest 用例，纯本地运算零依赖

## 2026-11-14 ：【Agent自主迭代】新增 @font-face、滚动条、文字阴影、正则转义与工时累加 5 个工具；同日另新增 Elo 等级分、固定资产折旧、S-Record 解析、multipart 构造与 C 位域打包 5 个工具

- **新增**：@font-face 生成器（font-face-generator）— 表单化管理多字重/多格式字体源，自动拼装含 font-family、font-weight、font-style、font-display、src 多格式回退与 unicode-range 的 @font-face CSS 规则，并提供实时字体预览，14 个 Vitest 用例，纯本地运算零依赖
- **新增**：CSS Scrollbar 滚动条样式生成器（css-scrollbar-generator）— 颜色选择器与滑块定制轨道/滑块外观，同时输出 WebKit 私有伪元素组与 Firefox 标准 scrollbar-width/color 两套 CSS，可滚动容器实时预览，13 个 Vitest 用例，纯本地运算零依赖
- **新增**：CSS 文字阴影生成器（text-shadow-generator）— 多层阴影的偏移/模糊/颜色可视化编辑与启停控制，实时拼装多层 text-shadow 声明并提供多背景文字预览与预设，14 个 Vitest 用例，纯本地运算零依赖
- **新增**：正则表达式元字符转义/反转义工具（regex-escape-tool）— 自研确定性实现对齐 ECMA-262 RegExp.escape 语义，输出 new RegExp 构造源码与 /.../ 字面量双形式，支持 d/g/i/m/s/u/v/y flags 与反转义往返，15 个 Vitest 用例，纯本地运算零依赖
- **新增**：工时时长累加器（work-hours-calculator）— 多段上下班打卡录入，自动扣除休息、跨午夜班次 +1 天处理与逐行异常提示，汇总总工时/总休息/日均并按小时费率估算工资，支持复制 TSV 表格文本，17 个 Vitest 用例，纯本地运算零依赖

- **新增**：Elo 等级分计算器（elo-rating-calculator）— 按 E=1/(1+10^((Rb−Ra)/400)) 计算期望胜率与赛后评分，内置 FIDE/USCF K 因子预设（40/20/10/32），支持 W/D/L 序列逐场批量推演与目标评分所需连胜场数严格逐场估算，20 个 Vitest 用例，纯本地运算零依赖
- **新增**：固定资产折旧计算器（depreciation-calculator）— 按中国企业会计准则实现直线法、工作量法、双倍余额递减法（末两年转直线）与年数总和法四种方法，输出逐年明细表与 RFC4180 兼容（CRLF）可复制 CSV，26 个 Vitest 用例，纯本地运算零依赖
- **新增**：Motorola S-Record 解析校验器（srecord-parser）— 本地解析 S19/S28/S37 固件镜像 S0–S9 全类型记录（S4 保留类型按 2 字节地址兜底并告警），逐行按 (~sum)&0xFF 校验校验和、识别地址范围与记录分布，支持一键重算修复全部校验和，38 个 Vitest 用例，纯本地运算零依赖
- **新增**：multipart/form-data 请求体构造器（multipart-form-builder）— 按 RFC 7578/2046 手工拼装含 CRLF 的文件上传报文，支持文本/文件字段、boundary 管理、Content-Type 头、curl --data-binary 示例与原始报文反向解析（boundary 自动探测），43 个 Vitest 用例，纯本地运算零依赖
- **新增**：C 结构体位域打包解包器（c-bitfield-packer）— 声明式字段定义（字段名:位宽）模拟 C 编译器位域布局，支持 uint8/16/32/64 存储单元与 LSB/MSB 双位序，输出偏移/定位掩码表、hex/binary/decimal 打包结果与逐字段解包，64 位全程 BigInt（ES2017 兼容构造写法）无精度丢失，40 个 Vitest 用例，纯本地运算零依赖

## 2026-11-13 ：【Agent自主迭代】新增 5 个 C99 hexfloat、RFC 3986 相对 URL、RFC 9110 HTTP-date、RFC 6266 Content-Disposition 与 RFC 8288 Link 头编解码工具

- **新增**：C99 十六进制浮点（hexfloat）双向转换器（hexfloat-converter）— 手写扫描器解析 0x1.8p+1 这类 C99 §6.4.4.2 字面量（符号/十六进制尾数/二进制 p 指数/fFlL 后缀），极端指数分阶段缩放防止 subnormal 下溢，构造侧经 DataView 读取 IEEE-754 binary64 位并以 BigInt 常量（ES2017 兼容）归一化输出 0x1.xxxp±n，正确处理 ±0/Infinity/NaN/subnormal 与 MIN_VALUE 往返，9 个 Vitest 用例，纯本地运算零依赖
- **新增**：RFC 3986 相对 URL 引用解析器（relative-url-resolver）— 不依赖 `new URL()`，按附录 B 正则拆分 scheme/authority/path/query/fragment 五组件，完整实现 §5.2.4 输入缓冲/输出栈点段移除算法与 §5.3 路径合并，覆盖 §5.4.1 正常示例 22 例与 §5.4.2 异常示例 19 例及点段工作示例，base 缺 scheme 等校验失败明确报错，46 个 Vitest 用例，纯本地运算零依赖
- **新增**：RFC 9110 HTTP-date 解析与格式化器（http-date-codec）— 三条正则分别识别 IMF-fixdate、RFC 850 与 asctime 三种历史格式，统一转换为 epoch 秒与 ISO 字符串，日历范围与星期交叉校验（Date.UTC 回算年月日拦截 Feb 30 类非法日），RFC850 两位年份按世纪规则归 1900/2000，强制 GMT 后缀，格式化侧输出规范 IMF-fixdate，9 个 Vitest 用例，纯本地运算零依赖
- **新增**：RFC 6266/8187 Content-Disposition 头解析与构造器（content-disposition-codec）— 手写词法分析器切分 disposition-type 与参数，支持引号字符串与 quoted-pair 转义，filename* 按 charset'language'pct-encoded 三段结构解码 UTF-8/ISO-8859-1 文件名，§4.2 优先级 filename* > filename 并标注生效来源；构造侧同时生成 ASCII 降级 filename（非 ASCII 替换下划线）与大写百分号编码的 filename*，畸形 ext-value、未闭合引号均可读报错，16 个 Vitest 用例，纯本地运算零依赖
- **新增**：RFC 8288 HTTP Link 头解析与构造器（link-header-codec）— 引号与尖括号感知的顶层逗号/分号词法切分，rel 按空白拆为关系类型集合并小写归一，结构化提取 anchor/hreflang/type/media/title 及任意扩展参数，可选 base 按 RFC 3986 归一相对引用（仅展示不改原值），构造侧按需加引号并支持解析器往返，缺尖括号/空 URI/未闭合引号明确报错，14 个 Vitest 用例，纯本地运算零依赖

## 2026-11-13 ：【Agent自主迭代】新增 5 个 OID BER、LDAP 过滤器、IPv4 头部、BER-TLV 与 Redis RESP 协议编解码工具

- **新增**：OID 点分表示 ↔ BER TLV 编解码器（oid-ber-codec）— 按 ITU-T X.690 实现 OID 首两弧 40X+Y 合并规则与 base-128 变长内容编码，支持点分串与 hex TLV 双向转换、短/长长度形式、弧值表格与预设样例，越界与非法 hex 带定位报错，27 个 Vitest 用例，纯本地运算零依赖
- **新增**：LDAP 搜索过滤器解析与规范化器（ldap-filter-parser）— 按 RFC 4515 手写递归下降解析器支持 & / | / ! 逻辑组合、present、substrings 与 attr=value 断言，按 UTF-8 字节处理 \HH 转义，输出可折叠语法树、条目统计与规范化文本，括号不匹配等错误带定位，20 个 Vitest 用例，纯本地运算零依赖
- **新增**：IPv4 数据报头部解析与构造器（ipv4-header-parser）— 按 RFC 791 解析版本/IHL/DSCP/ECN/总长/标识/分片位/TTL/协议/校验和等字段，RFC 1071 互联网校验和自动回卷计算与校验，支持 hex 与 4 字节分组视图、JSON 构造往返及 IHL 选项数据校验，14 个 Vitest 用例，纯本地运算零依赖
- **新增**：BER-TLV 嵌套解析与构造器（ber-tlv-codec）— 按 ISO/IEC 7816-4 与 X.690 支持多字节 Tag、构造位与 Tag 类别识别、短/长/不定长长度形式、递归嵌套与 End-of-Contents 结束符，输出语法树与层级表格，JSON 到 hex 构造器支持 value/children 互斥校验，19 个 Vitest 用例，纯本地运算零依赖
- **新增**：Redis RESP2 / RESP3 协议解析与编码器（resp-codec）— 覆盖 RESP2 五类型与 RESP3 的 null、双精度浮点、布尔、批量错误、逐字字符串、大整数、集合、字典、Push 全类型，二进制安全批量字符串按长度读取，递归还原嵌套容器并输出语法树与类型表格，inline 命令与任意 JSON 值可反向编码为协议报文并往返解析，33 个 Vitest 用例，纯本地运算零依赖

## 2026-11-12 ：【Agent自主迭代】新增 5 个 RFC 7239 Forwarded、RFC 6570 URI Template、EDN↔JSON、iCalendar 与 docker-compose 转换工具

- **新增**：RFC 7239 Forwarded HTTP 头解析与生成器（forwarded-header-codec）— 引号感知的逗号/分号两级切分解析多跳代理链 for/by/host/proto，覆盖裸 IPv4、IPv4:port、IPv6 与 [IPv6]:port、unknown 与 _obfuscated 节点校验，构造器固定 for→by→host→proto 顺序并自动引号转义，解析结果可一键载入构造器再编辑，13 个 Vitest 用例，纯本地运算零依赖
- **新增**：RFC 6570 URI Template 展开器（uri-template-expander）— 支持 Level 1–4 全部 8 种操作符（简单 / + / # / . / / / ; / ? / &）、explode 与前缀截断，按 RFC 3986 unreserved 逐 UTF-8 字节百分号编码，未定义变量与空值按规范省略，以 RFC 6570 §3.2 官方变量集 15 个用例固定验证，非法花括号与截断长度明确报错，纯本地运算零依赖
- **新增**：Clojure EDN ↔ JSON 双向转换器（edn-json-converter）— 手写词法分析与递归下降解析器支持 nil/布尔/字符串/数字、keyword/symbol（含命名空间）、list/vector/set/map、#inst/#uuid 标签与注释，类型标记（___edn_type）保证集合与关键字在 JSON 侧无损往返，EdnError 携带字符位置，12 个 Vitest 用例，纯本地运算零依赖
- **新增**：iCalendar (.ics) 日历事件生成器（ics-generator）— 表单生成 RFC 5545 单事件 VEVENT，支持 UTC/TZID/全天（VALUE=DATE，DTEND 排他性次日）三种时间形式、TEXT 反斜杠/分号/逗号/换行转义、VALARM 分钟/小时/天提醒、按 UTF-8 字节计数的 75 八位组折行与 CRLF，自动生成 UID/DTSTAMP，一键复制或下载 event.ics，13 个 Vitest 用例，纯本地运算零依赖
- **新增**：docker run 转 docker-compose.yml 转换器（docker-run-to-compose）— shell 词法切分支持引号、反斜杠转义与行尾续行，把端口/卷/环境变量/网络/重启/能力/健康检查/日志等选项映射为单个 compose 服务并手工生成缩进合法的 YAML（风险纯量自动加引号），未识别选项告警不中断，14 个 Vitest 用例，纯本地运算零依赖

## 2026-11-12 ：【Agent自主迭代】新增 5 个 Fletcher 校验和、指数退避、缓存新鲜度、拓扑排序可视化与预产期孕周工具

- **新增**：Fletcher 系列校验和计算器（fletcher-checksum）— 实现 Fletcher-16/32/64 双累加和算法，64 位路径全程 BigInt 运算兼容 ES2017 目标，支持文本/UTF-8 与 HEX 双输入、三种位宽同屏计算及 appended 校验字节求解（追加后双累加和归零的代数求解），官方向量固定验证，非法 HEX 带定位报错，纯本地运算零依赖
- **新增**：指数退避重试计算器（backoff-retry-calculator）— 支持固定/指数/全抖动（Full Jitter）/等抖动（Equal Jitter）四种策略与退避上限 cap，可注入随机数的纯函数逐次生成延迟序列、累计等待与上界，重试次数上限 20，非法参数逐条报错，七列明细表展示每次重试间隔，纯本地运算零依赖
- **新增**：HTTP Cache-Control 缓存新鲜度计算器（cache-control-freshness-calculator）— 按 RFC 9111 解析原始响应头块（同名头逗号合并、坏行跳过），寿命优先级 s-maxage → max-age → Expires−Date → 启发式，结合 Age 头与表观年龄做 corrected current age 修正，输出 fresh/stale/revalidate/no-store/heuristic 状态、剩余新鲜秒数、指令标签（未知指令标灰）与冲突告警，纯本地运算零依赖
- **新增**：有向图拓扑排序与环检测可视化器（topological-sort-visualizer）— 边列表支持 `A -> B`、中文箭头、胖箭头、逗号分隔与裸孤立节点行，重复边自动去重、非法行带行号报错、节点上限 200；同时运行 Kahn 入度 FIFO 与 DFS 逆后序双算法并给出逐步记录、入度表与邻接表，有环时输出环上节点路径与闭合边（含自环），Kahn 保留环外部分序列，纯本地运算零依赖
- **新增**：预产期与孕周计算器（pregnancy-due-date-calculator）— 末次月经 Naegele +280 天与排卵日 +266 天双模式（自动反推等效 LMP），21–35 天月经周期按天平移预产期并展示修正前后对照，输出孕周孕天、三月期（1–13⁺⁶/14–27⁺⁶/28 周起）、倒计时与 40 周进度，NT/唐筛/大排畸/OGTT/胎心监护产检节点时间线高亮当前周，UTC 正午整日差规避时区误差，常驻医学免责声明，纯本地运算零依赖

## 2026-11-12 ：【Agent自主迭代】新增 5 个 SLA 可用性换算、RAID 容量规划、卡诺图化简、波长转 RGB 与 Black-Scholes 期权定价工具

- **新增**：SLA 可用性与允许停机时间换算器（sla-uptime-calculator）— 可用性百分比（99.9% 等）与日/周/月（30 天）/年（365 天）允许停机秒数双向换算，支持「几个 9」互转（99.0%–99.999% 六档预设）、实际故障时长反推真实可用性与达标等级 Tag，时长自适应 d/h/m/s 格式化，非法输入明确报错不产出 NaN，纯本地运算零依赖
- **新增**：RAID 磁盘阵列容量与容错规划计算器（raid-capacity-calculator）— 按标准公式计算 RAID 0/1/5/6/10 的原始/可用/开销容量、利用率与可容忍故障盘数，五级别同屏对比且不可行级别显示具体原因，TB（10¹²）/TiB（2⁴⁰）双口径切换，盘数不足、奇数盘 RAID10 等输入逐条报错，纯本地运算零依赖
- **新增**：卡诺图化简器与 SOP/POS 表达式生成（karnaugh-map-simplifier）— 2/3/4 变量格雷码网格（2×2、2×4、4×4）单元格 0→1→X 循环编辑，Quine–McCluskey 算法求质蕴涵项与确定性最小覆盖，输出最简 SOP/POS 表达式与 AND/OR/NOT 门数统计，支持无关项与 Σm(...)+d(...) 语法解析，乘积项点击同组高亮（含环绕相邻），SOP/POS 经穷举真值表验证等价，纯本地运算零依赖
- **新增**：可见光波长转 RGB/HEX 颜色转换器（wavelength-rgb-converter）— 移植 Bruton 六段线性插值 + 边缘衰减（0.3–1）+ 0.8 gamma 校正算法覆盖 380–750nm，输出 0–255 RGB 与大写 HEX（可复制）、衰减因子与紫/蓝/青/绿/黄/橙/红区间标注，近紫外（<380nm）/近红外（>750nm）越界明确提示而不伪造色值，支持多行批量转换（非法行带行号）与 10nm 采样光谱渐变色带，纯本地运算零依赖
- **新增**：Black-Scholes 期权定价计算器（含 Greeks）（black-scholes-calculator）— BSM 闭式解计算含连续股息率的欧式 Call/Put 理论价与 Delta/Gamma/Vega/Theta（年化+日历日）/Rho 全套 Greeks，正态 CDF 采用 A&S 7.1.26 多项式近似零依赖实现，内置买卖权平价关系残差校验（阈值 1e-9），期限支持年/月/日切换，教科书基准（100/100/5%/20%/1y → Call≈10.45/Put≈5.57）固定向量验证，非法参数含字段名报错，纯本地运算

## 2026-11-12 ：【Agent自主迭代】新增 5 个 EIP-55 地址校验、MRZ 机读码校验、TypeID 编解码、定点 Qm.n 转换与 APR/EAR 实际年利率工具

- **新增**：EIP-55 以太坊地址校验和编码器（eip55-address-checksum）— 纯 TypeScript 实现 Keccak-f[1600] 24 轮置换与 Keccak-256（0x01 域分隔），按 EIP-55 混合大小写规则编码 40 位 hex 地址并校验现有地址的校验和与合法性，支持 0x 前缀自动补全、错误字符与长度逐条定位，纯本地运算零依赖
- **新增**：ICAO 9303 机读旅行证件 MRZ 校验器（mrz-checksum-validator）— 支持 TD1（3×30）、TD2（2×36）、TD3（2×44）三种版式，按权重 7,3,1 模 10 规则逐字段验证机读区校验位并联动复合校验位，自动归一填充符 < 与空格，错误字段行号高亮，纯本地运算
- **新增**：TypeID 编解码与生成器（typeid-codec）— 按 jetify TypeID 规范实现 Crockford Base32 的 130 位（2 前导零位 + 128 位 UUID）编码解码，支持前缀合法性校验、TypeID↔UUID 双向解析与基于时间戳的 UUIDv7 批量生成，官方便利测试向量逐位核验，BigInt 整数累加实现，纯本地运算零依赖
- **新增**：定点数 Qm.n 转换与运算可视化器（fixed-point-q-converter）— 8/16/32 位宽与可调小数位 n 下完成小数与二补码双向转换，输出 raw、二/十六进制补码、量化误差、精度 2^-n 与可表示范围，演示定点加法与乘法右移定标、截断/最近舍入及饱和溢出标记，全程 BigInt 运算，纯本地零依赖
- **新增**：APR 实际年利率计算器（apr-ear-calculator）— 名义 APR 与实际 EAR（APY）双向换算，覆盖按月/季/半年/日离散复利与连续复利（e^r−1、ln(1+EAR)），把一次性开户手续费摊入净到手本金反推有效年化成本，最多三个方案行内编辑并排对比并自动高亮最低/最高成本，非法参数明确报错不产出 NaN，纯本地运算零依赖

## 2026-11-09 ：【Agent自主迭代】新增 5 个 RLE/PackBits 编解码、哈夫曼可视化、ISSN 校验、LED 限流电阻与 logfmt 解析工具

- **新增**：RLE 游程编码与 PackBits 编解码器（rle-packbits-codec）— 支持文本 RLE、UTF-8 字节级 RLE（Hex）与 Apple PackBits 有符号标记三种模式双向转换，输出原始/产物大小与压缩率（膨胀如实显示负值），非法 Hex、截断编码逐条告警，纯函数零依赖，纯本地运算
- **新增**：哈夫曼编码教学可视化器（huffman-coding-visualizer）— 文本或自定义频次表贪心建树，逐轮展示最小两节点合并步骤与缩进树视图，输出前缀码表、编码比特串、8 位对齐十六进制、平均码长、WPL 与等长编码节省比例，确定性 tie-break，单符号边界可处理，纯本地运算
- **新增**：ISSN 校验位计算器与规范化工具（issn-checksum-calculator）— 按 ISO 3297 权重 8…2 模 11 规则完成 7 位补全（含 X 校验位）、8 位校验与纠正，自动剥离空格连字符并输出 NNNN-NNNN 标准格式，支持多行批量与行号告警，纯本地运算
- **新增**：LED 限流电阻计算器（led-resistor-calculator）— 按 R=(Vs−Vf)/If 计算限流电阻与 I²R 功耗，内置红/黄/绿/蓝/白 Vf 预设与单路/串联/并联拓扑，在 E24 全系列中向上选最接近标称阻值并给出实际电流偏差，边界条件逐条报错，纯本地运算
- **新增**：logfmt 日志解析与格式化工具（logfmt-parser-formatter）— 字符级状态机解析 key=value（引号转义、裸布尔键、空值容忍），输出键值表与 JSON 并做整数/浮点/布尔类型推断，支持字段筛选、坏行行号告警与 JSON 反向序列化为合规 logfmt，纯函数零依赖，纯本地运算

## 2026-11-09 ：【Agent自主迭代】新增 10 个 Hamming 纠错、月相月龄、MessagePack 编解码、HTTP 报文解析、调度场可视化、CSS Transform 矩阵、多时区会议、个税、Frontmatter 编辑与 cron/systemd 定时器互转工具

- **新增**：CSS Transform 矩阵计算器（css-transform-matrix-calculator）— 按书写顺序把 translate/scale/rotate/skew 函数链合成为 4×4 列主序矩阵并输出 matrix()/matrix3d()，支持反向 unmatrix 分解与实时预览，纯函数零依赖，纯本地运算
- **新增**：多时区会议规划器（multi-timezone-meeting-planner）— 基于浏览器原生 Intl 时区能力为多个 IANA 时区生成 24 小时可开会热力网格与未来 7 天全员工作时间重叠区间，DST 自适应、无外部时区数据库，纯本地运算
- **新增**：中国个人所得税计算器（cn-income-tax-calculator）— 按 7 级超额累进税率计算工资薪金累计预扣预缴 12 个月明细与税后到手，支持四项收入年度汇算（80%/56% 口径）与全年一次性奖金单独计税并给出补退税结论，纯本地运算
- **新增**：Markdown Frontmatter 编辑器（markdown-frontmatter-editor）— 识别 --- YAML 与 +++ TOML 两种定界并切分元数据与正文，键值表单增删改、单层嵌套键与数组编辑后实时回写且正文原样保留，支持 YAML/TOML 互转与错误行号定位，纯本地运算
- **新增**：cron 表达式与 systemd OnCalendar 定时器互转工具（cron-systemd-timer-converter）— 标准 5 段 cron 与 OnCalendar 双向转换（列表/范围/步进/命名快捷方式），提示日与星期 OR/AND 语义陷阱及秒级年级降级，双引擎推演未来触发时刻对照，纯本地运算
- **新增**：Hamming(7,4) 编解码与纠错演示（hamming-codec）— 对 4 位数据位生成 3 位校验位并支持单比特错误注入与自动纠错，逐位展示校验子（syndrome）定位过程，纯函数零依赖，纯本地运算
- **新增**：月相查询与月龄计算器（moon-phase-calculator）— 基于 Julian Day 与朔望月 29.53059 天取模计算月龄、八相位分档、照亮比例与邻近新月/满月日期，CSS clip-path 绘制月相，纯本地运算
- **新增**：MessagePack ↔ JSON 双向编解码器（messagepack-codec）— 按 msgpack 规范实现完整类型表与整数最紧凑宽度（含 BigInt 64 位路径），支持 HEX/Base64 输入、字节转储与带偏移错误，官方向量逐字节验证，纯本地运算
- **新增**：原始 HTTP 报文解析器（http-message-parser）— 自动识别请求/响应并结构化起始行、Query、Headers 与 Body，兼容 CRLF/裸 LF、折叠续行与重复头，展开 Cookie/Set-Cookie/Authorization/chunked 等并定位畸形报文，纯本地运算
- **新增**：调度场算法可视化（shunting-yard-visualizer）— Dijkstra 调度场把中缀表达式转后缀 RPN 并逐步值栈求值，回放运算符栈/输出队列每步快照，支持一元负号、右结合幂、函数与常量及带定位错误，纯本地运算

## 2026-11-08 ：【Agent自主迭代】新增 15 个 Java 描述符、E.123 电话格式、DMARC 记录、Plus Codes、CHANGELOG 生成、LRC 歌词解析、BAC 估算、LC 谐振、加班工资、定价计算、抽样样本量、任意进制转换、CRC 模型、三相功率与音乐音高工具

- **新增**：Java 内部类名与描述符转换器（java-descriptor-converter）— 按 JVMS §4.2/§4.3 在内部名与源码类名之间互转，生成并解析字段与方法描述符，覆盖数组维度、原始类型与引用类型，非法描述符定位到具体字符，纯本地运算
- **新增**：ITU E.123 电话号码格式化器（e123-phone-formatter）— 按 ITU-T E.123 剥离可视分隔符，在 E.164 无分隔形式与人类可读分组形式之间双向转换，支持空格/点号/连字符、本地括号长途区号与批量逐行处理，非法字符逐条标记，纯本地运算
- **新增**：DMARC 记录生成与校验器（dmarc-record-generator）— 按 RFC 7489 拼装 _dmarc DNS TXT 记录，可视化配置 p/sp/rua/ruf/adkim/aspf/fo/pct/rf/ri 标签，并对现有记录做语法校验、未知标签提示与策略冲突检查，超长记录按 255 字符分段，纯本地运算
- **新增**：Plus Codes 编解码器（plus-code-codec）— 移植 Google 官方 Open Location Code 整数算法，经纬度编码支持 2–15 位码长，完整码解码输出中心点、边界框与格子精度，并支持参考点短码 shorten/recover，结果与官方全量测试向量逐位一致，纯本地运算
- **新增**：CHANGELOG.md 生成器（Keep a Changelog）（changelog-generator）— 把一批 Conventional Commits 提交信息（含 git oneline 短哈希）解析分组为 Keep a Changelog 1.1.0 片段，安全/弃用/移除关键词语义识别，破坏性变更置顶，支持版本日期标题、作用域前缀、内部类型收录开关与 CHANGELOG.md 下载，纯本地运算
- **新增**：LRC 歌词时间戳生成与解析器（lrc-parser）— 在 [mm:ss.xx] 时间戳与毫秒之间双向换算（支持百分秒四舍五入进位），解析多时间标签、元数据标签与重复段落并可重新序列化，纯函数零依赖，纯本地运算
- **新增**：Widmark 血液酒精浓度（BAC）估算器（bac-calculator）— 按 Widmark 公式由性别、体重、饮酒明细（体积/酒精度/饮品数）与经过时间估算峰值与当前 BAC，区分男 0.68/女 0.55 水分系数、0.015/小时代谢率与 14g 标准杯，含清醒所需时间与安全提示，纯本地运算
- **新增**：LC 谐振频率与电抗计算器（lc-resonance-calculator）— 按 f₀=1/(2π√(LC)) 双向求解谐振频率/电感/电容，自动换算 H/mH/µH/nH 与 F/µF/nF/pF 工程单位，并计算容抗 Xc、感抗 Xl 与常用标准 L/C 组合参考，纯本地运算
- **新增**：加班工资计算器（中国大陆劳动法）（overtime-pay-calculator）— 依据劳动法第四十四条按 21.75 月计薪天数与 8 小时工时折算日薪/时薪，分项计算工作日延时 150%、休息日 200%、法定节假日 300% 加班费与当月应发总额，附倍率法规依据，纯本地运算
- **新增**：毛利率 / 加价率 / 售价双向定价计算器（pricing-margin-calculator）— 严格区分毛利率（分母为售价）与加价率 markup（分母为成本），在成本/售价/毛利率/加价率/毛利额间双向求解，支持批量定价 CSV、多档折扣保本分析与口径互转对照表，纯本地运算
- **新增**：调查抽样样本量与误差范围计算器（survey-sample-size-calculator）— 基于 Cochran 公式与有限总体校正 FPC 双向求解所需样本量与可达误差幅度，内置 80%–99.9% 置信水平 z 分位数（逆正态 CDF 逼近），并按设计效应与应答率折算实际招募量，纯本地运算
- **新增**：任意进制（2–36）转换器（base-n-radix-converter）— 全程 BigInt 支持任意长度整数与 2–36 进制互转，兼容 0x/0o/0b 前缀、下划线分隔与负数，内置标准 0–9A–Z 与 Crockford Base32 字母表、非法字符逐位定位及常用进制对照表，纯本地运算
- **新增**：CRC 模型参数化计算器（crc-model-calculator）— 按 Rocksoft 模型用 BigInt 实现 width 1–64 通用 CRC，内置 CRC-8/16/32/32C/64-XZ 等 12 个标准模型并附 check 自检，支持多项式/初值/反射/异或输出自定义、字节流文本与 HEX 双输入及结果位宽校验，纯本地运算
- **新增**：三相交流电路功率 / 功率因数 / 扭矩换算计算器（three-phase-power-calculator）— 按 P=√3·U·I·cosφ 与功率三角 S²=P²+Q² 双向求解有功/无功/视在功率与相位角，区分星形/三角形相电压相电流，反推线电流并按 T=9550P/n 计算电机轴扭矩，纯本地运算
- **新增**：音乐音高与频率互算器（music-pitch-converter）— 基于十二平均律在科学音高记法（A4、C#5）与 Hz 间双向换算，支持自定义 A4 调音基准（440/432/442/415 Hz），计算任意两音半音数、音程名称、频率比与音分距离并输出整八度频率表，纯本地运算

## 2026-11-07 ：【Agent自主迭代】新增 5 个 Luhn 校验、闰秒 TAI 转换、CORS 头、DKIM 记录与 PO/JSON 转换工具

- **新增**：Luhn 模 10 校验码生成与批量校验器（luhn-check-generator）— 按 ISO/IEC 7812 Luhn 模 10 算法生成校验位并批量验证卡号/IMEI 等编号，自动归一空格连字符，输出逐行合法/非法判定与统计，非法或空输入带行号告警，纯本地运算
- **新增**：闰秒 TAI ↔ Unix 时间转换器（leap-second-tai-converter）— 内置截至 2017 年的 IERS 闰秒表（28 条边界、TAI−UTC 偏移 10→37 秒），双向换算 Unix 与 TAI 秒、闰秒日判定与 UTC 格式化，边界表区间定位避免迭代不收敛，附闰秒明细可查表，纯本地运算
- **新增**：CORS 响应头与 nginx 片段生成器（cors-header-generator）— 按 Fetch 标准由来源模式（通配/反射/白名单）、凭证、方法与头配置生成 Access-Control-* 响应头与预检头，拦截凭证与通配互斥等非法组合，反射模式自动补 Vary: Origin 并输出可直接粘贴的 nginx 配置，纯本地运算
- **新增**：DKIM DNS TXT 记录生成器（dkim-record-generator）— 按 RFC 6376 拼装 <selector>._domainkey.<domain> 的 v=DKIM1 TXT 记录，接受 PEM 或裸 Base64 公钥并自动清洗，校验选择器/域名/tag-value 语法、弱 RSA 密钥告警，超长记录按 RFC 1035 自动 255 字符分段，纯本地运算
- **新增**：gettext PO/POT ↔ JSON 双向转换器（po-json-converter）— 零依赖行状态机解析 msgctxt、msgid_plural 复数、msgstr[n]、跨行续行字符串、C 风格转义与 # 注释并输出结构化 JSON，也可从 JSON 反向序列化合法 PO，错误带原文行提示，固定样本往返单测覆盖，纯本地运算

## 2026-11-07 ：【Agent自主迭代】新增 5 个集合相似度、邮箱语法、骰子概率、Syslog 解析与 Markdown 链接检查工具

- **新增**：集合相似度计算器（set-similarity-calculator）— 多组命名集合的成员解析与去重，两两计算 Jaccard、Dice（Sørensen）与 Overlap 三种系数，两空集判 1、单空集判 0 并内置除零保护，输出配对表与对称热力矩阵（对角线为 1），支持忽略大小写、最多 6 组集合与 CSV 导出，纯本地运算
- **新增**：邮箱语法校验器（email-syntax-validator）— 依据 RFC 5321/5322 校验本地点原子串、引号字符串、IPv4/IPv6（含字面量标签）与域名层次，覆盖 local≤64、总长≤254、连续点、首尾点、IDN 非 ASCII 等规则，逐条给出错误与警告并拆解 local/domain 结构，仅做语法校验不验证邮箱真实性，纯本地运算
- **新增**：骰子投掷概率计算器（dice-roll-probability）— 解析 NdS±M 与 kh/kl/dh/dl 保留/重掷规则表达式（含数量边界与负骰子项校验），基于概率动态规划输出精确分布、期望值、极值与 P(X≥目标)，规避大组合数整数溢出，RNG 可注入且默认使用 crypto.getRandomValues，含投掷历史与分布直方图，纯本地运算
- **新增**：Syslog 日志行解析器（syslog-parser）— 自动识别 RFC 5424 / RFC 3164 与无 PRI 未知文本，解码 PRI 为 facility/severity 编码与标准名称并对越界值报错，按括号深度匹配展开多相邻结构化数据（SD）块与转义还原，处理 NILVALUE 与 UTF-8 BOM，批量输出格式计数与错误行统计、空行跳过，纯本地运算
- **新增**：Markdown 链接检查器（markdown-link-checker）— 静态提取行内、引用式（含紧凑/简写）、引用定义、自动链接与裸 URL 五类链接并标注图片，按 CommonMark 标签折叠检查未定义引用、未使用定义与重复定义，按 GitHub slug 规则校验 ATX/Setext 标题的页内锚点，围栏与行内代码自动跳过、零网络请求，纯本地运算

## 2026-11-07 ：【Agent自主迭代】新增 5 个电话号码规范化、向量运算、多边形量算、GPA 与电阻网络工具

- **新增**：E.164 电话号码规范化器（phone-e164-normalizer）— 内置 CN/HK/TW/JP/GB/US 六个国家/地区区号与规则，把自由文本中的固话、手机号清洗为 E.164 国际格式，支持批量逐行解析、默认国家/地区兜底与结构合法性校验，明确提示仅做结构校验不保证号码真实存在，纯本地运算
- **新增**：二维/三维向量运算计算器（vector-calculator）— 支持加减、数乘、点积、叉积（仅 3D）、模长、归一化、夹角（弧度/角度）、标量与向量投影，零向量归一化/投影与 2D 叉积等非法操作逐条报错，纯本地运算
- **新增**：多边形面积与周长计算器（polygon-area-calculator）— 鞋带公式量算有符号/绝对面积、周长与环方向（CCW/CW），支持手动坐标逐行输入与 GeoJSON Polygon/MultiPolygon 粘贴，孔洞环净面积扣减、闭合点自动去重、自相交检测告警，纯本地运算
- **新增**：GPA 平均绩点计算器（gpa-calculator）— 百分制分数与字母等级混录，并列对照标准 4.0、改良 4.3（A+ = 4.3）与中国高校百分制分段三套口径的学分加权 GPA，附总学分、算术平均分与逐课程绩点明细，学分非正、成绩越界、未知等级逐条报错，纯本地运算
- **新增**：电阻串并联等效与公差累积计算器（resistor-network-calculator）— 解析 10k/4k7/2R2/1M 工程简写，计算纯串/纯并拓扑标称等效、最坏情况阻值上下界与按并联灵敏度加权的 RSS 公差，跨数量级推荐最接近 E24 标准阻值，并联 0Ω 短路等非法输入明确报错，纯本地运算

## 2026-11-06 ：【Agent自主迭代】新增 5 个 BCP 47 解析、CSS 命名颜色、正则速查、HTTP 方法与 HTTP 头字段参考工具

- **新增**：BCP 47 语言标签解析器（unicode-bcp47-lookup）— 依据 RFC 5646 ABNF 把标签拆分为 language/extlang/script/region/variant/extension/privateuse，输出推荐大小写规范化标签并支持复制，结构化解析 Unicode u 扩展的 attribute 与 keyword，识别 grandfathered 遗留标签与 x- 私有段，对非法字符、下划线分隔、重复扩展前缀、超长等问题逐条给出错误或警告，内置常用 ISO 639/15924/3166/UN M.49 子标签表交叉验证，纯本地运算
- **新增**：CSS 命名颜色速查（css-named-colors-lookup）— 内置 CSS Color Level 4 全部 148 个命名颜色（含 rebeccapurple）与标准 RGB/HEX/HSL 值，支持名称片段搜索、#hex/rgb()/hsl() 颜色值反查、RGB 欧氏距离最近 5 色推荐、基础 16 色分组与字母/色相排序，色卡一键复制 HEX 并附 transparent/currentcolor 关键字说明，纯本地离线运算
- **新增**：正则表达式语法速查（regex-cheatsheet）— 8 大分类 32 条 JavaScript 正则语法（字符类、量词、锚点、分组引用、环视、交替转义、g/i/m/s/u/y 标志位、Unicode 属性转义），每条附可运行示例与匹配/不匹配样例并由浏览器原生 RegExp 渲染时实时实测、展示实际命中文本与零宽匹配，支持关键字搜索（look 直达环视）与分类折叠，另附 JS 与 Python/Java/PCRE 引擎差异说明，纯本地离线运算
- **新增**：HTTP 请求方法速查（http-methods-reference）— 依据 RFC 9110/9111/5789 内置 GET/HEAD/POST/PUT/DELETE/CONNECT/OPTIONS/TRACE/PATCH 共 9 个标准方法的 safe/idempotent/cacheable/请求体属性、RFC 来源、典型场景、常见误用与请求响应文本示例，支持方法名与「幂等」等关键字搜索及常用/特殊方法分组，附 PUT vs PATCH、POST vs PUT、OPTIONS 与 CORS 预检三组专题对比，纯本地离线运算
- **新增**：HTTP 头字段速查（http-headers-reference）— 内置 7 大类 51 个常用头（通用/请求/响应/实体/缓存/CORS/安全），逐条标注请求响应方向、逐跳 hop-by-hop 与 Fetch 标准禁止修改属性、RFC 来源、取值示例与安全注意（含 Authorization/Cookie/Set-Cookie 及全部安全头），支持关键字、分类与方向三维过滤，另附基础安全头组合、Cookie 安全属性、CORS 凭据搭配三组安全实践专题，纯本地离线运算

## 2026-11-06 ：【Agent自主迭代】新增 5 个 JSON 差异、SSE 编解码、.gitattributes 生成、Intel HEX 解析与 Patch 解析工具

- **新增**：JSON 结构化差异对比（json-diff）— 解析两份 JSON 后递归做语义级对比，按 JSONPath 风格路径输出新增、删除、值修改与类型变化四类差异，数组按索引逐项对比并报告长度变化，忽略键序与缩进差异，左右解析失败分别报错，支持交换左右与复制结果，纯本地运算
- **新增**：SSE 消息格式编解码器（sse-codec）— 依据 HTML 标准 §9.2 实现 text/event-stream 双向转换，编码支持 data/event/id/retry 与注释心跳、多行 data 自动拆分，解码兼容 LF/CR/CRLF、空行派发与缓冲重置，无 data 事件按规范跳过并计数，畸形 retry 等输入带行号告警，编解码往返一致，纯本地运算
- **新增**：.gitattributes 生成器（gitattributes-generator）— 表单化配置全局换行符策略、文本/二进制属性、merge/diff driver、Linguist 覆盖与 export-ignore，内置图片/字体/压缩包等二进制预设与 Node/Python/Unity/Web 项目模板，规则可逐条启用停用，实时预览并校验空 pattern 与缺值属性，纯本地运算
- **新增**：Intel HEX 解析与校验和工具（intel-hex-parser）— 逐行解析六种 record type 并验证校验和（错误给出行号、期望值与实际值），基于扩展段/线性地址记录计算绝对地址与地址范围，汇总数据字节数与类型分布、检查 EOF 合法性，支持一键重算修复全部校验和，畸形行带行号定位且不中断解析，纯本地运算
- **新增**：Unified Diff / Patch 解析查看器（diff-patch-parser）— 消费现成 unified diff/git patch 文本，识别 diff --git、new/deleted file mode、rename/copy 与权限变化，按 @@ hunk 头分组统计每文件新增/删除行数并着色展示，缺 hunk 头、行数声明不符、坏前缀等畸形补丁带行号定位，纯本地运算

## 2026-11-05 ：【Agent自主迭代】新增 10 个文本换行、UPC-E、BCD、干支纪年与 SQL 字面量等工具

- **新增**：文本自动换行与行宽格式化器（text-wrap-formatter）— 按指定列宽对纯文本/注释/段落做硬换行与软换行重组，支持 Markdown 列表与引用前缀续行、保留代码块与空段落、中英混排按显示宽度折行，可批量处理多行并一键复制，纯本地运算
- **新增**：UPC-E 与 UPC-A 条码转换器（upc-e-converter）— 按 GS1 规则在 12 位 UPC-A 与 8 位 UPC-E 之间双向转换，零抑制压缩模式 N0–N4 自动判别、校验位按 UPC-A 全长重算，批量逐行处理并对非法系统码、零抑制条件与校验位逐条报错，纯本地运算
- **新增**：BCD 码编解码器（bcd-codec）— 支持 8421、余 3、2421 三种码制的编码/解码与打包 BCD（packed BCD）字节打包/解包，奇数位数字末 nibble 按 0xF 惯例填充并双向提示，非法码组（如 1010 在 8421 下）逐条定位报错，纯本地查表运算
- **新增**：干支纪年与生肖转换器（sexagenary-cycle）— 公历年与六十甲子双向换算，正向输出天干地支、甲子序号（1–60）、生肖、五行与阴阳，反向按序号或干支组合推算指定区间内全部公历年份，含完整六十甲子循环表与非法干支组合校验，按 year-based 口径标注立春/春节差异，支持公元前年份，纯本地运算
- **新增**：SQL 字符串转义与 LIKE 通配符工具（sql-literal-escape）— 标准 SQL 双写单引号与 MySQL 反斜杠序列双向转义，反转义严格校验未闭合引号、未知转义序列与孤立反斜杠；LIKE 模式转义 %、_ 通配符并生成 LIKE '...' ESCAPE '\' 完整表达式，支持批量处理，纯本地运算
- **新增**：安全随机数据生成器（random-data-generator）— 基于 crypto.getRandomValues 拒绝采样消除取模偏差，支持整数/浮点/布尔、十六进制与 RGB 颜色、UUID v4、姓名/邮箱/手机号、英文单词与 Lorem 段落、ISO 日期时间共 12 类随机数据，数量 1–500 可调，结果一键复制/导出，纯本地运算
- **新增**：单位换算器（unit-converter）— 覆盖长度、质量、温度、面积、体积、速度、数据存储（KB/KiB 双体系）、时间、角度、压力、能量 11 大分类 70+ 单位，factor+offset 统一线性模型正确处理温标平移，支持单位互换与同分类全单位快速换算表，纯本地运算
- **新增**：图片与 Base64 Data URI 互转器（image-data-uri-converter）— 支持 PNG/JPEG/GIF/WebP/SVG/BMP/ICO/AVIF 图片拖拽或点选编码为 data:image/...;base64 文本，反向解码时做 MIME 白名单校验与文件头魔数交叉验证（不一致告警），含图片预览、复制与下载、20MB 大小限制，组件卸载自动回收 ObjectURL，纯本地运算
- **新增**：开源许可证生成器（license-generator）— 内置 MIT、Apache-2.0、BSD-2-Clause、BSD-3-Clause、ISC、GPL-3.0、Unlicense 共 7 种 SPDX 官方完整许可证文本，仅替换年份与著作权人占位符、条款原文逐字保留，提供 copyleft 强度/专利授权/适用场景对比，支持全文复制与 LICENSE 文件下载，纯本地运算
- **新增**：CSS clamp 流式排版生成器（clamp-typography-generator）— 输入最小/最大字号与对应视口宽度自动推导线性斜率、vw/cqw 系数与截距，生成可直接粘贴的 font-size: clamp() 声明，支持 vw 与 cqw 容器查询单位、实时文字预览及 320–1920px 多视口字号采样表（标注钳制/线性区间），参数非法即时报错，纯本地运算

## 2026-11-05 ：【Agent自主迭代】新增 5 个模运算、位掩码、HOTP、IP 范围聚合与 JSON 转 DDL 工具

- **新增**：模运算计算器（modular-arithmetic-calculator）— 支持模逆元（扩展欧几里得）、模幂（平方-乘，含负指数）、线性同余方程求解与中国剩余定理 CRT（支持非互素模数与冲突检测），大整数全程 BigInt 运算，CRT 同余方程组可增删编辑，非法输入逐条中文报错，纯本地运算
- **新增**：位掩码可视化计算器（bitmask-calculator）— 8/16/32/64 位宽下的可点击比特网格与二进制/八进制/十进制/十六进制四进制联动，支持置位/清位/取反/测位、AND/OR/XOR/NOT/NAND、逻辑与算术移位及循环移位（含 64 位回绕）、MSB/LSB/置位数与有符号二补码互转，纯本地运算
- **新增**：HOTP 一次性密码生成与校验器（hotp-generator）— 遵循 RFC 4226，支持 Base32/Hex/文本密钥与 SHA-1/SHA-256/SHA-512、6–10 位验证码，基于 Web Crypto HMAC 动态截断生成，提供计数器步进、look-ahead 窗口校验（常量时间比较）与 RFC 4226 标准向量实时对照表，纯本地运算
- **新增**：IP 范围转 CIDR 聚合与超网合并器（ip-range-to-cidr）— 把 IPv4/IPv6 起止地址范围贪心聚合为数量最少且无重叠无遗漏的 CIDR 前缀，并支持一组重叠/相邻 CIDR 的去重与逐级超网合并，全程 BigInt 承载 128 位地址、IPv6 输出遵循 RFC 5952，结果表格含每块起止地址与地址总数，纯本地运算
- **新增**：JSON 转 SQL 建表语句生成器（json-to-sql-ddl）— 粘贴 JSON 对象或对象数组，综合多样本推断 BOOLEAN/INTEGER/BIGINT/DOUBLE/VARCHAR·TEXT/JSON 类型、VARCHAR 长度余量与阈值退化、null 与缺失驱动的 NOT NULL、snake_case 列名与保留字处理，生成 MySQL/PostgreSQL/SQLite 三方言 CREATE TABLE（自增主键、IF NOT EXISTS、DROP TABLE 前缀、列注释），JSON 语法错误行号级提示，纯本地运算

## 2026-11-04 ：【Agent自主迭代】新增 5 个 555 多谐振荡、露点、墨卡托瓦片、访问日志解析与以太坊 RLP 编解码工具

- **新增**：NE555 非稳态多谐振荡器计算器（ne555-astable-calculator）— 按 f = 1.44/((R_A+2R_B)C) 计算频率、周期、占空比与高低电平时间，支持 nF/µF、Ω/kΩ/MΩ 词头自适应与给定目标频率的参数估算，输出充放电波形示意，电阻 / 电容非法值逐条中文报错，纯本地运算
- **新增**：露点 / 湿球温度计算器（dew-point-calculator）— 按 Magnus 公式与 Stull（2011）湿球经验式由温度与相对湿度计算露点温度、湿球温度、绝对湿度（g/m³）、水汽压与热指数，支持摄氏 / 华氏切换，并由气压与露点反算压力高度，超范围输入给出告警，纯本地运算
- **新增**：Web 墨卡托 XYZ 瓦片计算器（mercator-tile-calculator）— 在经纬度、缩放级（z0–z22）与 Google/OSM XYZ 瓦片号之间双向换算，支持 TMS 瓦片号翻转、瓦片边界经纬度框、分辨率（m/px）与比例尺，批量表格逐行计算并对纬度 ±85.0511° 范围外输入报错，纯本地运算
- **新增**：NCSA 访问日志解析器（access-log-parser）— tokenizer 级解析 Common / Combined Log Format（引号与方括号转义、可选 request_time 扩展），CLF 本地时间带偏移转 UTC ISO（含跨 UTC 日期的近午夜时间与闰日校验），一次遍历聚合成功率、状态码分类 / Top、流量字节、Top IP/路径/UA、时间跨度与 QPS，畸形行不中断批量解析并带行号定位，纯本地运算
- **新增**：以太坊 RLP 编解码器（rlp-codec）— 按黄皮书附录 B 实现递归长度前缀双向编解码，支持 UTF-8 文本与 `["hex","0x.."]` 原始字节输入、任意嵌套列表，解码以类型树（单字节 / 短字符串 / 长字符串 / 短列表 / 长列表）与扁平表格展示偏移与长度；严格 canonical 校验（前导零、长短格式误用、单字节包裹、截断、根外尾字节均带偏移报错），嵌套深度上限 64，官方向量（dog / Lorem 56B / 1024 零字节等）逐字节验证，纯本地运算

## 2026-11-04 ：【Agent自主迭代】新增 5 个 JSON 转 Java、C#、Kotlin、PHP 数组与 Swift 模型代码生成工具

- **新增**：JSON → Java class/record 生成器（json-to-java）— 粘贴 JSON 推断生成嵌套 Java 模型：整数按范围映射 int/long/BigInteger、浮点 double/BigDecimal、boolean/String/Object，同型对象数组合并字段生成 List<Item>，空/异型数组回退 List<Object> 并告警，null 与缺失字段输出装箱类型，支持 record 与传统 class（含 isXxx boolean 访问器）、List/[] 集合、大数类型与 package 声明，纯本地运算
- **新增**：JSON → C# record/class 生成器（json-to-csharp）— 粘贴 JSON 推断生成嵌套 C# 模型：int/long/double/bool/string/object 映射、List<T> 集合、同型对象数组合并字段，PascalCase 属性名与 @ 关键字转义，支持 record 与传统 class（{ get; set; }）、#nullable enable 可空引用类型（null/缺失字段加 ?）与 namespace 声明，纯本地运算
- **新增**：JSON → Kotlin data class 生成器（json-to-kotlin）— 粘贴 JSON 推断生成内嵌 data class：Int/Long/Double/Boolean/String/Any 映射与 Int→Long→Double 数值拓宽，List<T>/Array<T> 可切换，null/缺失字段输出 T? = null，preserve/camelCase 属性命名，非法键与硬关键字自动转义并附加 Gson @SerializedName 注解，重名嵌套类编号，可选 package，纯本地运算
- **新增**：JSON → PHP 数组生成器（json-to-php）— JSON 对象转关联数组（'key' =>）、数组转索引数组，递归任意嵌套，字符串按 PHP 单引号规则转义，int/float 保留字面量精度，布尔/null/空数组忠实映射，支持短数组 [] 与传统 array() 语法、4 空格/Tab 缩进、结尾分号开关，输出 $data 赋值语句，纯本地运算
- **新增**：JSON → Swift struct 生成器（json-to-swift）— 粘贴 JSON 推断生成 struct: Codable 模型：Int/Double/Bool/String/Any 映射、[T] 数组与同型对象数组合并，空/异型数组回退 [Any] 并告警，null/缺失字段输出 T?，snake_case/连字符键转 camelCase 并生成 CodingKeys（保留未改名字段），Swift 关键字反引号转义，重名结构体编号，顶层数组/标量自动包装，纯本地运算

## 2026-11-04 ：【Agent自主迭代】新增 5 个 SMD 电阻码、AWG 线规、CUSIP/SEDOL、ABA 路由号校验与 JSON 转 Zod 工具

- **新增**：SMD 电阻码计算器（smd-resistor-code）— 支持 3 位（含 R 小数点）、4 位（精密）、EIA-96（两位代码 + 倍率字母，01–96 查表）三种贴片电阻打码体系双向换算与允差判定，内置阻值→标准 E 系列最近邻匹配与非法代码逐条报错，批量模式逐行解析多枚电阻打码，纯本地查表运算
- **新增**：AWG 美国线规计算器（awg-wire-calculator）— 按 ASTM B258 标准以 0.127 mm × 92^((36-n)/39) 计算 0000–40 AWG 裸线直径与截面积，支持 mΩ/Ω/kΩ per 1000 ft/km、电阻↔长度互算、单股↔多股绞线等效换算，mm/AWG/in²/mil² 单位自适应，内置常用线规速查表，纯本地运算
- **新增**：CUSIP / SEDOL 证券识别码校验器（cusip-sedol-validator）— 按长度自动识别体系：CUSIP 9 位按偶数位 ×2 拆位求和模 10、SEDOL 7 位按 1,3,1,7,3,9 加权并禁用元音字母，输出实际 / 期望校验位与逐字符加权明细，支持主体补全校验位、空白连字符归一与批量逐行校验，纯本地运算
- **新增**：ABA 路由转账号校验器（aba-routing-validator）— 按美国银行家协会标准对 9 位 RTN 执行 3,7,1 循环加权模 10 校验，核验前两位 FRB 分区合法前缀（01–12 / 21–32 / 61–72 / 80），拆解联邦路由符号（4 位）、机构标识（4 位）与校验位并给出分区名称，支持空格 / 连字符归一与批量逐行校验带行号定位，纯本地运算
- **新增**：JSON → Zod schema 生成器（json-to-zod）— 粘贴一个或空行分隔的多个 JSON 样例推断生成 Zod v3 schema 源码：整数 z.number().int()、布尔、null、空数组退化 z.unknown()，字符串按样本提示 email/uuid/url/datetime/date，重复离散值推断 z.enum，嵌套对象提升为具名 const（按依赖深度排序输出，无 TDZ），多样例合并缺失字段 .optional()、null 字段 .nullable()、异型值 z.union / z.literal，支持根名、2/4 空格缩进与导出开关，仅生成代码文本不引入 zod 运行时依赖，纯本地运算

## 2026-11-04 ：【Agent自主迭代】新增 5 个 SPF 记录、VIN 校验、电阻分压、摩尔质量与字节数组代码生成工具

- **新增**：SPF 记录生成与校验器（spf-record-generator）— 按 RFC 7208 可视化拼装与词法校验 v=spf1 TXT 记录，支持限定符与 ip4/ip6/a/mx/ptr/include/exists/all 机制及 redirect=，逐项报错非法机制 / IP / CIDR / 域名，按 §4.6.4 统计 10 次 DNS 查询上限，提示 +all 风险、all 非末尾、all 与 redirect 共存与超 255 字节，内置常见邮件服务商 include 模板，纯本地运算
- **新增**：VIN 车辆识别代号校验位计算器（vin-validator）— 按 ISO 3779 / GB 16735 对 17 位 VIN 执行转码 × 权重求和模 11 校验（余数 10 → X），校验长度与禁用字母 I/O/Q，自动归一化大写 / 空白 / 连字符，antd 表格逐位展示字符 / 转码值 / 权重 / 乘积并高亮校验位，纯本地运算
- **新增**：电阻分压器计算器（resistor-voltage-divider）— 按 Vout = Vin·R2∥RL/(R1+R2∥RL) 计算分压输出、分压比、电流与功耗，支持负载电阻效应与输出跌落百分比、给定目标电压反解 R2，Ω/kΩ/MΩ 与 mV/V 单位自适应切换，附 SVG 电路示意与示例预设，纯本地计算
- **新增**：化学式摩尔质量计算器（molar-mass-calculator）— 递归下降解析元素符号、数字下标、()/[] 嵌套括号与 ·nH2O 结晶水 / 加合物记法，内置 1–118 号元素 IUPAC/CIAAW 2021 常规原子量静态表（放射性元素标注近似值），输出摩尔质量、原子总数及各元素原子数 / 质量贡献 / 质量百分比，支持批量逐行计算，纯本地运算
- **新增**：字节数组代码生成器（byte-array-codegen）— Hex / Base64（RFC 4648）/ UTF-8 文本 / 本地文件与 C、Java、Python、Go 字节数组声明双向转换，变量名与每行字节数可配，Java 大于 127 自动 (byte) 强转、C 附 _len、Python 输出 b"\x.." 多行形式，反向解析数组字面量与转义字符串并还原 Hex / Base64 / 文本，内置 Base64 与 TextEncoder 零依赖实现

## 2026-11-03 ：【Agent自主迭代】新增 5 个 Polyline 编解码、PHP 序列化转换、JSON5 转换、Open Graph 元信息与 HTTP 安全响应头工具

- **新增**：Google Polyline 折线编码 / 解码器（polyline-codec）— 按 Google Encoded Polyline Algorithm Format 实现 zigzag + 5 位分块 ASCII 编解码，支持精度 5（Directions API 经典格式）与精度 6（官方推荐精度），含坐标越界 / 截断 / 非法字符的定位报错与多行「纬度,经度」文本批量解析，双向往返校验，纯本地运算
- **新增**：PHP serialize ↔ JSON 互转器（php-serialize-json）— 手写解析器支持 s:/i:/d:/b:/a:/O:/N; 等 PHP 序列化类型与关联数组 / 列表自动判别，对象与数组种类以 $$phpObject$$ / $$phpArrayKind$$ 标记保真，反向序列化按 JSON 值类型生成对应 PHP 表示，错误带列位置提示，纯本地零依赖
- **新增**：JSON5 ↔ JSON 转换器（json5-json-converter）— 手写 JSON5 解析器支持 // 与块注释、单引号字符串、未加引号标识符键、尾逗号、十六进制、正号数字、前导小数点、±Infinity/NaN、行尾反斜杠续行与 \\x/\\u 转义，输出标准 JSON（2/4 格缩进或压缩），数字后非法字符等错误带行列定位，纯本地运算
- **新增**：Open Graph / 社交分享 Meta 标签生成器（og-meta-generator）— 按 Open Graph / Twitter Cards 规范生成 title、description、canonical、og:title/description/url/type/site_name/locale/image(+alt/width/height) 与 twitter:card/site/creator 标签，标题 60 字 / 描述 160 字长度提示，URL 与 Twitter 账号（@ 归一）合法性校验，属性值 HTML 转义，附分享卡片实时预览，纯本地运算
- **新增**：HTTP 安全响应头生成器（security-headers-generator）— 可视化配置并生成 CSP（含 12 条常用指令、Report-Only 头名切换、无值指令）、HSTS（含 preload 最低 max-age 校验）、X-Frame-Options、X-Content-Type-Options、Referrer-Policy、Permissions-Policy、COOP/COEP/CORP，支持原始文本 / Nginx / Apache / HTML meta 四种输出格式（meta 不支持的头以注释列出），逐条配置告警与错误提示，纯本地运算

## 2026-11-03 ：【Agent自主迭代】新增 5 个 NTP 时间戳、IMEI 校验、SMPTE 时间码、GPS 周数与 SMS 分片计算工具

- **新增**：NTP 64 位时间戳互转器（ntp-timestamp-converter）— 按 RFC 5905 解析 NTP 64 位定点时间戳（高 32 位秒 + 低 32 位小数），支持十进制 / 十六进制 / 点分十进制三种写法与 UTC、北京时间、Unix 毫秒双向互转，BigInt 内核可处理超过安全整数的原始值，显式标注 2036-02-07 秒字段回卷（Era 0 → 1）并支持手动指定纪元，纯本地运算
- **新增**：IMEI 移动设备识别码校验器（imei-validator）— 按 3GPP TS 22.030 / GSBR 执行 Luhn mod 10 校验位核验，拆解 TAC（8 位型号核准码）、序列号（6 位）、校验位与软件版本号 IMEISV，支持 14 位补全校验位、批量逐行校验与全角空格归一，逐条给出加权计算过程与非法原因，纯本地运算
- **新增**：SMPTE 时间码互转器（smpte-timecode-converter）— 按 SMPTE ST 12-1 实现 23.976 / 24 / 25 / 29.97 DF / 29.97 NDF / 30 六种帧率下时间码与总帧数、真实时长互转，正确处理 29.97 drop-frame 每分钟丢 2 帧（逢 10 分钟不丢）规则，校验非法帧号与丢帧位置，支持时长表达式（如 90s / 10m）换算，纯本地整数运算
- **新增**：GPS 周数 / 周内秒互转器（gps-week-converter）— 按 GPS 时间体系（1980-01-06 起点、周计数 0–1023 回卷）在 UTC 日期时间与 GPS Week、TOW、日 / 时分秒之间双向转换，内置截至 2017-01-01 的 18 秒闰秒表给出 TAI / UTC 偏移，支持四个回卷周期手动消歧，纯本地日历运算
- **新增**：SMS 短信长度与分片计算器（sms-segment-calculator）— 按 3GPP TS 23.038 计算 GSM 7-bit / UCS-2 编码与长短信（UDH concat）分片：GSM 单条 160 septet、长短信每段 153（6 字节拼接头），UCS-2 单条 70 单元、长短信 67；自动识别扩展字符（^{}\[~]|€）双倍计费与非 GSM 字符切换编码，代理对不跨段拆分，展示每段字符 / 单位 / PDU 字节与计费条数，支持强制编码模式，纯本地运算

## 2026-11-03 ：【Agent自主迭代】新增 5 个盲文编码、CSS 缓动曲线、键盘事件查看、GZip 压缩与 JSON 转 Rust 结构工具

- **新增**：盲文编码 / 解码器（braille-codec）— 基于 Unicode U+2800 八点位掩码实现英文 Grade 1 盲文双向转换（数字号 ⠼ 后 a–j 表示 1–9、0），含八点格可视化、码点 / 点位描述与非法字符告警，纯本地查表运算
- **新增**：CSS 缓动函数 cubic-bezier 生成器（cubic-bezier-generator）— SVG 拖拽编辑两个控制点（x 限制 0–1、y 可过冲），牛顿迭代 + 二分回退数值反解曲线，内置 linear/ease/ease-in/ease-out/ease-in-out/easeInBack 等预设，实时输出 cubic-bezier(...) 代码并附 RAF 动画演示（遵循 prefers-reduced-motion），纯本地计算
- **新增**：键盘事件 / 按键码查看器（keyboard-event-viewer）— 聚焦捕获区域实时展示 KeyboardEvent 的 key/code/keyCode/which/location/repeat 与 ctrl/alt/shift/meta 修饰键，组合键按 Ctrl+Alt+Shift+Meta+主键 固定顺序渲染，保留最近 20 条事件历史与可选 preventDefault，内置 A–Z/0–9/F1–F12/方向键/控制键可过滤速查表
- **新增**：GZip / Deflate 压缩解压工具（gzip-codec）— 基于浏览器原生 CompressionStream/DecompressionStream 本地完成 gzip 与 raw deflate 双向转换，产物支持 Hex / Base64，展示字节数、压缩率与往返校验，魔数 1f 8b 预校验，损坏 / 截断载荷给出中文错误，零依赖无网络请求
- **新增**：JSON → Rust struct 生成器（json-to-rust）— 粘贴 JSON 推断生成 derive(Debug, Clone, Serialize, Deserialize) 结构体：整数 i64、浮点 f64、bool、String、null 退化为 Option，嵌套对象具名 struct，同型对象数组合并为 Vec<T>，空 / 异型数组回退 serde_json::Value 并告警，字段 snake_case 化并自动补 #[serde(rename)]，规避 Rust 关键字与重名

## 2026-11-02 ：【Agent自主迭代】新增 20 个数学表达式求值、INI/JSON 互转、线性代数矩阵、文本相似度、JSON 转 Python dataclass、CAS 登记号校验、RC 滤波器参数、文件下载时间估算、Markdown 表格生成、Apple .strings 转换、色温颜色转换、体感温度、ISIN 校验、名称型 UUID、Git 对象哈希、WIFI 二维码、CVSS 评分、OpenSSH randomart、Excel 序列号日期与以太坊单位换算工具

- **新增**：WIFI 二维码连接字符串生成器（wifi-qr-payload）— 按 WIFI: 标准拼装 SSID / 密码 / 加密类型（WPA/WEP/nopass）/ 隐藏网络，转义 `\\ ; , " :` 特殊字符，支持明文与二维码双展示，纯本地运算
- **新增**：CVSS v3.1 向量字符串解析与基础分计算器（cvss-calculator）— 解析 AV/AC/PR/UI/S/C/I/A 八个指标并按官方度量表与作用域规则计算 Base Score（0.0–10.0）与 None/Low/Medium/High/Critical 评级，向量合法性逐段校验，支持正向评级与向量双向编辑，纯本地运算
- **新增**：OpenSSH randomart 指纹可视化生成器（openssh-randomart）— 实现 Drunken Bishop 算法把 MD5 主机密钥指纹绘成 Bishop's Art 随机画，边界字符与 RFC 4716 输出一致，支持 MD5 指纹 / 公钥 / 原始十六进制多输入，自实现 RFC 1321 MD5，纯本地零依赖
- **新增**：Excel 序列号日期互转器（excel-date-converter）— 序列号与公历日期时间双向转换，完整复刻 Windows 1900 系统（含 phantom 序列号 60 = 不存在的 1900-02-29）与 Mac 1904 系统（允许负值、两系统恒差 1462），小数部分精确换算到毫秒，纯日历算法不受时区影响
- **新增**：以太坊单位与 Gas 费用计算器（ethereum-unit-converter）— BigInt 整数内核支持 Wei 到 Tether 共 11 个单位高精度互转（1 ETH = 10¹⁸ Wei，超精度小数直接报错），内置 Legacy（gasUsed × gasPrice）与 EIP-1559（tip / base 燃烧 / 实际总费 / 授权上限，21000 × 20 Gwei = 0.00042 ETH）两套费用模型，纯本地运算
- **新增**：数学表达式求值器（math-expression-evaluator）— 支持运算符优先级、括号嵌套、阶乘、三角函数与对数等常用数学函数及 pi/e/tau 常量，多行变量赋值复用、弧度 / 角度切换，输出逐步计算过程与行列定位的语法错误，纯本地词法 / 语法分析
- **新增**：INI 配置 ↔ JSON 双向转换（ini-json-converter）— 支持 [section] 分节、= / : 分隔符、; / # 注释、引号转义、布尔 / 数字类型推断、同名分节合并与可选点号嵌套键，双向实时转换并对格式错误给出中文提示
- **新增**：线性代数矩阵计算器（matrix-calculator）— 基于 BigInt 精确分数的矩阵加减、标量乘、矩阵乘法、转置、行列式、逆矩阵、秩与 RREF 逐步消元，并求解 Ax = b（唯一解 / 无解 / 无穷多解判定），支持空格逗号换行分隔粘贴
- **新增**：文本相似度计算器（text-similarity）— 同时计算 Levenshtein 编辑距离与归一化相似度、最长公共子序列 LCS、Jaro-Winkler 与 Sørensen–Dice 双字组系数四种指标，展示字符级编辑对齐视图，支持忽略大小写
- **新增**：JSON 转 Python dataclass 生成器（json-to-python-dataclass）— 粘贴 JSON 递归推断结构并生成 @dataclass 或 TypedDict 定义，支持嵌套类、Optional 缺失字段、异构对象数组合并、空数组退化裸 list、snake_case / PascalCase 命名规范化与可选 from_dict / to_dict 辅助方法
- **新增**：CAS 化学物质登记号校验器（cas-number-validator）— 按模 10 加权算法核验校验位，支持批量逐行校验、全角连字符归一与结构规则检查，逐条标注合法 / 非法并给出实算校验位，纯本地运算
- **新增**：RC 滤波器参数计算器（rc-filter-calculator）— 依据 fc = 1 /（2πRC）与 τ = RC 在截止频率、电阻、电容、时间常数间知二求三，SI 词头自适应换算并输出角频率 ω、-3.01dB 衰减点与 ±45° 相移参考，纯本地数值计算
- **新增**：文件下载时间估算器（download-time-calculator）— 按文件大小、带宽与有效传输效率估算耗时，输出秒数、hh:mm:ss 与可读时长，并给出 8 档宽带 / 移动网络常见带宽对照表，纯本地计算
- **新增**：Markdown 表格生成器（markdown-table-generator）— 将 CSV / TSV / Excel 粘贴内容转换为 GFM 管道表格，支持首行表头开关、逐列对齐、紧凑 / 补齐空格、竖线转义与列数不足自动补空列，一键复制
- **新增**：Apple .strings ↔ JSON 双向转换（strings-json-converter）— 解析 Localizable.strings 的引号键值与分号语法，剥离 // 与块注释、处理 \U 四位 / 八位转义及 emoji 代理对、检测重复键并按行号定位错误；反向生成支持按键排序，纯本地转换零依赖
- **新增**：色温与颜色双向转换器（color-temperature-converter）— 按黑体辐射近似公式在开尔文色温与 sRGB 颜色间双向转换，支持 HEX / RGB 输出与 McCamy 公式由颜色反向估算相关色温（CCT），内置常用光源色温预设，纯本地计算
- **新增**：体感温度计算器（热指数 / 风寒）（apparent-temperature）— 按 NWS 官方公式计算体感温度：炎热侧 Rothfusz 热指数多项式（含干湿调整项与四级危险等级），寒冷侧 2001 版风寒公式，支持摄氏度 / 华氏度切换，纯本地计算
- **新增**：ISIN 证券识别码校验器（isin-validator）— 按 ISO 6166 校验 12 位 ISIN：字母按 A=10…Z=35 展开后执行 Luhn mod 10，支持批量逐行校验、逐位展开加权过程展示与由 11 位主体补全 / 纠正末位校验位，纯本地运算
- **新增**：UUID v3 / v5 名称型生成器（uuid-name-generator）— 按 RFC 9562 对「命名空间 UUID + 名称」确定性派生 v3（MD5）/ v5（SHA-1）UUID，内置 DNS / URL / OID / X.500 命名空间或使用自定义命名空间，相同输入永远得到相同 UUID，结果展示版本位与变体位，纯本地运算
- **新增**：Git 底层对象哈希计算器（git-object-hash）— 在浏览器本地计算 blob / tree / commit / annotated tag 的 SHA-1 / SHA-256 对象 ID，自动拼接「类型 长度 NUL」头；tree 输入按 Git 规范二进制规范化（40000 目录模式、按名排序、目录隐含 / 比较），等价 git hash-object / git mktree 的只读计算侧，固定向量经 git 2.43 交叉验证，纯本地运算

## 2026-11-01 ：【Agent自主迭代】新增 20 个 IBAN 校验、三维姿态转换、Go 结构生成、Unicode 检视、RSA 非对称密码、集装箱校验位、多纪元时间戳、NMEA 解析、电阻色环、JSON 表单互转、内容协商头解析、KSUID、security.txt、定宽文本转换、NPV/IRR 计算、贷款月供、复利定投、RFC 2047 解码、.properties 转换与磁力链接工具

- **新增**：IBAN 校验器（iban-validator）— 依据 ISO 13616 内置 111 个国家 / 地区长度表，按 ISO 7064 mod 97-10 算法核验校验位，自动归一化空格连字符、识别国家并给出具体失败原因，机器格式与 4 位分组易读格式互转，纯本地运算
- **新增**：四元数欧拉角转换器（quaternion-converter）— 在四元数 (x, y, z, w)、欧拉角（roll / pitch / yaw）与 3×3 旋转矩阵间三向互转，支持六种 Tait-Bryan 内旋顺序与角度 / 弧度切换，自动归一化并提示万向锁与矩阵正交性问题
- **新增**：JSON 转 Go Struct（json-to-go）— 粘贴 JSON 实时生成带 json tag 的 Go struct，整数推断 int64、null 推断 interface{}，嵌套对象提升为具名类型、异构数组并集合并，支持根结构名自定义与 omitempty 开关
- **新增**：Unicode 字符检视器（unicode-character-inspector）— 逐码点展示 U+ 码点、字符名、UTF-8 / UTF-16 字节与 Unicode 类别，识别零宽字符、双向控制符、不间断空格等 27 种不可见字符并高亮，支持 NFC / NFD 归一化对比
- **新增**：RSA 密钥对生成器（rsa-keypair-tool）— 基于浏览器原生 Web Crypto 生成 RSA-OAEP（加解密）/ RSA-PSS（签名验签）密钥对，模长 2048 / 3072 / 4096，SPKI / PKCS8 PEM 导出导入，提供公钥加密私钥解密与签名验签工作台，密钥仅存内存
- **新增**：集装箱校验码计算器（container-code-checksum）— 按 ISO 6346 对 4 位属主代码 + 类别码 + 6 位流水号计算第 11 位校验码，数值 10/20/30 映射 0 并给出逐字符映射、加权乘积与取模明细，支持校验位核验与大写 / 空格自动归一化，纯本地查表运算
- **新增**：多纪元时间戳转换器（multi-epoch-timestamp）— 支持 Unix、Windows FILETIME、.NET DateTime.Ticks、COBOL、Chrome、NTFS、Mac HFS+、Java Instant 等 8 种纪元的秒 / 毫秒 / 微秒 / 纳秒时间戳与 UTC / 北京时间双向互转，BigInt 任意精度内核避免纳秒溢出，纯本地运算
- **新增**：NMEA 0183 语句解析器（nmea-parser）— 解析 GGA / RMC / GLL / GSA / GSV / VTG 六类定位语句，校验 `$` 起始、星号异或校验和与字段结构，输出定位坐标、卫星、精度、航迹等结构化结果与逐字段中文释义，支持多语句批量与错误定位，纯字符串解析零依赖
- **新增**：电阻色环计算器（resistor-color-calculator）— 4 / 5 / 6 环双向计算：正向按色环查表输出标称阻值、误差区间与温度系数并绘制色环 SVG，反向由阻值与精度匹配环序，附 E12 / E24 / E96 标准阻值最近邻提示，0Ω 跨接与非法环序明确报错，纯本地查表运算
- **新增**：JSON ↔ 表单请求体转换器（json-form-urlencoded）— 在 JSON 对象与 application/x-www-form-urlencoded 请求体间双向转换，严格 RFC 3986 百分号编码（补编码 !'()*、~ 不转义），空格 + / %20 可切换，数组与嵌套对象支持括号 / PHP a[] / 点路径三种风格，重复键聚合数组，畸形编码与键值类型冲突明确报错，纯本地运算
- **新增**：HTTP 内容协商头解析与排序器（content-negotiation-parser）— 按 RFC 9110 §12.5 解析 Accept / Accept-Language / Accept-Encoding / Accept-Charset，展开通配匹配与 q 质量因子（缺省 1、非法 q 忽略、q=0 标记拒绝），按质量因子降序、同质量具体度优先输出服务端选择排序，纯本地解析零依赖
- **新增**：KSUID 标识符生成与解析器（ksuid-generator）— 实现 Segment KSUID：4 字节自定义纪元（1400000000）秒时间戳 + 16 字节随机 payload 的 20 字节结构，BigInt Base62（0-9A-Za-z）定长 27 字符编码，crypto.getRandomValues 生成，解析反解 UTC 时间与 payload 十六进制，非法字符 / 长度 / 越界明确报错，随机源可注入便于向量验证
- **新增**：security.txt 安全联系人文件生成器（security-txt-generator）— 按 RFC 9116 表单化生成 /.well-known/security.txt，Contact / Expires 必填，Encryption / Acknowledgments / Preferred-Languages / Canonical / Policy / CSAF 可选且按规范字段顺序输出 CRLF 文本；解析模式校验必填缺失、未知字段、Expires 过期 / 30 天临期并检测 PGP 签名块
- **新增**：定宽文本 FWF ↔ CSV 转换器（fwf-csv-converter）— 在固定列宽文本与 CSV 间双向转换：零依赖 RFC 4180 CSV 解析生成（引号、字段内逗号换行、"" 转义），按列宽与左 / 右对齐做空格填充或累计位置切片，单侧 trim 保留内容侧空格，超长字段可截断计数或带行号列名报错，支持表头与 LF/CRLF 切换
- **新增**：NPV / IRR 投资现金流计算器（npv-irr-calculator）— 按期录入现金流（t=0 首期不折现）与贴现率计算净现值及逐期折现明细，IRR 在 [-99.99%, 1000%] 区间有界二分求解（容差 1e-10），全同号现金流提示 IRR 不存在，可选门槛率按 NPV>0 且 IRR 严格高于门槛给出投资判定，纯本地数值计算零依赖
- **新增**：贷款 / 月供计算器（loan-calculator）— 输入本金、年利率与期限，按等额本息或等额本金计算月供、利息总额、还款总额，输出逐月本金 / 利息 / 剩余本金还款计划，支持提前还款场景参考，纯本地数值计算
- **新增**：复利与定投收益计算器（compound-interest-calculator）— 按本金、年化收益率、期限与年 / 季 / 月 / 日复利频率测算复利终值，支持每期定投与期初 / 期末投入，给出逐期资产增长明细及单利对比
- **新增**：RFC 2047 邮件头编码字解码（rfc2047-decoder）— 解析邮件头 =?charset?B/Q?…?= 编码字并还原可读文本，支持 B（Base64）与 Q（下划线表空格、=XX 十六进制）编码、UTF-8 / GBK / GB2312 等字符集、多段编码字与明文混排（相邻编码字间折行空白按 RFC 折叠），非法结构与不支持字符集明确报错，纯本地运算
- **新增**：Java .properties ↔ JSON 双向转换（properties-json-converter）— .properties 解析支持 = / : / 空白分隔符、行尾反斜杠续行、\n \t \r \\ \uXXXX 转义、# / ! 注释与重复键覆盖，输出扁平 JSON；反向序列化自动转义特殊字符、逻辑行超 72 字符续行，键保持扁平不臆造嵌套
- **新增**：Magnet 磁力链接解析与生成器（magnet-link-parser）— 按 BEP 9 / BEP 12 解析 magnet:? 链接并结构化展示 urn:btih 40 位 v1 info hash（大写归一）、dn、可重复 tr、xl、ws、kt、as 与未知参数，表单可反向拼装合法 magnet URI，百分号自动编解码，非法编码 / 缺 xt / xl 非整数明确报错，纯本地运算

## 2026-10-31 ：【Agent自主迭代】新增 20 个协议校验和、数据转换、通配符测试、文本统计、地理计算、天文历法、网络地址、终端颜色、密码学指纹、生活计算、统计回归、MIME 与端口速查、目录树、英文可读性及 vCard 名片工具

- **新增**：儒略日转换器（julian-date-converter）— 按 Meeus 公式在 UTC 日期时间与儒略日 JD / 约化儒略日 MJD / Unix 时间戳之间双向转换，含 J2000.0 与 Unix 纪元参考点，严格校验闰年与日期范围，纯本地运算
- **新增**：EUI-64 / SLAAC IPv6 地址计算器（ipv6-eui64-slaac）— 按 RFC 4291 由 48 位 MAC 插入 ff:fe 并翻转 U/L 位派生 EUI-64 接口标识符，生成 fe80::/64 链路本地地址并可与任意 /64 前缀组合 SLAAC 地址，兼容 Cisco 等多种 MAC 写法
- **新增**：ANSI 终端颜色码生成器（ansi-color-generator）— 可视化选择标准 16 色 / 256 色 / RGB 真彩前景背景与八种文字样式，深色终端实时预览，生成 ANSI SGR 转义序列、JS 字符串字面量与 echo -e Shell 命令
- **新增**：JWK Thumbprint 指纹计算器（jwk-thumbprint）— 按 RFC 7638 对 RSA/EC/OKP/oct JWK 做必需成员白名单裁剪、词典序紧凑 JSON 规范化，经 Web Crypto 计算 SHA-256/384/512 摘要并输出 base64url 指纹，内置 RFC 7638 §3.1 官方向量
- **新增**：地理坐标格式转换器（geo-coordinate-converter）— 在 DD 十进制度 / DDM 度分 / DMS 度分秒之间互转，兼容 N/S/E/W 半球字母与正负号写法，校验纬度 ±90、经度 ±180，支持单点三格式同显与批量逐行解析标注
- **新增**：TCP/IP 互联网校验和计算器（tcpip-checksum）— 按 RFC 1071 对 Hex / 文本 / 十进制字节流计算 16 位反码求和校验和，支持偶数字节自动补零、逐组进位回卷明细与标准向量（`45 00 ...`）校验，纯本地运算
- **新增**：CSV 转 SQL INSERT 语句生成器（csv-to-sql）— 首行列名解析 RFC 4180 CSV（BOM、CRLF、引号转义、分隔符自动探测），支持自定义表名 / 列名、分批行数、反引号 / 双引号 / 方括号标识符风格与 NULL 策略，一键复制生成的 INSERT
- **新增**：Glob 通配符测试器（glob-tester）— 将 glob 模式实时翻译为等价正则表达式，支持 `**` 跨目录段、`{a,b}` 花括号展开、`[abc]` / `[!abc]` 字符类与 `?` 单字符匹配，对多行路径逐条给出命中结果与匹配统计
- **新增**：文本词频统计与高频词分析（word-frequency）— Unicode 感知切词并统计每词次数与频率，支持中文逐字 / 相邻汉字二元组两种模式、内置英文停用词与自定义停用词、排序、Top N、频率条形与 CSV 复制 / 导出
- **新增**：大圆距离与方位角计算器（great-circle）— 基于 WGS-84 与 Haversine 公式计算两点大圆距离（km / mi / nmi）与初始、终点、反方位角，输出 16 方位罗盘方位，内置六城市坐标预设与起终点互换
- **新增**：AA 账单均分与转账计算器（expense-splitter）— 定点整数分记账，按人均分摊并用最大余数法处理零头，贪心对冲生成最少笔数的成员间转账方案，纯本地、无浮点误差
- **新增**：BPM 音符时长与延迟时间计算器（bpm-calculator）— 由 BPM 计算全音符至三十二分音符（含附点、三连音）的毫秒时长与 delay / reverb 常用节拍同步时间（1/4、1/8 附点、1/16 等），支持由拍数时长反算 BPM
- **新增**：屏幕 PPI / 像素密度计算器（ppi-calculator）— 由分辨率宽高与对角英寸计算 PPI、PPCM、像素点距、物理宽高与面积、总像素与宽高比（含竖屏识别），附常见设备密度参考与 6 档密度分级
- **新增**：BMI 身体质量指数计算器（bmi-calculator）— 公制 cm/kg 与英制 ft+in/lb 双制式计算 BMI，同时按中国卫生行业标准与 WHO 标准双分级，反解正常体重区间并给出增重 / 减重建议与阈值对照表
- **新增**：一元线性回归与相关系数计算器（linear-regression）— 粘贴 CSV / 表格两列 / 每行 "x,y" 数据，最小二乘拟合 y = a + bx，输出斜率、截距、Pearson r、R²、SSE/SSR/SST 与逐点残差表，内置 Anscombe 经典示例
- **新增**：MIME 类型速查与识别（mime-type-lookup）— 内置 53 个常用 MIME 类型，支持扩展名 ↔ MIME 双向互查、中英文关键词模糊检索与按主类型（text/image/audio/video/application 等）分组浏览，展开查看推荐扩展名、charset 与浏览器内联安全性，数据内置纯本地检索
- **新增**：知名端口速查器（well-known-ports）— 内置 30 个 IANA 稳定端口（20/21/22/53/80/443/3306/6379 等），支持单端口 / 批量端口解析、协议过滤、well-known / registered / dynamic 区间判定与中英文关键词检索，数据截至 2026-10，纯本地查询
- **新增**：ASCII 文件树生成器（ascii-tree-generator）— 将路径列表（兼容 `/` 与 `\`）生成 tree 风格 ASCII 目录树，隐式中间目录自动补全，支持字典序 / 输入顺序、最大深度、仅目录与隐藏条目过滤、根名与目录 / 文件统计，一键复制
- **新增**：英文文本可读性评分器（readability-score）— 纯浏览器本地按确定性公式计算 Flesch Reading Ease 与 Flesch–Kincaid Grade Level，输出句 / 词 / 启发式音节计数、平均句长 ASL、平均每词音节 ASY 与七档难度分级及学龄说明，仅支持英文，零词典依赖
- **新增**：vCard 名片生成器（vcard-generator）— 结构化表单生成符合 vCard 3.0（RFC 2426）/ 4.0（RFC 6350）的 .vcf 文本，自动转义反斜杠 / 逗号 / 分号 / 换行，N 五段与 ADR 七段结构化拼接，多电话 / 邮箱、tel: URI、75 字符折行与 CRLF 行尾，支持复制与 Blob 下载

## 2026-10-30 ：【Agent自主迭代】新增 20 个文本脱敏、提交规范、校验和、排版留白、DNS 运维、开发 / SEO 配置、字幕转换、读音编码、ID / 遗留编码、校验位算法、健康代谢、中文数字、几何求解与代数求根工具

- **新增**：PII 敏感信息脱敏工具（pii-mask）— 按手机号、身份证号、银行卡号、邮箱、IPv4 / IPv6 地址、API Key 等规则识别敏感信息并以 `*` / `#` 掩码或整体替换，支持逐行批量、自定义掩码字符与保留前后位数，纯本地正则识别不上传数据
- **新增**：Conventional Commits 提交信息生成器（conventional-commit-generator）— 表单选择 type / scope / 破坏性变更并填写描述与正文，实时生成符合 Conventional Commits 1.0.0 规范的提交信息，内置 feat / fix / docs 等全部类型说明与复制、载入示例
- **新增**：CRC-16 / Adler-32 校验和计算器（crc16-checksum）— 支持 CRC-16/ARC、CCITT-FALSE、XMODEM、MODBUS、GENIBUS、KERMIT 六种 CRC-16 变体与 Adler-32，文本 / Hex 双载体输入，输出十进制与 `0x` 十六进制结果并附各变体多项式、初值、反射参数对照，内置标准校验向量
- **新增**：中英文混排自动留白（盘古之白）格式化器（pangu-spacing）— 在中文与英文 / 数字边界自动插入或移除空格，围栏代码块、行内代码与 URL 内部保持原样，支持双向处理、变更数统计与逐段保护
- **新增**：DNS PTR 反向解析记录名构造器（dns-ptr-builder）— 按 RFC 1035 / RFC 3596 §2.5 将 IPv4 / IPv6 地址构造为 `in-addr.arpa` / `ip6.arpa` 反向域名，支持 `::` 压缩与内嵌 IPv4 解析、按前缀长度（/24、/32 等）生成 zone 名、规范化地址展示与非法输入报错
- **新增**：.gitignore 文件生成器（gitignore-generator）— 勾选语言、框架、编辑器与操作系统模板并追加自定义规则，跨组去重、带分组注释一键生成 .gitignore，内置常见模板与恢复示例
- **新增**：robots.txt 生成器（robots-txt-generator）— 表单配置多组 User-agent、Allow / Disallow、Crawl-delay 与 Sitemap，内置常见爬虫（Googlebot / GPTBot 等）预设与路径校验，生成规范 robots.txt
- **新增**：sitemap.xml 生成器（sitemap-generator）— 粘贴 URL 清单并设置全局 lastmod / changefreq / priority，生成符合 sitemaps.org 协议的 XML 站点地图，自动 XML 转义，非法 URL 报错且超过 5 万条提示拆分
- **新增**：Markdown 目录（TOC）生成器（markdown-toc-generator）— 粘贴 Markdown 自动提取各级标题，生成带 GitHub 风格锚点的嵌套目录，支持有序 / 无序列表、层级范围过滤与一键插回原文，围栏代码块与转义 `#` 自动忽略
- **新增**：Web App Manifest 生成器（web-manifest-generator）— 填写应用名、图标（sizes / type / purpose）、shortcuts、主题色与显示模式等表单，实时生成 PWA manifest.json 与配套 head 引入片段，必填项、颜色与 URL 格式自动校验，空字段自动省略
- **新增**：SRT ↔ WebVTT 字幕转换器（srt-vtt-converter）— 在 SRT 与 WebVTT 之间双向转换，处理逗号 / 点时间戳分隔符、WEBVTT 文件头、NOTE / REGION / STYLE 块、Cue 编号与定位设置，支持整体毫秒级时间轴平移，非法时间戳与负偏移报错
- **新增**：UUID v7 生成器（uuid-v7-generator）— 按 RFC 9562 批量生成 48 位毫秒时间戳前缀的时间有序 UUID v7，批内严格单调递增（rand_b / rand_a 进位），支持反解时间戳与随机段、宽容花括号 / urn:uuid: 输入，基于 crypto.getRandomValues 纯本地生成
- **新增**：.editorconfig 文件生成器（editorconfig-generator）— 表单配置 root 标记、缩进风格与大小、行尾符、字符集、末尾换行与行尾去空格，勾选 JS / TS、JSON / YAML、Markdown、Makefile、HTML / CSS 预设生成覆盖段，实时预览并支持反向解析既有 .editorconfig 回填表单
- **新增**：Soundex 英文读音编码计算器（soundex-codec）— 按 American Soundex（NARA）规则把英文姓名编码为「首字母 + 3 位数字」，实现相邻同音合并、元音分隔与 H / W 不隔断规则，支持逐词批量、同音分组与逐字符推导，内置 Robert / Ashcraft / Tymczak 标准向量
- **新增**：uuencode / uudecode 编解码器（uuencode-codec）— 在文本与经典 Unix uuencode 格式（`begin <mode> <name>` / 6 位分组 / 45 字节分行 / `` ` `` 结束行）间双向转换，解析文件名与权限、长度字节校验截断坏行，兼容空格替代反引号，经典 `Cat`→`#0V%T` 向量可验
- **新增**：Verhoeff / Damm 校验位计算器（verhoeff-damm-checksum）— 按 Verhoeff 置换群五表算法与 Damm 拟群算法为数字串追加或校验校验位，支持批量、逐位推导明细与标准向量验证，纯本地查表运算
- **新增**：BMR 基础代谢与 TDEE 总消耗计算器（bmr-tdee-calculator）— 支持 Mifflin-St Jeor 与 Harris-Benedict 修订版双公式，按性别、身高、体重、年龄计算 BMR，结合活动系数得出 TDEE 并给出减脂 / 维持 / 增肌三档摄入建议
- **新增**：阿拉伯数字 ↔ 中文数字转换器（chinese-number-converter）— 阿拉伯数字与中文数字（普通 / 财务大写 / 口语简式）互转，支持万、亿、万亿分节、零的连读规则与反向解析，基于 BigInt 任意精度纯本地运算
- **新增**：三角形求解器（triangle-solver）— 支持 SSS / SAS / ASA / AAS / SSA 五种已知条件，用正弦定理、余弦定理与海伦公式求解全部边角、面积、周长，SSA 歧义时列出全部两解，并按结果等比绘制 SVG 示意图
- **新增**：一元二次/三次方程求根计算器（polynomial-root-calculator）— 输入系数求解全部实根与共轭复根，二次给出判别式与求根公式代入，三次用 Cardano 法覆盖三实根（casus irreducibilis）、复根与二重/三重根，首项为 0 自动降次，附复平面根分布图与求解步骤

## 2026-10-29 ：【Agent自主迭代】新增 20 个证照校验、地址换算、逻辑运算、周历、区间整理、编码、工程计算、文本抽取、卡校验、统计数学日期与密码学/JSON 工具

- **新增**：居民身份证号校验与解析器（id-card-validator）— 按 GB 11643-1999 校验 18 位身份证（前 17 位加权模 11 校验码），解析签发地行政区划（省级名称）、出生日期、性别与年龄，支持 15 位升 18 位并逐行批量处理
- **新增**：IP 地址格式转换器（ip-address-converter）— IPv4 / IPv6 在点分十进制、压缩写法、整数（BigInt）、十六进制与二进制之间双向批量转换，自动识别输入格式，覆盖 IPv4-mapped IPv6 等边界
- **新增**：布尔表达式真值表生成器（boolean-truth-table）— 解析 AND / OR / NOT / XOR / 蕴含 / 等价表达式（支持符号与关键字两种写法、2–8 个变量），按变量组合输出真值表并判定重言式 / 矛盾式 / 偶真式，结果可一键复制
- **新增**：ISO 8601 周边历双向转换器（iso-week-date-converter）— 公历 YYYY-MM-DD 与 ISO 周边历 YYYY-Www-D 基于序数日算法双向换算，自动识别方向、标注 52/53 周年并对跨年周边界给出归属提示，支持逐行批量
- **新增**：数值区间批量展开器与压缩器（number-range-expander）— 在 `1-5, 10, 12-14` 紧凑区间表达式与离散整数列表间双向批量转换，支持步长 `0-10:2`、负数区间 `-5--1` 与 BigInt 任意精度，压缩时排序去重合并连续段，四种输出分隔符可选
- **新增**：Base91（basE91）文本与字节编解码器（base91-codec）— 按 basE91 算法在文本 / 字节与 91 字符 ASCII 紧凑编码间双向转换，支持 UTF-8、逐行批量与大小写保持，非法字符给出可读错误
- **新增**：增值税计算器（vat-calculator）— 不含税金额 + 税率正向算税额与含税合计、含税总额反向拆分不含税金额与税额，内置 13% / 9% / 6% / 3% / 1% 档位与自定义税率，四舍五入到分且反向拆分三项轧差一致
- **新增**：跑步配速计算器（running-pace-calculator）— 在配速（mm:ss/km）、完赛时间、距离与速度（km/h）间知二求余，内置 5K / 10K / 半马 / 全马预设，配速与速度双向联动，时间格式严格校验
- **新增**：分贝 dB 与增益 / 衰减倍数互转器（db-converter）— 区分功率量（×10·log₁₀）与场量（×20·log₁₀）双定义双向换算，±3 / ±6 / ±10 / ±20 dB 参考值速查，多级增益级联求和，−∞ dB 对应 0 倍
- **新增**：mailto 邮件链接生成器（mailto-link-generator）— 按 RFC 6068 由收件人 / 抄送 / 密送 / 主题 / 正文表单生成 mailto 链接（空格 %20、换行 %0D%0A、hfield 内 @ 编码 %40、多收件人逗号连接），支持一键复制、唤起邮件客户端与反向解析回填，生成 / 解析往返一致
- **新增**：通用正则模式抽取器（pattern-extractor）— 输入正则表达式（字面量或 new RegExp）与文本，实时列出全部匹配、捕获分组与位置索引，支持 g/m/s/u/i/y 标志、matchAll 提取、逐行批量与结果复制，非法正则给出可读错误
- **新增**：银行卡号校验与卡种识别器（bank-card-validator）— Luhn 模 10 校验并推导校验位，按前缀与长度识别 Visa / Mastercard / 银联 / Amex / Discover / JCB / 大来，展示逐位加倍贡献明细与公开测试号一键填入，空格连字符自动归一
- **新增**：描述性统计计算器（descriptive-statistics）— 批量解析数值序列，输出均值、中位数、众数、极差、四分位距、总体 / 样本方差与标准差、和、最值、分位数 Q1/Q3 等 12 项指标，众数多值并列、非法 token 行内提示
- **新增**：复数四则运算与极坐标转换器（complex-number-calculator）— 在 a+bi 与 r∠θ、r·e^iθ 间双向转换（角度 / 弧度可切），两复数加减乘除同时给出直角与极坐标结果、模、主辐角与共轭，除零报错
- **新增**：日期时间差计算与日期加减计算器（date-diff-calculator）— 两日期的年 / 月 / 日分解与总天 / 时 / 分，支持含起止日、仅工作日开关与精确到分钟；基准日施加多段年 / 月 / 周 / 日 / 时 / 分正负偏移，月末按日历月钳制并输出星期，全程 UTC 毫秒运算不受夏令时影响
- **新增**：SRI 子资源完整性哈希生成器（sri-hash-generator）— 按 Subresource Integrity 规范对脚本 / 样式资源内容计算 SHA-256 / 384 / 512 摘要并生成 `algorithm-base64` 完整性字符串与对应 `<script>` / `<link>` 标签，支持文本 / Hex / Base64 多载体输入与多算法并存，纯浏览器本地计算
- **新增**：HKDF 密钥派生计算器（hkdf-calculator）— 按 RFC 5869 展示 Extract（HMAC 输出 PRK）与 Expand（输出 OKM）两阶段，IKM / salt / info 支持文本 / Hex / Base64 载体切换，可选 SHA-256 / 384 / 512 与输出长度（1..255×HashLen），内置 RFC 官方向量自测
- **新增**：PBKDF2 密钥派生计算器（pbkdf2-calculator）— 按 RFC 8018 基于 Web Crypto 执行口令派生，支持 SHA-1 / 256 / 384 / 512、任意正整数迭代次数与 dkLen（上限 65536 字节），salt 支持文本 / Hex 双载体，覆盖 RFC 8018 与 RFC 7914 官方向量并给出参数越界错误
- **新增**：JSON Patch 补丁工具（json-patch）— 按 RFC 6902 顺序应用 add / remove / replace / move / copy / test 六操作与 RFC 6901 JSON Pointer（~0/~1 转义、数组下标、"-" 追加），实时展示结果或带操作序号的精确错误，失败原子回滚、零依赖纯函数
- **新增**：JSON 键名命名风格转换（json-key-case）— 递归遍历嵌套对象与数组，把全部键名在 camelCase / PascalCase / snake_case / SCREAMING_SNAKE_CASE / kebab-case 间批量互转，智能识别缩写与数字边界（v2→v_2），同级撞键给出含路径错误，值与层级原样保留

## 2026-10-28 ：【Agent自主迭代】新增 5 个数制、协议、标识、配置与证照校验工具

- **新增**：二进制 ↔ Gray 码（格雷码）双向转换器（gray-code-converter）— 按 G = B xor (B >> 1) 编码、最高位起逐位异或还原，基于 BigInt 支持任意位宽大整数，输出十进制 / 十六进制对照与逐位推导过程，容忍 0b 前缀、空白与下划线并支持多行批量处理
- **新增**：WebSocket Sec-WebSocket-Accept 握手头计算器（websocket-accept）— 按 RFC 6455 对 Sec-WebSocket-Key 拼接 GUID `258EAFA5-E914-47DA-95CA-C5AB0DC85B11` 后计算 SHA-1 + Base64 得到握手响应头，纯客户端异步摘要并支持一键复制
- **新增**：MongoDB ObjectId 生成与解析器（mongodb-objectid）— 批量生成 24 位十六进制 ObjectId 并反向拆解 4 字节时间戳、5 字节随机值与 3 字节计数器，还原创建时间（UTC / 本地），基于 Web Crypto 生成随机段
- **新增**：JSONC 转标准 JSON（jsonc-to-json）— 词法扫描剥离 `//` 行注释、`/* */` 块注释与 `}/]` 前尾随逗号（正确跳过字符串内部），经 JSON.parse 校验后按 2 空格 / 4 空格 / 压缩单行重新序列化，适合清理 tsconfig.json 等带注释配置
- **新增**：统一社会信用代码校验与解析器（unified-social-credit-code）— 按 GB 32100-2015 以 31 字符集与 17 位加权因子模 31 校验 18 位代码，解析登记管理部门、机构类别、行政区划省级名称（GB/T 2260）与主体标识，末位错误时给出正确校验码

## 2026-10-28 ：【Agent自主迭代】新增 5 个域名编码、字节查看、表格与条码工具

- **新增**：Punycode / IDNA 域名编解码器（punycode-converter）— 按 RFC 3492 在 Unicode 国际化域名与 `xn--` ASCII 兼容编码间双向批量转换，自动处理 `xn--` 前缀、逐标签编解码与越界 / 非基本字符错误
- **新增**：Hex Dump 字节查看器（hex-dump-viewer）— 文本 ⇄ 十六进制双向批量转换，UTF-8 编码、可选空格 / 冒号 / 0x 分隔与大小写，支持偏移量 + 十六进制字节 + ASCII 对照的经典 hexdump 视图
- **新增**：Excel 列名转换器（excel-column-converter）— bijective base-26 列字母（A、AA、XFD）与列序号（1、27、16384）双向批量互转，严格限定 1–16384 列并逐行标注非法输入
- **新增**：文件大小格式化转换器（file-size-converter）— 字节数与人类可读大小双向批量转换，支持 IEC 1024（KiB/MiB）与 SI 1000（KB/MB）双标准、智能小数与千分位解析
- **新增**：EAN-13 / UPC-A 条码校验位工具（ean13-checksum）— 按 GS1 模 10 加权算法为 12/11 位主体补全校验位或校验 13/12 位完整条码，错误时给出正确校验位与纠正编码

## 2026-10-28 ：【Agent自主迭代】新增 10 个随机抽签、编码、电学、调试、字符集、协议、颜色与配置工具

- **新增**：密码学安全随机工具（secure-random-picker）— 基于 crypto.getRandomValues 拒绝采样的无偏随机整数、抽签、随机分组与列表 Fisher–Yates 洗牌，支持自定义区间、数量、允许重复开关与分组均分
- **新增**：Bech32 / Bech32m 编解码器（bech32-codec）— 按 BIP-173 / BIP-350 在 HRP 与数据间双向转换，自动校验并区分两种校验和常数，覆盖 SegWit 地址等官方测试向量
- **新增**：欧姆定律与功率计算器（ohms-law-calculator）— 输入 V / I / R / P 中任意两个联立求解其余两个，标注推导公式、自适应单位换算，R/P 组合给出正负极性双解并拒绝零除等物理矛盾
- **新增**：Cookie 字符串解析与生成器（cookie-parser）— Cookie 请求头与可编辑名值对表格双向转换（可选 URL 编解码），按 RFC 6265 生成 / 回填 Set-Cookie 全属性并校验 SameSite=None 必须配 Secure
- **新增**：ASCII 码表查询器（ascii-table）— 完整 0–127 码位的 Dec/Hex/Oct/Bin/Char/缩写/说明对照，字符与码位双向检索、分类与关键字筛选、Ctrl 组合键速查及点击行复制
- **新增**：Base62 编解码器（base62-codec）— 文本 / 字节与 Base62 间双向编解码，支持默认与 GMP 两种字母表、原始字节与整数模式、分组批量处理及字符级错误定位
- **新增**：Varint 编解码器（varint-codec）— Protobuf LEB128 无符号 / ZigZag 有符号变长整数与十六进制、字节列表互转，逐字节展示延续位与载荷位拼接，覆盖边界值与非法编码诊断
- **新增**：HTTP 状态码速查（http-status-codes）— 按 1xx–5xx 分类速查 IANA 常见状态码（100–511）的中英文名称、典型场景、排错建议与重试指引，支持编号前缀与中英文关键词实时检索
- **新增**：RGB / CMYK 色彩转换器（rgb-cmyk-converter）— 屏幕色 RGB / HEX 与印刷四色 CMYK 按标准 black-generation 公式双向实时换算，同步 HSL 与色块预览，滑块 / 数字 / 原生取色器联动并内联报错
- **新增**：.env 配置格式转换器（env-converter）— dotenv / JSON / 扁平 YAML / shell export 四格式实时互转，支持引号转义、注释、export 前缀与值内含 =，非法键名等错误带行号、重复键告警

## 2026-10-27 ：【Agent自主迭代】新增 20 个文本规范化、数值转换、开发计算、编码密码、地理坐标、浮点调试、音乐与嵌入式颜色工具

- **新增**：Quoted-Printable 编解码（quoted-printable-codec）— 按 RFC 2045 在文本与 Quoted-Printable 间双向转换，支持 `=XX` 转义、软换行（`=`）与硬换行解码，内置 RFC 经典向量并逐行批量处理
- **新增**：文本信息熵计算器（text-entropy-calculator）— 基于 Shannon 熵公式统计字符频率、信息熵、归一化熵与理论最短编码位数，按出现频次降序展示字符占比表
- **新增**：维吉尼亚密码（vigenere-cipher）— 按密钥字母位移流双向加解密，非字母字符不推进密钥位，支持密钥校验与逐字符保留原大小写
- **新增**：MIDI 音符与频率互转计算器（midi-note-converter）— MIDI 编号、音名（C4/A#4/Bb3）与频率三向互转，支持自定义 A4 基准（如 432Hz）、音分偏差与任意八度 12 音频率表
- **新增**：RGB565 / RGB555 嵌入式颜色格式转换器（rgb565-converter）— 在 #RRGGBB 与 16 位帧缓冲像素间批量双向转换，输出 C 字面量、HIGH/LOW 字节与大小端字节序，反向位域补 1 还原并给出量化色差

- **新增**：换行符转换器（line-ending-converter）— 在 LF（Unix）、CRLF（Windows）、CR（经典 Mac）三种换行风格间批量转换，实时统计各类换行数量并支持一键复制
- **新增**：小数分数互转器（decimal-fraction-converter）— 有限小数与最简分数双向互转，展示约分过程与分母质因数判定，支持超长整数与循环小数提示
- **新增**：MAC 地址格式转换与校验（mac-address-converter）— 解析冒号 / 连字符 / Cisco 点分 / 裸十六进制四种 MAC-48、EUI-64 格式，解读 I/G、U/L 标志位、OUI 与设备标识并推导 EUI-64
- **新增**：数字英文读法转换器（number-to-words）— 按短级差（short scale）输出基数词、序数词与美元支票读法，支持负数、小数逐位读法、连字符开关与千分位输入
- **新增**：全角半角字符转换器（fullwidth-halfwidth-converter）— 依据 Unicode U+FF01–FF5E 与 U+3000 固定码位映射双向转换，可限定全部 / 字母数字 / 标点与空格范围并分类统计变更数
- **新增**：宽高比计算器（aspect-ratio-calculator）— 化简宽高为最简整数比，已知尺寸与比值时补全缺失边长，支持按目标宽高或倍数等比缩放并识别 16:9、4:3 等常见标准比例
- **新增**：CSS 选择器权重计算器（css-specificity-calculator）— 逐行解析选择器并按标准三元组 (a, b, c) 计算权重，正确处理 :is()/:not()/:has()/:where()、伪元素与 nth-child of 语法，自动标出最高权重行
- **新增**：数字千分位与货币格式化（number-locale-formatter）— 同一数值按多区域设置渲染本地化排版，覆盖千分位、小数位与舍入、货币符号、负数括号、百分比与紧凑记法，基于原生 Intl.NumberFormat
- **新增**：NATO 音标字母转换器（nato-phonetic-converter）— 普通文本与 NATO/ICAO 标准音标（Alfa / Bravo … Zero–Niner）双向转换，覆盖 A–Z 与 0–9，逐字符给出拼写对照并兼容常见异写
- **新增**：ISO 8601 时长解析与格式化（iso8601-duration）— 解析 P1Y2M3DT4H5M6S、PT90M、P2W 等时长字符串为七分量明细与折算总秒数，或把秒数反向归一化为标准格式，支持负时长、小数分量与严格语法诊断

- **新增**：Geohash 编解码器（geohash-codec）— 经纬度与 Base32 Geohash 串互转，支持 1–12 位精度选择、逐字符区间二分过程展示与解码中心点 / 边界框 / 误差输出
- **新增**：Unicode 规范化与同形字检测器（unicode-normalization）— NFC/NFD/NFKC/NFKD 四种规范化、可视化码点序列、同形字（混淆字符）检测与兼容字符分解对比
- **新增**：JSON Merge Patch 生成与应用器（json-merge-patch）— 按 RFC 7386 / 7396 应用或生成最小 merge patch（null 删除键），非法 JSON 带行列定位，覆盖 RFC 附录 A 全部官方向量
- **新增**：WGS-84 / GCJ-02 / BD-09 坐标系互转器（coordinate-system-converter）— GPS、高德 / 腾讯火星坐标与百度坐标两两批量互转，逐行校验、境外坐标不偏移并给出明细表
- **新增**：IEEE 754 浮点数转换器（ieee754-float-converter）— 十进制与 32 位单精度 / 64 位双精度二进制、十六进制位表示互转，拆解符号位、偏置指数与尾数位域，支持 ±0、±Infinity、NaN

## 2026-10-26 ：【Agent自主迭代】新增 5 个密码学、标识、数论与数制转换工具

- **新增**：凯撒密码（Caesar Cipher）编解码（caesar-cipher）— 文本按位移量双向加密解密，支持 25 档位移、保留大小写与非字母字符、全 25 位移暴力破解与批量处理
- **新增**：ULID 生成器（ulid-generator）— Crockford Base32 的单调有序 ULID 批量生成与字段解析，时间戳 / 随机段可视化，支持自定义时间与解析校验
- **新增**：雪花 ID 解析器（snowflake-id-parser）— Twitter / Discord 等多纪元 64 位 Snowflake ID 拆解（时间戳、机器位、worker/process、序列号）与反向拼装，BigInt 全程精确
- **新增**：数论计算器（GCD/LCM/质因数分解）（number-theory-calculator）— 2–10 个整数的最大公约数 / 最小公倍数、单整数质因数分解、全部正因数枚举与质数 / 合数判定
- **新增**：罗马数字转换器（roman-numeral-converter）— 1–3999 整数与标准减法记法罗马数字双向转换，严格拒绝 IIII、VX、IC、MMMM 等非法写法，支持逐行批量转换

## 2026-10-26 ：【Agent自主迭代】新增 5 个编码、标识、哈希与无线电工具

- **新增**：Base45（RFC 9285）编解码（base45-codec）— 文本与 Base45 双向编解码，覆盖 EU DCC 常用字符集，带严格校验与逐字符错误定位
- **新增**：Nano ID 生成器（nano-id-generator）— 基于 Web Crypto 与拒绝采样的无偏 ID 批量生成，支持自定义长度、字母表与 URL-safe 预设
- **新增**：Bencode 编解码器（bencode-codec）— .torrent 使用的 Bencode 与 JSON 双向转换，字典键自动字节序排序，非 UTF-8 字节串以标记对象无损承载
- **新增**：非加密哈希批量计算（non-crypto-hash）— 一次算出 FNV-1/1a（32/64 位）、MurmurHash3（种子可调）、djb2、sdbm 与 Java hashCode 的十进制与十六进制结果
- **新增**：摩尔斯电码编解码器（morse-codec）— 文本 ⇄ 国际摩尔斯电码双向转换，覆盖字母数字与常用标点，字符/单词间隔可调，内置 Web Audio 音频播放

## 2026-10-26 ：【Agent自主迭代】新增 5 个编码、数据清洗、标识与数学计算工具

- **新增**：Ascii85 / Base85 编解码（ascii85-codec）— 文本与 Ascii85（含 btoa/adobe 风格 `<~ ~>` 包裹与 z 简写）及 Z85 双向编解码，带严格模式、错误位置提示与实时校验
- **新增**：JSON ↔ NDJSON 互转（json-ndjson-converter）— JSON 数组与逐行 NDJSON 双向转换，支持单对象输入、容错解析与批量分隔设置
- **新增**：UUID 检查器（uuid-inspector）— 批量识别 RFC 9562 的 v1/v3/v4/v5/v6/v7，提取时间戳（v1/v6/v7）、节点（v1/v6）、命名空间（v3/v5）等字段，按规范形式去重并统计
- **新增**：ISBN-10 / ISBN-13 校验与互转（isbn-converter）— 按 ISO 2108 核验校验位并定位错误，978 前缀双向互转（979 明确提示不适用），输出组区分隔规范形式并按 ISBN-13 去重
- **新增**：排列组合计算器（combinatorics-calculator）— 一次算出阶乘、排列、组合、重复排列、重复组合与圆排列六项，全程 BigInt 任意精度精确计算，超大整数附科学计数法近似值

## 2026-10-26 ：【Agent自主迭代】新增 5 个安全认证、编码、财务与开发工具

- **新增**：OAuth2 PKCE 生成器（pkce-generator）— 生成符合 RFC 7636 的 code_verifier / code_challenge 参数对，支持 S256 与 plain、长度切换、手动编辑校验与一键复制
- **新增**：Base58 / Base58Check 编解码（base58-codec）— 文本与 Base58 双向编解码，支持 Bitcoin / Flickr / Ripple 字母表与带版本前缀、double-SHA256 校验和的 Base58Check
- **新增**：数字转中文大写金额（chinese-currency）— 阿拉伯数字金额实时转换为人民币中文大写，正确处理连续零、万 / 亿进位与角分边界，支持千分位与四舍五入到分
- **新增**：JSON 扁平化 / 还原（json-flatten）— 嵌套 JSON 与点路径单层键值 JSON 双向转换，支持自定义分隔符、数组展开开关与路径冲突报错
- **新增**：字符串字面量转义 / 反转义（string-escape）— 原始文本与 JavaScript / JSON、Python、Java 字符串字面量双向转义，覆盖代理对、`\xHH`、`\u{码点}` 等方言差异并可包裹 / 剥离外层引号

## 2026-10-21 ：【Agent自主迭代】新增 5 个数值、集合、编码与开发运维工具

- **新增**：百分比计算器（percentage-calculator）— 一键完成「X 的 Y%」「X 是 Y 的百分之几」「X 较 Y 增减百分比」三类运算，实时联动并提示除零与非法输入
- **新增**：CSS 单位换算（px / rem / em / pt）（css-unit-converter）— px、rem、em、pt 实时互转，可自定义根字号与父级字号基准，并附常用 px 值四单位对照表
- **新增**：列表集合运算（交集 / 并集 / 差集）（list-set-operations）— 对两段逐行列表执行交集、并集、左右差集与对称差集，支持忽略空白、忽略大小写与结果去重
- **新增**：哈希类型识别器（hash-type-identifier）— 依据 crypt(3) 前缀与十六进制长度推断候选散列算法，覆盖 MD5、SHA 系列、CRC32、bcrypt 等并给出置信度与歧义说明
- **新增**：chmod 权限计算器（chmod-calculator）— 八进制数字、符号串与读/写/执行勾选网格三向联动换算，实时生成可复制的 chmod 命令
- **修改**：列表集合运算（list-set-operations）— 明确交集语义为以列表 A 为基准保留 A 中的全部重复项，同步更新中英文 FAQ 表述

## 2026-10-17 ：【Agent自主迭代】新增 15 个数据、编码、文本与开发工具

- **新增**：JSON转YAML（json-to-yaml）— 将 JSON 文本序列化为等效 YAML，支持自定义缩进与字符串引号保护
- **新增**：CSV 与 JSON 双向转换（csv-json-converter）— 在 CSV 与 JSON 之间双向转换，支持分隔符与表头选项
- **新增**：CRON 表达式解析器（cron-parser）— 解析校验 5 段 CRON 表达式并预览后续执行时间
- **新增**：HTML 实体编解码（html-entity-codec）— 文本与 HTML 实体双向转换，覆盖命名与数字实体
- **新增**：Lorem Ipsum 占位文本生成器（lorem-ipsum-generator）— 按段落 / 句子 / 单词生成占位假文
- **新增**：JSON 转 TypeScript 类型（json-to-typescript）— 由 JSON 示例递归推断类型并生成 interface / type 定义
- **新增**：文本命名风格转换（text-case-converter）— 在 camelCase / snake_case / kebab-case 等 10 种命名风格间转换
- **新增**：TOTP 动态验证码生成器（totp-generator）— 按 RFC 6238 由 Base32 密钥生成实时一次性验证码
- **新增**：CIDR / IP 子网计算器（cidr-subnet-calculator）— 计算网络地址、广播地址、可用主机范围与掩码信息，支持 IPv4 / IPv6
- **新增**：cURL 转代码（curl-to-code）— 解析 cURL 命令并生成 fetch / axios / requests / Go 代码片段
- **新增**：行级文本处理（line-operations）— 对多行文本批量排序、去重、反转与过滤
- **新增**：语义化版本解析与比较（semver-parser）— 解析 SemVer 2.0.0 版本号并比较、匹配 npm 风格范围表达式
- **新增**：进制互转与位运算（number-base-converter）— 在 2 / 8 / 10 / 16 等进制间互转并可视化位与执行位运算
- **新增**：URL 解析与查询参数编辑（url-parser）— 结构化拆解 URL 各组成部分并编辑查询参数
- **新增**：Base32 编解码（base32-codec）— RFC 4648 Base32 文本编解码、去填充变体与合法性校验
- **修改**：JSON转YAML（json-to-yaml）— 调整布局结构，补齐顶栏与双栏网格容器

## 2026-09-22 ：【自主迭代】新增 3 个文本处理工具

- **新增**：字数统计（word-count）— 实时统计文本字符数、字数、行数和段落数
- **新增**：YAML转JSON（yaml-to-json）— 将YAML格式数据转换为格式化JSON
- **新增**：UUID生成器（uuid-generator）— 生成符合RFC4122标准的v4 UUID

## 2026-09-22 ：【人工迭代】基于 quickkit 原型重建工具套件，新增 9 个工具并引入 i18n 与主题系统

- **新增**：图片智能压缩与裁剪（image-resizer）— 浏览器本地压缩、缩放与格式转换
- **新增**：文本差异对比（text-diff）— 双栏比对文本，实时高亮增删改
- **新增**：正则表达式实时测试（regex-tester）— 实时匹配高亮与捕获分组解析
- **新增**：Base64 & URL 编解码（base64-codec）— Base64 / URL / Hex 双向编解码
- **新增**：调色板与 WCAG 对比度检查（color-palette）— 色阶生成与无障碍对比度计算
- **新增**：时间戳与时区转换器（timestamp-converter）— Unix 时间戳与日期互转、多时区对照
- **新增**：Markdown 在线预览与排版（markdown-preview）— 双栏实时渲染与 HTML 导出
- **新增**：哈希生成与文本指纹（hash-generator）— MD5 / SHA 系列摘要与 HMAC 计算
- **新增**：极简二维码生成器（qr-generator）— 文本 / 网址生成高清二维码
- **修改**：JSON 格式化与校验器（json-formatter）— 组件结构随工具套件重构调整

## 2026-09-21 ：【人工迭代】Stage 1 骨架落地，上线首个工具 JSON 格式化与校验器

- **新增**：JSON 格式化与校验器（json-formatter）— 一键格式化、压缩与实时语法校验
- **备注**：建立工具注册表、构建期页面生成与测试基建
