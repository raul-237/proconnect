import { router, usePathname } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { c, s } from '../theme/shop';
import { useShop } from '../store/shop';

export const logo = require('../../assets/images/proconnect.jpeg');
export const hero = require('../../assets/images/phones.png');
const icons = {
  home: { ios: 'house', android: 'home', web: 'home' },
  catalogue: { ios: 'square.grid.2x2', android: 'grid_view', web: 'grid_view' },
  bag: { ios: 'bag', android: 'shopping_bag', web: 'shopping_bag' },
  heart: { ios: 'heart', android: 'favorite', web: 'favorite' },
  profile: { ios: 'person', android: 'person', web: 'person' },
  search: { ios: 'magnifyingglass', android: 'search', web: 'search' },
  back: { ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' },
  contact: { ios: 'message', android: 'chat', web: 'chat' },
} as const;
export function Icon({ name, active = true }: { name: keyof typeof icons; active?: boolean }) {
  return <SymbolView name={icons[name]} size={23} tintColor={active ? c.gold : c.muted} />;
}
export function Button({
  label,
  onPress,
  disabled,
  secondary,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.button,
        secondary && { backgroundColor: c.panel },
        { opacity: disabled ? 0.45 : pressed ? 0.75 : 1 },
      ]}
    >
      <Text style={{ fontWeight: '700', color: secondary ? c.white : c.ink, fontSize: 16 }}>
        {label}
      </Text>
    </Pressable>
  );
}
export function Choice({
  label,
  onPress,
  active,
}: {
  label: string;
  onPress: () => void;
  active: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[s.chip, active && s.selected]}
    >
      <Text style={active ? s.link : s.text}>{label}</Text>
    </Pressable>
  );
}
export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: 7 }}>
      <Text style={s.muted}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={c.muted}
        selectionColor={c.gold}
        {...props}
        style={s.input}
      />
    </View>
  );
}
const links = [
  ['/accueil', 'home', 'Accueil'],
  ['/catalogue', 'catalogue', 'Catalogue'],
  ['/commandes', 'bag', 'Commandes'],
  ['/favoris', 'heart', 'Favoris'],
  ['/profil', 'profile', 'Profil'],
] as const;
const parents: Record<string, string> = {
  '/explore': '/catalogue',
  '/produit': '/catalogue',
  '/commande': '/commandes',
  '/historique': '/commandes',
  '/livraison': '/commandes',
  '/paiement': '/commandes',
  '/informations': '/profil',
  '/securite': '/profil',
};
function Bar() {
  const path = usePathname();
  const { count } = useShop();
  return (
    <View style={s.bar}>
      {links.map(([route, icon, label]) => {
        const active = (parents[path] ?? path) === route;
        return (
          <Pressable
            key={route}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={{ flex: 1, alignItems: 'center', gap: 4, minHeight: 46 }}
            onPress={() => {
              if (!active || path !== route) router.navigate(route);
            }}
          >
            <Icon name={icon} active={active} />
            <Text
              adjustsFontSizeToFit
              numberOfLines={1}
              style={{ fontSize: 11, color: active ? c.gold : c.muted, fontWeight: '600' }}
            >
              {label}
            </Text>
            {icon === 'bag' && count > 0 && (
              <Text style={{ position: 'absolute', top: 0, right: 5, color: c.gold, fontSize: 11 }}>
                {count}
              </Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}
export function Page({
  children,
  title,
  tabs = false,
  back = true,
}: {
  children: ReactNode;
  title?: string;
  tabs?: boolean;
  back?: boolean;
}) {
  return (
    <SafeAreaView style={s.page}>
      <KeyboardAvoidingView style={s.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {title && (
          <View style={[s.row, { paddingHorizontal: 20, paddingTop: 8 }]}>
            {back && (
              <Pressable
                accessibilityLabel="Retour"
                onPress={() => (router.canGoBack() ? router.back() : router.replace('/accueil'))}
                style={[s.center, { height: 44, width: 38 }]}
              >
                <Icon name="back" />
              </Pressable>
            )}
            <Text style={[s.h2, { flex: 1 }]}>{title}</Text>
            {title !== 'Contact' && (
              <Pressable
                accessibilityLabel="Contact"
                onPress={() => router.push('/contact')}
                style={[s.center, { width: 44, height: 44 }]}
              >
                <Icon name="contact" />
              </Pressable>
            )}
          </View>
        )}
        <ScrollView
          contentContainerStyle={s.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
      {tabs && <Bar />}
    </SafeAreaView>
  );
}
