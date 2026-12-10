const REDACTED_KEYS = new Set([
  'authorization',
  'apikey',
  'geminiapikey',
  'password',
  'token',
  'idtoken',
  'privateverificationdetails',
  'contactvalue',
  'firebaseserviceaccountjson',
]);

function redactObject(value: unknown, depth = 0): unknown {
  if (depth > 4 || value == null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redactObject(item, depth + 1));
  }
  const result: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (REDACTED_KEYS.has(key.toLowerCase())) {
      result[key] = '[REDACTED]';
    } else {
      result[key] = redactObject(val, depth + 1);
    }
  }
  return result;
}

type LogSeverity = 'INFO' | 'WARNING' | 'ERROR';

function writeLog(
  severity: LogSeverity,
  message: string,
  context?: Record<string, unknown>
): void {
  if (process.env.NODE_ENV === 'test' && severity !== 'ERROR') {
    return;
  }

  const entry = {
    severity,
    message,
    timestamp: new Date().toISOString(),
    ...(context ? (redactObject(context) as Record<string, unknown>) : {}),
  };

  const line = JSON.stringify(entry);
  if (severity === 'ERROR') {
    console.error(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  info: (message: string, context?: Record<string, unknown>) =>
    writeLog('INFO', message, context),
  warn: (message: string, context?: Record<string, unknown>) =>
    writeLog('WARNING', message, context),
  error: (message: string, context?: Record<string, unknown>) =>
    writeLog('ERROR', message, context),
};
