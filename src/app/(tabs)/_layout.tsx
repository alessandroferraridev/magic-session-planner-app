import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Redirect, Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
 * Bar content height: each tab needs 54 dp (28 dp icon box, 16 dp caption
 * line, 5 dp library padding above and below) plus our 4 dp bar padding.
 * The default 49 dp bar is sized for 10 px labels, so ours were clipped. The
 * device bottom inset (gesture or button navigation, home indicator) is added
 * below it and kept free of content.
 */
export const TAB_BAR_CONTENT_HEIGHT = 66;
const TAB_BAR_PADDING = { top: 4, bottom: 4 } as const;
const LABEL_LINE_HEIGHT = 16;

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
  const insets = useSafeAreaInsets();
  const unread = useUnreadCount();
  return (
    <>
      <SyncBridge />
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.textMuted,
          tabBarLabelStyle: {
            fontSize: typography.caption.fontSize,
            lineHeight: LABEL_LINE_HEIGHT,
            fontWeight: '700',
          },
          tabBarStyle: {
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
            height: TAB_BAR_CONTENT_HEIGHT + insets.bottom,
            paddingTop: TAB_BAR_PADDING.top,
            paddingBottom: TAB_BAR_PADDING.bottom + insets.bottom,
          },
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
