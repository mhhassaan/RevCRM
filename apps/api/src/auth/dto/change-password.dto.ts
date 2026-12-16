import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { IsPassword, PASSWORD_MIN_LENGTH } from '../../common/validators/password';

export class ChangePasswordDto {
  @ApiProperty({ example: 'Admin123!' })
  @IsString() @IsNotEmpty() @MaxLength(200)
  currentPassword: string;

  @ApiProperty({ minLength: PASSWORD_MIN_LENGTH, maxLength: 72, example: 'N3w-passw0rd', description: 'Same rules as when a user is created.' })
  @IsPassword()
  newPassword: string;
}
