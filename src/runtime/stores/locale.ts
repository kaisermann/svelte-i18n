import { get, writable } from 'svelte/store';

import { flush, hasActiveFlush, hasLocaleQueue } from '../modules/loaderQueue';
import { getOptions } from '../configs';
import { getClosestAvailableLocale } from './dictionary';
import { $isLoading } from './loading';

let current: string | null | undefined;
let pending: Promise<void> | undefined;
let loadingTimer: number | undefined;
const internalLocale = writable<string | null | undefined>(null);

function getSubLocales(refLocale: string) {
  return refLocale
    .split('-')
    .map((_, i, arr) => arr.slice(0, i + 1).join('-'))
    .reverse();
}

export function getPossibleLocales(
  refLocale: string,
  fallbackLocale = getOptions().fallbackLocale,
): string[] {
  const locales = getSubLocales(refLocale);

  if (fallbackLocale) {
    return [...new Set([...locales, ...getSubLocales(fallbackLocale)])];
  }

  return locales;
}

export function getCurrentLocale() {
  return current ?? undefined;
}

export function getPendingLocaleChange() {
  return pending;
}

internalLocale.subscribe((newLocale: string | null | undefined) => {
  current = newLocale ?? undefined;

  if (typeof window !== 'undefined' && newLocale != null) {
    document.documentElement.setAttribute('lang', newLocale);
  }
});

const set = (newLocale: string | null | undefined): void | Promise<void> => {
  clearTimeout(loadingTimer);
  loadingTimer = undefined;

  if (
    newLocale &&
    getClosestAvailableLocale(newLocale) &&
    (hasLocaleQueue(newLocale) || hasActiveFlush(newLocale))
  ) {
    const { loadingDelay } = getOptions();

    // Older loaders can still populate the dictionary, but only the latest
    // selection should update the active locale and its loading indicator.
    const request = flush(newLocale)
      .then(() => {
        if (pending === request) internalLocale.set(newLocale);
      })
      .finally(() => {
        if (pending !== request) return;
        pending = undefined;
        clearTimeout(loadingTimer);
        loadingTimer = undefined;
        $isLoading.set(false);
      });

    pending = request;

    // if there's no current locale, we don't wait to set isLoading to true
    // because it would break pages when loading the initial locale
    if (
      typeof window !== 'undefined' &&
      getCurrentLocale() != null &&
      loadingDelay
    ) {
      loadingTimer = window.setTimeout(
        () => $isLoading.set(true),
        loadingDelay,
      );
    } else {
      $isLoading.set(true);
    }

    return request;
  }

  pending = undefined;
  internalLocale.set(newLocale);
  if (!pending) $isLoading.set(false);
};

const update: typeof internalLocale.update = (updater) =>
  set(updater(get(internalLocale)));

const $locale = { subscribe: internalLocale.subscribe, set, update };

export { $locale };
