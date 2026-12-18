export const DEFAULT_LANGUAGE_ENTRIES = [
  {
    language: 'zh-CN',
    json: JSON.stringify(
      {
        'app.welcome': '欢迎回来，{name}',
        'app.items': '共 %d 项',
        'app.positioned': '用户 %1$s 打开了 %2$s',
        'app.double': '{{count}} 条通知',
        'app.empty': '',
        'app.onlyZh': '仅中文存在',
        'app.escaped': String.raw`转义示例：\{name}；JSON：{"demo":true}`,
      },
      null,
      2,
    ),
  },
  {
    language: 'en',
    json: JSON.stringify(
      {
        'app.welcome': 'Welcome back, {name}',
        'app.items': '%s items',
        'app.positioned': '%2$s opened by %1$s',
        'app.double': '{{count}} notifications',
        'app.empty': '',
        'app.extra': 'English only',
        'app.escaped': String.raw`Escaped: \{name}; JSON: {"demo":true}`,
      },
      null,
      2,
    ),
  },
] as const;
