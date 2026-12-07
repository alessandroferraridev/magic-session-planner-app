import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Redirect, Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuthState } from '@/auth/AuthProvider';
import { useUnreadCount } from '@/features/inbox/InboxScreen';
import { SyncBridge } from '@/notifications/sync';
import { typography, useColors } from '@/theme/tokens';

type Icon = ComponentProps<typeof MaterialCommunityIcons>['name'];

const TABS = [
  { name: 'discover', label: 'tabs.discover', icon: 'compass-outline', activeIcon: 'compass' },
  {
    name: 'hosted',
    label: 'tabs.games',
    icon: 'calendar-blank-outline',
    activeIcon: 'calendar-star',
  },
  { name: 'host', label: 'tabs.host', icon: 'plus-circle-outline', activeIcon: 'plus-circle' },
  {
    name: 'settings',
    label: 'tabs.profile',
    icon: 'account-circle-outline',
    activeIcon: 'account-circle',
  },
] as const satisfies readonly { name: string; label: string; icon: Icon; activeIcon: Icon }[];

/** Discover is the first tab (and the signed-in start screen). */
export const unstable_settings = { initialRouteName: 'discover' };

/**
 * Signed-in destinations (roadmap step 4): Discover first. Secondary screens
 * (venues, game detail, server status) stay in the root stack above the tabs
 * with a back action.
 */
export default function TabsLayout() {
  const auth = useAuthState();
  if (auth.status === 'loading') return null;
  if (auth.status === 'signed-out' || !auth.onboardingComplete) return <Redirect href="/" />;
  return <SignedInTabs />;
}

function SignedInTabs() {
  const { t } = useTranslation();
  const colors = useColors();
  const unread = useUnreadCount();
  return (
    <>
      <SyncBridge />
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.textMuted,
          tabBarLabelStyle: { fontSize: typography.caption.fontSize, fontWeight: '700' },
          tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        }}
      >
        {TABS.map((tab) => (
          <Tabs.Screen
            key={tab.name}
            name={tab.name}
            options={{
              title: t(tab.label),
              tabBarAccessibilityLabel: t(tab.label),
              tabBarButtonTestID: `tab-${tab.name}`,
              tabBarBadge: tab.name === 'hosted' && unread > 0 ? unread : undefined,
              tabBarIcon: ({ color, focused, size }) => (
                <MaterialCommunityIcons
                  name={focused ? tab.activeIcon : tab.icon}
                  color={color as string}
                  size={size}
                />
              ),
            }}
          />
        ))}
      </Tabs>
    </>
  );
}
