export const TOOL_IDEA_ID = '2026121710041401';

export const DEFAULT_SAMPLE_INPUT = [
  '5;seq=1;note="first; block"',
  'Hello',
  '7;seq=2',
  ', chunk',
  '5;seq=3',
  'ed bo',
  '3;seq=4',
  'dy!',
  '0',
  'X-Trace-Id: idea-2026121710041401',
  'X-Note: trailers follow the last chunk',
  '',
  '',
].join('\r\n');

export const DEFAULT_BUILD_PAYLOAD = 'Hello, chunked body!';
export const DEFAULT_CHUNK_SIZE = 7;
export const DEFAULT_EXTENSIONS = 'source=web';
export const DEFAULT_TRAILERS = `X-Trace-Id: ${TOOL_IDEA_ID}`;
