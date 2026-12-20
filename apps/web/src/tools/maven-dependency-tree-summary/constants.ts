/** 可直接用于演示多模块、冲突、重复、版本托管、classifier 与 scope 的完整输出。 */
export const SAMPLE_INPUT = `[INFO] Scanning for projects...
[INFO]
[INFO] --------------------< com.example:demo-app >---------------------
[INFO] Building demo-app 1.0.0
[INFO] --- maven-dependency-plugin:3.8.1:tree (default-cli) @ demo-app ---
[INFO] com.example:demo-app:jar:1.0.0
[INFO] +- org.example:web:jar:2.0.0:compile
[INFO] |  +- org.example:core:jar:1.0.0:compile
[INFO] |  |  \\- org.example:util:jar:1.0.0:compile
[INFO] |  \\- org.example:logging:jar:1.2.0:compile
[INFO] +- org.example:core:jar:1.0.0:compile
[INFO] +- org.example:logging:jar:1.1.0:runtime (omitted for conflict with 1.2.0)
[INFO] +- org.example:json:jar:1.0.0:compile (version managed from 0.9.0)
[INFO] |  \\- org.example:util:jar:0.9.0:compile (omitted for conflict with 1.0.0)
[INFO] +- org.example:legacy:jar:1.0.0:compile
[INFO] |  \\- org.example:logging:jar:1.0.0:compile (omitted for duplicate)
[INFO] +- org.example:optional-lib:jar:1.0.0:compile (optional)
[INFO] \\- org.example:classified:jar:tests:1.0.0:test
[INFO]
[INFO] -------------------< com.example:demo-worker >-------------------
[INFO] Building demo-worker 2.0.0
[INFO] --- maven-dependency-plugin:3.8.1:tree (default-cli) @ demo-worker ---
[INFO] com.example:demo-worker:jar:2.0.0
[INFO] +- org.example:core:jar:2.0.0:compile
[INFO] |  \\- org.example:util:jar:2.0.0:compile (version managed from 1.5.0)
[INFO] \\- org.example:logging:jar:1.2.0:compile (scope changed from runtime to compile)
[INFO]
[INFO] Reactor Summary for demo 1.0.0:
[INFO] demo-app ........................................ SUCCESS
[INFO] demo-worker ..................................... SUCCESS
[INFO] BUILD SUCCESS`;
