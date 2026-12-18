import type { ParseLimits } from './types';

export const DEFAULT_LIMITS: ParseLimits = {
  maxCharacters: 1_000_000,
  maxLines: 20_000,
  maxSegments: 30,
  maxFrames: 1_000,
};

export const MAX_WARNINGS = 100;
export const FRAME_PAGE_SIZE = 8;

export const DEFAULT_SAMPLE_INPUT = `Traceback (most recent call last):
  File "/srv/app/main.py", line 18, in <module>
    main()
  File "/srv/app/main.py", line 12, in main
    load_user(user_id)
  File "/srv/app/users.py", line 42, in load_user
    return api.get_user(user_id)
  File "/srv/.venv/lib/python3.12/site-packages/example_api/client.py", line 87, in get_user
    response.raise_for_status()
ValueError: invalid user id: 42

During handling of the above exception, another exception occurred:

Traceback (most recent call last):
  File "/srv/app/main.py", line 20, in <module>
    main()
  File "/srv/app/main.py", line 12, in main
    load_user(user_id)
RuntimeError: failed to load user`;

export const SYNTAX_SAMPLE_INPUT = `  File "/srv/app/routes.py", line 27
    if user is None
                   ^
SyntaxError: expected ':'`;
