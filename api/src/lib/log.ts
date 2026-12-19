type Fields = Record<string, unknown>;

function write(level: string, msg: string, fields: Fields = {}) {
  process.stdout.write(JSON.stringify({ level, msg, ts: new Date().toISOString(), ...fields }) + '\n');
}

export const log = {
  info: (msg: string, f?: Fields) => write('info', msg, f),
  warn: (msg: string, f?: Fields) => write('warn', msg, f),
  error: (msg: string, f?: Fields) => write('error', msg, f),
};
