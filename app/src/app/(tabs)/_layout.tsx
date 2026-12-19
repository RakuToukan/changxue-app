import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { colors } from '@/theme/colors';

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border, minHeight: 56 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Lagu', tabBarIcon: ({ color, size }) => <Ionicons name="musical-notes" size={size} color={color as string} /> }} />
      <Tabs.Screen name="deck" options={{ title: 'Deck', tabBarIcon: ({ color, size }) => <Ionicons name="albums" size={size} color={color as string} /> }} />
    </Tabs>
  );
}
