import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { Button, Page, Icon } from '../components/shop';
import { useShop } from '../store/shop';
import { price } from '../services/shop';
import { s } from '../theme/shop';
export default function Orders() {
  const { count, total } = useShop();
  return (
    <Page tabs back={false} title="Commandes">
      <View style={s.panel}>
        <Icon name="bag" />
        <Text style={s.h1}>Mon panier</Text>
        <Text style={s.muted}>
          {count
            ? count + ' article' + (count > 1 ? 's' : '') + ' · ' + price(total)
            : 'Votre panier est vide.'}
        </Text>
        <Button
          label="Nouvelle commande"
          onPress={() => router.push(count ? '/commande' : '/catalogue')}
        />
      </View>
      <Button secondary label="Historique" onPress={() => router.push('/historique')} />
    </Page>
  );
}
