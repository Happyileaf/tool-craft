export const SAMPLE_CONFLICT_INPUT = `### file: src/checkout.ts
function calculateTotal(items: number[]) {
<<<<<<< HEAD
  return items.reduce((sum, item) => sum + item, 0);
=======
  const subtotal = items.reduce((sum, item) => sum + item, 0);
  return Math.max(0, subtotal - discount);
>>>>>>> feature/discount
}

### file: src/unfinished.ts
<<<<<<< origin/main
const enableRetry = true;
=======
const enableRetry = false;

### file: README.md
# 结算模块

普通正文不会被修改，扫描器也不会自动解决冲突。
`;

export const FILE_FORMAT_PLACEHOLDER = `可选：每个文件块前使用一行 ### file: src/example.ts
<<<<<<< HEAD
当前分支内容
=======
传入分支内容
>>>>>>> feature/example

### file: src/another.ts
没有冲突的文件内容

只有一个文件时，也可以直接粘贴源码，不写 ### file: 头。`;
