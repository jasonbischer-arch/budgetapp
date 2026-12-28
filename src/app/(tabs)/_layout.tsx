import { SymbolView } from 'expo-symbols';
import { Tabs } from 'expo-router/js-tabs';
import type { ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useLayout } from '@/hooks/use-layout';
import { useTheme } from '@/hooks/use-theme';

type IconName = { ios: string; android: string; web: string };

function icon(name: IconName) {
  return ({ color }: { color: ColorValue }) => (
    <SymbolView name={name as never} tintColor={color as string} size={22} />
  );
}

export default function TabsLayout() {
  const c = useTheme();
  const layout = useLayout();
  // On a computer the tabs become a sidebar, leaving the full height for content.
  const side = layout.size === 'desktop';
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarPosition: side ? 'left' : 'bottom',
        tabBarVariant: side ? 'material' : 'uikit',
        tabBarLabelPosition: layout.wide ? 'beside-icon' : 'below-icon',
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.textSecondary,
        // Tall enough for icon + label, plus the iPhone home-indicator area.
        tabBarStyle: side
          ? { backgroundColor: c.card, borderRightColor: c.border }
          : {
              backgroundColor: c.card,
              borderTopColor: c.border,
              height: 64 + insets.bottom,
              paddingTop: 4,
              paddingBottom: Math.max(insets.bottom, 4),
            },
        tabBarLabelStyle: layout.wide
          ? { fontSize: 13, fontWeight: '600', lineHeight: 16 }
          : { fontSize: 10, fontWeight: '600', lineHeight: 13, letterSpacing: -0.3 },
        tabBarItemStyle: { paddingLeft: 1, paddingRight: 1 },
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: icon({ ios: 'house.fill', android: 'home', web: 'home' }),
        }}
      />
      <Tabs.Screen
        name="networth"
        options={{
          title: 'Accounts',
          tabBarIcon: icon({ ios: 'building.columns.fill', android: 'account_balance', web: 'account_balance' }),
        }}
      />
      <Tabs.Screen
        name="transactions"
        options={{
          title: 'Transactions',
          tabBarIcon: icon({ ios: 'list.bullet', android: 'list', web: 'list' }),
        }}
      />
      <Tabs.Screen
        name="reports"
        options={{
          title: 'Reports',
          tabBarIcon: icon({ ios: 'chart.bar.fill', android: 'bar_chart', web: 'bar_chart' }),
        }}
      />
      <Tabs.Screen
        name="budget"
        options={{
          title: 'Budget',
          tabBarIcon: icon({ ios: 'chart.pie.fill', android: 'pie_chart', web: 'pie_chart' }),
        }}
      />
    </Tabs>
  );
}
