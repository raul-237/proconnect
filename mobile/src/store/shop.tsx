import { getSession, getProducts, getFavorites, saveFavorite } from '../services/api';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useRef,
  type ReactNode,
} from 'react';
import { type Product, type User } from '../services/shop';

type Cart = Record<number, number>;
function useStore() {
  const [products, setProducts] = useState<Product[]>([]);
  const [user, assignUser] = useState<User | null>(null);
  const [favorites, setFavorites] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const [favoriteError, setFavoriteError] = useState('');
  const version = useRef(0);
  const syncFavorites = useCallback(async (id?: number, saved = false) => {
    const request = ++version.current;
    setSaving(true);
    setFavoriteError('');
    try {
      const ids = await (id === undefined ? getFavorites() : saveFavorite(id, saved));
      if (request === version.current) setFavorites(ids);
    } catch (e) {
      if (request === version.current) setFavoriteError((e as Error).message);
    } finally {
      if (request === version.current) setSaving(false);
    }
  }, []);
  const setUser = useCallback(
    (value: User | null) => {
      version.current++;
      assignUser(value);
      setFavorites([]);
      setFavoriteError('');
      setSaving(false);
      if (value) void syncFavorites();
    },
    [syncFavorites],
  );
  const [cart, setCart] = useState<Cart>({});
  const [delivery, setDelivery] = useState(false);
  const [address, setAddress] = useState('');
  const [method, setMethod] = useState('Espèces');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const refresh = useCallback(
    () =>
      getProducts()
        .then((items) => {
          setProducts(items);
          setError('');
        })
        .catch((e: Error) => setError(e.message))
        .finally(() => setLoading(false)),
    [],
  );
  useEffect(() => {
    refresh();
    const initial = version.current;
    getSession()
      .then((r) => {
        if (initial === version.current) setUser(r.user);
      })
      .catch(() => {});
  }, [refresh, setUser]);
  const lines = products.flatMap((p) =>
    p.stocks.filter((s) => cart[s.id] > 0).map((s) => ({ p, s, qty: cart[s.id] })),
  );
  const total = lines.reduce((sum, l) => sum + Number(l.p.price) * l.qty, 0);
  const count = Object.values(cart).reduce((sum, n) => sum + n, 0);
  function setQty(id: number, n: number) {
    setCart((old) => ({ ...old, [id]: Math.max(n, 0) }));
  }
  function clear() {
    setCart({});
    setDelivery(false);
    setAddress('');
    setMethod('Espèces');
  }
  return {
    favorites,
    saving,
    favoriteError,
    syncFavorites,
    products,
    user,
    setUser,
    cart,
    setQty,
    clear,
    lines,
    total,
    count,
    delivery,
    setDelivery,
    address,
    setAddress,
    method,
    setMethod,
    refresh,
    loading,
    error,
  };
}
const Context = createContext<ReturnType<typeof useStore> | null>(null);
export function ShopProvider({ children }: { children: ReactNode }) {
  const value = useStore();
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useShop() {
  const value = useContext(Context);
  if (!value) throw new Error('ShopProvider manquant');
  return value;
}
