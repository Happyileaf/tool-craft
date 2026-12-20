export type CueIssueSeverity = 'error' | 'warning';

export interface CueIssue {
  severity: CueIssueSeverity;
  code: string;
  lineNumber: number;
  message: string;
}

export interface CueIndex {
  id: string;
  number: number | null;
  numberText: string;
  time: string;
  totalFrames: bigint | null;
  lineNumber: number;
}

export interface CueTrack {
  id: string;
  number: number | null;
  numberText: string;
  type: string;
  title: string;
  performer: string;
  lineNumber: number;
  fileLine: number | null;
  indexes: CueIndex[];
}

export interface CueFile {
  id: string;
  name: string;
  type: string;
  title: string;
  performer: string;
  lineNumber: number;
  tracks: CueTrack[];
}

export interface CueStats {
  files: number;
  tracks: number;
  indexes: number;
  errors: number;
  warnings: number;
}

export interface CueSheetResult {
  title: string;
  performer: string;
  files: CueFile[];
  orphanTracks: CueTrack[];
  issues: CueIssue[];
  stats: CueStats;
}

interface Token {
  text: string;
  quoted: boolean;
}

interface TokenizeResult {
  tokens: Token[];
  error: string | null;
}

export interface TimeCodeResult {
  totalFrames: bigint | null;
  error: string | null;
}

const KNOWN_COMMANDS = new Set(['FILE', 'TRACK', 'INDEX', 'TITLE', 'PERFORMER']);

function tokenizeLine(input: string): TokenizeResult {
  const tokens: Token[] = [];
  let position = 0;

  while (position < input.length) {
    while (position < input.length && /\s/.test(input[position]!)) position += 1;
    if (position >= input.length) break;

    if (
      tokens.length > 0 &&
      input.slice(position).match(/^REM(?=\s|$)/i)
    ) {
      break;
    }

    const quote = input[position];
    if (quote === '"' || quote === "'") {
      position += 1;
      let text = '';
      let closed = false;

      while (position < input.length) {
        const char = input[position]!;
        if (char === '\\' && input[position + 1] === quote) {
          text += quote;
          position += 2;
          continue;
        }
        if (char === quote) {
          closed = true;
          position += 1;
          break;
        }
        text += char;
        position += 1;
      }

      if (!closed) {
        return { tokens, error: '引号未闭合，请检查文件名或文本值两侧的引号。' };
      }
      if (
        position < input.length &&
        !/\s/.test(input[position]!) &&
        !input.slice(position).match(/^REM(?=\s|$)/i)
      ) {
        return { tokens, error: '闭合引号后存在未分隔的内容。' };
      }
      tokens.push({ text, quoted: true });
      continue;
    }

    const start = position;
    while (position < input.length && !/\s/.test(input[position]!)) position += 1;
    tokens.push({ text: input.slice(start, position), quoted: false });
  }

  return { tokens, error: null };
}

export function parseTimeCode(raw: string): TimeCodeResult {
  const match = raw.match(/^(\d{2,}):(\d{2}):(\d{2})$/);
  if (!match) {
    return {
      totalFrames: null,
      error: '时间必须使用 MM:SS:FF，分钟至少两位，秒和帧均为两位数字。',
    };
  }

  const minutesText = match[1]!;
  const secondsText = match[2]!;
  const framesText = match[3]!;
  const minutes = Number(minutesText);
  const seconds = Number(secondsText);
  const frames = Number(framesText);

  if (![minutes, seconds, frames].every(Number.isFinite)) {
    return { totalFrames: null, error: '时间数值必须是有限值。' };
  }
  if (seconds >= 60) {
    return { totalFrames: null, error: `秒数必须小于 60，实际为 ${seconds}。` };
  }
  if (frames >= 75) {
    return { totalFrames: null, error: `帧号必须小于 75（75 fps），实际为 ${frames}。` };
  }

  const numericTotal = minutes * 4500 + seconds * 75 + frames;
  if (!Number.isFinite(numericTotal)) {
    return { totalFrames: null, error: '时间换算结果超出有限数值范围。' };
  }

  return {
    totalFrames: BigInt(minutesText) * BigInt(4500) + BigInt(secondsText) * BigInt(75) + BigInt(framesText),
    error: null,
  };
}

function formatNumber(value: number | null): string {
  return value === null ? '—' : String(value).padStart(2, '0');
}

function formatTrack(track: CueTrack): string {
  return track.number === null ? (track.numberText || '?') : formatNumber(track.number);
}

