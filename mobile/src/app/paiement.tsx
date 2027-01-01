import { createOrder } from '../services/api';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Choice, Page } from '../components/shop';
import { price, title } from '../services/shop';
import { useShop } from '../store/shop';
import { s } from '../theme/shop';
export default function Payment() {
  const { user, method, setMethod, address, delivery, lines, total, clear, refresh } = useShop();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!busy && (!user || !lines.length || (delivery && !address.trim())))
    return <Redirect href="/commande" />;
  async function send() {
    if (busy) return;
    setBusy(true);
    try {
      const order = await createOrder({
        items: lines.map((l) => ({ stock_id: l.s.id, quantity: l.qty, price: l.p.price })),
        address: delivery ? address : null,
        payment_preference: method,
      });
      router.dismissAll();
      router.replace({ pathname: '/historique', params: { created: order.reference } });
      clear();
      refresh();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <Page title="Paiement">
      <Text style={s.tag}>ÉTAPE 2 / 2</Text>
      <Text style={s.h1}>Votre commande</Text>
      <View style={s.panel}>
        {lines.map((l) => (
          <Text key={l.s.id} style={s.text}>
            {l.qty} × {title(l.p)} · {l.s.location}
          </Text>
        ))}
        <Text style={s.muted}>{delivery ? 'Livraison · ' + address : 'Retrait en boutique'}</Text>
        <Text style={s.h2}>{price(total)}</Text>
      </View>
      <Text style={s.text}>Moyen de paiement souhaité</Text>
      <View style={s.wrap}>
        {['Espèces', 'MTN MoMo', 'Orange Money', 'Carte'].map((m) => (
          <Choice key={m} label={m} active={method === m} onPress={() => setMethod(m)} />
        ))}
      </View>
      <Text style={s.muted}>
        Aucun débit maintenant. Le règlement se fera avec la boutique après confirmation.
      </Text>
      {!!error && <Text style={s.error}>{error}</Text>}
      <Button disabled={busy} label={busy ? 'Envoi…' : 'Valider ma commande'} onPress={send} />
      {!!error && (
        <Button secondary label="Vérifier mes commandes" onPress={() => router.push('/historique')} />
      )}
    </Page>
  );
}
