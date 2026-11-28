export interface RestaurantCardItem {
  id: string;
  name: string;
  rating?: string;
  ratingCount?: string;
  deliveryTime?: string;
  costForTwo?: string;
  cuisines?: string[];
  locality?: string;
  imageUrl?: string;
}

export interface MenuItemCardData {
  id: string;
  name: string;
  price?: number;
  isVeg: boolean;
  rating?: string;
  isBestseller?: boolean;
  description?: string;
  imageUrl?: string;
}

export interface MenuCategoryData {
  title: string;
  items: MenuItemCardData[];
}

export interface RestaurantMenuData {
  restaurant: {
    id: string;
    name: string;
    rating?: string;
    deliveryTime?: string;
    costForTwo?: string;
    locality?: string;
    cuisines?: string[];
    imageUrl?: string;
  };
  categories: MenuCategoryData[];
}

export interface PlanExecutionResult {
  content: string;
  restaurantsData?: RestaurantCardItem[];
  menuData?: RestaurantMenuData;
}
