export const SAMPLE_HTTP = `@host = api.example.com
@protocol = https
@token = replace-with-local-token
@tenant = demo

#// 请求名称写在 ### 之后；变量值默认隐藏。
### List projects
GET {{protocol}}://{{host}}/v1/projects?limit=20
Accept: application/json
Authorization: Bearer {{token}}
X-Trace-Id: {{$uuid}}

### Create project
@requestId = local-create-001
POST {{protocol}}://{{host}}/v1/projects HTTP/1.1
Content-Type: application/json
Authorization: Bearer {{token}}
Idempotency-Key: {{$guid}}

{
  "tenant": "{{tenant}}",
  "requestId": "{{requestId}}",
  "createdAt": "{{$isoTimestamp}}"
}

> {%
  // 此脚本不会执行，其中的 {{ignoredScriptVariable}} 也不会计入引用。
  client.test("created", function () {});
%}

### Get missing project
GET {{protocol}}://{{host}}/v1/projects/{{projectId}}
Accept: application/json

### Health check
GET https://{{host}}/health?probe={{$randomInt}}`;

export const SAMPLE_ISSUES_HTTP = `@host = api.example.com
@host = api.example.org

### Empty section
### Missing request line
@token = local-only
### Unknown method and bad URL
FETCH https:///invalid-host
### Malformed request line
GET
### Valid request
GET https://{{host}}/v1/items/{{itemId}}
X-Trace: {{$timestamp}}`;
