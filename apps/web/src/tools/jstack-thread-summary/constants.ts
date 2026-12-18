import { THREAD_STATE_ORDER } from './utils/types';
import type { ParseLimits, ThreadState } from './utils/types';

export const JSTACK_LIMITS: ParseLimits = {
  maxInputChars: 2_000_000,
  maxThreads: 2_000,
  maxFramesPerThread: 200,
  maxPreambleLines: 80,
  maxFrameChars: 2_000,
};

export const MAX_RENDERED_THREADS = 500;
export const THREAD_PAGE_SIZE = 20;
export const PARSE_DEBOUNCE_MS = 160;

export const STATE_ORDER: ThreadState[] = [...THREAD_STATE_ORDER];

export const STATE_COLORS: Record<ThreadState, string> = {
  NEW: 'blue',
  RUNNABLE: 'green',
  BLOCKED: 'red',
  WAITING: 'orange',
  TIMED_WAITING: 'gold',
  TERMINATED: 'default',
  UNKNOWN: 'default',
};

export const DEFAULT_FILTERS = {
  query: '',
  state: 'all',
  lock: 'all',
} as const;

export const SAMPLE_JSTACK_DUMP = `2026-12-19 10:15:32
Full thread dump OpenJDK 64-Bit Server VM (21.0.5+11-LTS mixed mode, sharing):

"main" #1 prio=5 os_prio=0 cpu=184.21ms elapsed=42.18s tid=0x00007f8c24012000 nid=0x1a03 waiting on condition  [0x00007f8c28afe000]
   java.lang.Thread.State: TIMED_WAITING (sleeping)
        at java.lang.Thread.sleep0(java.base@21.0.5/Native Method)
        at java.lang.Thread.sleep(java.base@21.0.5/Thread.java:509)
        at com.example.bootstrap.Application.main(Application.java:42)

"http-nio-8080-exec-1" #24 daemon prio=5 os_prio=0 cpu=92.41ms elapsed=38.02s tid=0x00007f8bdc021800 nid=0x1a21 waiting for monitor entry  [0x00007f8bb3ffe000]
   java.lang.Thread.State: BLOCKED (on object monitor)
        at com.example.inventory.StockService.reserve(StockService.java:87)
        - waiting to lock <0x00000000d6c4a010> (a com.example.inventory.StockLock)
        at com.example.web.OrderController.create(OrderController.java:64)
        - locked <0x00000000d6c4a028> (a com.example.order.OrderRequest)
        at jdk.internal.reflect.DirectMethodHandleAccessor.invoke(java.base@21.0.5/DirectMethodHandleAccessor.java:103)
        at java.lang.reflect.Method.invoke(java.base@21.0.5/Method.java:580)

"http-nio-8080-exec-2" #25 daemon prio=5 os_prio=0 cpu=71.08ms elapsed=37.96s tid=0x00007f8bdc023000 nid=0x1a22 waiting on condition  [0x00007f8bb2ffd000]
   java.lang.Thread.State: WAITING (parking)
        at jdk.internal.misc.Unsafe.park(java.base@21.0.5/Native Method)
        - parking to wait for  <0x00000000d6c4a100> (a java.util.concurrent.locks.AbstractQueuedSynchronizer$ConditionObject)
        at java.util.concurrent.locks.LockSupport.park(java.base@21.0.5/LockSupport.java:371)
        at java.util.concurrent.LinkedBlockingQueue.take(java.base@21.0.5/LinkedBlockingQueue.java:435)
        at com.example.worker.JobConsumer.takeJob(JobConsumer.java:51)

"http-nio-8080-exec-3" #26 daemon prio=5 os_prio=0 cpu=156.73ms elapsed=37.91s tid=0x00007f8bdc024800 nid=0x1a23 runnable  [0x00007f8bb1ffc000]
   java.lang.Thread.State: RUNNABLE
        at java.net.SocketInputStream.socketRead0(java.base@21.0.5/Native Method)
        at java.net.SocketInputStream.read(java.base@21.0.5/SocketInputStream.java:175)
        at com.example.payment.GatewayClient.readResponse(GatewayClient.java:118)
        - locked <0x00000000d6c4a200> (a java.net.SocketInputStream)

"Finalizer" #3 daemon prio=8 os_prio=0 cpu=1.24ms elapsed=42.16s tid=0x00007f8c2401d000 nid=0x1a0a in Object.wait()  [0x00007f8c13ffe000]
   java.lang.Thread.State: WAITING (on object monitor)
        at java.lang.Object.wait0(java.base@21.0.5/Native Method)
        - waiting on <0x00000000d6c4a300> (a java.lang.ref.ReferenceQueue$Lock)
        at java.lang.Object.wait(java.base@21.0.5/Object.java:366)
        at java.lang.ref.ReferenceQueue.remove(java.base@21.0.5/ReferenceQueue.java:149)
        - locked <0x00000000d6c4a300> (a java.lang.ref.ReferenceQueue$Lock)
        at java.lang.ref.Finalizer$FinalizerThread.run(java.base@21.0.5/Finalizer.java:229)

"Reference Handler" #2 daemon prio=10 os_prio=0 cpu=3.18ms elapsed=42.17s tid=0x00007f8c2401b000 nid=0x1a09 waiting on condition  [0x00007f8c14ffe000]
   java.lang.Thread.State: RUNNABLE
        at java.lang.ref.Reference.waitForReferencePendingList(java.base@21.0.5/Native Method)
        at java.lang.ref.Reference.processPendingReferences(java.base@21.0.5/Reference.java:246)
        at java.lang.ref.Reference$ReferenceHandler.run(java.base@21.0.5/Reference.java:208)

"Notification Thread" #16 daemon prio=9 os_prio=0 cpu=0.42ms elapsed=42.09s tid=0x00007f8c240b1000 nid=0x1a17 runnable  [0x0000000000000000]
   java.lang.Thread.State: RUNNABLE
        at sun.management.NotificationBuffer$NotificationThread.run(java.management@21.0.5/NotificationBuffer.java:461)

"VM Thread" os_prio=0 cpu=24.88ms elapsed=42.18s tid=0x00007f8c24031000 nid=0x1a08 runnable

"GC Thread#0" os_prio=0 cpu=18.06ms elapsed=42.18s tid=0x00007f8c24040000 nid=0x1a07 runnable

JNI global refs: 24, weak refs: 0
`;

