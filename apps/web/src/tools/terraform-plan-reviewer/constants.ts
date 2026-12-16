import type { ActionCategory, ChangeStatus } from './utils/plan';

export const DEFAULT_SAMPLE_INPUT = `{
  "format_version": "1.2",
  "terraform_version": "1.9.8",
  "resource_changes": [
    {
      "address": "aws_instance.web",
      "module_address": "",
      "mode": "managed",
      "name": "web",
      "type": "aws_instance",
      "provider_name": "registry.terraform.io/hashicorp/aws",
      "change": {
        "actions": ["update"],
        "before": {
          "ami": "ami-0123456789",
          "instance_type": "t3.micro",
          "tags": { "Name": "web", "Env": "dev" }
        },
        "after": {
          "ami": "ami-0123456789",
          "instance_type": "t3.small",
          "tags": { "Env": "dev", "Name": "web" }
        }
      }
    },
    {
      "address": "aws_s3_bucket.logs",
      "module_address": "module.storage",
      "mode": "managed",
      "name": "logs",
      "type": "aws_s3_bucket",
      "provider_name": "registry.terraform.io/hashicorp/aws",
      "change": {
        "actions": ["create"],
        "before": null,
        "after": { "bucket": "demo-logs", "acl": "private" }
      }
    },
    {
      "address": "aws_db_instance.old",
      "module_address": "module.database",
      "mode": "managed",
      "name": "old",
      "type": "aws_db_instance",
      "provider_name": "registry.terraform.io/hashicorp/aws",
      "change": {
        "actions": ["delete"],
        "before": { "identifier": "demo-old", "instance_class": "db.t3.micro" },
        "after": null
      }
    },
    {
      "address": "aws_instance.legacy",
      "module_address": "",
      "mode": "managed",
      "name": "legacy",
      "type": "aws_instance",
      "provider_name": "registry.terraform.io/hashicorp/aws",
      "change": {
        "actions": ["delete", "create"],
        "before": { "ami": "ami-old", "user_data": "old-config" },
        "after": { "ami": "ami-new", "user_data": "new-config" }
      }
    },
    {
      "address": "aws_security_group.web",
      "module_address": "module.network",
      "mode": "managed",
      "name": "web",
      "type": "aws_security_group",
      "provider_name": "registry.terraform.io/hashicorp/aws",
      "change": {
        "actions": ["no-op"],
        "before": { "name": "demo-web", "description": "web" },
        "after": { "name": "demo-web", "description": "web" }
      }
    }
  ]
}`;

export const ACTION_META: Record<
  ActionCategory,
  { label: string; color: string }
> = {
  create: { label: '创建', color: 'green' },
  update: { label: '更新', color: 'blue' },
  delete: { label: '删除', color: 'red' },
  replace: { label: '替换', color: 'volcano' },
  'no-op': { label: '无操作', color: 'default' },
  read: { label: '读取', color: 'cyan' },
  other: { label: '其他', color: 'purple' },
};

export const ACTION_OPTIONS = [
  { value: 'all', label: '全部动作' },
  ...(Object.keys(ACTION_META) as ActionCategory[]).map((value) => ({
    value,
    label: ACTION_META[value].label,
  })),
];

export const CHANGE_STATUS_META: Record<
  ChangeStatus,
  { label: string; color: string }
> = {
  added: { label: '新增', color: 'green' },
  changed: { label: '修改', color: 'orange' },
  removed: { label: '删除', color: 'red' },
};

export const SENSITIVE_HINT =
  '计划值可能含敏感信息；本工具不展示属性值，地址等元数据仍需谨慎分享。导出仅含元数据与变更键名，不含 before/after 属性值。';
