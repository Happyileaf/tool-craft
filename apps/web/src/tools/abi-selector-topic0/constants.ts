import type { SignatureMode } from './utils/abi';

export const DEFAULT_SIGNATURES = [
  'transfer(address,uint256)',
  'Transfer(address,address,uint256)',
].join('\n');

export const SAMPLE_ABI = JSON.stringify(
  [
    {
      type: 'function',
      name: 'approve',
      inputs: [
        { name: 'spender', type: 'address' },
        { name: 'amount', type: 'uint256' },
      ],
    },
    {
      type: 'event',
      name: 'Approval',
      inputs: [
        { name: 'owner', type: 'address', indexed: true },
        { name: 'spender', type: 'address', indexed: true },
        { name: 'value', type: 'uint256', indexed: false },
      ],
    },
  ],
  null,
  2,
);

export const SIGNATURE_MODE_OPTIONS: ReadonlyArray<{
  value: SignatureMode;
  label: string;
}> = [
  { value: 'auto', label: '自动识别' },
  { value: 'function', label: '函数' },
  { value: 'event', label: '事件' },
];

export const SIGNATURE_PLACEHOLDER = [
  '每行一个规范签名，例如：',
  'transfer(address,uint256)',
  'Transfer(address,address,uint256)',
  '也可显式写成 function transfer(...) 或 event Transfer(...)',
].join('\n');

export const ABI_PLACEHOLDER = '可选：粘贴函数和事件 ABI 对象数组，例如 [{ "type": "function", ... }]';
