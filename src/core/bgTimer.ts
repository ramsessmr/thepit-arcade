/**
 * Lightweight inline Web Worker ticker that keeps firing reliably
 * even when the browser tab is backgrounded / Alt+Tabbed / minimized.
 */
type TickListener = () => void;

class BackgroundTicker {
  private worker: Worker | null = null;
  private fallbackId: number | null = null;
  private listeners = new Set<TickListener>();

  private ensureStarted() {
    if (this.worker || this.fallbackId !== null) return;
    try {
      const code = `
        let timer = setInterval(() => { self.postMessage('tick'); }, 1000);
        self.onmessage = (e) => {
          if (e.data === 'stop') { clearInterval(timer); }
        };
      `;
      const blob = new Blob([code], { type: 'application/javascript' });
      const url = URL.createObjectURL(blob);
      const w = new Worker(url);
      w.onmessage = () => {
        this.listeners.forEach((fn) => {
          try {
            fn();
          } catch {
            // Isolate listener errors
          }
        });
      };
      w.onerror = () => {
        this.startFallback();
      };
      this.worker = w;
      URL.revokeObjectURL(url);
    } catch {
      this.startFallback();
    }
  }

  private startFallback() {
    if (this.fallbackId !== null) return;
    this.fallbackId = window.setInterval(() => {
      this.listeners.forEach((fn) => {
        try {
          fn();
        } catch {
          // Ignore
        }
      });
    }, 1000);
  }

  subscribe(fn: TickListener): () => void {
    this.listeners.add(fn);
    this.ensureStarted();
    return () => {
      this.listeners.delete(fn);
    };
  }
}

export const bgTicker = new BackgroundTicker();

/**
 * Flashes the browser tab title when an important event (like Match Found)
 * happens while the user is Alt+Tabbed away, restoring it on return.
 */
export function notifyTabEvent(alertTitle: string) {
  if (!document.hidden) return;
  const original = 'ThePit — 1v1 ELO & Arcade Hub';
  let toggle = false;
  const flashId = window.setInterval(() => {
    document.title = toggle ? alertTitle : original;
    toggle = !toggle;
  }, 900);
  const stop = () => {
    if (!document.hidden) {
      window.clearInterval(flashId);
      document.title = original;
      document.removeEventListener('visibilitychange', stop);
      window.removeEventListener('focus', stop);
    }
  };
  document.addEventListener('visibilitychange', stop);
  window.addEventListener('focus', stop);
}
