import { Platform } from 'react-native';
import { isDevice } from 'expo-device';
import type { Product, Order, Purchase, User } from './shop';

const configured = process.env.EXPO_PUBLIC_API_URL?.trim();
const local = Platform.OS === 'android' ? 'http://10.0.2.2:5001' : 'http://localhost:5001';
export const base = (configured || local).replace(/\/+$/, '').replace(/\/api$/, '');
export const API_URL = base + '/api';
const physical = Platform.OS !== 'web' && isDevice;
const preview =
  Platform.OS === 'web' &&
  typeof window !== 'undefined' &&
  ['localhost', '127.0.0.1'].includes(window.location.hostname);
export const getProducts = () => api<Product[]>('shop');
export const getFavorites = () => api<number[]>('shop/favorites');
export const saveFavorite = (product_id: number, saved: boolean) =>
  api<number[]>('shop/favorites', { product_id, saved });
export const changePassword = (current: string, password: string) =>
  api('auth/password', { current, password });

export const getSession = () => api<{ user: User | null }>('auth/session');
export const authenticate = (
  action: 'login' | 'register',
  credentials: { name: string; email: string; password: string; remember: boolean },
) => api<{ user: User }>('auth/' + action, credentials);
export const requestPasswordReset = (email: string) =>
  api<{ message: string }>('auth/forgot', { email });
export const signOut = () => api('auth/logout', {});
export const getOrders = () => api<{ orders: Order[] }>('orders');
export const getPurchases = () => api<Purchase[]>('shop/purchases');
export const cancelOrder = ({ id, status }: Pick<Order, 'id' | 'status'>) =>
  api('orders/' + id, { expected: status, status: 'ANNULEE' }, 'PATCH');
export const createOrder = (body: {
  items: { stock_id: number; quantity: number; price: string }[];
  address: string | null;
  payment_preference: string;
}) => api<Order>('orders', body);

async function api<T>(path: string, body?: unknown, method = body ? 'POST' : 'GET'): Promise<T> {
  let url: URL;
  try {
    url = new URL(base);
  } catch {
    throw new Error('Adresse EXPO_PUBLIC_API_URL invalide.');
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new Error('Utilisez une adresse HTTP ou HTTPS sans identifiants ni paramètres.');
  if (
    physical &&
    (!configured || /^(localhost\.?|127\..*|0\.0\.0\.0|\[::1\]|10\.0\.2\.2)$/i.test(url.hostname))
  )
    throw new Error('Configurez EXPO_PUBLIC_API_URL avec une adresse accessible depuis le téléphone.');
  if (!__DEV__ && !preview && url.protocol !== 'https:')
    throw new Error('Une adresse HTTPS est requise pour la boutique.');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(API_URL + '/' + path, {
      method,
      credentials: 'include',
      signal: controller.signal,
      headers: { 'X-Shop': 'customer', 'X-Proconnect': 'orders', 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'Action indisponible.');
    return data;
  } catch (e) {
    if (e instanceof TypeError || e instanceof SyntaxError || controller.signal.aborted)
      throw new Error('Boutique inaccessible. Vérifiez votre connexion puis réessayez.');
    throw e;
  } finally {
    clearTimeout(timeout);
  }
}
