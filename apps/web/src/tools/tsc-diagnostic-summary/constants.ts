export const TSC_LIMITS = {
  maxInputChars: 2_000_000,
  maxLines: 100_000,
  maxDiagnostics: 5_000,
  maxMessageChars: 4_000,
  maxUnrecognizedExamples: 8,
  maxUnrecognizedRawChars: 500,
} as const;

export const DEFAULT_FILTERS = {
  query: "",
  code: "all",
  file: "all",
  severity: "all",
} as const;

export const DETAIL_PAGE_SIZE = 20;

export const SAMPLE_INPUT = `$ tsc --noEmit --pretty false
src/orders/create-order.ts(12,5): error TS2322: Type 'string' is not assignable to type 'number'.
  The expected type comes from property 'amount' which is declared here on type 'OrderInput'
src/orders/create-order.ts(18,11): warning TS6133: 'discount' is declared but its value is never read.
src/payments/gateway.ts(7,20): error TS2307: Cannot find module './client' or its corresponding type declarations.
src/payments/gateway.ts(12,3): error TS18047: 'response' is possibly 'null'.
C:\\repo\\shared\\types.ts(4,14): warning TS6196: 'LegacyOrder' is declared but never used.
error TS5083: Cannot read file '/workspace/tsconfig.json'.
Found 4 errors and 2 warnings.`;
