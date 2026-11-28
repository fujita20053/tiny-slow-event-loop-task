# tiny-slow-event-loop-task

Wraps `setImmediate` and `setTimeout` to measure how long each callback actually runs, and reports callbacks that exceed a threshold so you can find blocking hotspots in the event loop.

## Usage

```js
import { SlowTaskDetector } from 'tiny-slow-event-loop-task';

const detector = new SlowTaskDetector({
  threshold: 50, // milliseconds
  onSlow: (report) => {
    console.warn(`slow ${report.kind} task: ${report.duration}ms`);
  },
});

detector.setImmediate(() => {
  // synchronous work that might block the loop
});

detector.setTimeout(() => {
  // another task
}, 100);
```

The `SlowTaskDetector` constructor accepts an options object with:

- `threshold` (number, default `50`): duration in milliseconds above which a task is reported.
- `onSlow` (function, default no-op): called with a report object `{ kind, duration, threshold }` for each slow task. `kind` is either `'immediate'` or `'timeout'`.
- `now` (function, default `performance.now`): a clock function returning milliseconds. Injecting a clock is useful for deterministic tests.

The class exposes two methods that mirror the global timers:

- `setImmediate(fn, ...args)`
- `setTimeout(fn, delay, ...args)`

Both return the same handle type as the global functions, so you can still call `clearImmediate` or `clearTimeout` on the result.

## Why this exists

The event loop can only tell you that it is busy, not which callback is responsible. By wrapping the timer callbacks, this library attributes the measured time to a specific task. The trade-off is that every wrapped call pays a small measurement overhead, and the measured duration includes that overhead. For the purpose of finding hotspots, this is acceptable; the alternative is to sample the loop externally, which cannot attribute time to individual callbacks.

## Edge case to know about

The measurement covers the entire synchronous execution of the callback, but not any asynchronous work it schedules. If a callback returns a promise, the time until the promise settles is not included. This is deliberate: the goal is to catch synchronous blocking, which is what stalls the event loop.

Errors thrown by the callback are rethrown after the measurement is recorded, so a slow task that also throws is still reported.
