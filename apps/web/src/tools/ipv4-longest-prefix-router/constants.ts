export const DEFAULT_ROUTE_TABLE = `# 目的前缀 下一跳 接口 管理距离
0.0.0.0/0 192.168.1.1 eth0 1
10.0.0.0/8 10.0.0.1 eth1 10
10.20.0.0/16 10.20.0.1 eth2 20
10.20.30.0/24 10.20.30.1 eth3 1
10.20.30.0/24 10.20.30.254 eth4 50`;

export const DEFAULT_DESTINATION = '10.20.30.40';
