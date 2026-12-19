export const DEFAULT_PAGE_SIZE = 10;

export const SAMPLE_HOSTS_INPUT = `# hosts 示例：空行、整行注释和映射后的行内注释会被忽略
127.0.0.1 localhost
127.0.0.1 localhost.localdomain localhost # 行内注释
::1 localhost ip6-localhost
192.168.1.10 api.example.test
192.168.1.11 api.example.test api # 同一主机名的多地址仅作中性提示
192.168.1.10 api.example.test # 重复 IP + 主机名，也是完全重复映射
192.168.1.10 api.example.test # 再次出现完全重复映射（与第 7 行相同）
300.168.1.10 bad-ip.example.test
10.0.0.01 leading-zero.example.test
192.168.1.20
192.168.1.30 bad_host.example.test -bad.example.test example..test valid.example.test.
2001:0db8:0:0::1 ipv6.example.test
2001:db8::1 ipv6.example.test # 规范化后与上一行地址相同`;
