import { Logger } from '@nestjs/common';

const LOG_METHODS = ['log', 'error', 'warn', 'debug', 'verbose', 'fatal'] as const;

function silenceNestLogger(): void {
  for (const method of LOG_METHODS) {
    jest.spyOn(Logger.prototype, method).mockImplementation(() => undefined);
    jest.spyOn(Logger, method).mockImplementation(() => undefined);
  }
}

if (process.env.TEST_LOGS !== '1') {
  silenceNestLogger();
  beforeEach(silenceNestLogger);
}
