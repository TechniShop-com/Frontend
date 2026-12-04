import { useCallback, useEffect, useRef } from 'react';
import { openLayer, type Layer } from '../lib/layerStack';

/**
 * Rejestruje komponent na stosie warstw, gdy `isOpen` jest prawdą (blokada przewijania
 * strony). Zwraca funkcję `isTop` do użycia w obsłudze klawiszy.
 */
export const useLayer = (isOpen: boolean) => {
  const layerRef = useRef<Layer | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const layer = openLayer();
    layerRef.current = layer;
    return () => {
      layer.close();
      if (layerRef.current === layer) layerRef.current = null;
    };
  }, [isOpen]);

  return useCallback(() => layerRef.current?.isTop() ?? false, []);
};
