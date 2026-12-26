import { ConfigService } from '@nestjs/config';
import { RequestHandler } from 'express';
import * as basicAuth from 'express-basic-auth';

/**
 * The login for the queue dashboard, which can delete and re-run jobs. There is
 * no default password: without BULL_BOARD_PASSWORD the dashboard stays closed.
 */
export function bullBoardAccess(
  config: Pick<ConfigService, 'get'>,
): RequestHandler {
  const password = config.get<string>('BULL_BOARD_PASSWORD')?.trim();
  if (!password) {
    return (_req, res) => {
      res
        .status(503)
        .send('The queue dashboard is off. Set BULL_BOARD_PASSWORD to use it.');
    };
  }

  const user = config.get<string>('BULL_BOARD_USERNAME')?.trim() || 'admin';
  return basicAuth({
    users: { [user]: password },
    challenge: true,
    realm: 'Queue Dashboard',
  });
}
