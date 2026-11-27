import { performance } from 'node:perf_hooks';

/**
 * Default clock uses performance.now() because it is monotonic and has
 * sub-millisecond resolution, which is what we need to measure short tasks.
 */
const defaultNow = () => performance.now();

/**
 * A SlowTaskDetector wraps setImmediate and setTimeout so that the actual
 * execution duration of each callback is measured and reported when it
 * exceeds a threshold. This helps identify blocking hotspots in an event
 * loop.
 *
 * The detector does not prevent or cancel tasks; it only observes and
 * reports. The trade-off is that measurement adds a small overhead to every
 * wrapped call, and the reported duration includes the overhead of the
 * measurement itself. We accept this because the alternative (sampling the
 * event loop externally) cannot attribute time to individual tasks.
 *
 * @param {object} [options]
 * @param {number} [options.threshold=50] - duration in milliseconds above
 *   which a task is considered slow.
 * @param {(task: SlowTaskReport) => void} [options.onSlow] - callback
 *   invoked for each slow task. Defaults to a no-op.
 * @param {() => number} [options.now] - clock function returning milliseconds.
 *   Defaults to performance.now(). Injecting a clock makes tests deterministic.
 */
export class SlowTaskDetector {
  constructor(options = {}) {
    const { threshold = 50, onSlow = () => {}, now = defaultNow } = options;

    if (typeof threshold !== 'number' || !Number.isFinite(threshold) || threshold < 0) {
      throw new TypeError('threshold must be a non-negative finite number');
    }
    if (typeof onSlow !== 'function') {
      throw new TypeError('onSlow must be a function');
    }
    if (typeof now !== 'function') {
      throw new TypeError('now must be a function');
    }

    this.threshold = threshold;
    this.onSlow = onSlow;
    this.now = now;
  }

  /**
   * Wraps a callback so that its execution time is measured. The wrapper
   * records the start time before invoking the callback and the end time
   * after. If the elapsed time exceeds the threshold, onSlow is called with
   * a report object.
   *
   * Errors thrown by the callback propagate normally; the end time is still
   * recorded and a slow report is emitted before rethrowing. This ensures
   * that a slow task that also throws is not lost.
   *
   * @param {Function} fn - the callback to wrap.
   * @param {string} kind - 'immediate' or 'timeout', used in the report.
   * @returns {Function} the wrapped callback.
   */
  wrap(fn, kind) {
    if (typeof fn !== 'function') {
      throw new TypeError('fn must be a function');
    }
    const detector = this;
    return function wrapped(...args) {
      const start = detector.now();
      let result;
      let error;
      try {
        result = fn.apply(this, args);
      } catch (err) {
        error = err;
      }
      const end = detector.now();
      const duration = end - start;
      if (duration > detector.threshold) {
        detector.onSlow({
          kind,
          duration,
          threshold: detector.threshold,
        });
      }
      if (error !== undefined) {
        throw error;
      }
      return result;
    };
  }

  /**
   * Drop-in replacement for setImmediate that measures the callback.
   * Returns the same handle as setImmediate so callers can clear it.
   *
   * @param {Function} fn
   * @param {...any} args
   * @returns {NodeJS.Immediate}
   */
  setImmediate(fn, ...args) {
    return setImmediate(this.wrap(fn, 'immediate'), ...args);
  }

  /**
   * Drop-in replacement for setTimeout that measures the callback.
   * Returns the same handle as setTimeout so callers can clear it.
   *
   * @param {Function} fn
   * @param {number} delay
   * @param {...any} args
   * @returns {NodeJS.Timeout}
   */
  setTimeout(fn, delay, ...args) {
    return setTimeout(this.wrap(fn, 'timeout'), delay, ...args);
  }
}
