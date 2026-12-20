import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { AuthenticatedRequest } from '../types/authenticated.request';

/** Refuses guests (anonymous Supabase users), who pass `AuthGuard`. */
@Injectable()
export class RegisteredCustomerGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    if (request.user.is_anonymous) {
      throw new ForbiddenException('Sign in to use this feature');
    }

    return true;
  }
}
