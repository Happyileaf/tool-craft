export const SAMPLE_INPUT = `# 固定版本、extras 与续行
requests[security]==2.32.3 \\
    --hash=sha256:example-not-verified
requests>=2.31,<3
urllib3>=2.0
urllib3<2.2

# 环境标记只登记，不判断真假
tomli>=2.0; python_version < "3.11"

# 直接 URL 与可编辑项不伪造版本
demo-package @ https://example.invalid/demo-package-1.4.0-py3-none-any.whl
-e ../local/demo

# 故意演示一个无法同时满足的精确 pin
flask==3.0.0
flask==3.1.0
`;

export const SAMPLE_CONSTRAINTS = `requests==2.32.3
urllib3>=2.1
flask==3.0.0
`;

export const EMPTY_CONSTRAINTS_PLACEHOLDER =
  '可粘贴 constraints.txt；留空时只审计 requirements 内部问题。';
