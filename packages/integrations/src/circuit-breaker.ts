export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface CircuitBreakerOptions {
  failureThreshold?: number; // Default: 3
  cooldownPeriodMs?: number; // Default: 30,000ms
}

export interface CircuitStatus {
  state: CircuitState;
  consecutiveFailures: number;
  openedAt?: number;
  lastError?: string;
  lastStatusCode?: number;
}

export interface CircuitSyncAdapter {
  publish(key: string, status: CircuitStatus): Promise<void>;
  read(key: string): Promise<CircuitStatus | null>;
  remove(key: string): Promise<void>;
}

export class CircuitBreaker {
  private circuits = new Map<string, CircuitStatus>();
  private failureThreshold: number;
  private cooldownPeriodMs: number;
  private syncAdapter: CircuitSyncAdapter | null = null;

  constructor(options: CircuitBreakerOptions = {}) {
    this.failureThreshold = options.failureThreshold ?? 3;
    this.cooldownPeriodMs = options.cooldownPeriodMs ?? 30000;
  }

  attachSyncAdapter(adapter: CircuitSyncAdapter | null): void {
    this.syncAdapter = adapter;
  }

  async syncFromStore(key = 'default'): Promise<CircuitStatus> {
    if (this.syncAdapter) {
      try {
        const remote = await this.syncAdapter.read(key);
        if (remote) {
          this.circuits.set(key, remote);
        }
      } catch {
        // Fallback to local state if store unavailable
      }
    }
    return this.getState(key);
  }

  private getCircuit(key: string): CircuitStatus {
    let circuit = this.circuits.get(key);
    if (!circuit) {
      circuit = {
        state: 'CLOSED',
        consecutiveFailures: 0,
      };
      this.circuits.set(key, circuit);
    }
    return circuit;
  }

  canExecute(key = 'default'): { allowed: boolean; reason?: string; retryAfterMs?: number } {
    const circuit = this.getCircuit(key);

    if (circuit.state === 'CLOSED') {
      return { allowed: true };
    }

    if (circuit.state === 'OPEN') {
      const now = Date.now();
      const timeSinceOpen = now - (circuit.openedAt || 0);

      if (timeSinceOpen >= this.cooldownPeriodMs) {
        // Cooldown elapsed: transition to HALF_OPEN to test recovery
        circuit.state = 'HALF_OPEN';
        return { allowed: true };
      }

      return {
        allowed: false,
        reason: `Circuit breaker is OPEN for '${key}' due to consecutive errors: ${circuit.lastError || 'Unknown error'}.`,
        retryAfterMs: this.cooldownPeriodMs - timeSinceOpen,
      };
    }

    // HALF_OPEN: allow probe execution
    return { allowed: true };
  }

  recordSuccess(key = 'default'): void {
    const circuit = this.getCircuit(key);
    circuit.state = 'CLOSED';
    circuit.consecutiveFailures = 0;
    circuit.openedAt = undefined;
    circuit.lastError = undefined;
    circuit.lastStatusCode = undefined;
    if (this.syncAdapter) {
      void this.syncAdapter.publish(key, { ...circuit }).catch(() => {});
    }
  }

  recordFailure(status: number, message: string, key = 'default'): void {
    const circuit = this.getCircuit(key);
    circuit.consecutiveFailures += 1;
    circuit.lastError = message;
    circuit.lastStatusCode = status;

    // Hard-fail immediately on permanent authorization or policy errors (401, 403)
    if (status === 401 || status === 403) {
      circuit.state = 'OPEN';
      circuit.openedAt = Date.now();
      if (this.syncAdapter) {
        void this.syncAdapter.publish(key, { ...circuit }).catch(() => {});
      }
      return;
    }

    // Trip circuit if consecutive failures threshold reached
    if (circuit.consecutiveFailures >= this.failureThreshold) {
      circuit.state = 'OPEN';
      circuit.openedAt = Date.now();
    }
    if (this.syncAdapter) {
      void this.syncAdapter.publish(key, { ...circuit }).catch(() => {});
    }
  }

  getState(key = 'default'): CircuitStatus {
    return { ...this.getCircuit(key) };
  }

  reset(key = 'default'): void {
    this.circuits.delete(key);
    if (this.syncAdapter) {
      void this.syncAdapter.remove(key).catch(() => {});
    }
  }

  resetAll(): void {
    this.circuits.clear();
  }
}

export const globalCircuitBreaker = new CircuitBreaker();
