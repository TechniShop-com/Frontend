/**
 * Stos warstw nakładanych na stronę (modale, szuflady).
 *
 * Każda warstwa osobno zapamiętywała i przywracała `body.style.overflow`, co działało
 * tylko przy zamykaniu w odwrotnej kolejności. Np. FitFinder → Ctrl+K (wyszukiwarka) →
 * zamknięcie FitFindera → zamknięcie wyszukiwarki zostawiało stronę bez przewijania.
 *
 * Tutaj blokadę zakłada pierwsza otwarta warstwa i zdejmuje ostatnia zamknięta,
 * niezależnie od kolejności. `isTop()` pozwala warstwie obsługiwać klawisze (Tab, Esc)
 * tylko wtedy, gdy leży na wierzchu.
 */
export interface Layer {
  isTop: () => boolean;
  close: () => void;
}

const stack: symbol[] = [];
let savedOverflow: string | null = null;

export const openLayer = (body: { style: { overflow: string } } = document.body): Layer => {
  const token = Symbol('layer');
  if (stack.length === 0) {
    savedOverflow = body.style.overflow;
    body.style.overflow = 'hidden';
  }
  stack.push(token);
  let closed = false;
  return {
    isTop: () => !closed && stack[stack.length - 1] === token,
    close: () => {
      if (closed) return;
      closed = true;
      const index = stack.indexOf(token);
      if (index >= 0) stack.splice(index, 1);
      if (stack.length === 0) {
        body.style.overflow = savedOverflow ?? '';
        savedOverflow = null;
      }
    },
  };
};

/** Tylko do testów. */
export const openLayerCount = () => stack.length;
