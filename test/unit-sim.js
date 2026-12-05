/** Legacy command. All assertions run in isolated directories via node:test. */
await import('./core-regression.test.js');
await import('./engine.test.js');
await import('./events.test.js');
