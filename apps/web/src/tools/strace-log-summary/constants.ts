import type { CallFilters, ParseLimits } from './utils/types';

export const SAMPLE_INPUT = `[pid 2101] 12:00:00.010000 openat(AT_FDCWD, "/srv/app/config.json", O_RDONLY) = 3 <0.000120>
[pid 2102] 12:00:00.020000 read(4, 0x7ffe1000, 4096) = 128 <0.012345>
[pid 2101] 12:00:00.030000 openat(AT_FDCWD, "/srv/app/missing.json", O_RDONLY) = -1 ENOENT (No such file or directory) <0.000080>
[pid 2102] 12:00:00.040000 futex(0x7f00, FUTEX_WAIT, 0, NULL <unfinished ...>
[pid 2101] 12:00:00.050000 close(3) = 0
[pid 2102] 12:00:00.080000 <... futex resumed>) = 0 <0.025000>
[pid 2101] 12:00:00.090000 write(1, "ready\\n", 6) = 6 <0.000200>
[pid 2101] 12:00:00.100000 +++ exited with 0 +++
this line is not strace output`;

export const STRACE_LIMITS: ParseLimits = {
  maxCharacters: 10_000_000,
  maxLines: 100_000,
};

export const ALL_FILTER = 'all';
export const NO_PID_FILTER = '__no_pid__';
export const NO_ERRNO_FILTER = '__no_errno__';

export const DEFAULT_FILTERS: CallFilters = {
  syscall: ALL_FILTER,
  pid: ALL_FILTER,
  errno: ALL_FILTER,
  query: '',
  errorsOnly: false,
  minDurationMs: null,
};

export const CALL_PAGE_SIZE = 20;
export const DIAGNOSTIC_PREVIEW_LIMIT = 200;
