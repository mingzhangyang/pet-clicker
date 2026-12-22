import {reconnectDelay} from './reconnect';

/**
 * Delay before disconnecting a background tab's WebSocket.
 *
 * Short tab switches stay connected without reconnect churn, while tabs parked
 * in the background stop holding Global Durable Object fan-out slots and stop
 * inflating the live presence count.
 */
export const BACKGROUND_DISCONNECT_MS = 45_000;

export interface StreamLifecycleCallbacks {
  connect: () => void;
  disconnect: () => void;
  isHidden: () => boolean;
  onStatus: (status: 'connecting' | 'reconnecting') => void;
  delayForAttempt?: (attempt: number) => number;
  backgroundDisconnectMs?: number;
  setTimer?: (fn: () => void, ms: number) => number;
  clearTimer?: (id: number) => void;
}

export interface StreamLifecycle {
  start: () => void;
  onOpen: () => void;
  onClose: () => void;
  onVisibilityChange: (hidden: boolean) => void;
  dispose: () => void;
}

export function createStreamLifecycle({
  connect,
  disconnect,
  isHidden,
  onStatus,
  delayForAttempt = reconnectDelay,
  backgroundDisconnectMs = BACKGROUND_DISCONNECT_MS,
  setTimer = (fn, ms) => window.setTimeout(fn, ms),
  clearTimer = (id) => window.clearTimeout(id),
}: StreamLifecycleCallbacks): StreamLifecycle {
  let disposed = false;
  let pausedForBackground = false;
  let hasActiveSocket = false;
  let retryAttempt = 0;
  let retryTimer: number | undefined;
  let hideTimer: number | undefined;

  const cancelRetry = () => {
    if (retryTimer !== undefined) {
      clearTimer(retryTimer);
      retryTimer = undefined;
    }
  };

  const cancelHide = () => {
    if (hideTimer !== undefined) {
      clearTimer(hideTimer);
      hideTimer = undefined;
    }
  };

  const openConnection = () => {
    if (disposed) return;
    cancelRetry();
    pausedForBackground = false;
    hasActiveSocket = true;
    connect();
  };

  const start = () => {
    if (disposed) return;
    if (isHidden()) {
      pausedForBackground = true;
      return;
    }
    onStatus('connecting');
    openConnection();
  };

  const onOpen = () => {
    retryAttempt = 0;
  };

  const onClose = () => {
    hasActiveSocket = false;
    if (disposed || pausedForBackground) {
      return;
    }
    if (isHidden()) {
      cancelHide();
      cancelRetry();
      pausedForBackground = true;
      return;
    }
    onStatus('reconnecting');
    retryTimer = setTimer(openConnection, delayForAttempt(retryAttempt++));
  };

  const onVisibilityChange = (hidden: boolean) => {
    if (disposed) return;
    if (hidden) {
      cancelRetry();
      if (!hasActiveSocket) {
        pausedForBackground = true;
        return;
      }
      if (hideTimer === undefined) {
        hideTimer = setTimer(() => {
          hideTimer = undefined;
          if (disposed || !isHidden()) return;
          pausedForBackground = true;
          hasActiveSocket = false;
          disconnect();
        }, backgroundDisconnectMs);
      }
      return;
    }

    cancelHide();
    if (pausedForBackground || !hasActiveSocket) {
      retryAttempt = 0;
      onStatus('reconnecting');
      openConnection();
    }
  };

  const dispose = () => {
    disposed = true;
    cancelRetry();
    cancelHide();
    if (hasActiveSocket) {
      hasActiveSocket = false;
      disconnect();
    }
  };

  return {start, onOpen, onClose, onVisibilityChange, dispose};
}
