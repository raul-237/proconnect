import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ShopProvider } from '../store/shop';
import { c } from '../theme/shop';

export default function Layout() {
  return (
    <ShopProvider>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }} />
    </ShopProvider>
  );
}
