import { useEffect, useState } from 'react';
import { getLocalStoredReviews } from '../services/api';

export interface ReviewSummary {
  average: number;
  count: number;
}

const REVIEWS_EVENT = 'technishop_reviews_updated';

const summarize = (): Map<string, ReviewSummary> => {
  const totals = new Map<string, { sum: number; count: number }>();
  for (const review of getLocalStoredReviews()) {
    if (!review || typeof review.productId !== 'string' || typeof review.rating !== 'number') continue;
    const entry = totals.get(review.productId) ?? { sum: 0, count: 0 };
    entry.sum += review.rating;
    entry.count += 1;
    totals.set(review.productId, entry);
  }
  const result = new Map<string, ReviewSummary>();
  totals.forEach(({ sum, count }, productId) => {
    result.set(productId, { average: Math.round((sum / count) * 10) / 10, count });
  });
  return result;
};

/**
 * Średnie oceny produktów na podstawie zapisanych opinii.
 * Odświeża się po dodaniu opinii (także w innej karcie przeglądarki).
 */
export const useReviewSummaries = (): Map<string, ReviewSummary> => {
  const [summaries, setSummaries] = useState(summarize);

  useEffect(() => {
    const refresh = () => setSummaries(summarize());
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'technishop_reviews' || event.key === null) refresh();
    };
    window.addEventListener(REVIEWS_EVENT, refresh);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(REVIEWS_EVENT, refresh);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  return summaries;
};
