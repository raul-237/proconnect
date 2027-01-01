export const phone = '237620726309';
export type User = { name: string; email: string };
export type Stock = { id: number; location: string; quantity: number };
export type Product = {
  id: number;
  name: string;
  brand: string | null;
  condition: string;
  price: string;
  warranty_months: number;
  negotiable: boolean;
  photos: string[];
  specifications: Record<string, string>;
  stocks: Stock[];
};
export type Order = {
  id: number;
  reference: string;
  created_at: string;
  status: string;
  total: string;
  payment_preference?: string;
  due?: string;
  received?: string;
  allowed: string[];
  deliveries: { address: string }[];
  order_items: { quantity: number; stock: { location: string; product: { name: string } } }[];
  history: { id: number; status: string; created_at: string }[];
};
export type Purchase = {
  reference: string;
  sold_at: string;
  sale_items: { quantity: number; unit_price: string; product_label: string | null }[];
};
export const condition: Record<string, string> = {
  NEW: 'Neuf',
  USED: 'Occasion',
  REFURBISHED: 'Reconditionné',
};
export const price = (n: string | number) => Number(n).toLocaleString('fr-FR') + ' FCFA';
export const title = (p: Product) => [p.brand, p.name].filter(Boolean).join(' ');
export const available = (p: Product) => p.stocks.reduce((n, s) => n + s.quantity, 0);
