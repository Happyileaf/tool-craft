import { parseRedisInfo } from './utils/parser';
import type { WorkerRequest, WorkerResponse } from './utils/types';

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (message: WorkerResponse) => void;
};

workerScope.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { id, input } = event.data;
  try {
    workerScope.postMessage({ id, result: parseRedisInfo(input) });
  } catch (error) {
    workerScope.postMessage({
      id,
      error: error instanceof Error ? error.message : 'Redis INFO 解析失败',
    });
  }
};
