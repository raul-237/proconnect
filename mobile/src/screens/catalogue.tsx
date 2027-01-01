import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, Text, View } from 'react-native';
import { Button, Choice, Field, hero, Icon, logo, Page } from '../components/shop';
import { base } from '../services/api';
import { available, condition, price, title, type Product } from '../services/shop';
import { useShop } from '../store/shop';
import { c, s } from '../theme/shop';

export function Photo({
  item,
  index = 0,
  height = 148,
}: {
  item: Product;
  index?: number;
  height?: number;
}) {
  const url = item.photos[index];
  const [failed, setFailed] = useState('');
  return url && failed !== url ? (
    <Image
      accessibilityLabel={title(item)}
      source={{ uri: base + url }}
      resizeMode="contain"
      onError={() => setFailed(url)}
      style={{ width: '100%', height, backgroundColor: '#F4F3F1', borderRadius: 13 }}
    />
  ) : (
    <View style={[s.center, { height }]}>
      <Icon name="catalogue" />
      <Text style={s.muted}>Sans photo</Text>
    </View>
  );
}

export function Cards({ items }: { items: Product[] }) {
  const { error, loading, refresh, products } = useShop();
  if (loading) return <ActivityIndicator color={c.gold} />;
  return (
    <>
      {!!error && (
        <>
          <Text style={s.error}>{error}</Text>
          <Button secondary label="Réessayer" onPress={refresh} />
        </>
      )}
      {!error && !items.length && (
        <Text style={s.muted}>
          {products.length
            ? 'Aucun téléphone ne correspond à ces filtres.'
            : 'Aucune annonce publiée pour le moment.'}
        </Text>
      )}
      <View style={[s.wrap, { justifyContent: 'space-between', rowGap: 16 }]}>
        {items.map((p) => (
          <Pressable
            accessibilityRole="button"
            key={p.id}
            style={[s.panel, { width: '48%', padding: 10, gap: 8 }]}
            onPress={() => router.push({ pathname: '/produit', params: { id: p.id } })}
          >
            <Photo item={p} />
            <Text style={s.muted}>
              {condition[p.condition]}
              {p.specifications.storage ? ' · ' + p.specifications.storage : ''}
            </Text>
            <Text style={[s.text, { fontWeight: '700' }]}>{title(p)}</Text>
            <Text style={s.link}>{price(p.price)}</Text>
            {!available(p) && <Text style={s.error}>Épuisé</Text>}
          </Pressable>
        ))}
      </View>
    </>
  );
}
export function Home() {
  const { products } = useShop();
  return (
    <Page tabs>
      <View style={s.row}>
        <Image source={logo} resizeMode="contain" style={{ width: 100, height: 65 }} />
        <View style={s.row}>
          <Pressable
            accessibilityLabel="Recherche"
            style={[s.center, { width: 44, height: 44 }]}
            onPress={() => router.push('/explore')}
          >
            <Icon name="search" />
          </Pressable>
          <Pressable
            accessibilityLabel="Contact"
            style={[s.center, { width: 44, height: 44 }]}
            onPress={() => router.push('/contact')}
          >
            <Icon name="contact" />
          </Pressable>
        </View>
      </View>
      <View style={[s.panel, { backgroundColor: '#000', overflow: 'hidden', gap: 8, padding: 20 }]}>
        <Text style={s.tag}>PROCONNECT+ / SALES</Text>
        <Text style={s.h1}>Catalogue téléphones</Text>
        <Text style={s.muted}>Découvrez nos appareils</Text>
        <Image source={hero} resizeMode="contain" style={{ width: '100%', height: 218 }} />
        <Button label="Voir les produits  →" onPress={() => router.navigate('/catalogue')} />
      </View>
      <View style={s.row}>
        <Text style={s.h2}>Notre sélection</Text>
        <Pressable onPress={() => router.navigate('/catalogue')}>
          <Text style={s.link}>Tout voir</Text>
        </Pressable>
      </View>
      <Cards items={products.filter(available).slice(0, 4)} />
      <Button
        secondary
        label="Besoin de conseils ? Contactez-nous"
        onPress={() => router.push('/contact')}
      />
    </Page>
  );
}
export function Catalogue({ search = false }: { search?: boolean }) {
  const { products, refresh } = useShop();
  const [term, setTerm] = useState('');
  const [brand, setBrand] = useState('');
  const [state, setState] = useState('');
  const [budget, setBudget] = useState('');
  const [inStock, setInStock] = useState(false);
  const brands = Array.from(new Set(products.map((p) => p.brand).filter((b): b is string => !!b)));
  const results = products.filter(
    (p) =>
      (!brand || p.brand === brand) &&
      (!state || p.condition === state) &&
      (!budget || Number(p.price) <= Number(budget)) &&
      (!inStock || available(p) > 0) &&
      [title(p), ...Object.values(p.specifications), ...p.stocks.map((st) => st.location)]
        .join(' ')
        .toLowerCase()
        .includes(term.toLowerCase().trim()),
  );
  return (
    <Page title={search ? 'Recherche' : 'Catalogue'} tabs back={search}>
      {search ? (
        <Field
          label="Rechercher"
          autoFocus
          placeholder="Modèle, capacité, ville…"
          value={term}
          onChangeText={setTerm}
        />
      ) : (
        <Pressable onPress={() => router.push('/explore')} style={[s.input, s.row]}>
          <Icon name="search" />
          <Text style={[s.muted, { flex: 1 }]}>Rechercher et filtrer</Text>
        </Pressable>
      )}
      <View style={s.wrap}>
        {['', ...brands].map((b) => (
          <Choice
            key={b}
            label={b || 'Toutes les marques'}
            active={brand === b}
            onPress={() => setBrand(b)}
          />
        ))}
      </View>
      {search && (
        <>
          <View style={s.wrap}>
            {Object.entries(condition).map(([id, text]) => (
              <Choice
                key={id}
                label={text}
                active={state === id}
                onPress={() => setState(id === state ? '' : id)}
              />
            ))}
            <Choice label="En stock" active={inStock} onPress={() => setInStock(!inStock)} />
          </View>
          <Field
            label="Prix maximum (FCFA)"
            keyboardType="number-pad"
            value={budget}
            placeholder="Sans limite"
            onChangeText={(v) => setBudget(v.replace(/\D/g, ''))}
          />
          <Pressable
            onPress={() => {
              setBrand('');
              setTerm('');
              setBudget('');
              setState('');
              setInStock(false);
            }}
          >
            <Text style={s.link}>Effacer les filtres</Text>
          </Pressable>
        </>
      )}
      <View style={s.row}>
        <Text style={s.h2}>
          {results.length} appareil{results.length === 1 ? '' : 's'}
        </Text>
        <Pressable onPress={refresh}>
          <Text style={s.link}>Actualiser</Text>
        </Pressable>
      </View>
      <Cards items={results} />
    </Page>
  );
}
