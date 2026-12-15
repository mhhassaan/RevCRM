import { PartialType } from '@nestjs/swagger';
import { CreateLeadDto } from './create-lead.dto';

/** Every field optional. `ownerId` can only be changed by an admin (= "assign lead"). */
export class UpdateLeadDto extends PartialType(CreateLeadDto) {}
