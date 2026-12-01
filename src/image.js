// Node image sources: Blob decoding, ImageData and 2D canvas uploads, and ImageBitmap readback.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

/**
 * Let copyExternalImageToTexture take ImageData and 2D canvases, which Node has only through canvas libraries: their
 * pixels upload through a temporary native ImageBitmap, so copies behave as the ImageBitmap copies browsers match.
 */
export function installCopySources(native) {
  const { prototype } = native.globals.GPUQueue;
  const copy = prototype.copyExternalImageToTexture;
  prototype.copyExternalImageToTexture = function (source, destination, size) {
    const pixels = imageData(source?.source);
    // Anything else reaches the native method, which reports what it does not support.
    if (!pixels) return copy.call(this, source, destination, size);
    const bytes = new Uint8Array(pixels.data.buffer, pixels.data.byteOffset, pixels.data.byteLength);
    const bitmap = native.createImageBitmapFromRGBA(pixels.width, pixels.height, bytes);
    try {
      return copy.call(this, { ...source, source: bitmap }, destination, size);
    } finally {
      bitmap.close();
    }
  };
}

/** The straight-alpha sRGB pixels of ImageData, or of a canvas with a 2D context. */
function imageData(image) {
  if (typeof image !== 'object' || image === null) return;
  const pixels = typeof image.getContext === 'function'
    ? image.getContext('2d')?.getImageData(0, 0, image.width, image.height)
    : image;
  if (!(pixels?.data instanceof Uint8ClampedArray)) return;
  if ((pixels.colorSpace ?? 'srgb') !== 'srgb') throw new TypeError(`Only sRGB image data uploads, not ${pixels.colorSpace}`);
  return pixels;
}

/** The straight-alpha RGBA pixels of an ImageBitmap from createImageBitmap, as ImageData's fields. */
export function readImageBitmap(native, bitmap) {
  const { data, premultipliedAlpha } = native.readImageBitmapRGBA(bitmap);
  if (premultipliedAlpha) for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3];
    if (alpha) for (let channel = i; channel < i + 3; channel++) data[channel] = Math.round(data[channel] * 255 / alpha);
  }
  return { width: bitmap.width, height: bitmap.height, data: new Uint8ClampedArray(data.buffer), colorSpace: 'srgb' };
}

/** createImageBitmap for Blobs, decoded by sharp into native ImageBitmaps. */
export function imageBitmapFactory(native) {
  return async function createImageBitmap(source, options = {}) {
    if (!(source instanceof Blob)) throw new TypeError('This Node image platform currently supports Blob input only');
    if (arguments.length > 2) throw new TypeError('ImageBitmap cropping is not implemented');
    const supported = new Set(['imageOrientation', 'premultiplyAlpha', 'colorSpaceConversion']);
    for (const key of Object.keys(options)) if (!supported.has(key)) throw new TypeError(`Unsupported ImageBitmap option: ${key}`);
    const orientation = options.imageOrientation ?? 'from-image';
    const premultiply = options.premultiplyAlpha ?? 'default';
    const conversion = options.colorSpaceConversion ?? 'default';
    if (!['from-image', 'flipY', 'none'].includes(orientation)) throw new TypeError('Invalid imageOrientation');
    if (!['none', 'premultiply', 'default'].includes(premultiply)) throw new TypeError('Invalid premultiplyAlpha');
    if (!['none', 'default'].includes(conversion)) throw new TypeError('Invalid colorSpaceConversion');
    // require, unlike import(), retries a failed load and reports its own error each time.
    const sharp = require('sharp');
    let image = sharp(Buffer.from(await source.arrayBuffer()), { ignoreIcc: conversion === 'none' });
    if (orientation !== 'none') image = image.autoOrient();
    if (orientation === 'flipY') image = image.flip();
    if (conversion === 'default') image = image.toColourspace('srgb');
    const { data, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const premultipliedAlpha = premultiply === 'premultiply';
    if (premultipliedAlpha) for (let i = 0; i < data.length; i += 4) {
      data[i] = Math.round(data[i] * data[i + 3] / 255);
      data[i + 1] = Math.round(data[i + 1] * data[i + 3] / 255);
      data[i + 2] = Math.round(data[i + 2] * data[i + 3] / 255);
    }
    // The native object owns a copy; its lifetime is independent of Sharp/JS buffers.
    return native.createImageBitmapFromRGBA(info.width, info.height, data, { premultipliedAlpha, colorSpace: 'srgb' });
  };
}
