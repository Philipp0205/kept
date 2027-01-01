/** Whether this device draws the 3D map with its detailed models or simple shapes. */
import type { Quality } from './engine/engine';

export const QUALITY_KEY = 'kept.map.quality';

export function storedQuality(): Quality {
  try {
    return localStorage.getItem(QUALITY_KEY) === 'simple' ? 'simple' : 'detailed';
  } catch {
    return 'detailed';
  }
}
