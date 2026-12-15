import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { LowerTrimOrNull, Trim, TrimOrNull } from '../../common/transforms/transforms';

export class CreateContactDto {
  @ApiProperty({ example: 'Jane' }) @Trim() @IsString() @IsNotEmpty() @MaxLength(100)
  firstName!: string;

  @ApiProperty({ example: 'Doe' }) @Trim() @IsString() @IsNotEmpty() @MaxLength(100)
  lastName!: string;

  @ApiPropertyOptional({ example: 'jane@acme.com', nullable: true })
  @LowerTrimOrNull() @IsOptional() @IsEmail()
  email?: string | null;

  @ApiPropertyOptional({ nullable: true }) @TrimOrNull() @IsOptional() @IsString() @MaxLength(50)
  phone?: string | null;

  @ApiPropertyOptional({ example: 'CTO', nullable: true }) @TrimOrNull() @IsOptional() @IsString() @MaxLength(100)
  jobTitle?: string | null;

  @ApiPropertyOptional({ description: 'Existing company id', nullable: true })
  @IsOptional() @IsUUID()
  companyId?: string | null;
}

export class UpdateContactDto extends PartialType(CreateContactDto) {}
