import type { InstructionCategory, SortOrder } from './utils/dockerHistory';

/** registry 可直接复用此默认样例；它只包含合法 JSON Lines，可粘贴后立即分析。 */
export const DEFAULT_SAMPLE_INPUT = `{"CreatedAt":"2026-12-18 10:00:00 +0800 CST","CreatedBy":"/bin/sh -c #(nop)  CMD [\\"node\\" \\"server.js\\"]","Created":1766023200,"ID":"sha256:cmd0001","Size":"0B","Comment":"buildkit.dockerfile.v0","Tags":["demo-web:1.0"]}
{"CreatedAt":"2026-12-18 09:59:30 +0800 CST","CreatedBy":"COPY dist /app # buildkit","Created":1766023170,"ID":"sha256:copy0002","Size":"4.2MB","Comment":"buildkit.dockerfile.v0","Tags":[]}
{"CreatedAt":"2026-12-18 09:59:00 +0800 CST","CreatedBy":"RUN /bin/sh -c npm ci --omit=dev # buildkit","Created":1766023140,"ID":"sha256:run0003","Size":"18.6MB","Comment":"buildkit.dockerfile.v0","Tags":[]}
{"CreatedAt":"2026-12-18 09:58:30 +0800 CST","CreatedBy":"WORKDIR /app","Created":1766023110,"ID":"sha256:work0004","Size":"0B","Comment":"buildkit.dockerfile.v0","Tags":[]}
{"CreatedAt":"2026-12-18 09:58:00 +0800 CST","CreatedBy":"/bin/sh -c #(nop)  ENV NODE_ENV=production","Created":1766023080,"ID":"sha256:env0005","Size":"0B","Comment":"buildkit.dockerfile.v0","Tags":[]}
{"CreatedAt":"2026-12-18 09:57:30 +0800 CST","CreatedBy":"RUN apt-get update && apt-get install -y curl && rm -rf /var/lib/apt/lists/*","Created":1766023050,"ID":"sha256:run0006","Size":"45.6kB","Comment":"","Tags":[]}
{"CreatedAt":"2026-12-18 09:57:00 +0800 CST","CreatedBy":"ADD file:7d8f9c in / ","Created":1766023020,"ID":"sha256:base0007","Size":"31.7MB","Comment":"","Tags":[]}
{"CreatedAt":"2026-12-18 09:56:30 +0800 CST","CreatedBy":"","Created":1766022990,"ID":"sha256:empty0008","Size":"1.23MB","Comment":"legacy history without CreatedBy","Tags":[]}`;

export const DOCKER_HISTORY_COMMAND =
  "docker history --no-trunc --format '{{json .}}' IMAGE_NAME";

export const CATEGORY_LABELS: Record<InstructionCategory, string> = {
  base: 'FROM / 基础层',
  run: 'RUN',
  copyAdd: 'COPY / ADD',
  workdir: 'WORKDIR',
  env: 'ENV',
  cmdEntrypoint: 'CMD / ENTRYPOINT',
  other: '其他 / 未知',
};

export const CATEGORY_COLORS: Record<InstructionCategory, string> = {
  base: 'gold',
  run: 'blue',
  copyAdd: 'cyan',
  workdir: 'purple',
  env: 'geekblue',
  cmdEntrypoint: 'green',
  other: 'default',
};

export const SORT_OPTIONS: Array<{ value: SortOrder; label: string }> = [
  { value: 'sizeDesc', label: 'Size：从大到小' },
  { value: 'sizeAsc', label: 'Size：从小到大' },
  { value: 'original', label: '原始历史顺序' },
  { value: 'createdAtDesc', label: '创建时间：新 → 旧' },
  { value: 'createdAtAsc', label: '创建时间：旧 → 新' },
];

export const CSV_FILE_NAME = 'docker-image-history.csv';
export const JSON_FILE_NAME = 'docker-image-history.json';
export const INPUT_ROWS = 10;
export const TABLE_PAGE_SIZE = 10;
