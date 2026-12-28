import { useWindowDimensions } from 'react-native';

export type LayoutSize = 'phone' | 'tablet' | 'desktop';

/**
 * Screen size: phone (one column), tablet / iPad (two columns), desktop
 * (up to three columns, sidebar navigation).
 */
export function useLayout() {
  const { width } = useWindowDimensions();
  const size: LayoutSize = width < 700 ? 'phone' : width < 1100 ? 'tablet' : 'desktop';
  const columns = size === 'phone' ? 1 : size === 'tablet' ? 2 : 3;
  return { width, size, columns, wide: size !== 'phone' };
}
