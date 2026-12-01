import { createCanvas, getPreferredCanvasFormat, readImageBitmap, requestAdapter, type Canvas } from '@drawcall/webgpu';

const canvas: Canvas = await createCanvas(2, 2);
const adapter = await requestAdapter({ forceFallbackAdapter: true });
if (adapter) {
  const fallback: boolean = adapter.info.isFallbackAdapter;
  const device = await adapter.requestDevice();
  const context = canvas.getContext('webgpu');
  context.configure({ device, format: getPreferredCanvasFormat() });
  const same: Canvas = context.canvas;
  const pixels: Uint8Array = await canvas.readPixels();
  const image: { data: Uint8ClampedArray; colorSpace: 'srgb' } = readImageBitmap(await createImageBitmap(new Blob([])));
  console.log(fallback, same, pixels, image);
}
// @ts-expect-error Node canvases take no options.
await createCanvas(1, 1, { offscreen: true });
await canvas.dispose();
