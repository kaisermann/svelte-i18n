import { get } from 'svelte/store';

import { lookup } from '../../../src/runtime/modules/lookup';
import {
  getPossibleLocales,
  getCurrentLocale,
  $locale,
} from '../../../src/runtime/stores/locale';
import { getOptions, init } from '../../../src/runtime/configs';
import { register, isLoading, waitLocale } from '../../../src/runtime';
import { hasLocaleQueue } from '../../../src/runtime/modules/loaderQueue';

beforeEach(() => {
  init({ fallbackLocale: undefined as any });
  $locale.set(undefined);
});

test('sets and gets the fallback locale', () => {
  init({ fallbackLocale: 'en' });
  expect(getOptions().fallbackLocale).toBe('en');
});

test('gets all possible locales from a reference locale', () => {
  expect(getPossibleLocales('en-US')).toEqual(['en-US', 'en']);
  expect(getPossibleLocales('az-Cyrl-AZ')).toEqual([
    'az-Cyrl-AZ',
    'az-Cyrl',
    'az',
  ]);
});

test('gets all fallback locales of a locale including the global fallback locale', () => {
  init({ fallbackLocale: 'pt' });
  expect(getPossibleLocales('en-US')).toEqual(['en-US', 'en', 'pt']);
  expect(getPossibleLocales('az-Cyrl-AZ')).toEqual([
    'az-Cyrl-AZ',
    'az-Cyrl',
    'az',
    'pt',
  ]);
});

test('remove duplicate fallback locales', () => {
  expect(getPossibleLocales('en-AU', 'en-GB')).toEqual([
    'en-AU',
    'en',
    'en-GB',
  ]);
});

test('gets all fallback locales of a locale including the global fallback locale and its fallbacks', () => {
  expect(getPossibleLocales('en-US', 'pt-BR')).toEqual([
    'en-US',
    'en',
    'pt-BR',
    'pt',
  ]);
  expect(getPossibleLocales('en-US', 'pt-BR')).toEqual([
    'en-US',
    'en',
    'pt-BR',
    'pt',
  ]);
  expect(getPossibleLocales('az-Cyrl-AZ', 'pt-BR')).toEqual([
    'az-Cyrl-AZ',
    'az-Cyrl',
    'az',
    'pt-BR',
    'pt',
  ]);
});

test("don't list fallback locale twice", () => {
  expect(getPossibleLocales('pt-BR', 'pt-BR')).toEqual(['pt-BR', 'pt']);
  expect(getPossibleLocales('pt', 'pt-BR')).toEqual(['pt', 'pt-BR']);
});

test('gets the current locale', () => {
  expect(getCurrentLocale()).toBeUndefined();
  $locale.set('es-ES');
  expect(getCurrentLocale()).toBe('es-ES');
});

test('if no initial locale is set, set the locale to the fallback', () => {
  init({ fallbackLocale: 'pt' });
  expect(get($locale)).toBe('pt');
  expect(getOptions().fallbackLocale).toBe('pt');
});

test('if no initial locale was found, set to the fallback locale', () => {
  init({
    fallbackLocale: 'en',
  });
  expect(get($locale)).toBe('en');
  expect(getOptions().fallbackLocale).toBe('en');
});

test('should flush the queue of the locale when changing the store value', async () => {
  register(
    'en',
    () => new Promise((res) => setTimeout(() => res({ foo: 'Foo' }), 50)),
  );

  expect(hasLocaleQueue('en')).toBe(true);

  await $locale.set('en');

  expect(hasLocaleQueue('en')).toBe(false);
  expect(lookup('foo', 'en')).toBe('Foo');
});

function registerDeferred(locale: string, greeting: string) {
  let release: () => void;

  const messages = new Promise((resolve) => {
    release = () => resolve({ greeting });
  });

  register(locale, () => messages);

  return () => release();
}

test('a slow initial locale cannot overwrite a later selection', async () => {
  const resolveEnglish = registerDeferred('en', 'Hello');

  register('de', async () => ({ greeting: 'Hallo' }));

  const initial = init({ initialLocale: 'en', fallbackLocale: 'fr' });

  await $locale.set('de');
  resolveEnglish();
  await initial;

  expect(get($locale)).toBe('de');
  expect(document.documentElement.lang).toBe('de');
  expect(lookup('greeting', 'en')).toBe('Hello');
});

test('waitLocale waits for the latest selection when the initial locale loads first', async () => {
  register('en', async () => ({ greeting: 'Hello' }));
  const resolveGerman = registerDeferred('de', 'Hallo');

  const initial = init({ fallbackLocale: 'en' });
  const selected = $locale.set('de');
  const waited = waitLocale().then(() => get($locale));

  await initial;
  const loading = get(isLoading);

  resolveGerman();
  await selected;

  expect(await waited).toBe('de');
  expect(loading).toBe(true);
  expect(get(isLoading)).toBe(false);
});