export const SAMPLE_JCMD_PRINT = `14321:
2026-12-19T10:16:02.412+0800
Full thread dump OpenJDK 64-Bit Server VM (17.0.13+11-LTS mixed mode, sharing):

"pool-2-thread-1" #18 prio=5 os_prio=0 cpu=12.80ms elapsed=61.30s tid=0x00007f1a0c019000 nid=0x3c21 waiting on condition  [0x00007f19d4ffe000]
   java.lang.Thread.State: TIMED_WAITING (parking)
        at jdk.internal.misc.Unsafe.park(java.base@17.0.13/Native Method)
        - parking to wait for  <0x00000000c2b10000> (a java.util.concurrent.locks.AbstractQueuedSynchronizer$ConditionObject)
        at java.util.concurrent.locks.LockSupport.parkNanos(java.base@17.0.13/LockSupport.java:252)
        at java.util.concurrent.ThreadPoolExecutor$Worker.run(java.base@17.0.13/ThreadPoolExecutor.java:628)

"pool-2-thread-2" #19 prio=5 os_prio=0 cpu=9.44ms elapsed=61.29s tid=0x00007f1a0c01a800 nid=0x3c22 waiting for monitor entry  [0x00007f19d3ffd000]
   java.lang.Thread.State: BLOCKED (on object monitor)
        at com.example.cache.LocalCache.put(LocalCache.java:73)
        - waiting to lock <0x00000000c2b10100> (a java.util.LinkedHashMap)
        at com.example.cache.CacheWarmer.run(CacheWarmer.java:36)
`;

export const DEFAULT_SAMPLE_INPUT = SAMPLE_JSTACK_DUMP;
