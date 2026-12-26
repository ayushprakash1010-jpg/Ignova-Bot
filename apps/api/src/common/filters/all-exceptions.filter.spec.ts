import { ArgumentsHost, Logger, NotFoundException } from '@nestjs/common';
import {
  GoogleGenerativeAIError,
  GoogleGenerativeAIFetchError,
} from '@google/generative-ai';
import { AllExceptionsFilter } from './all-exceptions.filter';

describe('AllExceptionsFilter', () => {
  const answer = (exception: unknown) => {
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const host = {
      switchToHttp: () => ({
        getRequest: () => ({ method: 'POST', url: '/review' }),
        getResponse: () => ({ status }),
      }),
    } as unknown as ArgumentsHost;
    new AllExceptionsFilter().catch(exception, host);
    return [status.mock.calls[0][0], json.mock.calls[0][0].error];
  };

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  it('passes on messages written for the user', () => {
    expect(answer(new NotFoundException('Draft not found'))).toEqual([
      404,
      'Draft not found',
    ]);
  });

  it('says what to do when Gemini fails, without its raw error', () => {
    const failed = (status: number) =>
      answer(new GoogleGenerativeAIFetchError('https://raw', status));

    expect(failed(429)).toEqual([503, expect.stringContaining('quota')]);
    expect(failed(400)).toEqual([
      503,
      expect.stringContaining('GEMINI_API_KEY'),
    ]);
    expect(failed(500)).toEqual([503, expect.stringContaining('Try again')]);
    expect(answer(new GoogleGenerativeAIError('blocked'))).toEqual([
      503,
      expect.stringContaining('Try again'),
    ]);
  });
});
