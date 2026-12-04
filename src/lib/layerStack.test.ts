import { describe, expect, it } from 'vitest';
import { openLayer, openLayerCount } from './layerStack';

describe('layerStack', () => {
  it('restores scrolling only when the last layer closes, in any order', () => {
    const body = { style: { overflow: 'auto' } };
    const fitFinder = openLayer(body);
    const search = openLayer(body);
    expect(body.style.overflow).toBe('hidden');

    fitFinder.close(); // closed out of order — the bug scenario
    expect(body.style.overflow).toBe('hidden');
    search.close();
    expect(body.style.overflow).toBe('auto');
    expect(openLayerCount()).toBe(0);
  });

  it('only the topmost layer is on top; closing it hands over to the one below', () => {
    const body = { style: { overflow: '' } };
    const drawer = openLayer(body);
    const modal = openLayer(body);
    expect(modal.isTop()).toBe(true);
    expect(drawer.isTop()).toBe(false);
    modal.close();
    expect(drawer.isTop()).toBe(true);
    drawer.close();
  });

  it('closing twice is harmless and a closed layer is never on top', () => {
    const body = { style: { overflow: '' } };
    const a = openLayer(body);
    const b = openLayer(body);
    b.close();
    b.close();
    expect(b.isTop()).toBe(false);
    expect(body.style.overflow).toBe('hidden');
    a.close();
    expect(body.style.overflow).toBe('');
  });
});
