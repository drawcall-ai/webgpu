import { createCanvas, readImageBitmap } from '@drawcall/webgpu';

const element: HTMLCanvasElement = await createCanvas(1, 1);
const offscreen: OffscreenCanvas = await createCanvas(1, 1, { offscreen: true });
const either: HTMLCanvasElement | OffscreenCanvas = await createCanvas(1, 1, { offscreen: Math.random() > 0.5 });
const image: ImageData = readImageBitmap(await createImageBitmap(new Blob([])));
console.log(element, offscreen, either, image);
