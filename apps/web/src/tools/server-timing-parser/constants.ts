export const SAMPLE_INPUT = `Server-Timing: db;desc="query, primary";dur=12.5
Cache;dur=2.25;desc=hit
app;desc="render \\"home\\"";dur=8
Server-Timing: edge;dur=0;region=cn-east, auth;dur=3;desc=session`;

export const ERROR_SAMPLE_INPUT = `db;dur=12.5;desc="query, primary"
db;dur=-1;desc=bad-duration
cache;dur=4;dur=5;desc=first;desc=second
render;desc="unclosed, dur=9
edge;dur=2;desc="ok"junk
, app;dur=7,
Content-Type: application/json`;
