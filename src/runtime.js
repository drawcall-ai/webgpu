import { imageBitmapFactory, installCopySources } from './image.js';
import { loadNative } from './native.js';
import { Worker } from './worker.js';

// Importing loads Dawn and installs, for the rest of the process, WebGPU as browsers expose it and the page APIs
// Three's loaders use. WebGPU, ImageBitmap and createImageBitmap replace existing definitions, since uploads need the
// native ImageBitmap; the other page APIs are added only where missing. The instance does not keep Node's event loop
// alive when no GPU operations are pending.
export const native = loadNative();
export const gpu = native.create([]);
Object.assign(globalThis, native.globals, { createImageBitmap: imageBitmapFactory(native) });
installCopySources(native);
globalThis.navigator ??= {};
Object.defineProperty(globalThis.navigator, 'gpu', { value: gpu, configurable: true });
globalThis.self ??= globalThis;
globalThis.Worker ??= Worker;
globalThis.ProgressEvent ??= class ProgressEvent extends Event {
  constructor(type, values = {}) { super(type); Object.assign(this, values); }
};
globalThis.requestAnimationFrame ??= callback => setTimeout(() => callback(performance.now()));
globalThis.cancelAnimationFrame ??= clearTimeout;
