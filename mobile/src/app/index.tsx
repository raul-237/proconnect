import { router } from 'expo-router';
import { useEffect } from 'react';
import { Image, View, Text } from 'react-native';
import { logo } from '../components/shop';
import { s } from '../theme/shop';
import { useShop } from '../store/shop';

export default function Launch() {
  const { user } = useShop();
  useEffect(() => {
    const timer = setTimeout(() => router.replace(user ? '/accueil' : '/bienvenue'), 1100);
    return () => clearTimeout(timer);
  }, [user]);
  return (
    <View style={[s.page, s.center]}>
      <Image source={logo} resizeMode="contain" style={{ width: 215, height: 140 }} />
      <Text style={s.tag}>S A L E S</Text>
    </View>
  );
}
