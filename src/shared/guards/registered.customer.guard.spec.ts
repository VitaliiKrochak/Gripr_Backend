import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { RegisteredCustomerGuard } from './registered.customer.guard';

describe('RegisteredCustomerGuard', () => {
  const guard = new RegisteredCustomerGuard();
  const contextOf = (is_anonymous?: boolean) =>
    ({
      switchToHttp: () => ({ getRequest: () => ({ user: { is_anonymous } }) }),
    }) as unknown as ExecutionContext;

  it('allows customers, also with tokens without the claim', () => {
    expect(guard.canActivate(contextOf(false))).toBe(true);
    expect(guard.canActivate(contextOf())).toBe(true);
  });

  it('refuses guests', () => {
    expect(() => guard.canActivate(contextOf(true))).toThrow(
      ForbiddenException,
    );
  });
});
