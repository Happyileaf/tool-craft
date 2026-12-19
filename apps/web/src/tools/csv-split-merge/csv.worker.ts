import {
  mergeCsvFiles,
  splitCsv,
  type CsvFileInput,
  type CsvLineEnding,
  type MergedCsvResult,
  type SplitCsvResult,
} from './utils/csv';

export type CsvWorkerRequest =
  | {
      operation: 'split';
      text: string;
      rowsPerChunk: string;
      source: string;
      lineEnding: CsvLineEnding;
      includeBom: boolean;
    }
  | {
      operation: 'merge';
      files: CsvFileInput[];
      lineEnding: CsvLineEnding;
      includeBom: boolean;
    };

export type CsvWorkerResponse =
  | { operation: 'split'; ok: true; result: SplitCsvResult }
  | { operation: 'merge'; ok: true; result: MergedCsvResult }
  | { operation: 'split' | 'merge'; ok: false; error: string };

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<CsvWorkerRequest>) => void) | null;
  postMessage: (message: CsvWorkerResponse) => void;
};

workerScope.onmessage = (event: MessageEvent<CsvWorkerRequest>) => {
  const request = event.data;
  try {
    if (request.operation === 'split') {
      workerScope.postMessage({
        operation: 'split',
        ok: true,
        result: splitCsv(request.text, request.rowsPerChunk, {
          source: request.source,
          lineEnding: request.lineEnding,
          includeBom: request.includeBom,
        }),
      });
      return;
    }
    workerScope.postMessage({
      operation: 'merge',
      ok: true,
      result: mergeCsvFiles(request.files, {
        lineEnding: request.lineEnding,
        includeBom: request.includeBom,
      }),
    });
  } catch (error) {
    workerScope.postMessage({
      operation: request.operation,
      ok: false,
      error: error instanceof Error ? error.message : 'CSV 处理失败',
    });
  }
};
