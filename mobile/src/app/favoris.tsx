import { router } from 'expo-router';
import { Text } from 'react-native';
import { Button, Page } from '../components/shop';
import { Cards } from '../screens/catalogue';
import { useShop } from '../store/shop';
import { s } from '../theme/shop';
export default function Favorites() {
  const { user, products, favorites, saving, favoriteError, syncFavorites, error, loading } = useShop();
  const items = products.filter((p) => favorites.includes(p.id));
  return (
    <Page tabs back={false} title="Favoris">
      {!user ? (
        <>
          <Text style={s.muted}>Connectez-vous pour retrouver vos téléphones favoris.</Text>
          <Button
            label="Se connecter"
            onPress={() => router.push({ pathname: '/connexion', params: { next: 'favorites' } })}
          />
        </>
      ) : favoriteError ? (
        <>
          <Text style={s.error}>{favoriteError}</Text>
          <Button label="Réessayer" onPress={() => syncFavorites()} />
        </>
      ) : items.length || error || loading ? (
        <Cards items={items} />
      ) : (
        <Text style={s.muted}>
          {saving ? 'Chargement…' : 'Ajoutez un téléphone depuis sa fiche pour le retrouver ici.'}
        </Text>
      )}
      <Button secondary label="Voir le catalogue" onPress={() => router.navigate('/catalogue')} />
    </Page>
  );
}
