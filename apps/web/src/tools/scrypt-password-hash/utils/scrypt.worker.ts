/// <reference lib="webworker" />
/**
 * scrypt 派生 Worker：把 CPU/内存密集的 ROMix 移出主线程，避免阻塞界面
 */
import { hashScrypt, verifyScrypt, type ScryptParams } from './scrypt';

/** Worker 请求消息 */
export type ScryptWorkerRequest =
  | { type: 'hash'; requestId: number; password: string; salt: Uint8Array; params: ScryptParams }
  | { type: 'verify'; requestId: number; password: string; phc: string };

/** Worker 响应消息 */
export type ScryptWorkerResponse =
  | { type: 'hash'; requestId: number; phc: string }
  | { type: 'verify'; requestId: number; valid: boolean; error: string | null }
  | { type: 'error'; requestId: number; message: string };

const workerScope = self as unknown as DedicatedWorkerGlobalScope;

workerScope.onmessage = (event: MessageEvent<ScryptWorkerRequest>) => {
  const message = event.data;
  try {
    if (message.type === 'hash') {
      const result = hashScrypt(message.password, message.salt, message.params);
      const response: ScryptWorkerResponse = {
        type: 'hash',
        requestId: message.requestId,
        phc: result.phc,
      };
      workerScope.postMessage(response);
    } else {
      const result = verifyScrypt(message.password, message.phc);
      const response: ScryptWorkerResponse = {
        type: 'verify',
        requestId: message.requestId,
        valid: result.valid,
        error: result.error,
      };
      workerScope.postMessage(response);
    }
  } catch (error) {
    const response: ScryptWorkerResponse = {
      type: 'error',
      requestId: message.requestId,
      message: error instanceof Error ? error.message : String(error),
    };
    workerScope.postMessage(response);
  }
};
