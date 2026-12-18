import { parseLighthouseReport } from './utils/report';
import type { WorkerRequest, WorkerResponse } from './utils/report';

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (message: WorkerResponse) => void;
};

workerScope.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { id, input } = event.data;
  try {
    workerScope.postMessage({ id, result: parseLighthouseReport(input) });
  } catch (error) {
    workerScope.postMessage({
      id,
      error: error instanceof Error ? error.message : 'Worker 解析失败',
    });
  }
};
