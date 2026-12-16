import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { Trim } from '../../common/transforms/transforms';
import { IsPassword, PASSWORD_MIN_LENGTH } from '../../common/validators/password';

export class CreateUserDto {
  @ApiProperty({ example: 'new.rep@crm.local' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'New Rep' })
  @Trim() @IsString() @IsNotEmpty() @MaxLength(100)
  name: string;

  @ApiProperty({ minLength: PASSWORD_MIN_LENGTH, maxLength: 72, example: 'Sales123!' })
  @IsPassword()
  password: string;
}
// Role is not accepted here: admins create SALES_REP users only (role can be changed via update).
