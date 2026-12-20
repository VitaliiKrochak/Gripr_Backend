import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { CONTACT_METHODS } from '../../integrations/database/database.schema';
import type { ContactMethod } from '../../integrations/database/database.schema';

/** How the customer wants to be contacted. */
export class ContactChoiceDto {
  @ApiProperty({ enum: CONTACT_METHODS, required: false, nullable: true })
  @IsOptional()
  @IsIn(CONTACT_METHODS)
  contactMethod?: ContactMethod | null;

  /**
   * A Ukrainian number, for `telegram` also a username or a `t.me` link.
   * Without it the contact phone is used; not accepted without a method.
   */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  contactValue?: string | null;
}

/** A contact of a request, which has no delivery details yet. */
export class RequestContactDto extends ContactChoiceDto {
  /** Defaults to the phone number used to sign in. */
  @IsOptional()
  @IsString()
  @MaxLength(20)
  contactPhone?: string | null;
}

export class ContactDto {
  /** `null` in older records: call the phone number. */
  @ApiProperty({ enum: CONTACT_METHODS, nullable: true })
  contactMethod: ContactMethod | null;
  /** `380XXXXXXXXX`, or a Telegram username without `@`. */
  contactValue: string | null;
}

export class RequestContactDetailsDto extends ContactDto {
  contactPhone: string | null;
}
