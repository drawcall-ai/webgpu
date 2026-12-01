/// <reference types="@webgpu/types" />

/**
 * A headless canvas with a WebGPU context. It has no layout: width and height set the output resolution, and style
 * assignments are inert.
 */
export interface Canvas extends EventTarget {
  width: number;
  height: number;
  readonly style: Record<string, string>;
  getContext(type: 'webgpu'): CanvasContext;
  getContext(type: string): null;
  /** The current frame as packed, top-row-first straight-alpha RGBA8 bytes. */
  readPixels(): Promise<Uint8Array>;
  /** Releases the canvas texture and rejects with the rendering errors and device loss it saw. */
  dispose(): Promise<void>;
}

export interface CanvasContext extends Omit<GPUCanvasContext, 'canvas'> {
  readonly canvas: Canvas;
}

export function createCanvas(width: number, height: number): Promise<Canvas>;

/** The native GPU when there is one; the bundled CPU renderer with forceFallbackAdapter or without a GPU. */
export function requestAdapter(options?: GPURequestAdapterOptions): Promise<GPUAdapter | null>;

export function getPreferredCanvasFormat(): GPUTextureFormat;

/** The straight-alpha sRGB pixels of an ImageBitmap from createImageBitmap. */
export function readImageBitmap(bitmap: ImageBitmap): Pick<ImageData, 'width' | 'height' | 'data'> & { colorSpace: 'srgb' };
