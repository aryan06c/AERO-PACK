import type { ComponentProps } from 'react';
import { View } from 'react-native-web';

const padding = {
  top: { paddingTop: 'env(safe-area-inset-top)' },
  right: { paddingRight: 'env(safe-area-inset-right)' },
  bottom: { paddingBottom: 'env(safe-area-inset-bottom)' },
  left: { paddingLeft: 'env(safe-area-inset-left)' },
};

export function SafeAreaView({
  edges = ['top', 'right', 'bottom', 'left'],
  style,
  ...props
}: ComponentProps<typeof View> & { edges?: (keyof typeof padding)[] }) {
  return <View {...props} style={[style, ...edges.map((edge) => padding[edge])]} />;
}
