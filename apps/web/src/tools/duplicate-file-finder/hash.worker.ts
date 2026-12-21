import { EMPTY_FILE_SHA256 } from './constants';
import type { HashOutcome, SelectedFile } from './utils/duplicates';
import { sha256Bytes } from './utils/hash';

export type HashWorkerFile = SelectedFile & { file: File };

export type HashWorkerRequest = {
  requestId: number;
  files: HashWorkerFile[];
};

export type HashWorkerResponse =
  | {
      type: 'progress';
      requestId: number;
      completed: number;
      total: number;
      current: SelectedFile;
    }
  | { type: 'complete'; requestId: number; outcomes: HashOutcome[] }
  | { type: 'fatal'; requestId: number; error: string };

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<HashWorkerRequest>) => void) | null;
  postMessage: (message: HashWorkerResponse) => void;
};

workerScope.onmessage = (event: MessageEvent<HashWorkerRequest>) => {
  const { requestId, files } = event.data;
  void (async () => {
    const outcomes: HashOutcome[] = [];
    try {
      for (const [index, item] of files.entries()) {
        let outcome: HashOutcome;
        try {
          let sha256: string;
          if (item.size === 0) {
            sha256 = EMPTY_FILE_SHA256;
          } else {
            const buffer = await item.file.arrayBuffer();
            sha256 = await sha256Bytes(new Uint8Array(buffer));
          }
          outcome = { fileId: item.id, ok: true, sha256 };
        } catch {
          outcome = {
            fileId: item.id,
            ok: false,
            error: '文件读取或 SHA-256 计算失败，请检查文件是否仍可读取后重试。',
          };
        }
        outcomes.push(outcome);
        workerScope.postMessage({
          type: 'progress',
          requestId,
          completed: index + 1,
          total: files.length,
          current: {
            id: item.id,
            name: item.name,
            path: item.path,
            size: item.size,
          },
        });
      }
      workerScope.postMessage({ type: 'complete', requestId, outcomes });
    } catch {
      workerScope.postMessage({
        type: 'fatal',
        requestId,
        error: '本地处理线程发生意外错误，请重新选择文件后重试。',
      });
    }
  })();
};
