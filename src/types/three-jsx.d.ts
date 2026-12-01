import * as React from 'react';

// @react-three/fiber@8.17.0 zostało opublikowane bez katalogu dist/declarations,
// więc jego typy nie ładują się. Ten plik zastępuje je minimalnie — bez indeksu
// [elemName: string], aby literówki w tagach JSX nadal były wykrywane.
declare module '@react-three/fiber' {
  export const Canvas: React.FC<any>;
  export const useFrame: (callback: (state: any, delta: number) => void, renderPriority?: number) => void;
  export const useThree: (selector?: (state: any) => any) => any;
  export const useLoader: (loader: any, input: any, extensions?: any) => any;
  export const extend: (objects: any) => void;
  export type ThreeElements = Record<string, any>;
}

type ThreeElementProps = {
  children?: React.ReactNode;
  [prop: string]: unknown;
};

declare global {
  namespace JSX {
    interface IntrinsicElements {
      group: ThreeElementProps;
      primitive: ThreeElementProps & { object: unknown };
      ambientLight: ThreeElementProps;
      directionalLight: ThreeElementProps;
      pointLight: ThreeElementProps;
    }
  }
}
