export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: Diet;
  allergens: string[];
  default_budget: number;
  created_at: string;
}

export interface CartItem {
  id: string;
  dish_id: string;
  dish_name: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_is_open: boolean;
  quantity: number;
  unit_price: number;
  line_total: number;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  prep_minutes: number;
  eta_minutes: number;
  added_by: string;
  safe: boolean;
  blocked_reasons: string[];
}

export interface Cart {
  user_id: string;
  items: CartItem[];
  item_count: number;
  restaurant_ids: string[];
  restaurant_names: string[];
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  estimated_total: number;
  eta_minutes: number;
  delivery_address: string;
  requires_high_value_confirm: boolean;
  safety_issues: string[];
  closed_restaurants: string[];
  cart_hash: string;
}

export interface OrderPreview {
  confirmation_id: string;
  expires_at: string;
  ttl_seconds: number;
  cart: Cart;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  eta_minutes: number;
  delivery_address: string;
  requires_high_value_confirm: boolean;
  warnings: string[];
  next_step: string;
}

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface Order {
  id: string;
  status: OrderStatus;
  status_message: string;
  restaurant_ids: string[];
  restaurant_names: string[];
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  delivery_address: string;
  eta_minutes: number;
  items: Array<{
    dish_id: string;
    dish_name: string;
    restaurant_id: string;
    restaurant_name: string;
    quantity: number;
    unit_price: number;
    line_total: number;
    veg_type: string;
    jain_friendly: boolean;
    spice_level: number;
    allergens: string[];
    added_by: string;
  }>;
  status_history: Array<{ status: string; at: string }>;
  created_at: string;
  updated_at: string;
  cancelled_reason?: string | null;
}

export interface ToolCallTrace {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  result?: unknown;
  is_error?: boolean;
  latency_ms?: number;
  guardrail_blocked?: boolean;
  status?: 'running' | 'done';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tool_calls: ToolCallTrace[];
  metadata?: {
    placed_order_id?: string;
    preview_confirmation_id?: string;
    requires_high_value_confirm?: boolean;
    provider?: string;
    model?: string;
    cost_usd?: number;
    latency_ms?: number;
  };
  created_at: string;
}

export interface UsualSummary {
  last_order_id: string;
  last_restaurant: string;
  total_past_orders: number;
  top_dishes: Array<{
    dish_id: string;
    dish_name: string;
    restaurant_name: string;
    count: number;
    unit_price: number;
  }>;
}

export interface TimeContext {
  period: string;
  emoji: string;
  headline: string;
  prompts: string[];
}

export interface GuardrailEvent {
  id: string;
  rule: string;
  source: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface RestaurantItem {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  injection_flagged: boolean;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km?: number;
  eta_minutes?: number;
  matching_safe_dishes?: number;
  sample_dishes?: DishItem[];
}

export interface DishItem {
  id: string;
  restaurant_id: string;
  restaurant_name?: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
  diet_ok: boolean;
  allergen_ok: boolean;
  safe: boolean;
  blocked_reasons: string[];
}
