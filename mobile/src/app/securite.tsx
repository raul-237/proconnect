import { router } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';
import { Button, Field, Page } from '../components/shop';
import { useShop } from '../store/shop';
import { changePassword } from '../services/api';
import { s } from '../theme/shop';

export default function Security() {
  const { user, setUser, clear } = useShop();
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit() {
    if (busy) return;
    if (password !== confirmation) return setError('Les mots de passe ne correspondent pas.');
    setBusy(true);
    try {
      await changePassword(current, password);
      clear();
      setUser(null);
      router.dismissAll();
      router.replace({ pathname: '/connexion', params: { changed: '1' } });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Page tabs title="Sécurité">
      {user ? (
        <>
          <Text style={s.muted}>
            Choisissez un mot de passe de 12 à 128 caractères. Vous devrez ensuite vous reconnecter.
          </Text>
          <Field
            label="Mot de passe actuel"
            secureTextEntry
            autoComplete="current-password"
            value={current}
            onChangeText={setCurrent}
          />
          <Field
            label="Nouveau mot de passe"
            secureTextEntry
            autoComplete="new-password"
            maxLength={128}
            value={password}
            onChangeText={setPassword}
          />
          <Field
            label="Confirmation"
            secureTextEntry
            autoComplete="new-password"
            maxLength={128}
            value={confirmation}
            onChangeText={setConfirmation}
          />
          {!!error && <Text style={s.error}>{error}</Text>}
          <Button
            disabled={busy || !current || password.length < 12 || !confirmation}
            label="Modifier le mot de passe"
            onPress={submit}
          />
        </>
      ) : (
        <Button label="Se connecter" onPress={() => router.replace('/connexion')} />
      )}
    </Page>
  );
}
