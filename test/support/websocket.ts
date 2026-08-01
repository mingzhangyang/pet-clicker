export function socketMessageMatching<T>(
  socket: WebSocket,
  matches: (value: T) => boolean,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const onMessage = (event: MessageEvent) => {
      let parsed: T;
      try {
        parsed = JSON.parse(String(event.data)) as T;
      } catch {
        return;
      }
      if (!matches(parsed)) return;
      clearTimeout(timeout);
      socket.removeEventListener('message', onMessage);
      resolve(parsed);
    };
    const timeout = setTimeout(() => {
      socket.removeEventListener('message', onMessage);
      reject(new Error('Timed out waiting for a matching WebSocket message'));
    }, 2_000);
    socket.addEventListener('message', onMessage);
  });
}

export function collectSocketMessages<T>(socket: WebSocket, windowMs: number): Promise<T[]> {
  const messages: T[] = [];
  socket.addEventListener('message', (event) => {
    try {
      messages.push(JSON.parse(String(event.data)) as T);
    } catch {
      // Ignore frames outside the assertion's protocol.
    }
  });
  return new Promise((resolve) => setTimeout(() => resolve(messages), windowMs));
}

export function nextSocketMessage<T>(socket: WebSocket): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error('Timed out waiting for WebSocket message')),
      2_000,
    );
    socket.addEventListener('message', (event) => {
      clearTimeout(timeout);
      try {
        resolve(JSON.parse(String(event.data)) as T);
      } catch (error) {
        reject(error);
      }
    }, {once: true});
  });
}
