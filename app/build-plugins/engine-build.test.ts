import { describe, expect, it } from 'vitest';
import { checkPublicEngine } from './engine-build';

describe('public engine inputs', () => {
  it('accepts a remapped dependency path', () => {
    expect(() => { checkPublicEngine(Buffer.from('\0asm/build/.cargo/registry/src')); }).not.toThrow();
  });

  it('refuses a local side packet even when it follows other binary data', () => {
    expect(() => { checkPublicEngine(Buffer.from('\0asm\xffSWSIDE01\x00')); }).toThrow('Private side weights');
  });

  it.each(['/Users/', '/home/', 'C:\\Users\\'])('refuses a personal path starting with %s', (prefix) => {
    expect(() => { checkPublicEngine(Buffer.from('\0asm' + prefix + 'developer')); }).toThrow('Personal build path');
  });
});
