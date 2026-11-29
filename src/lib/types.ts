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

export interface FoodCartSelection {
  id?: string;
  name?: string;
  group_id?: string;
  groupId?: string;
  variation_id?: string;
  variationId?: string;
  price?: number;
}

export interface FoodCartItemData {
  menu_item_id: string;
  name: string;
  quantity: number;
  is_veg?: boolean | string | number;
  final_price?: number;
  in_stock?: boolean;
  variants?: FoodCartSelection[];
  addons?: Array<FoodCartSelection & { quantity?: number }>;
}

export interface FoodCartData {
  cart_id?: string;
  addressId?: string;
  restaurant?: {
    id?: string;
    name?: string;
    area?: string;
  } | null;
  items: FoodCartItemData[];
  item_count?: number;
  pricing?: {
    item_total?: number;
    delivery_charge?: number;
    delivery_charge_strikeoff?: number;
    taxes_and_charges?: number;
    to_pay?: number;
  };
  offers?: {
    coupon_applied?: string | null;
    coupon_discount?: number;
    free_delivery_applied?: boolean;
  };
  modifier_issue?: string;
  statusMessage?: string;
}

export interface PlanExecutionResult {
  content: string;
  restaurantsData?: RestaurantCardItem[];
  menuData?: RestaurantMenuData;
  cartData?: FoodCartData;
}
