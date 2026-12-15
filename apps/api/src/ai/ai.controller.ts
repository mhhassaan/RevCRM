import { Body, Controller, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { AiService } from './ai.service';
import { EmailDraftDto } from './dto/email-draft.dto';
import { ApiErrors } from '../common/dto/error-response.dto';
import { AiThrottle } from '../common/throttle.config';

@ApiTags('ai')
@ApiCookieAuth('access_token') @ApiBearerAuth()
@ApiErrors(400, 401, 429)
@AiThrottle()
@Controller('ai/leads')
export class AiController {
  constructor(private ai: AiService) {}

  @Post(':id/summary') @HttpCode(200)
  @ApiOperation({ summary: 'AI summary + follow-up suggestions for a lead. Read-only: changes nothing in the CRM.' })
  @ApiOkResponse({ description: '{ summary, followUps[], generatedAt, model }' })
  @ApiResponse({ status: 404, description: 'Lead not found / not yours' })
  @ApiResponse({ status: 502, description: 'AI provider error or invalid response' })
  @ApiResponse({ status: 503, description: 'AI assistant is not configured (no API key)' })
  @ApiResponse({ status: 504, description: 'AI provider timed out' })
  summary(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.ai.summarizeLead(id, user);
  }

  @Post(':id/email-draft') @HttpCode(200)
  @ApiOperation({ summary: 'AI sales email draft (subject + body). Never sent automatically.' })
  @ApiOkResponse({ description: '{ subject, body, generatedAt, model }' })
  @ApiResponse({ status: 404, description: 'Lead not found / not yours' })
  @ApiResponse({ status: 502, description: 'AI provider error or invalid response' })
  @ApiResponse({ status: 503, description: 'AI assistant is not configured (no API key)' })
  @ApiResponse({ status: 504, description: 'AI provider timed out' })
  emailDraft(@Param('id', ParseUUIDPipe) id: string, @Body() dto: EmailDraftDto, @CurrentUser() user: AuthUser) {
    return this.ai.draftEmail(id, user, dto);
  }
}
