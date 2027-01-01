import {
  hasLocaleDictionary,
  $dictionary,
  addMessages,
} from '../stores/dictionary';
import { getPossibleLocales } from '../stores/locale';

import type { MessagesLoader } from '../types';

type Queue = Set<MessagesLoader>;
const queue: Record<string, Queue> = {};

export function resetQueues() {
  Object.keys(queue).forEach((key) => {
    delete queue[key];
  });
}

function createLocaleQueue(locale: string) {
  queue[locale] = new Set();
}

function getLocaleQueue(locale: string) {
  return queue[locale];
}

export function hasLocaleQueue(locale?: string | null) {
  if (locale == null) return false;

  return getPossibleLocales(locale).some(
    (localeQueue) => getLocaleQueue(localeQueue)?.size,
  );
}

// A request for pt-BR and one for pt-PT can share the pt dictionary
// without waiting for each other's region-specific loaders.
const activeLoads = new Map<string, Promise<void>>();
const activeFlushes = new Map<string, Promise<void>>();

export function hasActiveFlush(locale: string) {
  return (
    activeFlushes.has(locale) ||
    getPossibleLocales(locale).some((name) => activeLoads.has(name))
  );
}

function loadLocaleQueue(locale: string) {
  const active = activeLoads.get(locale);
  const loaders = getLocaleQueue(locale);

  if (active || !loaders) return active;

  delete queue[locale];

  // Publish the pending selection before a loader can change it.
  const request = Promise.all(
    [...loaders].map((loader) =>
      Promise.resolve()
        .then(() => loader())
        .then((partial) => partial.default || partial),
    ),
  )
    .then((partials) => addMessages(locale, ...partials))
    .finally(() => activeLoads.delete(locale));

  activeLoads.set(locale, request);

  return request;
}

function hasPendingLoad(locale: string) {
  return activeLoads.has(locale) || getLocaleQueue(locale)?.size;
}

export function flush(locale: string): Promise<void> {
  if (locale == null) return Promise.resolve();

  const active = activeFlushes.get(locale);

  if (active) return active;

  const locales = getPossibleLocales(locale);

  if (!locales.some(hasPendingLoad)) return Promise.resolve();

  const request = Promise.all(locales.map(loadLocaleQueue))
    .finally(() => activeFlushes.delete(locale))
    .then(() => {
      // Pick up loaders registered while the previous batch was running.
      if (locales.some(hasPendingLoad)) return flush(locale);
    });

  activeFlushes.set(locale, request);

  return request;
}

export function registerLocaleLoader(locale: string, loader: MessagesLoader) {
  if (!getLocaleQueue(locale)) createLocaleQueue(locale);

  const localeQueue = getLocaleQueue(locale);

  // istanbul ignore if
  if (getLocaleQueue(locale).has(loader)) return;

  if (!hasLocaleDictionary(locale)) {
    $dictionary.update((d) => {
      d[locale] = {};

      return d;
    });
  }

  localeQueue.add(loader);
}
