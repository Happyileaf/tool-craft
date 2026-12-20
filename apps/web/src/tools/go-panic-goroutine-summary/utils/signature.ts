import type {
  Goroutine,
  GoroutineFilters,
  SignatureOptions,
  StackGroup,
} from './types';

export const DEFAULT_SIGNATURE_OPTIONS: SignatureOptions = {
  normalizePaths: true,
  normalizeArguments: true,
  normalizeLineNumbers: true,
};

export function normalizeSourcePath(
  filePath: string | null,
  normalizePaths: boolean,
): string {
  if (!filePath) return '';
  if (!normalizePaths) return filePath;
  const parts = filePath.split(/[\\/]/);
  return parts[parts.length - 1] || filePath;
}

export function buildStackSignature(
  goroutine: Goroutine,
  options: SignatureOptions = DEFAULT_SIGNATURE_OPTIONS,
): string {
  const frames = goroutine.frames.map((frame) => {
    const args =
      options.normalizeArguments && frame.arguments !== null
        ? '...'
        : (frame.arguments ?? '');
    const location = [
      normalizeSourcePath(frame.filePath, options.normalizePaths),
      options.normalizeLineNumbers ? '0' : (frame.lineNumber ?? ''),
    ].join(':');
    return `${frame.functionName}(${args}) @ ${location}`;
  });
  if (goroutine.hasElisionMarker) {
    frames.push('...additional frames elided...');
  }
  return frames.join('\n');
}

export const createStackSignature = buildStackSignature;

function goroutineSearchText(goroutine: Goroutine): string {
  return [
    goroutine.goroutineId ?? '',
    goroutine.rawHeader,
    goroutine.status,
    goroutine.statusDetail ?? '',
    goroutine.errorKind ?? '',
    goroutine.errorMessage ?? '',
    goroutine.originatingFrom?.raw ?? '',
    goroutine.createdBy?.functionName ?? '',
    ...goroutine.frames.flatMap((frame) => [
      frame.functionName,
      frame.filePath ?? '',
      frame.rawFunction,
    ]),
  ]
    .join('\n')
    .toLocaleLowerCase();
}

export function filterGoroutines(
  goroutines: readonly Goroutine[],
  filters: GoroutineFilters,
): Goroutine[] {
  const query = filters.query.trim().toLocaleLowerCase();
  return goroutines.filter((goroutine) => {
    if (filters.status !== 'all' && goroutine.status !== filters.status) {
      return false;
    }
    if (filters.crashOnly && !goroutine.isCrashing) return false;
    return !query || goroutineSearchText(goroutine).includes(query);
  });
}

export function getTopFunction(goroutine: Goroutine): string | null {
  return (
    goroutine.frames[0]?.functionName ??
    goroutine.createdBy?.functionName ??
    null
  );
}

export function getBusinessTopFunction(goroutine: Goroutine): string | null {
  return (
    goroutine.frames.find(
      (frame) => !frame.isRuntime && !frame.isStandardLibrary,
    )?.functionName ?? null
  );
}

export function groupStacks(
  goroutines: readonly Goroutine[],
  options: SignatureOptions,
): StackGroup[] {
  const groups = new Map<
    string,
    Omit<StackGroup, 'id' | 'signature' | 'topFunction' | 'businessTopFunction'> & {
      signature: string;
    }
  >();

  for (const goroutine of goroutines) {
    const signature = buildStackSignature(goroutine, options);
    const key = JSON.stringify([
      goroutine.errorKind,
      goroutine.errorMessage,
      goroutine.status,
      signature,
    ]);
    const existing = groups.get(key);
    if (existing) {
      existing.count += 1;
      existing.goroutineKeys.push(goroutine.id);
    } else {
      groups.set(key, {
        signature,
        count: 1,
        firstIndex: goroutine.index,
        errorKind: goroutine.errorKind,
        errorMessage: goroutine.errorMessage,
        status: goroutine.status,
        goroutineKeys: [goroutine.id],
        representative: goroutine,
      });
    }
  }

  return [...groups.values()]
    .sort((left, right) => {
      if (right.count !== left.count) return right.count - left.count;
      return left.firstIndex - right.firstIndex;
    })
    .map((group, index) => ({
      ...group,
      id: `stack-group-${index + 1}`,
      topFunction: getTopFunction(group.representative),
      businessTopFunction: getBusinessTopFunction(group.representative),
    }));
}
