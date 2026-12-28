import type React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { PvpContext } from './pvp';

export type GameCategory = 'Strategy' | 'Board' | 'Card' | 'Mini';

export type GameOutcome = 'win' | 'loss' | 'draw';

export interface GameResult {
  outcome: GameOutcome;
  reason: string;
  details?: string;
}

export interface GameComponentProps {
  onFinish: (result: GameResult) => void;
  soundEnabled: boolean;
  pvp: PvpContext;
}

export interface GameMountOptions {
  onFinish: (result: GameResult) => void;
  soundEnabled: boolean;
  pvp: PvpContext;
}

/**
 * Common decoupled game module interface.
 * Every game exposes metadata, a React component, and a standard `mount(el, opts)`
 * lifecycle method that returns an unmount cleanup function.
 */
export interface GameModule {
  id: string;
  title: string;
  subtitle: string;
  category: GameCategory;
  icon: string;
  accent: string;
  estimatedTime: string;
  description: string;
  Component: React.ComponentType<GameComponentProps>;
  mount: (container: HTMLElement, options: GameMountOptions) => () => void;
}

/**
 * Helper to create a decoupled GameModule with a standard `mount` method.
 */
export function defineGameModule(
  config: Omit<GameModule, 'mount'>
): GameModule {
  return {
    ...config,
    mount(container: HTMLElement, options: GameMountOptions) {
      const root: Root = createRoot(container);
      const Comp = config.Component;
      root.render(
        <Comp
          onFinish={options.onFinish}
          soundEnabled={options.soundEnabled}
          pvp={options.pvp}
        />
      );
      return () => {
        root.unmount();
      };
    },
  };
}
