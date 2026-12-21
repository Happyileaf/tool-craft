import { parseCsv } from '../csv-profile/utils/profile';
import {
  aggregateParsedCsv,
  findNumericColumns,
  type AggregateConfig,
  type AggregateResult,
} from './utils/aggregate';

export type AggregateWorkerRequest =
  | {
      type: 'inspect';
      requestId: number;
      text: string;
      source: string;
    }
  | {
      type: 'aggregate';
      requestId: number;
      text: string;
      source: string;
      config: AggregateConfig;
    };

export type InspectResponse =
  | {
      type: 'inspect';
      requestId: number;
      ok: true;
      headers: string[];
      numericColumns: string[];
      rowCount: number;
    }
  | { type: 'inspect'; requestId: number; ok: false; error: string };

export type AggregateResponse =
  | {
      type: 'aggregate';
      requestId: number;
      ok: true;
      result: AggregateResult;
    }
  | { type: 'aggregate'; requestId: number; ok: false; error: string };

export type AggregateWorkerResponse = InspectResponse | AggregateResponse;

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<AggregateWorkerRequest>) => void) | null;
  postMessage: (message: AggregateWorkerResponse) => void;
};

workerScope.onmessage = (event: MessageEvent<AggregateWorkerRequest>) => {
  const request = event.data;
  try {
    const parsed = parseCsv(request.text, { source: request.source });
    if (request.type === 'inspect') {
      workerScope.postMessage({
        type: 'inspect',
        requestId: request.requestId,
        ok: true,
        headers: parsed.headers,
        numericColumns: findNumericColumns(parsed),
        rowCount: parsed.rows.length,
      });
      return;
    }

    workerScope.postMessage({
      type: 'aggregate',
      requestId: request.requestId,
      ok: true,
      result: aggregateParsedCsv(parsed, request.config),
    });
  } catch (error) {
    workerScope.postMessage({
      type: request.type,
      requestId: request.requestId,
      ok: false,
      error:
        error instanceof Error ? error.message : 'CSV 分组汇总失败，请检查输入',
    } as AggregateWorkerResponse);
  }
};
