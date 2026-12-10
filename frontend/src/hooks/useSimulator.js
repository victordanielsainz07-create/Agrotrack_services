import { useSyncExternalStore } from 'react';
import { simulator } from '../services/simulator';

export function useSimulator() {
  return useSyncExternalStore(simulator.subscribe, simulator.getSnapshot);
}
