import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function isTransientIdleDisconnect(err: Error & { code?: string }): boolean {
  const msg = (err.message || '').toLowerCase();
  const code = err.code || '';
  return (
    msg.includes('connection terminated unexpectedly') ||
    msg.includes('connection terminated due to connection timeout') ||
    msg.includes('server closed the connection unexpectedly') ||
    msg.includes('socket hang up') ||
    ['ECONNRESET', 'EPIPE', 'ETIMEDOUT', '57P01', '57P02', '57P03', '08000', '08003', '08006'].includes(code)
  );
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env['SQL_HOST'],
      user: process.env['SQL_USER'],
      password: process.env['SQL_PASSWORD'],
      database: process.env['SQL_DB_NAME'],
      max: 15,
      idleTimeoutMillis: 15000,
      connectionTimeoutMillis: 10000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
    });

    global._postgresPool.on('error', (err: Error & { code?: string }) => {
      if (isTransientIdleDisconnect(err)) {
        // pg.Pool automatically evicts dead idle clients and opens a fresh one on the next query.
        console.warn('SQL pool idle client disconnected; pool will reconnect automatically:', err.message);
        return;
      }
      console.error('Unexpected error on idle SQL pool client:', err.message || err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
