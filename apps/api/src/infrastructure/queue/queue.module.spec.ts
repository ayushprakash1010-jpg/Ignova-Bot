import { BullRegistrar } from '@nestjs/bullmq';
import { DynamicModule } from '@nestjs/common';
import { QueueModule } from './queue.module';

// A job that waited in Redis must not run before the database is up to date.
describe('QueueModule', () => {
  it('starts the workers when every module is ready', () => {
    const register = jest.fn();
    const queueModule = new QueueModule({
      register,
    } as unknown as BullRegistrar);
    expect(register).not.toHaveBeenCalled();

    queueModule.onApplicationBootstrap();

    expect(register).toHaveBeenCalledTimes(1);
  });

  it('keeps the BullMQ module from starting them earlier', () => {
    const imports: DynamicModule[] = Reflect.getMetadata(
      'imports',
      QueueModule,
    );
    const options = imports
      .flatMap((imported) => imported.providers ?? [])
      .map((provider) => (provider as { useValue?: unknown }).useValue);

    expect(options).toContainEqual({ manualRegistration: true });
  });
});
