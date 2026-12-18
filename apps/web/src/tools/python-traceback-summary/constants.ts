export { SAMPLE_INPUT, SAMPLE_TRACEBACK } from './sample';

export const TRACEBACK_LIMITS = {
  inputChars: 1_000_000,
  inputLines: 20_000,
  exceptions: 200,
  framesPerException: 200,
  messageChars: 20_000,
  sourceChars: 2_000,
  renderedExceptions: 50,
  renderedFramesPerException: 60,
  unrecognizedExamples: 5,
} as const;

export const DEFAULT_FILTERS = {
  query: '',
  onlyWithFrames: false,
} as const;
