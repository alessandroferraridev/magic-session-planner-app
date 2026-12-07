import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Platform, StyleSheet, View } from 'react-native';
import { AuthProvider } from '@/auth/AuthProvider';
import { Providers } from '@/providers/AppProviders';

/** Web (web.md): phone-like content column centred on wide screens. */
const WEB_MAX_WIDTH = 600;

export default function RootLayout() {
  return (
    <Providers>
      <AuthProvider>
        <StatusBar style="auto" />
        <View style={styles.column}>
          <Stack screenOptions={{ headerShown: false }} />
        </View>
      </AuthProvider>
    </Providers>
  );
}

const styles = StyleSheet.create({
  column:
    Platform.OS === 'web'
      ? { flex: 1, width: '100%', maxWidth: WEB_MAX_WIDTH, alignSelf: 'center' }
      : { flex: 1 },
});
