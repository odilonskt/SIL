import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { Public } from '../auth/decorators/public.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateProductDto, UpdateProductDto } from './dto/create-product.dto';
import { ProductsService } from './products.service';

@ApiTags('products')
@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  async create(@Req() req: any, @Body() createProductDto: CreateProductDto) {
    const userId = req.user.sub;
    return await this.productsService.create(userId, createProductDto);
  }

  @Public()
  @Get()
  async findAll(
    @Query('page') page = 1,
    @Query('limit') limit = 10,
    @Query('category') categoryId?: string,
    @Query('search') search?: string,
  ) {
    return await this.productsService.findAll(
      Number(page),
      Number(limit),
      categoryId,
      search,
    );
  }

  @Public()
  @Get('stats')
  async getStats() {
    return await this.productsService.getStats();
  }

  @Public()
  @Get(':id')
  async findOne(@Param('id') id: string, @Req() req: Request) {
    const ip = req.ip;
    const userAgent = req.headers['user-agent'];
    return await this.productsService.findOne(id, ip, userAgent);
  }

  @Put(':id')
  @UseGuards(JwtAuthGuard)
  async update(
    @Param('id') id: string,
    @Req() req: any,
    @Body() updateProductDto: UpdateProductDto,
  ) {
    const userId = req.user.sub;
    return await this.productsService.update(id, userId, updateProductDto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard)
  async remove(@Param('id') id: string, @Req() req: any) {
    const userId = req.user.sub;
    return await this.productsService.remove(id, userId);
  }
}