test('regional selections share the pending parent dictionary', async () => {
  const resolveParent = registerDeferred('pt', 'Olá');
  const first = $locale.set('pt-BR');
  const latest = $locale.set('pt-PT');
  const beforeLoad = get($locale);
  const waited = waitLocale().then(() => lookup('greeting', 'pt-PT'));

  await Promise.resolve();
  resolveParent();
  await Promise.all([first, latest]);

  expect(beforeLoad).toBeUndefined();
  expect(await waited).toBe('Olá');
  expect(get($locale)).toBe('pt-PT');
});

test('a selection waits for the fallback started during init', async () => {
  const resolveFallback = registerDeferred('it', 'Ciao');
  const initial = init({ fallbackLocale: 'it' });
  const selected = $locale.set('es');
  const loading = get(isLoading);
  const waited = waitLocale('es').then(() => lookup('greeting', 'es'));

  await Promise.resolve();
  resolveFallback();
  await Promise.all([initial, selected]);

  expect(loading).toBe(true);
  expect(await waited).toBe('Ciao');
  expect(get($locale)).toBe('es');
});

test('a synchronous selection supersedes an earlier loader', async () => {
  register('en', async () => ({ greeting: 'Hello' }));
  const initial = $locale.set('en');

  $locale.set('fr');
  expect(get(isLoading)).toBe(false);
  await initial;
  expect(get($locale)).toBe('fr');
});

test('update waits for the selected dictionary before publishing the locale', async () => {
  const release = registerDeferred('de', 'Hallo');

  $locale.set('en');
  $locale.update((value) => (value === 'en' ? 'de' : value));

  const beforeLoad = get($locale);
  const { lang } = document.documentElement;
  const waiting = waitLocale();

  release();
  await waiting;

  expect(beforeLoad).toBe('en');
  expect(lang).toBe('en');
  expect(get($locale)).toBe('de');
  expect(document.documentElement.lang).toBe('de');
  expect(lookup('greeting', 'de')).toBe('Hallo');
});

test('a synchronous update supersedes a previous locale request', async () => {
  const release = registerDeferred('de', 'Hallo');
  const first = $locale.set('de');

  $locale.update(() => 'fr');
  const loading = get(isLoading);

  release();
  await first;

  expect(get($locale)).toBe('fr');
  expect(document.documentElement.lang).toBe('fr');
  expect(loading).toBe(false);
});

test('update receives the stored value even when it is null', () => {
  $locale.set(null);
  $locale.update((value) => (value === null ? 'fr' : 'en'));
  expect(get($locale)).toBe('fr');
});

test('a selection made inside a loader takes precedence', async () => {
  register('de', async () => {
    $locale.set('fr');

    return { greeting: 'Hallo' };
  });

  await $locale.set('de');

  expect(get($locale)).toBe('fr');
  expect(get(isLoading)).toBe(false);
});

test('a selection made by a loading subscriber takes precedence', async () => {
  register('en', async () => ({ greeting: 'Hello' }));
  const unsubscribe = isLoading.subscribe((loading) => {
    if (loading) $locale.set('fr');
  });

  await $locale.set('en');
  unsubscribe();

  expect(get($locale)).toBe('fr');
  expect(get(isLoading)).toBe(false);
});

test('selecting a locale again waits for its in-flight loader', async () => {
  const resolveEnglish = registerDeferred('en', 'Hello');
  const initial = $locale.set('en');

  $locale.set('fr');
  const selected = $locale.set('en');
  const beforeLoad = get($locale);

  resolveEnglish();
  await Promise.all([initial, selected]);

  expect(beforeLoad).toBe('fr');
  expect(get($locale)).toBe('en');
  expect(get(isLoading)).toBe(false);
});

test('if no locale is set, ignore the loading delay', async () => {
  register(
    'en',
    () => new Promise((res) => setTimeout(() => res({ foo: 'Foo' }), 50)),
  );

  const promise = $locale.set('en');

  expect(get(isLoading)).toBe(true);

  await promise;

  expect(get(isLoading)).toBe(false);
});

test("if a locale is set, don't ignore the loading delay", async () => {
  register(
    'en',
    () => new Promise((res) => setTimeout(() => res({ foo: 'Foo' }), 50)),
  );
  register(
    'pt',
    () => new Promise((res) => setTimeout(() => res({ foo: 'Foo' }), 50)),
  );

  await $locale.set('en');
  const promise = $locale.set('pt');

  expect(get(isLoading)).toBe(false);

  await promise;

  expect(get(isLoading)).toBe(false);
});
