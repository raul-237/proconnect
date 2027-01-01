import { signOut } from '../services/api';
import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Icon, Page } from '../components/shop';
import { useShop } from '../store/shop';
import { s } from '../theme/shop';
export default function Profile() {
  const { user, setUser, clear } = useShop();
  const [error, setError] = useState('');
  async function logout() {
    try {
      await signOut();
      clear();
      setUser(null);
      router.dismissAll();
      router.replace('/accueil');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <Page title="Mon profil" tabs back={false}>
      <View style={s.panel}>
        <Icon name="profile" />
        <Text style={s.h1}>{user?.name || 'Bienvenue'}</Text>
        <Text style={s.muted}>
          {user?.email || 'Connectez-vous pour retrouver vos commandes et vos achats.'}
        </Text>
      </View>
      {user ? (
        <>
          <Button label="Informations personnelles" onPress={() => router.push('/informations')} />
          <Button secondary label="Sécurité" onPress={() => router.push('/securite')} />
          <Button secondary label="Commandes et achats" onPress={() => router.push('/historique')} />
        </>
      ) : (
        <>
          <Button label="Se connecter" onPress={() => router.push('/connexion')} />
          <Button secondary label="Créer mon compte" onPress={() => router.push('/inscription')} />
        </>
      )}
      <Button secondary label="Contacter ProConnect+" onPress={() => router.push('/contact')} />
      {user && <Button secondary label="Se déconnecter" onPress={logout} />}
      {!!error && <Text style={s.error}>{error}</Text>}
    </Page>
  );
}