export function parseCueSheet(input: string): CueSheetResult {
  const issues: CueIssue[] = [];
  const files: CueFile[] = [];
  const orphanTracks: CueTrack[] = [];
  let title = '';
  let performer = '';
  let currentFile: CueFile | null = null;
  let currentTrack: CueTrack | null = null;

  const addIssue = (
    severity: CueIssueSeverity,
    code: string,
    lineNumber: number,
    message: string,
  ) => {
    issues.push({ severity, code, lineNumber, message });
  };

  const lines = input.replace(/^\uFEFF/, '').split(/\r?\n/);

  lines.forEach((line, lineIndex) => {
    const lineNumber = lineIndex + 1;
    const tokenized = tokenizeLine(line.trim());
    const tokens = tokenized.tokens;
    const command = tokens[0]?.text.toUpperCase() ?? '';

    if (!command) return;

    if (tokenized.error) {
      if (KNOWN_COMMANDS.has(command)) {
        addIssue('error', 'invalid-line', lineNumber, `${command} 行无法解析：${tokenized.error}`);
      }
      return;
    }

    if (command === 'REM') return;

    if (command === 'FILE') {
      const values = tokens.slice(1);
      let name = '';
      let type = '';

      if (values.length > 0) {
        if (values[0]!.quoted || values.length === 2) {
          name = values[0]!.text;
          type = values[1]?.text ?? '';
        } else if (values.length > 2) {
          type = values[values.length - 1]!.text;
          name = values.slice(0, -1).map((token) => token.text).join(' ');
        } else {
          name = values[0]!.text;
        }
      }

      const missing: string[] = [];
      if (!name) missing.push('文件名');
      if (!type) missing.push('文件类型');
      if (missing.length > 0) {
        addIssue(
          'error',
          'invalid-file',
          lineNumber,
          `FILE 缺少${missing.join('和')}；应为 FILE "文件名" 类型。`,
        );
      }

      currentFile = {
        id: `file-${lineNumber}`,
        name,
        type: type.toUpperCase(),
        title: '',
        performer: '',
        lineNumber,
        tracks: [],
      };
      files.push(currentFile);
      currentTrack = null;
      return;
    }

    if (command === 'TRACK') {
      const numberText = tokens[1]?.text ?? '';
      const type = tokens[2]?.text.toUpperCase() ?? '';
      const number = /^\d{1,3}$/.test(numberText) ? Number(numberText) : null;

      if (!currentFile) {
        addIssue(
          'error',
          'track-without-file',
          lineNumber,
          `TRACK ${numberText || '?'} 之前缺少 FILE；该音轨将作为孤立条目显示。`,
        );
      }
      if (number === null || number < 1 || number > 99) {
        addIssue(
          'error',
          'invalid-track-number',
          lineNumber,
          `TRACK 编号无效：${numberText || '（缺失）'}；必须是 01–99 的整数。`,
        );
      }
      if (!type) {
        addIssue('error', 'missing-track-type', lineNumber, 'TRACK 缺少类型，例如 AUDIO 或 MODE1/2352。');
      }

      const track: CueTrack = {
        id: `track-${lineNumber}`,
        number: number !== null && number >= 1 && number <= 99 ? number : null,
        numberText,
        type,
        title: '',
        performer: '',
        lineNumber,
        fileLine: currentFile?.lineNumber ?? null,
        indexes: [],
      };

      if (currentFile) currentFile.tracks.push(track);
      else orphanTracks.push(track);
      currentTrack = track;
      return;
    }

    if (command === 'INDEX') {
      if (!currentTrack) {
        addIssue('error', 'index-without-track', lineNumber, 'INDEX 之前缺少有效的 TRACK，无法确定所属音轨。');
        return;
      }

      const numberText = tokens[1]?.text ?? '';
      const time = tokens[2]?.text ?? '';
      const parsedNumber = /^\d{1,2}$/.test(numberText) ? Number(numberText) : null;
      const number = parsedNumber !== null && parsedNumber >= 0 && parsedNumber <= 99
        ? parsedNumber
        : null;

      if (number === null) {
        addIssue('error', 'invalid-index-number', lineNumber, `INDEX 编号无效：${numberText || '（缺失）'}；应为 00–99。`);
      }

      const timeCode = parseTimeCode(time);
      if (!time) {
        addIssue('error', 'missing-index-time', lineNumber, 'INDEX 缺少 MM:SS:FF 时间。');
      } else if (timeCode.error) {
        addIssue('error', 'invalid-index-time', lineNumber, `INDEX ${numberText || '?'}：${timeCode.error}`);
      }

      const index: CueIndex = {
        id: `index-${lineNumber}`,
        number,
        numberText,
        time,
        totalFrames: timeCode.totalFrames,
        lineNumber,
      };
      currentTrack.indexes.push(index);

      if (number !== null) {
        const previousNumbers = currentTrack.indexes
          .slice(0, -1)
          .filter((item) => item.number !== null);
        const duplicate = previousNumbers.find((item) => item.number === number);
        if (duplicate) {
          addIssue(
            'error',
            'duplicate-index',
            lineNumber,
            `TRACK ${formatTrack(currentTrack)} 的 INDEX ${formatNumber(number)} 重复；首次出现在第 ${duplicate.lineNumber} 行。`,
          );
        } else {
          const previous = previousNumbers[previousNumbers.length - 1];
          if (previous && previous.number !== null && number < previous.number) {
            addIssue(
              'warning',
              'index-order',
              lineNumber,
              `TRACK ${formatTrack(currentTrack)} 的 INDEX 编号从 ${formatNumber(previous.number)} 倒退至 ${formatNumber(number)}；通常应递增，INDEX 00 若存在应位于 01 前。`,
            );
          }
        }
      }

      if (timeCode.totalFrames !== null) {
        const previousTime = [...currentTrack.indexes]
          .slice(0, -1)
          .reverse()
          .find((item) => item.totalFrames !== null)?.totalFrames;
        if (previousTime != null && timeCode.totalFrames < previousTime) {
          addIssue(
            'warning',
            'time-order',
            lineNumber,
            `TRACK ${formatTrack(currentTrack)} 的索引时间早于同轨前一个有效时间；时间通常应单调不减。`,
          );
        }
      }
      return;
    }

    if (command === 'TITLE' || command === 'PERFORMER') {
      const value = tokens.slice(1).map((token) => token.text).join(' ');
      if (currentTrack) currentTrack[command === 'TITLE' ? 'title' : 'performer'] = value;
      else if (currentFile) currentFile[command === 'TITLE' ? 'title' : 'performer'] = value;
      else if (command === 'TITLE') title = value;
      else performer = value;
    }
  });

  const allTracks = [
    ...files.flatMap((file) => file.tracks),
    ...orphanTracks,
  ];

  for (const track of allTracks) {
    if (track.indexes.length === 0) {
      addIssue(
        'error',
        'missing-index',
        track.lineNumber,
        `TRACK ${formatTrack(track)} 至少需要一个 INDEX（通常为 INDEX 01）。`,
      );
    }
  }

  if (files.length === 0 && orphanTracks.length === 0 && input.trim().length > 0) {
    addIssue('error', 'missing-file', 1, '未找到 FILE；CUE Sheet 至少需要一个 FILE 区块。');
  }

  issues.sort((a, b) => a.lineNumber - b.lineNumber);

  const stats: CueStats = {
    files: files.length,
    tracks: allTracks.length,
    indexes: allTracks.reduce((sum, track) => sum + track.indexes.length, 0),
    errors: issues.filter((issue) => issue.severity === 'error').length,
    warnings: issues.filter((issue) => issue.severity === 'warning').length,
  };

  return { title, performer, files, orphanTracks, issues, stats };
}

