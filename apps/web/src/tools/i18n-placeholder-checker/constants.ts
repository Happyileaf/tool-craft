export const TOOL_ID = "20261219022653";
export const TOOL_SLUG = "i18n-placeholder-checker";
export const TOOL_NAME_ZH = "扁平多语言消息占位符一致性检查器";
export const TOOL_NAME_EN = "Flat i18n Placeholder Checker";

/** 供注册元数据 defaultSampleInput 使用的基准 JSON 字符串。 */
export const DEFAULT_SAMPLE_INPUT = JSON.stringify(
  {
    "messages.welcome": "Welcome, {name}!",
    "messages.summary": "{count} items in {{workspace}}",
    "messages.progress": "Progress: %d%%",
    "messages.score": "%1$s scored %2$d points",
  },
  null,
  2,
);

export const DEFAULT_ZH_CN_SAMPLE = JSON.stringify(
  {
    "messages.welcome": "欢迎，{name}！",
    "messages.summary": "{count} 个项目，位于 {workspace}",
    "messages.progress": "进度：%s%%",
    "messages.score": "%2$d 分，玩家 %1$s",
  },
  null,
  2,
);

export const LANGUAGE_SUGGESTIONS = [
  "fr-FR",
  "de-DE",
  "es-ES",
  "ja-JP",
  "ko-KR",
  "pt-BR",
  "ru-RU",
  "it-IT",
];
