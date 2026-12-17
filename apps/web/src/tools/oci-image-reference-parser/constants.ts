/** 工具默认展示的镜像引用样例。 */
export const DEFAULT_IMAGE_REFERENCE = 'nginx:1.27-alpine';

/** 页面中关于默认补全规则的简短说明。 */
export const NORMALIZATION_HINT =
  '未写 registry 时使用 docker.io；Docker Hub 单段 repository 自动补 library；无 tag 且无 digest 时补 :latest。';
