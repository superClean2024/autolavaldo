import type { Transition } from 'motion/react';

/**
 * Curvas de aceleración (cubic-bezier) reutilizables para mantener
 * un movimiento sobrio, natural y coherente en toda la aplicación.
 */
export const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];
export const EASE_IN_OUT_SMOOTH: [number, number, number, number] = [0.4, 0, 0.2, 1];

export const TRANSITION_FAST: Transition = {
  duration: 0.18,
  ease: EASE_OUT_EXPO,
};

export const TRANSITION_BASE: Transition = {
  duration: 0.26,
  ease: EASE_OUT_EXPO,
};

export const SPRING_LAYOUT: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 36,
  mass: 0.8,
};

export const SPRING_TAB_INDICATOR: Transition = {
  type: 'spring',
  stiffness: 500,
  damping: 38,
};
