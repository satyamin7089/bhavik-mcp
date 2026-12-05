export function log(level: 'info' | 'warn' | 'error', event: string, fields: Record<string, string | number | boolean> = {}): void {
  console.error(JSON.stringify({ time: new Date().toISOString(), level, event, ...fields }));
}
