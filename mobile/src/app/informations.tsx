import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { Button, Page } from '../components/shop';
import { useShop } from '../store/shop';
import { s } from '../theme/shop';
export default function Information() {
  const { user } = useShop();
  return (
    <Page tabs title="Informations personnelles">
      {user ? (
        <View style={s.panel}>
          <Text style={s.muted}>Nom complet</Text>
          <Text selectable style={s.text}>
            {user.name}
          </Text>
          <Text style={s.muted}>Adresse e-mail</Text>
          <Text selectable style={s.text}>
            {user.email}
          </Text>
        </View>
      ) : (
        <Button label="Se connecter" onPress={() => router.replace('/connexion')} />
      )}
    </Page>
  );
}
