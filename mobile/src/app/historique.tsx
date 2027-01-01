import { getOrders, getPurchases, cancelOrder } from '../services/api';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Platform, Text, View } from 'react-native';
import { Button, Choice, Page } from '../components/shop';
import { price, type Order, type Purchase } from '../services/shop';
import { s } from '../theme/shop';
const statuses: Record<string, string> = {
  EN_ATTENTE: 'En attente',
  CONFIRMEE: 'Confirmée',
  EN_PREPARATION: 'En préparation',
  EN_LIVRAISON: 'En livraison',
  LIVREE: 'Livrée',
  ANNULEE: 'Annulée',
};
const day = (value: string) => new Date(value).toLocaleDateString('fr-FR');
export default function History() {
  const { created } = useLocalSearchParams<{ created?: string }>();
  const [orders, setOrders] = useState<Order[]>([]);
  const [sales, setSales] = useState<Purchase[]>([]);
  const [tab, setTab] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    try {
      const [a, b] = await Promise.all([getOrders(), getPurchases()]);
      setOrders(a.orders);
      setSales(b);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );
  function cancel(o: Order) {
    async function apply() {
      try {
        await cancelOrder(o);
        await load();
      } catch (e) {
        setError((e as Error).message);
      }
    }
    const message = 'Annuler la commande ' + o.reference + ' ?';
    if (Platform.OS === 'web') {
      if (window.confirm(message)) apply();
    } else
      Alert.alert(message, undefined, [
        { text: 'Retour', style: 'cancel' },
        { text: 'Annuler la commande', style: 'destructive', onPress: apply },
      ]);
  }
  return (
    <Page title="Historique" tabs>
      {!!created && <Text style={s.link}>Commande {created} enregistrée.</Text>}
      <View style={s.wrap}>
        <Choice label="Commandes" active={!tab} onPress={() => setTab(false)} />
        <Choice label="Achats" active={tab} onPress={() => setTab(true)} />
      </View>
      {loading && <Text style={s.muted}>Chargement…</Text>}
      {!!error && (
        <>
          <Text style={s.error}>{error}</Text>
          <Button
            label="Se reconnecter"
            onPress={() => router.push({ pathname: '/connexion', params: { next: 'orders' } })}
          />
        </>
      )}
      {!loading && !error && !(tab ? sales : orders).length && (
        <Text style={s.muted}>Aucun élément pour le moment.</Text>
      )}
      {tab
        ? sales.map((a) => (
            <View key={a.reference} style={s.panel}>
              <Text style={s.link}>
                {a.reference.slice(0, 12)} · {day(a.sold_at)}
              </Text>
              {a.sale_items.map((i, k) => (
                <Text style={s.text} key={k}>
                  {i.quantity} × {i.product_label || 'Article'} · {price(i.unit_price)}
                </Text>
              ))}
              <Text style={s.h2}>
                {price(a.sale_items.reduce((n, i) => n + Number(i.unit_price) * i.quantity, 0))}
              </Text>
            </View>
          ))
        : orders.map((o) => (
            <View style={s.panel} key={o.id}>
              <Text style={s.link}>
                {statuses[o.status]} · {day(o.created_at)}
              </Text>
              <Text style={s.muted}>{o.reference}</Text>
              {o.order_items.map((i, k) => (
                <Text key={k} style={s.text}>
                  {i.quantity} × {i.stock.product.name} · {i.stock.location}
                </Text>
              ))}
              <Text style={s.h2}>{price(o.total)}</Text>
              <Text style={s.muted}>
                {o.deliveries[0]?.address || 'Retrait en boutique'}
                {o.payment_preference ? ' · ' + o.payment_preference : ''}
              </Text>
              {o.due != null && o.status !== 'ANNULEE' && (
                <Text style={s.text}>
                  {Number(o.due) === 0 ? 'Paiement reçu' : 'Reste à payer · ' + price(o.due)}
                </Text>
              )}
              {o.history.length > 1 && (
                <Text style={s.muted}>{o.history.map((h) => statuses[h.status]).join(' → ')}</Text>
              )}
              {o.allowed.includes('ANNULEE') && (
                <Button secondary label="Annuler la commande" onPress={() => cancel(o)} />
              )}
            </View>
          ))}
      <Button secondary label="Actualiser" onPress={load} />
    </Page>
  );
}
