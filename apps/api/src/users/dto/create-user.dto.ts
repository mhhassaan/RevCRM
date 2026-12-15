import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateUserDto {
  @ApiProperty({ example: 'new.rep@crm.local' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'New Rep' })
  @IsString() @IsNotEmpty() @MaxLength(100)
  name: string;

  @ApiProperty({ minLength: 8, example: 'Sales123!' })
  @IsString() @MinLength(8) @MaxLength(72) // bcrypt only uses the first 72 bytes
  password: string;
}
// Role is not accepted here: admins create SALES_REP users only (role can be changed via update).
