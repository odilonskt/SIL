import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CreateCategoryDto } from './dto/create-category.dto';

const CATEGORY_SELECT = {
  id: true,
  name: true,
  createdAt: true,
  _count: { select: { products: true } },
} as const;

@Injectable()
export class CategoriesService {
  constructor(private prisma: PrismaService) {}

  async create(createCategoryDto: CreateCategoryDto) {
    const existingCategory = await this.prisma.category.findUnique({
      where: { name: createCategoryDto.name },
      select: { id: true },
    });

    if (existingCategory) {
      throw new ConflictException('Categoria já existe');
    }

    return this.prisma.category.create({
      data: createCategoryDto,
      select: CATEGORY_SELECT,
    });
  }

  findAll() {
    return this.prisma.category.findMany({
      select: CATEGORY_SELECT,
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string) {
    const category = await this.prisma.category.findUnique({
      where: { id },
      select: CATEGORY_SELECT,
    });

    if (!category) {
      throw new NotFoundException('Categoria não encontrada');
    }

    return category;
  }

  async update(id: string, updateCategoryDto: CreateCategoryDto) {
    await this.assertExists(id);

    return this.prisma.category.update({
      where: { id },
      data: updateCategoryDto,
      select: CATEGORY_SELECT,
    });
  }

  async remove(id: string) {
    const category = await this.prisma.category.findUnique({
      where: { id },
      select: { id: true, _count: { select: { products: true } } },
    });

    if (!category) {
      throw new NotFoundException('Categoria não encontrada');
    }
    if (category._count.products > 0) {
      throw new ConflictException(
        'Não é possível remover uma categoria com produtos vinculados',
      );
    }

    await this.prisma.category.delete({ where: { id } });
    return { message: 'Categoria removida com sucesso' };
  }

  private async assertExists(id: string) {
    const category = await this.prisma.category.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!category) {
      throw new NotFoundException('Categoria não encontrada');
    }
  }
}
