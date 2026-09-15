export type ProductStatus = "PENDING" | "APPROVED" | "REJECTED" | "ARCHIVED";

export interface Category {
  id: string;
  name: string;
}

export interface Product {
  id: string;
  name: string;
  description: string;
  categoryId: string;
  category: Category;
  status: ProductStatus;
  price: number | null;
  originalPrice: number | null;
  createdAt: string;
  updatedAt: string;
  _count: { feedbacks: number; views: number };
}

export interface ProductsListResponse {
  products: Product[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}

export interface ProductStats {
  totalProducts: number;
  totalViews: number;
  totalFeedbacks: number;
}
