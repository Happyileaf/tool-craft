export const DEFAULT_SAMPLE_INPUT = `<?xml version="1.0" encoding="UTF-8"?>
<testsuites name="api-suite" time="3.4">
  <testsuite name="math" classname="com.example.MathTests" tests="4" failures="1" errors="1" skipped="1" time="1.9">
    <testcase name="adds numbers" classname="com.example.MathTests" file="src/math.test.ts" time="0.125">
      <system-out>sample secret token: do not export this text</system-out>
    </testcase>
    <testcase name="divides evenly" classname="com.example.MathTests" file="src/math.test.ts" time="0.25">
      <failure message="expected 4 to equal 5" type="AssertionError"><![CDATA[AssertionError: expected 4 to equal 5
    at Context.<anonymous> (src/math.test.ts:18:20)]]></failure>
    </testcase>
    <testcase name="reports invalid input" classname="com.example.MathTests" time="0.5">
      <error message="connect ECONNREFUSED" type="RuntimeError">RuntimeError: connect ECONNREFUSED
    at src/client.ts:42:11</error>
    </testcase>
    <testcase name="legacy behavior" classname="com.example.MathTests" time="0">
      <skipped message="not supported on this platform"/>
    </testcase>
  </testsuite>
  <testsuite name="nested" tests="1" failures="0" errors="0" skipped="0">
    <testsuite name="http" time="1.5">
      <testcase name="health check" classname="com.example.HttpTests" file="src/http.test.ts" time="1.5"/>
    </testsuite>
  </testsuite>
</testsuites>
<?xml version="1.0" encoding="UTF-8"?>
<testsuite name="smoke" tests="1" failures="0" errors="0" skipped="0" time="0.8">
  <testcase name="loads home" classname="com.example.SmokeTests" time="0.8"/>
</testsuite>`;

export const STATUS_LABELS: Record<string, string> = {
  all: "全部状态",
  passed: "通过",
  failed: "失败",
  error: "错误",
  skipped: "跳过",
  unknown: "未知",
};
