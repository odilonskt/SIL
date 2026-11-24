import { Body, Controller, Delete, Get, Param, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { AiContentService } from './ai-content.service';
import { ContentPreviewService } from './content-preview.service';
import { CONTENT_TEMPLATE_PRESETS, renderPresetPreview } from './content-template-presets';
import { ContentTemplatesService } from './content-templates.service';
import {
  CreateContentTemplateDto,
  UpdateContentTemplateDto,
} from './dto/create-content-template.dto';
import { GenerateAiCopyDto } from './dto/generate-ai-copy.dto';
import { PreviewContentTemplateDto } from './dto/preview-content-template.dto';

@ApiTags('content')
@Controller('content-templates')
export class ContentTemplatesController {
  constructor(
    private readonly service: ContentTemplatesService,
    private readonly aiContent: AiContentService,
    private readonly preview: ContentPreviewService,
  ) {}

  @Get('presets')
  findPresets() {
    return CONTENT_TEMPLATE_PRESETS.map((preset) => ({
      ...preset,
      preview: renderPresetPreview(preset.body),
    }));
  }

  @Post('ai-generate')
  generateAiCopy(@CurrentUser() user: AuthenticatedUser, @Body() dto: GenerateAiCopyDto) {
    return this.aiContent.generateCopyVariations(user.userId, dto);
  }

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateContentTemplateDto) {
    return this.service.create(user.userId, dto);
  }

  @Get()
  findAll(@CurrentUser() user: AuthenticatedUser) {
    return this.service.findAll(user.userId);
  }

  @Put(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateContentTemplateDto,
  ) {
    return this.service.update(user.userId, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.remove(user.userId, id);
  }

  @Post('preview')
  previewTemplate(@CurrentUser() user: AuthenticatedUser, @Body() dto: PreviewContentTemplateDto) {
    return this.preview.preview(user.userId, dto);
  }
}
