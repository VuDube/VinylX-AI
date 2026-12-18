import type { SseEvent } from '../../shared/types';

const encoder = new TextEncoder();

export function encodeSse(evt: SseEvent): Uint8Array {
  return encoder.encode(`data: ${JSON.stringify(evt)}\n\n`);
}

export function createSseStream(
  handler: (emit: (evt: SseEvent) => void) => Promise<void>,
  heartbeatMs = 5000,
): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const timer = setInterval(() => {
        if (!closed) {
          controller.enqueue(encoder.encode(': heartbeat\n\n'));
        }
      }, heartbeatMs);

      const emit = (evt: SseEvent) => {
        if (!closed) {
          controller.enqueue(encodeSse(evt));
        }
      };

      try {
        await handler(emit);
      } catch {
        emit({
          type: 'error',
          message: 'Busy right now — try again in a few seconds.',
        });
      } finally {
        closed = true;
        clearInterval(timer);
        try {
          controller.close();
        } catch {
          // Stream already closed
        }
      }
    },
  });
}
