/// <reference lib="webworker" />

import { parsePythonTraceback } from './utils/parser';

self.onmessage = (event: MessageEvent<{ text?: string }>) => {
  const text = typeof event.data?.text === 'string' ? event.data.text : '';
  const result = parsePythonTraceback(text);
  self.postMessage(result);
};
