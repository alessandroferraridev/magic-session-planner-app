import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Platform, StyleSheet, View } from 'react-native';
import { AuthProvider } from '@/auth/AuthProvider';
import { Providers } from '@/providers/AppProviders';
import { useColors } from '@/theme/tokens';

/** Web (web.md): phone-like content column centred on wide screens. */
const WEB_MAX_WIDTH = 600;

export default function RootLayout() {
  const colors = useColors();
  return (
    <Providers>
      <AuthProvider>
        {/* Dark only (design.md): light status bar icons on the night canvas. */}
        <StatusBar style="light" />
        <View style={[styles.page, { backgroundColor: colors.background }]}>
          <View style={styles.column}>
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: colors.background },
              }}
            />
          </View>
        </View>
      </AuthProvider>
    </Providers>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  column:
    Platform.OS === 'web'
      ? { flex: 1, width: '100%', maxWidth: WEB_MAX_WIDTH, alignSelf: 'center' }
      : { flex: 1 },
});
