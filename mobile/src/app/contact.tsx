import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image, Linking, Text } from 'react-native';
import { Button, logo, Page } from '../components/shop';
import { phone } from '../services/shop';
import { s } from '../theme/shop';
export default function Contact() {
  const { product } = useLocalSearchParams<{ product?: string }>();
  const [error, setError] = useState('');
  const message =
    'Bonjour ProConnect+, ' +
    (product
      ? 'je souhaite des informations sur le modèle ' + product + '.'
      : 'je souhaite un conseil pour choisir un téléphone.');
  const open = (url: string) =>
    Linking.openURL(url).catch(() => setError('Ouverture impossible. Utilisez le numéro affiché.'));
  return (
    <Page title="Contact">
      <Image
        source={logo}
        resizeMode="contain"
        style={{ width: 164, height: 112, alignSelf: 'center' }}
      />
      <Text style={s.tag}>CONTACT</Text>
      <Text style={s.h1}>Parlons de votre prochain téléphone.</Text>
      <Text style={s.text}>
        {product ||
          'Pour une question sur un appareil, un retrait ou une livraison, contactez la boutique.'}
      </Text>
      <Text style={s.h2} selectable>
        +237 620 726 309
      </Text>
      <Button
        label="Écrire sur WhatsApp"
        onPress={() => open('https://wa.me/' + phone + '?text=' + encodeURIComponent(message))}
      />
      <Button secondary label="Appeler la boutique" onPress={() => open('tel:+' + phone)} />
      {!!error && <Text style={s.error}>{error}</Text>}
    </Page>
  );
}
