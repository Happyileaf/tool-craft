/** 默认部署者地址（零地址，对应 EIP-1014 官方案例） */
export const DEFAULT_DEPLOYER = '0x' + '0'.repeat(40);

/** 默认 salt（32 字节零值的十六进制） */
export const DEFAULT_SALT = '0x' + '0'.repeat(64);

/** 默认 initcode（单字节 0x00，对应 EIP-1014 官方例 0） */
export const DEFAULT_INIT_CODE = '0x00';
