/** 示例使用真实 `{{json .}}` 字段形状；history 通常按最新层在前输出。 */
export const SAMPLE_HISTORY = [
  {
    ID: 'sha256:9f2c1d7e4a6b',
    CreatedBy: '/bin/sh -c #(nop) CMD ["node" "server.js"]',
    Size: '0B',
    Created: '2026-12-18T09:30:00.123456789Z',
    Comment: '',
    Tags: ['registry.example.com/web:2.4.0'],
  },
  {
    ID: 'sha256:7a19c4d2e8f0',
    CreatedBy: '/bin/sh -c #(nop) ENV NODE_ENV=production PORT=3000',
    Size: '0B',
    Created: '2026-12-18T09:29:58.987654321Z',
    Comment: '',
  },
  {
    ID: 'sha256:3d8b6f0a2c41',
    CreatedBy: '/bin/sh -c #(nop) WORKDIR /app',
    Size: '0B',
    Created: '2026-12-18T09:29:57.500000000Z',
    Comment: '',
  },
  {
    ID: 'sha256:b6e0a41c9d27',
    CreatedBy: '/bin/sh -c #(nop) COPY --from=build /app/dist ./dist # build output',
    Size: '12.3MB',
    Created: '2026-12-18T09:29:55.000000000Z',
    Comment: 'multi-stage copy',
  },
  {
    ID: 'sha256:c4f72b8e19a6',
    CreatedBy: '/bin/sh -c npm ci --omit=dev && npm cache clean --force',
    Size: '48.7MB',
    Created: '2026-12-18T09:28:41.000000000Z',
    Comment: '',
  },
  {
    ID: 'sha256:e5a1d9037bf2',
    CreatedBy: '/bin/sh -c #(nop) ADD packages/cert.pem /usr/local/share/ca-certificates/',
    Size: '4.1kB',
    Created: '2026-12-18T09:28:20.000000000Z',
    Comment: '',
  },
  {
    ID: 'sha256:1f6c2a8d0e53',
    CreatedBy: '/bin/sh -c apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*',
    Size: '21.6MB',
    Created: '2026-12-18T09:27:02.000000000Z',
    Comment: '',
  },
  {
    ID: 'sha256:8b3d5f7a9c10',
    CreatedBy: '/bin/sh -c #(nop) ENV PATH=/usr/local/bin:$PATH',
    Size: '0B',
    Created: '2026-12-18T09:26:50.000000000Z',
    Comment: '',
  },
  {
    ID: '<missing>',
    CreatedBy: '/bin/sh -c #(nop) ADD file:abcdef in / ',
    Size: '78.4MB',
    Created: '2026-12-10T08:00:00.000000000Z',
    Comment: 'base image layer',
  },
]
  .map((record) => JSON.stringify(record))
  .join('\n');
