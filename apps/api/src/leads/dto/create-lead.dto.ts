import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LeadSource, LeadStatus, Priority } from '@prisma/client';
import { IsEmail, IsEnum, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { LowerTrimOrNull, Trim, TrimOrNull } from '../../common/transforms/transforms';

export class CreateLeadDto {
  @ApiProperty({ example: 'Jane Doe' })
  @Trim() @IsString() @IsNotEmpty() @MaxLength(200)
  name!: string;

  @ApiPropertyOptional({ example: 'jane@acme.com', nullable: true })
  @LowerTrimOrNull() @IsOptional() @IsEmail()
  email?: string | null;

  @ApiPropertyOptional({ example: '+1 555 0100', nullable: true })
  @TrimOrNull() @IsOptional() @IsString() @MaxLength(50)
  phone?: string | null;

  @ApiPropertyOptional({ description: 'Company name as captured (free text)', nullable: true })
  @TrimOrNull() @IsOptional() @IsString() @MaxLength(200)
  companyName?: string | null;

  @ApiPropertyOptional({ description: 'Link to an existing company', nullable: true })
  @IsOptional() @IsUUID()
  companyId?: string | null;

  @ApiPropertyOptional({ description: 'Link to an existing contact', nullable: true })
  @IsOptional() @IsUUID()
  contactId?: string | null;

  @ApiPropertyOptional({ enum: LeadSource, default: LeadSource.OTHER }) @IsOptional() @IsEnum(LeadSource)
  source?: LeadSource;

  @ApiPropertyOptional({ enum: LeadStatus, default: LeadStatus.NEW }) @IsOptional() @IsEnum(LeadStatus)
  status?: LeadStatus;

  @ApiPropertyOptional({ enum: Priority, default: Priority.MEDIUM }) @IsOptional() @IsEnum(Priority)
  priority?: Priority;

  @ApiPropertyOptional({ nullable: true }) @TrimOrNull() @IsOptional() @IsString() @MaxLength(5000)
  notes?: string | null;

  @ApiPropertyOptional({
    description: 'Owner user id. Admin only: a rep may omit it (forced to self) or send their own id.',
    nullable: true,
  })
  @IsOptional() @IsUUID()
  ownerId?: string | null;
}
