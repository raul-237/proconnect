import { router } from 'expo-router';
import { Image, Text, View, Pressable } from 'react-native';
import { hero, logo, Page, Button } from '../components/shop';
import { s, c } from '../theme/shop';

export default function Welcome() {
  return (
    <Page>
      <View style={s.row}>
        <Image source={logo} style={{ width: 92, height: 60 }} resizeMode="contain" />
        <Pressable onPress={() => router.replace('/accueil')}>
          <Text style={s.link}>Passer →</Text>
        </Pressable>
      </View>
      <View style={[s.center, { flex: 1, minHeight: 230 }]}>
        <Image
          source={hero}
          style={{ width: '100%', height: '100%', position: 'absolute' }}
          resizeMode="contain"
        />
      </View>
      <Text style={s.tag}>PROCONNECT+ / SALES</Text>
      <Text style={[s.h1, { fontSize: 39, lineHeight: 45 }]}>
        Votre prochain{'\n'}
        <Text style={{ color: c.gold }}>smartphone.</Text>
      </Text>
      <Text style={s.text}>
        Comparez les appareils, choisissez votre point de retrait ou faites-vous livrer.
      </Text>
      <Button label="Découvrir la boutique  →" onPress={() => router.replace('/accueil')} />
      <Button secondary label="Se connecter" onPress={() => router.push('/connexion')} />
    </Page>
  );
}
