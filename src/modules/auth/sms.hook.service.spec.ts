import { Logger } from '@nestjs/common';
import type { OtpDeliveryService } from './otp.delivery.service';
import { SmsHookService } from './sms.hook.service';

describe('SmsHookService', () => {
  const payload = {
    user: { phone: '380501112233' },
    sms: { otp: '654321' },
  };

  function create(deliver: () => Promise<unknown>) {
    return new SmsHookService({ secret: 's', otpTtlSeconds: 300 }, {
      deliver,
    } as unknown as OtpDeliveryService);
  }

  it('logs why a code was not delivered without the code or the phone', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();

    await expect(
      create(() => Promise.reject(new Error('NO_MONEY'))).send(payload),
    ).rejects.toMatchObject({ status: 503 });

    const logged = JSON.stringify(error.mock.calls);
    expect(logged).toContain('380*******33');
    expect(logged).toContain('NO_MONEY');
    expect(logged).not.toContain('380501112233');
    expect(logged).not.toContain('654321');
    error.mockRestore();
  });

  it('logs nothing when the code is delivered', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();

    await create(() => Promise.resolve('telegram')).send(payload);

    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
