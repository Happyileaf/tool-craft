import { parseTscDiagnostics } from "./utils/parser";
import type { WorkerRequest, WorkerResponse } from "./utils/types";

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (message: WorkerResponse) => void;
};

workerScope.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { id, input, limits } = event.data;
  try {
    workerScope.postMessage({ id, result: parseTscDiagnostics(input, limits) });
  } catch (error) {
    workerScope.postMessage({
      id,
      error: error instanceof Error ? error.message : "Worker 解析失败",
    });
  }
};
