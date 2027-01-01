import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { getProducts } from '../services/api';
import { Text } from 'react-native';
import { Button, Choice, Field, Page } from '../components/shop';
import { useShop } from '../store/shop';
import { s } from '../theme/shop';

export default function Delivery() {
  const { delivery, setDelivery, address, setAddress, lines, user } = useShop();
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  async function proceed() {
    if (checking) return;
    setChecking(true);
    setError('');
    try {
      const products = await getProducts();
      for (const line of lines) {
        const product = products.find((p) => p.id === line.p.id);
        const site = product?.stocks.find((stock) => stock.id === line.s.id);
        if (!site || site.quantity < line.qty)
          throw new Error(
            line.p.name +
              ' · Stock insuffisant à ' +
              line.s.location +
              '. Quantité disponible : ' +
              (site?.quantity ?? 0) +
              '.',
          );
        if (product?.price !== line.p.price || site.location !== line.s.location)
          throw new Error('Le prix ou le lieu de retrait a changé. Vérifiez votre panier.');
      }
      router.push('/paiement');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setChecking(false);
    }
  }
  if (!user || !lines.length) return <Redirect href="/commande" />;
  return (
    <Page title="Livraison">
      <Text style={s.tag}>ÉTAPE 1 / 2</Text>
      <Text style={s.h1}>Comment récupérer vos articles ?</Text>
      <Choice label="Retrait en boutique" active={!delivery} onPress={() => setDelivery(false)} />
      <Choice label="Livraison à domicile" active={delivery} onPress={() => setDelivery(true)} />
      {delivery ? (
        <>
          <Field
            label="Ville, quartier, repère et téléphone"
            multiline
            maxLength={500}
            value={address}
            onChangeText={setAddress}
          />
          <Text style={s.muted}>
            La boutique confirmera le délai et les éventuels frais de livraison.
          </Text>
        </>
      ) : (
        <Text style={s.text}>
          Retrait à {Array.from(new Set(lines.map((l) => l.s.location))).join(' et ')}. Attendez la
          confirmation avant de vous déplacer.
        </Text>
      )}
      {!!error && <Text style={s.error}>{error}</Text>}
      <Button
        label={checking ? 'Vérification du stock…' : 'Choisir le paiement'}
        disabled={checking || (delivery && !address.trim())}
        onPress={proceed}
      />
    </Page>
  );
}
