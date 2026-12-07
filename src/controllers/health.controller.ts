import type { RequestHandler } from 'express';

export function createHealthController(isDatabaseReady: () => boolean): { check: RequestHandler } {
  return {
    check: (_req, res) => {
      const databaseUp = isDatabaseReady();
      // 503 when the database is down so hosting health checks notice.
      res.status(databaseUp ? 200 : 503).json({
        success: databaseUp,
        status: databaseUp ? 'ok' : 'degraded',
        database: databaseUp ? 'connected' : 'disconnected',
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
      });
    },
  };
}
