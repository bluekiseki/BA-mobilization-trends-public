// Request/response plumbing shared by the scanner workers: id allocation, pending calls, progress events,
// crash handling and the worker-side error envelope and request queue.

export interface WorkerErrorEnvelope {
  name: string;
  message: string;
  code?: string;
}

export type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** Response shapes every scanner worker uses: `event` messages while running, then one `result` or `error`. */
export type RpcMessage<Event extends { id: number }, Result> = Event | { id: number; result: Result } | { id: number; error: WorkerErrorEnvelope };

interface Pending<Result, Context> {
  resolve: (value: Result) => void;
  reject: (error: Error) => void;
  context: Context;
}

interface WorkerRpcOptions<Event extends { id: number }, Context> {
  create: () => Worker;
  crashMessage: string;
  onEvent: (event: Event, context: Context) => void;
  /** A message whose call is already settled (for example a late preview frame that owns a bitmap). */
  onOrphan?: (message: Event) => void;
  /** The worker is gone; drop state that lived inside it. */
  onCrash?: () => void;
}

export interface WorkerRpc<Request extends { id: number }, Result, Context> {
  call: (body: DistributiveOmit<Request, 'id'>, context: Context, transfer?: Transferable[]) => Promise<Result>;
  /** Fire-and-forget message that bypasses the pending map. */
  post: (message: Request) => void;
}

export function createWorkerRpc<Request extends { id: number }, Event extends { id: number; event: string }, Result, Context>(
  options: WorkerRpcOptions<Event, Context>,
): WorkerRpc<Request, Result, Context> {
  let worker: Worker | null = null;
  let nextId = 1;
  const pending = new Map<number, Pending<Result, Context>>();

  const getWorker = (): Worker => {
    if (worker) return worker;
    const created = options.create();
    created.addEventListener('message', (e: MessageEvent<RpcMessage<Event, Result>>) => {
      const message = e.data;
      const entry = pending.get(message.id);
      if (!entry) {
        if ('event' in message) options.onOrphan?.(message);
        return;
      }
      if ('event' in message) {
        options.onEvent(message, entry.context);
        return;
      }
      pending.delete(message.id);
      if ('error' in message) entry.reject(Object.assign(new Error(message.error.message), { name: message.error.name, code: message.error.code }));
      else entry.resolve(message.result);
    });
    created.addEventListener('error', (e) => {
      for (const entry of pending.values()) entry.reject(new Error(e.message || options.crashMessage));
      pending.clear();
      worker = null;
      options.onCrash?.();
    });
    worker = created;
    return created;
  };

  return {
    call(body, context, transfer = []) {
      const id = nextId++;
      return new Promise<Result>((resolve, reject) => {
        pending.set(id, { resolve, reject, context });
        // The union is narrowed by `action`; the id is attached here once for every request kind.
        getWorker().postMessage({ ...body, id }, { transfer });
      });
    },
    post: (message) => getWorker().postMessage(message),
  };
}

/** Worker side: the error shape the client rebuilds into an `Error`. */
export function toErrorEnvelope(error: unknown): WorkerErrorEnvelope {
  const err = error instanceof Error ? error : new Error(String(error));
  return { name: err.name, message: err.message, code: (error as { code?: string }).code };
}

/** Worker side: runs tasks one at a time in arrival order; a failing task must not stall later ones. */
export function createSerialQueue(): (task: () => Promise<void>) => void {
  let queue: Promise<void> = Promise.resolve();
  return (task) => {
    queue = queue.then(task, task);
  };
}
