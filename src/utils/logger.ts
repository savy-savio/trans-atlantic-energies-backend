type Level = 'debug' | 'info' | 'warn' | 'error';

const RANK: Record<Level | 'silent', number> = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };

/** Read lazily so tests (and hosts) can change LOG_LEVEL at runtime. */
function threshold(): number {
  const configured = process.env.LOG_LEVEL as keyof typeof RANK | undefined;
  if (configured && configured in RANK) return RANK[configured];
  return process.env.NODE_ENV === 'production' ? RANK.info : RANK.debug;
}

function write(level: Level, msg: string, meta?: Record<string, unknown>): void {
  if (RANK[level] < threshold()) return;
  const line = JSON.stringify({ time: new Date().toISOString(), level, msg, ...meta });
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export const logger = {
  debug: (msg: string, meta?: Record<string, unknown>) => write('debug', msg, meta),
  info: (msg: string, meta?: Record<string, unknown>) => write('info', msg, meta),
  warn: (msg: string, meta?: Record<string, unknown>) => write('warn', msg, meta),
  error: (msg: string, meta?: Record<string, unknown>) => write('error', msg, meta),
};

/** Turns any thrown value into loggable fields. Stacks go to server logs only, never to API responses. */
export function serializeError(err: unknown, withStack = false): Record<string, unknown> {
  if (err instanceof Error) {
    const out: Record<string, unknown> = { error: err.message, errorName: err.name };
    if (withStack && err.stack) out.stack = err.stack;
    return out;
  }
  return { error: String(err) };
}

export function errorMessage(err: unknown, max = 500): string {
  const message = err instanceof Error ? err.message : String(err);
  return message.length > max ? `${message.slice(0, max - 1)}…` : message;
}
