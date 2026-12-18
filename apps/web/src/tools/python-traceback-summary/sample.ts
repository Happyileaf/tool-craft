export const SAMPLE_TRACEBACK = `2026-12-19 10:32:01 INFO worker starting order sync
Traceback (most recent call last):
  File "/srv/orders/sync.py", line 148, in run
    self.sync_order(order_id)
  File "/srv/orders/sync.py", line 96, in sync_order
    receipt = self.payment.charge(order.total)
  File "/srv/orders/payments.py", line 64, in charge
    response = self.client.post("/charges", amount=amount)
ConnectionError: payment gateway timed out after 30s

During handling of the above exception, another exception occurred:

Traceback (most recent call last):
  File "/srv/orders/sync.py", line 148, in run
    self.sync_order(order_id)
  File "/srv/orders/sync.py", line 101, in sync_order
    raise PaymentError("charge failed")
PaymentError: charge failed

The above exception was the direct cause of the following exception:

Traceback (most recent call last):
  File "/srv/orders/worker.py", line 77, in handle
    sync_order(order_id)
  File "/srv/orders/sync.py", line 112, in sync_order
    raise OrderSyncError(f"unable to sync {order_id}") from exc
OrderSyncError: unable to sync ord-42
  order_id=ord-42
  retryable=true
2026-12-19 10:32:02 ERROR worker stopped`;

export const SAMPLE_INPUT = SAMPLE_TRACEBACK;
