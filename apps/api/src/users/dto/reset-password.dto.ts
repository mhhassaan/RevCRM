import { ApiProperty } from '@nestjs/swagger';
import { IsPassword, PASSWORD_MIN_LENGTH } from '../../common/validators/password';

export class ResetPasswordDto {
  @ApiProperty({ minLength: PASSWORD_MIN_LENGTH, maxLength: 72, example: 'Sales123!', description: 'The new password. Same rules as when a user is created.' })
  @IsPassword()
  password: string;
}
