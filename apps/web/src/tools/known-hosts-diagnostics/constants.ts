import type { DiagnosticSeverity, RecordSeverity } from './utils/knownHosts';

/** 打开 known_hosts 文件时的大小上限：2 MiB。 */
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

/** 诊断表格每页默认行数。 */
export const DEFAULT_PAGE_SIZE = 10;

/** 与注册表 defaultSampleInput 保持一致的内置示例。 */
export const DEFAULT_SAMPLE_INPUT = `# OpenSSH known_hosts 诊断示例：注释行和空行会被忽略

example.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIF2d+G0hRw+2gHpUzsYJLiT+BmA1nEU4IPIR+BP6NSmT 运维备注 可以包含空格
example.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIF2d+G0hRw+2gHpUzsYJLiT+BmA1nEU4IPIR+BP6NSmT 完全重复的公钥
example.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIF2d+G0hRw+2gHpUzsYJLiT+BmA1nEU4IPIR+BP6NSmU 同 host+type 的另一把公钥
example.com ecdsa-sha2-nistp256 AAAAE2VjZHNhLXNoYTItbmlzdHAyNTYAAAAIbmlzdHAyNTYAAABBBKzUZ+JGdulqK99vZ6c+RqTJIteoyfC1sKd873lTXBt5TnBMD07tUMQVYltMH/Qn8wFAotrBbvZ5/JTFTbnqkPQ= 同主机的另一种密钥类型
[db.example.com]:2222,!internal.example.com ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABAQDM5YfnWMi0NxRYpbUDst0FHDJf6CpJE0L5iEFlw43ndQMLT+EEyadXqt5CAOuOTetnkhUBwoAhbNz4OFCWSe5BVsgBQUA/GAY7eBDXoqPxdnFYy4Uu05vXpb9MwWa7bl0s1ZRWT9PQ3VFHbLZddN1QGYmA9GPr0jdqs0ffRBXhmzpX2ktCyezbnuqrndEA1l9NCfvR71CmGoVbK4qSbcJn7TaNZ7az60SLRmfFXyInd+4Fv0/+OinrnMl0VkC9crGpM3Fjs5JI2syUYbsRVJ1/ZQTs8vWcXQ+CjdGUboWm2s2bUSFTFWmeTouNQpVS9/c9ub2tUhPUQIVzSy3sHdKf 非标准端口与排除模式
broken.example.net ssh-ed25519 AAAA!!! invalid-base64
missing-key.example.net ssh-ed25519
|1|fGhzaGVkU2FsdA==|hashedHostDigest ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIF2d+G0hRw+2gHpUzsYJLiT+BmA1nEU4IPIR+BP6NSmT hashed host 跳过主机分组
@cert-authority *.example.org ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIF2d+G0hRw+2gHpUzsYJLiT+BmA1nEU4IPIR+BP6NSmT 证书权威行仅检查字段与编码
@revoked revoked.example.org ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIF2d+G0hRw+2gHpUzsYJLiT+BmA1nEU4IPIR+BP6NSmT revoked 行跳过主机分组`;

export const SEVERITY_LABELS: Record<RecordSeverity, string> = {
  error: '错误',
  warning: '警告',
  info: '提示',
  ok: '正常',
};

export const ISSUE_SEVERITY_LABELS: Record<DiagnosticSeverity, string> = {
  error: '错误',
  warning: '警告',
  info: '提示',
};
