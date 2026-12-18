import { scanCsv } from './utils/scan';
import type { ScanRequest, ScanResponse } from './utils/types';

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<ScanRequest>) => void) | null;
  postMessage: (message: ScanResponse) => void;
};

workerScope.onmessage = (event: MessageEvent<ScanRequest>) => {
  const { id, input } = event.data;
  try {
    const result = scanCsv(input, 'hasHeader' in event.data ? event.data : undefined);
    workerScope.postMessage({ id, result });
  } catch (error) {
    workerScope.postMessage({
      id,
      error: error instanceof Error ? error.message : 'CSV 扫描失败',
    });
  }
};
