export const TOOL_SLUG = 'prometheus-cardinality-analyzer';

export const DEFAULT_SAMPLE_INPUT = `# HELP http_requests_total HTTP 请求总数。
# TYPE http_requests_total counter
http_requests_total{method="GET",path="/api/users",status="200"} 128 1700000000000
http_requests_total{path="/api/orders",status="200",method="GET"} 64 1700000000000
http_requests_total{method="POST",path="/api/users",status="500"} 7 1700000000000
http_requests_total{status="200",method="GET",path="/api/users"} 130 1700000000030

# HELP http_request_duration_seconds HTTP 请求耗时分布。
# TYPE http_request_duration_seconds histogram
http_request_duration_seconds_bucket{route="/api/users",le="0.1"} 96
http_request_duration_seconds_bucket{route="/api/users",le="0.5"} 118
http_request_duration_seconds_bucket{route="/api/users",le="+Inf"} 128
http_request_duration_seconds_bucket{route="/api/orders",le="0.5"} 60

# HELP node_cpu_seconds_total CPU 使用时间。
# TYPE node_cpu_seconds_total counter
node_cpu_seconds_total{cpu="0",mode="idle"} NaN
node_cpu_seconds_total{cpu="1",mode="idle"} +Inf
node_cpu_seconds_total{cpu="0",mode="user"} 12.5

# 空标签值、标签值中的逗号和空格也会被保留。
service_info{service="auth, main",version="1.2.3",owner=""} 1
up 1

# 下面一行故意缺少样本值，用于演示带行号的错误；无效行会被跳过。
broken_sample{job="demo"}
# EOF`;

export const defaultSampleInput = DEFAULT_SAMPLE_INPUT;
