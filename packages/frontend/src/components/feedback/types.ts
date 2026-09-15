export interface FeedbackAuthor {
  id: string;
  name: string;
  profile: { imageUrl: string | null } | null;
}

export interface FeedbackProduct {
  id: string;
  name: string;
}

export interface Feedback {
  id: string;
  rating: number;
  comment: string;
  userId: string;
  productId: string;
  createdAt: string;
  updatedAt: string;
  user: FeedbackAuthor;
  product: FeedbackProduct;
  likedByMe: boolean;
  _count: { likes: number };
}

export interface FeedbackListResponse {
  feedbacks: Feedback[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}

export interface ProductOption {
  id: string;
  name: string;
}
