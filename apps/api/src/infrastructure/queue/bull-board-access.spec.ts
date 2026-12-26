import * as express from 'express';
import * as request from 'supertest';
import { bullBoardAccess } from './bull-board-access';

/** A stand-in for the dashboard behind the real access check. */
function dashboard(env: Record<string, string>) {
  const app = express();
  app.use(
    '/admin/queues',
    bullBoardAccess({ get: (key: string) => env[key] } as any),
    (_req, res) => {
      res.send('queues');
    },
  );
  return request(app);
}

describe('bullBoardAccess', () => {
  it.each([{}, { BULL_BOARD_PASSWORD: '' }, { BULL_BOARD_PASSWORD: '  ' }])(
    'stays closed without a password, also for admin/admin (%j)',
    async (env) => {
      const app = dashboard(env as Record<string, string>);
      const res = await app.get('/admin/queues').auth('admin', 'admin');
      expect(res.status).toBe(503);
      expect(res.text).toContain('Set BULL_BOARD_PASSWORD');
    },
  );

  it('asks for the configured login', async () => {
    const app = dashboard({
      BULL_BOARD_USERNAME: 'ops',
      BULL_BOARD_PASSWORD: 'a-long-password',
    });

    const anonymous = await app.get('/admin/queues');
    expect(anonymous.status).toBe(401);
    expect(anonymous.headers['www-authenticate']).toContain('Queue Dashboard');

    await app.get('/admin/queues').auth('admin', 'admin').expect(401);
    await app
      .get('/admin/queues')
      .auth('ops', 'a-long-password')
      .expect(200, 'queues');
  });
});
