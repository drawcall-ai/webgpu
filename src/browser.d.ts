/// <reference types="@webgpu/types" />

/** A detached canvas element, or an OffscreenCanvas with offscreen, such as in a worker. */
export function createCanvas(width: number, height: number, options?: { offscreen?: false }): Promise<HTMLCanvasElement>;
export function createCanvas(width: number, height: number, options: { offscreen: true }): Promise<OffscreenCanvas>;
export function createCanvas(width: number, height: number, options: { offscreen: boolean }): Promise<HTMLCanvasElement | OffscreenCanvas>;

/** The browser's adapter selection, null when it has none. */
export function requestAdapter(options?: GPURequestAdapterOptions): Promise<GPUAdapter | null>;

export function getPreferredCanvasFormat(): GPUTextureFormat;

export function readImageBitmap(bitmap: ImageBitmap): ImageData;
