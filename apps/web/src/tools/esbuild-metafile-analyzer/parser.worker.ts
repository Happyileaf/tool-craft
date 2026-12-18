import { parseMetafile } from './utils/analyzer';
import type { ParseMetafileResult } from './utils/types';

export interface WorkerRequest {
  id: number;
  input: string;
}

export type WorkerResponse =
  | { id: number; result: ParseMetafileResult }
  | { id: number; error: string };

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (message: WorkerResponse) => void;
};

workerScope.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { id, input } = event.data;
  try {
    workerScope.postMessage({ id, result: parseMetafile(input) });
  } catch (error) {
    workerScope.postMessage({
      id,
      error: error instanceof Error ? error.message : 'Worker parse failed',
    });
  }
};
