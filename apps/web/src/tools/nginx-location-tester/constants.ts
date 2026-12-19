/** 调试器默认配置：仅包含同一 server 内的 location 块。 */
export const DEFAULT_LOCATION_CONFIG = String.raw`# 只粘贴 location 块，不要带 server { } 外壳
location = /health {
  return 200 "ok\n";
}

location /api/ {
  proxy_pass http://127.0.0.1:8080;
}

location ^~ /assets/ {
  expires 7d;
}

location /static/ {
  root /var/www;
}

# 正则按配置顺序检查，首个命中生效
location ~ \.js$ {
  add_header Cache-Control "no-cache";
}

location ~* \.(png|jpg|jpeg|gif|svg|webp)$ {
  expires 1d;
}`;

/** 默认请求路径，演示 query 不参与 location 匹配及首个正则命中。 */
export const DEFAULT_REQUEST_PATH = "/static/app.js?version=2026";

/** 可快速切换的验收路径。 */
export const EXAMPLE_REQUEST_PATHS = [
  "/health?from=status",
  "/assets/app.js",
  "/images/logo.PNG",
  "/api/users/42",
  "/missing",
];
