import Schema from '@deepseek-ai/schemastery';
import { createMuteConfigSchema, readMuteConfig } from './config.js';
import { createRuntime } from './runtime.js';

export const name = 'dsh-task-notifier';
export const inject = ['subprocess', 'sessions'];
export const Config = createMuteConfigSchema(Schema);

export function apply(ctx, config) {
  ctx.effect(() => {
    const runtime = createRuntime(ctx, () => readMuteConfig(config));
    runtime.start();
    return () => runtime.dispose();
  }, 'task-notifier runtime');
}
