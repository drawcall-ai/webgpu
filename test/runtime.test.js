import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createCanvas } from '@drawcall/webgpu';
import { Color, Scene, PerspectiveCamera, WebGPURenderer } from 'three/webgpu';

test('canvas supports default Three alpha and packs unaligned readback rows', async () => {
  await assert.rejects(createCanvas(0, 2));
  for (let iteration = 0; iteration < 2; iteration++) {
    const canvas = await createCanvas(2, 2);
    const renderer = iteration === 0
      ? new WebGPURenderer({ canvas, antialias: false, alpha: false })
      : new WebGPURenderer({ canvas });
    try {
      await renderer.init();
      await assert.rejects(canvas.readPixels(), /Render a frame/);
      const scene = new Scene();
      scene.background = new Color(0xff0000);
      renderer.render(scene, new PerspectiveCamera());
      assert.deepEqual([...await canvas.readPixels()], Array(4).fill([255, 0, 0, 255]).flat());
      renderer.setSize(3, 2, false);
      scene.background.set(0x00ff00);
      renderer.render(scene, new PerspectiveCamera());
      assert.deepEqual([...await canvas.readPixels()], Array(6).fill([0, 255, 0, 255]).flat());
      if (iteration === 1) {
        scene.background = null;
        renderer.setClearColor(0xff0000, 0.5);
        renderer.render(scene, new PerspectiveCamera());
        const pixels = await canvas.readPixels();
        assert.equal(pixels.length, 24);
        for (let index = 0; index < pixels.length; index += 4) {
          // Three's float32 sRGB transform can quantize red to 127, and alpha 0.5 is 127.5 in
          // unorm8: GPUs may round it either way.
          assert.ok(Math.abs(pixels[index] - 255) <= 2, 'Half-alpha red must be unpremultiplied');
          assert.deepEqual([...pixels.subarray(index + 1, index + 3)], [0, 0]);
          assert.ok([127, 128].includes(pixels[index + 3]), `Half alpha must round to 127 or 128, got ${pixels[index + 3]}`);
        }
        renderer.setClearAlpha(0);
        renderer.render(scene, new PerspectiveCamera());
        assert.deepEqual([...await canvas.readPixels()], Array(6).fill([0, 0, 0, 0]).flat());
      }
    } finally {
      try { await renderer.dispose(); } finally { await canvas.dispose(); }
    }
    await assert.rejects(canvas.readPixels(), /disposed/);
  }
});

test('classic Worker errors reach error listeners without ending the worker or the process', { timeout: 15000 }, async () => {
  const source = `
    import '@drawcall/webgpu';
    const script = code => URL.createObjectURL(new Blob([code]));
    const echo = new Worker(script(\`
      const cached = new Error('cached-marker');
      const failures = [
        // A thrown value that cannot be cloned to the host still reaches it.
        () => { throw { toString: () => 'uncloneable-marker' }; },
        () => { throw 'primitive-marker'; },
        () => { throw cached; },
        () => { throw cached; },
        () => { throw 'end-marker'; },
      ];
      onmessage = event => {
        failures.shift()?.();
        postMessage(event.data);
      };
    \`));
    const handled = [];
    // Errors arrive in order on their own channel, so the end marker comes after every earlier error.
    const ended = new Promise(resolve => {
      echo.onerror = event => {
        event.preventDefault();
        handled.push(event.error?.message ?? event.error);
        if (event.error === 'end-marker') resolve();
      };
    });
    for (const message of [1, 2, 3, 4, 5, 6]) echo.postMessage(message);
    const reply = await new Promise(resolve => { echo.onmessage = event => resolve(event.data); });
    await ended;
    console.log('handled', handled.join(), 'reply', reply);
    echo.terminate();
    // A worker whose script throws while it first runs still handles messages.
    const failing = new Worker(script('onmessage = event => postMessage(event.data); throw new Error("worker-regression-marker")'));
    await new Promise(resolve => failing.addEventListener('error', resolve));
    failing.postMessage('alive');
    console.log(await new Promise(resolve => { failing.onmessage = event => resolve(event.data); }));
    failing.terminate();
  `;
  const { stdout, stderr } = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', source], { timeout: 10000 });
  assert.equal(stdout, 'handled uncloneable-marker,primitive-marker,cached-marker,cached-marker,end-marker reply 6\nalive\n');
  assert.equal(stderr.match(/Uncaught error in Worker/g)?.length, 1);
  assert.match(stderr, /worker-regression-marker/);
});

test('without installed Vulkan drivers the bundled renderer is the fallback and the default Vulkan adapter', { timeout: 30000 }, async () => {
  const missing = fileURLToPath(new URL('missing-vulkan-driver.json', import.meta.url));
  const { stdout, stderr } = await promisify(execFile)(process.execPath, [fileURLToPath(new URL('adapter.js', import.meta.url))], {
    env: { ...process.env, VK_DRIVER_FILES: missing, VK_ICD_FILENAMES: missing }, timeout: 20000,
  });
  const adapters = JSON.parse(stdout);
  // Metal is not a Vulkan driver, so macOS still defaults to its GPU.
  if (process.platform !== 'darwin') assert.deepEqual(adapters.default, adapters.fallback);
  assert.equal(adapters.fallback.isFallbackAdapter, true);
  // Dawn clamps the dynamic buffer limits of every adapter it discovers, and must do so without a warning on stderr.
  assert.doesNotMatch(stderr, /artificially reduced/);
});
