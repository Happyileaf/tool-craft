import { profileCsv, type CsvDelimiter, type CsvProfileResult } from './utils/profile';

export interface ProfileRequest {
  text: string;
  delimiter: CsvDelimiter;
  strict: boolean;
  source: string;
}

export type ProfileResponse =
  | { ok: true; result: CsvProfileResult }
  | { ok: false; error: string };

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<ProfileRequest>) => void) | null;
  postMessage: (message: ProfileResponse) => void;
};

workerScope.onmessage = (event: MessageEvent<ProfileRequest>) => {
  const { text, delimiter, strict, source } = event.data;
  try {
    workerScope.postMessage({
      ok: true,
      result: profileCsv(text, { delimiter, strict, source }),
    });
  } catch (error) {
    workerScope.postMessage({
      ok: false,
      error: error instanceof Error ? error.message : 'CSV 画像生成失败',
    });
  }
};
