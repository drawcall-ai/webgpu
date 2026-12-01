import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const tsc = fileURLToPath(import.meta.resolve('typescript/bin/tsc'));

for (const entry of ['node', 'browser']) {
  test(`${entry} declarations type a consumer's usage`, () => {
    const project = fileURLToPath(new URL(`types/${entry}.json`, import.meta.url));
    const { status, stdout } = spawnSync(process.execPath, [tsc, '-p', project], { encoding: 'utf8' });
    assert.equal(status, 0, stdout);
  });
}
