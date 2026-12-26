import 'reflect-metadata';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { RouteParamtypes } from '@nestjs/common/enums/route-paramtypes.enum';
import { getMetadataStorage } from 'class-validator';
import { readdirSync } from 'fs';
import { join } from 'path';
import { ConnectOAuthDto } from '../../modules/auth/dtos/auth.dto';
import {
  AddVersionDto,
  DraftsQueryDto,
  GenerateCustomDto,
  NextDraftQueryDto,
  UpdateCarouselDto,
  UpdateDraftStatusDto,
  UpdateImageDto,
} from '../../modules/content/application/dtos/draft.dto';
import { UpdateThresholdsDto } from '../../modules/feature-flags/dtos/feature-flags.dto';
import { SchedulePostDto } from '../../modules/scheduler/application/dtos/schedule.dto';
import { RunDetectionQueryDto } from '../../modules/trend-detection/application/dtos/trends-query.dto';

const SRC = join(__dirname, '../..');

async function controllers(): Promise<any[]> {
  const files = (readdirSync(SRC, { recursive: true }) as string[]).filter(
    (file) => file.endsWith('.controller.ts'),
  );
  const modules = await Promise.all(
    files.map((file) => import(join(SRC, file)) as Promise<object>),
  );
  return modules
    .flatMap((module) => Object.values(module))
    .filter((value) => typeof value === 'function');
}

/** Whether the global ValidationPipe has rules for this class. */
const hasRules = (type: any) =>
  type !== undefined &&
  type !== Object &&
  getMetadataStorage().getTargetValidationMetadatas(type, '', false, false)
    .length > 0;

describe('request bodies and queries', () => {
  // A plain object type or `any` switches the ValidationPipe off for that
  // endpoint, without an error.
  it('are all checked by a DTO', async () => {
    const unchecked: string[] = [];
    let checked = 0;
    for (const controller of await controllers()) {
      for (const method of Object.getOwnPropertyNames(controller.prototype)) {
        const args = Reflect.getMetadata(
          ROUTE_ARGS_METADATA,
          controller,
          method,
        ) as Record<string, { index: number; data?: unknown }> | undefined;
        const types = Reflect.getMetadata(
          'design:paramtypes',
          controller.prototype,
          method,
        ) as unknown[];
        for (const [key, { index, data }] of Object.entries(args ?? {})) {
          const kind = Number(key.split(':')[0]);
          const isBody = kind === (RouteParamtypes.BODY as number);
          const isQuery = kind === (RouteParamtypes.QUERY as number);
          if (!isBody && !isQuery) continue;
          // One named query string value is text whatever the caller sends.
          if (isQuery && data && types[index] === String) continue;
          checked++;
          if (data || !hasRules(types[index])) {
            unchecked.push(`${controller.name}.${method}`);
          }
        }
      }
    }

    expect(unchecked).toEqual([]);
    expect(checked).toBeGreaterThan(20);
  });
});

describe('DTO rules', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  });
  const check = (metatype: any, value: unknown, type: 'body' | 'query') =>
    pipe.transform(value, { type, metatype });

  it.each([
    ['a page size above the limit', DraftsQueryDto, { take: '5000' }],
    ['a negative offset', DraftsQueryDto, { skip: '-1' }],
    ['text for a number', DraftsQueryDto, { take: 'all' }],
    ['a made-up status', DraftsQueryDto, { status: 'DONE' }],
    ['an unknown filter', DraftsQueryDto, { role: 'ADMIN' }],
    ['a scheduler status', UpdateDraftStatusDto, { status: 'PUBLISHED' }],
    [
      'a made-up reject reason',
      UpdateDraftStatusDto,
      { status: 'REJECTED', rejectReason: 'BAD' },
    ],
    ['a blank post', AddVersionDto, { content: '  ' }],
    ['an extra field', UpdateDraftStatusDto, { status: 'DRAFT', topicId: 'x' }],
    [
      'a PDF without https',
      UpdateCarouselDto,
      { carouselPdfUrl: 'http://a.b' },
    ],
    ['an address that is not http', GenerateCustomDto, { url: 'file:///x' }],
    [
      'a threshold outside 1 to 10',
      UpdateThresholdsDto,
      { hunterThreshold: 90 },
    ],
    ['a date that is none', SchedulePostDto, { scheduledFor: '31/12/2026' }],
    ['another provider', ConnectOAuthDto, { provider: 'github' }],
    ['a year of trends', RunDetectionQueryDto, { window: '365' }],
  ])('refuses %s', async (_case, dto, value) => {
    await expect(check(dto, value, 'body')).rejects.toThrow(
      BadRequestException,
    );
  });

  // Exactly what the web app sends, old tabs included.
  it.each([
    [DraftsQueryDto, { status: 'DRAFT', take: '200', topicKey: 'SIX_SIGMA' }],
    [DraftsQueryDto, { status: 'APPROVED', limit: '1' }],
    [
      UpdateDraftStatusDto,
      { status: 'REJECTED', rejectReason: 'OFF_TOPIC', rejectNote: '' },
    ],
    [NextDraftQueryDto, { status: 'DRAFT', topicKey: 'SIX_SIGMA' }],
    [UpdateImageDto, { customImageUrl: null }],
    [UpdateImageDto, { customImageUrl: '/api/og?title=Kaizen' }],
    [GenerateCustomDto, { title: '', topicKey: 'SIX_SIGMA', notes: 'x' }],
    [
      SchedulePostDto,
      {
        draftId: '0b8f3a52-93a4-4a35-8b6e-1d1f3c8f9f10',
        scheduledFor: '2026-12-28T04:00:00.000Z',
        publishingChannel: 'buffer',
      },
    ],
    [
      ConnectOAuthDto,
      {
        provider: 'linkedin',
        providerAccountId: 'abc',
        accessToken: 'token',
        expiresAt: 1793000000,
      },
    ],
    [RunDetectionQueryDto, {}],
  ])('accepts what the web app sends to %p', async (dto: any, value) => {
    await expect(check(dto, value, 'body')).resolves.toBeInstanceOf(dto);
  });

  it('turns query text into numbers', async () => {
    await expect(
      check(DraftsQueryDto, { take: '50', skip: '10' }, 'query'),
    ).resolves.toEqual({ take: 50, skip: 10 });
  });
});
