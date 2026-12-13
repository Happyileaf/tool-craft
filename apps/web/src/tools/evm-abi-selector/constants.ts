/** EVM ABI 选择器工具的常量与默认值 */

export type AbiMode = 'single' | 'abi-json' | 'lookup';

export type SignatureKind = 'function' | 'event' | 'error';

export const DEFAULT_SINGLE_SIGNATURE = 'transfer(address,uint256)';

export const DEFAULT_ABI = JSON.stringify(
  [
    {
      type: 'function',
      name: 'transfer',
      stateMutability: 'nonpayable',
      inputs: [
        { name: 'to', type: 'address' },
        { name: 'value', type: 'uint256' },
      ],
    },
    {
      type: 'function',
      name: 'balanceOf',
      stateMutability: 'view',
      inputs: [{ name: 'owner', type: 'address' }],
    },
    {
      type: 'event',
      name: 'Transfer',
      anonymous: false,
      inputs: [
        { name: 'from', type: 'address', indexed: true },
        { name: 'to', type: 'address', indexed: true },
        { name: 'value', type: 'uint256', indexed: false },
      ],
    },
  ],
  null,
  2,
);

export const KIND_OPTIONS: { label: string; value: SignatureKind }[] = [
  { label: '函数 Function（取前 4 字节 selector）', value: 'function' },
  { label: '事件 Event（完整 32 字节 Topic0）', value: 'event' },
  { label: '自定义 Error（取前 4 字节 selector）', value: 'error' },
];
