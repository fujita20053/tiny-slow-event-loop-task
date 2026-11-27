import test from 'node:test';
import assert from 'node:assert/strict';
import { SlowTaskDetector } from '../src/index.js';

/**
 * A fake clock that returns a sequence of times. This makes tests
 * deterministic and avoids any dependency on wall-clock time.
 */
function fakeClock(times) {
  let i = 0;
  return () => {
    if (i >= times.length) {
      throw new Error('fake clock exhausted');
    }
    return times[i++];
  };
}

test('reports a slow immediate task', () => {
  const reports = [];
  const clock = fakeClock([0, 100]);
  const detector = new SlowTaskDetector({
    threshold: 50,
    onSlow: (report) => reports.push(report),
    now: clock,
  });

  const wrapped = detector.wrap(() => 'done', 'immediate');
  const result = wrapped();

  assert.equal(result, 'done');
  assert.equal(reports.length, 1);
  assert.deepEqual(reports[0], {
    kind: 'immediate',
    duration: 100,
    threshold: 50,
  });
});

test('does not report a fast task', () => {
  const reports = [];
  const clock = fakeClock([0, 10]);
  const detector = new SlowTaskDetector({
    threshold: 50,
    onSlow: (report) => reports.push(report),
    now: clock,
  });

  detector.wrap(() => 'done', 'immediate')();
  assert.equal(reports.length, 0);
});

test('reports a slow timeout task', () => {
  const reports = [];
  const clock = fakeClock([5, 200]);
  const detector = new SlowTaskDetector({
    threshold: 50,
    onSlow: (report) => reports.push(report),
    now: clock,
  });

  const wrapped = detector.wrap(() => 'done', 'timeout');
  wrapped();

  assert.equal(reports.length, 1);
  assert.equal(reports[0].kind, 'timeout');
  assert.equal(reports[0].duration, 195);
});

test('does not report when duration equals threshold', () => {
  const reports = [];
  const clock = fakeClock([0, 50]);
  const detector = new SlowTaskDetector({
    threshold: 50,
    onSlow: (report) => reports.push(report),
    now: clock,
  });

  detector.wrap(() => {}, 'immediate')();
  assert.equal(reports.length, 0);
});

test('propagates errors from the wrapped function', () => {
  const reports = [];
  const clock = fakeClock([0, 100]);
  const detector = new SlowTaskDetector({
    threshold: 50,
    onSlow: (report) => reports.push(report),
    now: clock,
  });

  const wrapped = detector.wrap(() => {
    throw new Error('boom');
  }, 'immediate');

  assert.throws(() => wrapped(), /boom/);
  assert.equal(reports.length, 1);
  assert.equal(reports[0].duration, 100);
});

test('passes arguments through to the wrapped function', () => {
  const clock = fakeClock([0, 10]);
  const detector = new SlowTaskDetector({ now: clock });

  const wrapped = detector.wrap((a, b) => a + b, 'immediate');
  assert.equal(wrapped(2, 3), 5);
});

test('preserves this binding', () => {
  const clock = fakeClock([0, 10]);
  const detector = new SlowTaskDetector({ now: clock });
  const obj = {
    value: 42,
    method: detector.wrap(function () {
      return this.value;
    }, 'immediate'),
  };

  assert.equal(obj.method(), 42);
});

test('rejects invalid threshold', () => {
  assert.throws(() => new SlowTaskDetector({ threshold: -1 }), /threshold/);
  assert.throws(() => new SlowTaskDetector({ threshold: NaN }), /threshold/);
  assert.throws(() => new SlowTaskDetector({ threshold: '50' }), /threshold/);
});

test('rejects invalid onSlow', () => {
  assert.throws(() => new SlowTaskDetector({ onSlow: 'not a function' }), /onSlow/);
});

test('rejects invalid now', () => {
  assert.throws(() => new SlowTaskDetector({ now: 123 }), /now/);
});

test('rejects non-function fn in wrap', () => {
  const detector = new SlowTaskDetector();
  assert.throws(() => detector.wrap('not a function', 'immediate'), /fn/);
});

test('setImmediate returns a handle that can be cleared', async () => {
  const detector = new SlowTaskDetector();
  let called = false;
  const handle = detector.setImmediate(() => {
    called = true;
  });
  clearImmediate(handle);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(called, false);
});

test('setTimeout returns a handle that can be cleared', async () => {
  const detector = new SlowTaskDetector();
  let called = false;
  const handle = detector.setTimeout(() => {
    called = true;
  }, 0);
  clearTimeout(handle);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(called, false);
});
