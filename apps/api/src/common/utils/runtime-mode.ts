import { ConfigService } from '@nestjs/config';

/** Render sets RENDER=true, so a missing NODE_ENV there still counts as production. */
export function isProduction(config: Pick<ConfigService, 'get'>): boolean {
  return (
    config.get<string>('NODE_ENV') === 'production' ||
    config.get<string>('RENDER') === 'true'
  );
}

/** True when cron-job.org (or another outside caller) triggers the jobs. */
export function usesExternalCron(config: Pick<ConfigService, 'get'>): boolean {
  return config.get<string>('USE_EXTERNAL_CRON') === 'true';
}
