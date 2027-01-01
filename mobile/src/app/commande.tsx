import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { Button, Choice, Page } from '../components/shop';
import { price, title } from '../services/shop';
import { useShop } from '../store/shop';
import { Photo } from '../screens/catalogue';
import { s } from '../theme/shop';

export default function Cart() {
  const { cart, lines, count, total, setQty, user, clear } = useShop();
  const invalid =
    lines.some((l) => l.qty > l.s.quantity) ||
    lines.length !== Object.values(cart).filter(Boolean).length;
  return (
    <Page title="Mon panier" tabs>
      {!count && <Text style={s.text}>Votre panier est vide.</Text>}
      {lines.map(({ p, s: site, qty }) => (
        <View style={s.panel} key={site.id}>
          <View style={s.row}>
            <View style={{ width: 72 }}>
              <Photo item={p} height={76} />
            </View>
            <View style={{ flex: 1, gap: 5 }}>
              <Text style={s.text}>{title(p)}</Text>
              <Text style={s.muted}>{site.location}</Text>
              <Text style={s.link}>{price(Number(p.price) * qty)}</Text>
            </View>
          </View>
          <View style={s.row}>
            <Choice
              label={qty === 1 ? 'Retirer' : '−'}
              active={false}
              onPress={() => setQty(site.id, qty - 1)}
            />
            <Text style={s.text}>{qty}</Text>
            <Choice
              label="＋"
              active={false}
              onPress={() => setQty(site.id, Math.min(qty + 1, site.quantity))}
            />
          </View>
        </View>
      ))}
      {count > 0 && (
        <>
          <View style={s.row}>
            <Text style={s.h2}>Total</Text>
            <Text style={s.h2}>{price(total)}</Text>
          </View>
          {invalid && (
            <>
              <Text style={s.error}>Un article est indisponible. Vérifiez les quantités.</Text>
              <Button secondary label="Vider le panier" onPress={clear} />
            </>
          )}
          <Button
            disabled={invalid}
            label={user ? 'Choisir la livraison' : 'Se connecter pour commander'}
            onPress={() =>
              user
                ? router.push('/livraison')
                : router.push({ pathname: '/connexion', params: { next: 'cart' } })
            }
          />
        </>
      )}
      <Button secondary label="Voir le catalogue" onPress={() => router.navigate('/catalogue')} />
    </Page>
  );
}
