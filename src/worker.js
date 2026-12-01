import { MessageChannel, Worker as Thread, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { resolveObjectURL } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

function errorEvent(error) {
  const event = new Event('error', { cancelable: true });
  Object.assign(event, { error, message: String(error?.message ?? error), filename: '', lineno: 0, colno: 0 });
  return event;
}

// Classic workers only. Blob URLs are captured in the creating thread before revocation.
export class Worker extends EventTarget {
  onmessage = null;
  onmessageerror = null;
  onerror = null;
  #thread;
  #stopped = false;
  constructor(url, { type = 'classic', name = '', credentials = 'same-origin' } = {}) {
    super();
    if (type !== 'classic') throw new TypeError('This Worker host supports classic workers only');
    if (credentials !== 'same-origin') throw new TypeError('Worker credentials are not implemented');
    const location = new URL(String(url));
    const blob = location.protocol === 'blob:' ? resolveObjectURL(location.href) : undefined;
    if (location.protocol === 'blob:' && !blob) throw new DOMException('Unknown Blob URL', 'NetworkError');
    if (!['blob:', 'data:', 'file:', 'http:', 'https:'].includes(location.protocol)) throw new TypeError('Unsupported Worker URL protocol');
    // The thread reports its uncaught errors on their own channel, apart from the script's messages.
    const { port1: errors, port2 } = new MessageChannel();
    // Classic workers do not inherit Node CLI flags such as --input-type.
    this.#thread = new Thread(new URL(import.meta.url), {
      execArgv: [], workerData: { workerHost: true, blob, url: location.href, name, errors: port2 }, transferList: [port2],
    });
    for (const type of ['message', 'messageerror', 'error']) {
      this.addEventListener(type, event => {
        if (this['on' + type]?.call(this, event) === true && type === 'error') event.preventDefault();
      });
    }
    this.#thread.on('message', data => this.dispatchEvent(new MessageEvent('message', { data })));
    this.#thread.on('messageerror', error => this.dispatchEvent(new MessageEvent('messageerror', { data: error })));
    // As in browsers, an error no listener cancels is logged, not thrown into the caller's process.
    const report = error => {
      if (this.dispatchEvent(errorEvent(error))) console.error('Uncaught error in Worker', error);
    };
    errors.on('message', report);
    errors.unref();
    this.#thread.on('error', report);
  }
  postMessage(message, options = []) {
    if (this.#stopped) return;
    this.#thread.postMessage(message, Array.isArray(options) ? options : options.transfer);
  }
  terminate() {
    if (this.#stopped) return;
    this.#stopped = true;
    this.#thread.terminate();
  }
}

if (!isMainThread && workerData?.workerHost) {
  const { blob, url, name, errors } = workerData;
  // As in browsers, an uncaught error reaches the Worker's error listeners and the worker keeps running.
  // Errors are cloned to the host; a value that cannot be is reported as its string.
  const report = error => {
    try {
      errors.postMessage(error);
    } catch {
      errors.postMessage(String(error));
    }
  };
  // Node 22 emits uncaughtException twice in a row for each error in a worker thread, before any microtask runs.
  const none = Symbol('none');
  let current = none;
  process.on('uncaughtException', error => {
    if (error === current) return;
    current = error;
    queueMicrotask(() => { current = none; });
    report(error);
  });
  const events = new EventTarget();
  const scope = {
    name, location: new URL(url), onmessage: null, onmessageerror: null,
    console, performance, crypto, fetch, URL, URLSearchParams, Blob, TextEncoder, TextDecoder,
    Event, EventTarget, MessageEvent, DOMException, WebAssembly, atob, btoa,
    setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask,
    postMessage: (data, options = []) => parentPort.postMessage(data, Array.isArray(options) ? options : options.transfer),
    close: () => parentPort.close(),
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    dispatchEvent: events.dispatchEvent.bind(events),
    importScripts: () => { throw new Error('Synchronous importScripts is not implemented'); },
  };
  scope.self = scope;
  const source = blob ? await blob.text() : url.startsWith('file:') ? await readFile(new URL(url), 'utf8') : await fetch(url).then(response => {
    if (!response.ok) throw new Error('Worker script HTTP ' + response.status);
    return response.text();
  });
  try {
    runInNewContext(source, scope, { filename: url });
  } catch (error) {
    report(error);
  }
  parentPort.on('message', data => {
    const event = new MessageEvent('message', { data });
    scope.onmessage?.call(scope, event);
    events.dispatchEvent(event);
  });
}
