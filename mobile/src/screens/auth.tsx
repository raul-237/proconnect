import { authenticate, requestPasswordReset } from '../services/api';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image, Text, View } from 'react-native';
import { Button, Choice, Field, logo, Page } from '../components/shop';
import { useShop } from '../store/shop';
import { s } from '../theme/shop';

export function Auth({ register = false }: { register?: boolean }) {
  const { next, changed } = useLocalSearchParams<{ next?: string; changed?: string }>();
  const { setUser } = useShop();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit() {
    if (busy) return;
    setBusy(true);
    setNotice('');
    try {
      if (forgot) {
        const result = await requestPasswordReset(email);
        setNotice(result.message);
        return;
      }
      if (register && password !== confirm) throw Error('Les mots de passe ne correspondent pas.');
      const result = await authenticate(register ? 'register' : 'login', {
        name,
        email,
        password,
        remember: true,
      });
      setUser(result.user);
      router.replace(
        next && /^product-[0-9]+$/.test(next)
          ? { pathname: '/produit', params: { id: next.slice(8) } }
          : next === 'favorites'
            ? '/favoris'
            : next === 'cart'
              ? '/commande'
              : next === 'orders'
                ? '/historique'
                : '/accueil',
      );
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Page title={forgot ? 'Récupération' : register ? 'Inscription' : 'Connexion'}>
      {changed === '1' && <Text style={s.muted}>Mot de passe modifié. Reconnectez-vous.</Text>}
      <Image
        source={logo}
        resizeMode="contain"
        style={{ width: 125, height: 84, alignSelf: 'center' }}
      />
      <Text style={s.h1}>
        {forgot ? 'Mot de passe oublié ?' : register ? 'Créer un compte' : 'Bon retour'}
      </Text>
      {register && <Field label="Nom complet" value={name} autoComplete="name" onChangeText={setName} />}
      <Field
        label="Adresse e-mail"
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
      />
      {!forgot && (
        <>
          <Field
            label="Mot de passe"
            placeholder="12 caractères minimum"
            value={password}
            autoCapitalize="none"
            autoComplete={register ? 'new-password' : 'current-password'}
            secureTextEntry={!show}
            onChangeText={setPassword}
          />
          {register && (
            <Field
              label="Confirmation"
              value={confirm}
              secureTextEntry={!show}
              onChangeText={setConfirm}
            />
          )}
          <View style={s.wrap}>
            <Choice active={show} label={show ? 'Masquer' : 'Afficher'} onPress={() => setShow(!show)} />
            {!register && (
              <Choice
                active={false}
                label="Mot de passe oublié ?"
                onPress={() => {
                  setForgot(true);
                  setNotice('');
                }}
              />
            )}
          </View>
        </>
      )}
      {!!notice && (
        <Text accessibilityLiveRegion="polite" style={s.text}>
          {notice}
        </Text>
      )}
      <Button
        disabled={busy}
        label={
          busy
            ? 'Veuillez patienter…'
            : forgot
              ? 'Demander un lien'
              : register
                ? 'Créer mon compte'
                : 'Se connecter'
        }
        onPress={submit}
      />
      <Button
        secondary
        label={register || forgot ? 'Retour à la connexion' : 'Créer un compte'}
        onPress={() => {
          if (forgot) {
            setForgot(false);
            setNotice('');
          } else
            router.replace({
              pathname: register ? '/connexion' : '/inscription',
              params: { next: next || '' },
            });
        }}
      />
    </Page>
  );
}
