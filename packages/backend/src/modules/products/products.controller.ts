import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ParseUUIDPipe } from '../shared/validation/parse-uuid.pipe';
import { ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CreateProductDto, UpdateProductDto } from './dto/create-product.dto';
import { FindProductsQueryDto } from './dto/find-products-query.dto';
import { ProductsService } from './products.service';

@ApiTags('products')
@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  async create(@CurrentUser() user: AuthenticatedUser, @Body() createProductDto: CreateProductDto) {
    return await this.productsService.create(user.userId, createProductDto);
  }

  // Qualquer usuário autenticado pode sugerir um produto pro catálogo —
  // diferente de create() (admin-only, já aprovado), isto sempre nasce
  // PENDING (RN04). Usado pelo fluxo "/montarproduto" do bot do Telegram,
  // e disponível aqui pra qualquer cliente da API.
  @Post('suggest')
  @UseGuards(JwtAuthGuard)
  async suggest(
    @CurrentUser() user: AuthenticatedUser,
    @Body() createProductDto: CreateProductDto,
  ) {
    return await this.productsService.suggest(user.userId, createProductDto);
  }

  @Public()
  @Get()
  async findAll(@Query() query: FindProductsQueryDto) {
    return await this.productsService.findAll(
      query.page,
      query.limit,
      query.category,
      query.search,
    );
  }

  @Public()
  @Get('stats')
  async getStats() {
    return await this.productsService.getStats();
  }

  @Public()
  @Get(':id')
  async findOne(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    const ip = req.ip;
    const userAgent = req.headers['user-agent'];
    return await this.productsService.findOne(id, ip, userAgent);
  }

  @Put(':id')
  @UseGuards(JwtAuthGuard)
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() updateProductDto: UpdateProductDto,
  ) {
    return await this.productsService.update(id, user.userId, updateProductDto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard)
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return await this.productsService.remove(id, user.userId);
  }

  @Patch(':id/approve')
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  async approve(@Param('id', ParseUUIDPipe) id: string) {
    return await this.productsService.approve(id);
  }

  @Patch(':id/reject')
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  async reject(@Param('id', ParseUUIDPipe) id: string) {
    return await this.productsService.reject(id);
  }

  @Patch(':id/archive')
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  async archive(@Param('id', ParseUUIDPipe) id: string) {
    return await this.productsService.archive(id);
  }
}
