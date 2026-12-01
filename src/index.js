import { canvas } from './canvas.js';
import { readImageBitmap as readNative } from './image.js';
import { gpu, native } from './runtime.js';

export async function createCanvas(width, height) {
  if (arguments.length > 2) throw new TypeError('Node canvases take no options; every Node canvas is headless');
  return canvas(width, height);
}

export async function requestAdapter(options) {
  return gpu.requestAdapter(options);
}

export function getPreferredCanvasFormat() {
  return gpu.getPreferredCanvasFormat();
}

export function readImageBitmap(bitmap) {
  return readNative(native, bitmap);
}
