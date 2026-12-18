export const DEFAULT_SAMPLE_INPUT = [
  '2026/12/19 06:00:00 [error] 123#0: *456 connect() failed (111: Connection refused) while connecting to upstream, client: 10.0.0.1, server: example.com, request: "GET /a?id=1 HTTP/1.1", upstream: "http://127.0.0.1:8080/a", host: "example.com"',
  '2026/12/19 06:00:02 [error] 123#0: *457 connect() failed (111: Connection refused) while connecting to upstream, client: 10.0.0.8, server: example.com, request: "GET /b?id=2 HTTP/1.1", upstream: "http://127.0.0.1:8081/b", host: "example.com"',
  '2026/12/19 06:01:10 [error] 123#0: *458 open() "/var/www/missing.js" failed (2: No such file or directory), client: 10.0.0.9, server: example.com, request: "GET /missing.js HTTP/1.1", host: "example.com"',
  '2026/12/19 06:02:00 [warn] 123#0: *459 upstream timed out (110: Connection timed out) while reading response header from upstream, client: 10.0.0.10, server: example.com, request: "POST /api HTTP/1.1", upstream: "http://10.0.0.20:8080/api", host: "api.example.com"',
  '2026/12/19 06:02:01 [notice] 123#0: signal process started',
  '    at handleRequest (/srv/app/server.js:10:20)',
].join('\n');
