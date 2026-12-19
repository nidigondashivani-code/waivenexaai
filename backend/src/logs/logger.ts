type Level = 'log' | 'warn' | 'error' | 'debug';

const LABEL: Record<Level, string> = { log: 'INFO', warn: 'WARN', error: 'ERROR', debug: 'DEBUG' };

/** Tests print errors only, so their output stays readable. */
const enabled = (level: Level) => process.env.NODE_ENV !== 'test' || level === 'error';
const jsonFormat = () => (process.env.LOG_FORMAT ? process.env.LOG_FORMAT === 'json' : process.env.NODE_ENV === 'production');

/**
 * Application logger: one line per message with a context name. JSON for log shippers when
 * LOG_FORMAT=json (the production default), readable text otherwise.
 */
export class Logger {
  constructor(private readonly context: string) {}

  log(message: string): void {
    this.write('log', message);
  }

  warn(message: string): void {
    this.write('warn', message);
  }

  debug(message: string): void {
    this.write('debug', message);
  }

  /** `stack` is printed after the message (or as its own field in JSON). */
  error(message: string, stack?: string): void {
    this.write('error', message, stack);
  }

  private write(level: Level, message: string, stack?: string): void {
    if (!enabled(level)) return;
    const stream = level === 'error' ? process.stderr : process.stdout;
    const time = new Date().toISOString();
    if (jsonFormat()) stream.write(`${JSON.stringify({ level, time, context: this.context, msg: message, stack })}\n`);
    else stream.write(`${time} ${LABEL[level]} [${this.context}] ${message}${stack ? `\n${stack}` : ''}\n`);
  }
}
