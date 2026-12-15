import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, IsUrl, MaxLength } from 'class-validator';
import { Trim, TrimOrNull } from '../../common/transforms/transforms';

export class CreateCompanyDto {
  @ApiProperty({ example: 'Acme Corp' })
  @Trim() @IsString() @IsNotEmpty() @MaxLength(200)
  name!: string;

  @ApiPropertyOptional({ example: 'https://acme.com', nullable: true })
  @TrimOrNull() @IsOptional() @IsUrl({ require_protocol: true, protocols: ['http', 'https'] })
  website?: string | null;

  @ApiPropertyOptional({ example: 'Software', nullable: true })
  @TrimOrNull() @IsOptional() @IsString() @MaxLength(100)
  industry?: string | null;
}

export class UpdateCompanyDto extends PartialType(CreateCompanyDto) {}
