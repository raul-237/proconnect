import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Choice, Page } from '../components/shop';
import { Photo } from '../screens/catalogue';
import { condition, price, title } from '../services/shop';
import { useShop } from '../store/shop';
import { c, s } from '../theme/shop';

const labels: Record<string, string> = {
  storage: 'Stockage',
  ram: 'Mémoire',
  screen: 'Écran',
  battery: 'Batterie',
  camera: 'Appareil photo',
  processor: 'Processeur',
  color: 'Couleur',
  notes: 'Description',
};
export default function Detail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const {
    user,
    favorites,
    syncFavorites,
    saving,
    favoriteError,
    products,
    loading,
    cart,
    setQty,
    refresh,
  } = useShop();
  const [index, setIndex] = useState(0);
  const [location, setLocation] = useState(0);
  const item = products.find((p) => p.id === Number(id));
  if (!item)
    return (
      <Page tabs title="Produit">
        <Text style={s.muted}>{loading ? 'Chargement…' : 'Produit indisponible.'}</Text>
        <Button label="Actualiser" onPress={refresh} />
      </Page>
    );
  const stock =
    item.stocks.find((st) => st.id === location) || item.stocks.find((st) => st.quantity > 0);
  const canAdd = stock && (cart[stock.id] || 0) < stock.quantity;
  return (
    <Page tabs title="Fiche produit">
      <Photo item={item} index={index} height={285} />
      {item.photos.length > 1 && (
        <View style={s.wrap}>
          {item.photos.map((url, i) => (
            <Pressable
              key={url}
              accessibilityLabel={'Photo ' + (i + 1)}
              onPress={() => setIndex(i)}
              style={{
                width: 62,
                padding: 2,
                borderRadius: 16,
                borderWidth: 2,
                borderColor: i === index ? c.gold : c.line,
              }}
            >
              <Photo item={item} index={i} height={54} />
            </Pressable>
          ))}
        </View>
      )}
      <Text style={s.tag}>
        {condition[item.condition]} ·{' '}
        {item.warranty_months ? 'Garantie ' + item.warranty_months + ' mois' : 'Sans garantie'}
      </Text>
      <Text style={s.h1}>{title(item)}</Text>
      <Button
        secondary
        disabled={saving}
        label={favorites.includes(item.id) ? 'Retirer des favoris' : 'Ajouter aux favoris'}
        onPress={() =>
          user
            ? syncFavorites(item.id, !favorites.includes(item.id))
            : router.push({ pathname: '/connexion', params: { next: 'product-' + item.id } })
        }
      />
      {!!favoriteError && <Text style={s.error}>{favoriteError}</Text>}
      <Text style={[s.h2, { color: c.gold }]}>
        {price(item.price)}
        {item.negotiable ? ' · Négociable' : ''}
      </Text>
      <Text style={s.h2}>Disponibilité</Text>
      <View style={s.wrap}>
        {item.stocks.map((st) => (
          <Choice
            key={st.id}
            active={stock?.id === st.id}
            label={st.location + ' · ' + st.quantity}
            onPress={() => setLocation(st.id)}
          />
        ))}
      </View>
      <Button
        disabled={!canAdd}
        label={
          canAdd
            ? 'Ajouter au panier'
            : stock?.quantity
              ? 'Quantité maximale au panier'
              : 'Rupture de stock'
        }
        onPress={() => {
          if (stock && canAdd) {
            setQty(stock.id, (cart[stock.id] || 0) + 1);
            router.push('/commande');
          }
        }}
      />
      <Button
        secondary
        label={item.negotiable ? 'Négocier sur WhatsApp' : 'Poser une question'}
        onPress={() => router.push({ pathname: '/contact', params: { product: title(item) } })}
      />
      {Object.entries(item.specifications)
        .filter(([, value]) => value)
        .map(([key, value]) => (
          <View key={key} style={{ gap: 4 }}>
            <Text style={s.muted}>{labels[key] || key}</Text>
            <Text style={s.text}>{value}</Text>
            <View style={s.split} />
          </View>
        ))}
    </Page>
  );
}