export function serializeCueJson(result: CueSheetResult): string {
  return JSON.stringify({
    title: result.title,
    performer: result.performer,
    files: result.files.map((file) => ({
      name: file.name,
      type: file.type,
      title: file.title,
      performer: file.performer,
      lineNumber: file.lineNumber,
      tracks: file.tracks.map((track) => serializeTrack(track)),
    })),
    orphanTracks: result.orphanTracks.map((track) => serializeTrack(track)),
    issues: result.issues,
    stats: result.stats,
  }, null, 2);
}

function serializeTrack(track: CueTrack) {
  return {
    number: track.number,
    type: track.type,
    title: track.title,
    performer: track.performer,
    lineNumber: track.lineNumber,
    fileLine: track.fileLine,
    indexes: track.indexes.map((index) => ({
      number: index.number,
      time: index.time,
      totalFrames: index.totalFrames?.toString() ?? null,
      lineNumber: index.lineNumber,
    })),
  };
}

export function formatCueSummary(result: CueSheetResult): string {
  const lines = [
    'CUE Sheet 解析摘要',
    `专辑：${result.title || '—'}`,
    `表演者：${result.performer || '—'}`,
    `FILE ${result.stats.files} / TRACK ${result.stats.tracks} / INDEX ${result.stats.indexes}`,
    `错误 ${result.stats.errors}，警告 ${result.stats.warnings}`,
  ];

  const appendTrack = (track: CueTrack) => {
    lines.push(
      `  TRACK ${formatTrack(track)} ${track.type || '—'} | ${track.title || '未命名标题'} | ${track.performer || '—'} | 第 ${track.lineNumber} 行`,
    );
    for (const index of track.indexes) {
      lines.push(`    INDEX ${formatNumber(index.number)} ${index.time || '—'} | 第 ${index.lineNumber} 行`);
    }
  };

  for (const file of result.files) {
    lines.push(`FILE ${file.name || '（缺少文件名）'} [${file.type || '—'}] | 第 ${file.lineNumber} 行`);
    for (const track of file.tracks) appendTrack(track);
  }
  for (const track of result.orphanTracks) {
    lines.push('孤立 TRACK（缺少 FILE）');
    appendTrack(track);
  }
  for (const issue of result.issues) {
    lines.push(`${issue.severity === 'error' ? '错误' : '警告'} 第 ${issue.lineNumber} 行：${issue.message}`);
  }

  return lines.join('\n');
}
