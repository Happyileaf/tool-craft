import { parseProbeJson, type ProbeWorkerRequest, type ProbeWorkerResponse } from './utils/probe';

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<ProbeWorkerRequest>) => void) | null;
  postMessage: (message: ProbeWorkerResponse) => void;
};

workerScope.onmessage = (event: MessageEvent<ProbeWorkerRequest>) => {
  const { id, input } = event.data;
  try {
    workerScope.postMessage({ id, result: parseProbeJson(input) });
  } catch (error) {
    workerScope.postMessage({
      id,
      error: error instanceof Error ? error.message : 'Worker parse failed',
    });
  }
};
