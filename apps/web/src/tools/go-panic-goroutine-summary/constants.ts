export const TOOL_SLUG = 'go-panic-goroutine-summary';

export const GOROUTINE_PAGE_SIZE = 20;
export const STACK_GROUP_PAGE_SIZE = 10;

export const SAMPLE_INPUT = `panic: runtime error: invalid memory address or nil pointer dereference
[signal SIGSEGV: segmentation violation code=0x1 addr=0x28 pc=0x48a2c1]

goroutine 18 [running]:
runtime/debug.Stack()
	/usr/local/go/src/runtime/debug/stack.go:26 +0x5e
runtime/debug.PrintStack()
	/usr/local/go/src/runtime/debug/stack.go:18 +0x13
main.(*OrderService).Create(0x0, {0xc000118000, 0x12})
	/srv/app/internal/order/service.go:84 +0x2f1
main.main()
	/srv/app/cmd/server/main.go:37 +0xa5
exit status 2

fatal error: concurrent map writes

goroutine 7 [running]:
runtime.throw({0x9f3a21, 0x15})
	/usr/local/go/src/runtime/panic.go:1067 +0x48
runtime.mapassign_faststr(0x8b3240, 0xc0000a4180, {0x9c2140, 0x6})
	/usr/local/go/src/runtime/map_faststr.go:211 +0x3c5
main.(*Cache).Set(...)
	/srv/app/internal/cache/cache.go:52
main.worker({0x7ffd23, 0x4})
	/srv/app/internal/worker/worker.go:73 +0x85
created by main.startWorkers in goroutine 1
	/srv/app/internal/worker/pool.go:31 +0x2a

goroutine 1 [semacquire, 2 minutes]:
sync.runtime_Semacquire(0xc00009c008?)
	/usr/local/go/src/runtime/sema.go:62 +0x25
sync.WaitGroup.Wait(0xc00009c000)
	/usr/local/go/src/sync/waitgroup.go:116 +0x48
main.startWorkers()
	/srv/app/internal/worker/pool.go:44 +0x9b

goroutine 23 [chan receive]:
main.consume(0xc0000b2000)
	/srv/app/internal/worker/consumer.go:91 +0x3c
created by main.main
	/srv/app/cmd/server/main.go:32 +0x76

goroutine 24 [IO wait]:
internal/poll.runtime_pollWait(0x7f9a4c001800, 0x72)
	/usr/local/go/src/runtime/netpoll.go:351 +0x85
net.(*pollDesc).wait(0xc000126000, 0x72, 0x0)
	/usr/local/go/src/internal/poll/fd_poll_runtime.go:84 +0x27
...additional frames elided...
net/http.(*conn).serve(0xc000120000, {0xa14b20, 0xc0000a6000})
	/usr/local/go/src/net/http/server.go:1948 +0x9d
`;

export const DEFAULT_SAMPLE_INPUT = SAMPLE_INPUT;
