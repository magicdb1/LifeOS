import { describe, expect, it } from 'vitest';
import { widgetScript } from '../lib/widget';

describe('widget script', () => {
  it('is valid JavaScript with the settings filled in', () => {
    const s = widgetScript({ url: 'https://x.supabase.co', key: 'k"ey', app: 'https://app/', accent: '#39d353' });
    // Scriptable runs scripts with top-level await, like the body of an async function
    const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
    expect(() => new AsyncFunction(s)).not.toThrow();
    expect(s).toContain('"key":"k\\"ey"'); // values are escaped, not pasted raw
  });
});
