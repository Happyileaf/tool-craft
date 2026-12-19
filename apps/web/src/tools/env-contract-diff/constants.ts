export const SAMPLE_TEMPLATE = `# 模板契约示例
APP_NAME=example
DATABASE_URL="postgres://example"
API_TOKEN=template-placeholder
OPTIONAL_FLAG=
SHARED_SPACE="  "
REQUIRED_PORT=3000
REMOVE_ME=1
`;

export const SAMPLE_CURRENT = `APP_NAME=example
export DATABASE_URL='postgres://example' # 行内注释
API_TOKEN=
OPTIONAL_FLAG=true
SHARED_SPACE='   '
NEW_FEATURE=enabled
LOG_LEVEL=info
LOG_LEVEL=debug
BROKEN_LINE
`;
