export const DEFAULT_SAMPLE_COUNT = 5;
export const DEFAULT_SEED = 'log-sampler-2026';
export const MAX_INPUT_CHARACTERS = 10_000_000;
export const MAX_SEED_LENGTH = 128;

export const DEFAULT_SAMPLE_INPUT = `2026-12-19T08:00:01Z INFO api request started request_id=req-1001
2026-12-19T08:00:02Z DEBUG cache hit key=user:42

2026-12-19T08:00:03Z INFO database query completed duration_ms=18
2026-12-19T08:00:04Z WARN retry attempt=2 upstream=payments
2026-12-19T08:00:05Z ERROR request failed status=504 request_id=req-1008

2026-12-19T08:00:06Z INFO worker job completed job_id=job-77
2026-12-19T08:00:07Z DEBUG queue depth=12
2026-12-19T08:00:08Z INFO health check ok
2026-12-19T08:00:09Z WARN slow query duration_ms=820
2026-12-19T08:00:10Z INFO api request completed status=200 request_id=req-1001
2026-12-19T08:00:11Z ERROR disk usage high mount=/var/log usage_percent=91`;
