import { OmitType, PartialType } from '@nestjs/swagger';
import { CreateDealDto } from './create-deal.dto';

/**
 * General fields only. `stage` is deliberately NOT here: stage changes go through
 * PATCH /deals/:id/stage so history is always written. `leadId` is fixed after creation.
 * `ownerId` can only be changed by an admin (checked in the service).
 */
export class UpdateDealDto extends PartialType(OmitType(CreateDealDto, ['stage', 'leadId'] as const)) {}
