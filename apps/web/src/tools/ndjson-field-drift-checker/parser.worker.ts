import { analyzeNdjson, type NdjsonReport } from './utils/ndjson';

export interface AnalyzeRequest {
  id: number;
  text: string;
}

export type AnalyzeResponse =
  | { id: number; ok: true; report: NdjsonReport }
  | { id: number; ok: false; error: string };

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<AnalyzeRequest>) => void) | null;
  postMessage: (message: AnalyzeResponse) => void;
};

workerScope.onmessage = (event: MessageEvent<AnalyzeRequest>) => {
  const { id, text } = event.data;
  try {
    workerScope.postMessage({ id, ok: true, report: analyzeNdjson(text) });
  } catch (caught) {
    workerScope.postMessage({
      id,
      ok: false,
      error: caught instanceof Error ? caught.message : '分析失败，请检查输入',
    });
  }
};
