export const DEFAULT_SAMPLE_INPUT = JSON.stringify(
  [
    {
      jsonrpc: '2.0',
      id: 'req-1',
      method: 'subtract',
      params: { minuend: 42, subtrahend: 23 },
    },
    {
      jsonrpc: '2.0',
      method: 'notifier',
      params: [1, 2, 3],
    },
    {
      jsonrpc: '2.0',
      id: 'req-1',
      result: 19,
    },
    {
      jsonrpc: '2.0',
      id: 'req-2',
      error: {
        code: -32602,
        message: 'Invalid params',
        data: { field: 'values' },
      },
    },
  ],
  null,
  2,
);
