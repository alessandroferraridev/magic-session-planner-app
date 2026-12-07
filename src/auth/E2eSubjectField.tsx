import Constants from 'expo-constants';
import { useEffect } from 'react';
import { TextInput } from 'react-native';
import { e2eAuthEnabled, setE2eSubject } from './e2e-google-sign-in';

/**
 * E2E builds only (APP_E2E_AUTH=true, never distributed): the test account
 * for the next sign-in, so device flows can use two accounts. It starts empty
 * (the default account) every time the sign-in screen appears, so the field
 * always shows the account that will be used. Renders nothing in every other
 * build.
 */
export function E2eSubjectField({ enabled = e2eAuthEnabled(Constants.expoConfig?.extra) }) {
  useEffect(() => {
    if (enabled) setE2eSubject('');
  }, [enabled]);
  if (!enabled) return null;
  return (
    <TextInput
      testID="e2e-subject"
      accessibilityLabel="E2E test account"
      placeholder="E2E test account"
      autoCapitalize="none"
      autoCorrect={false}
      onChangeText={setE2eSubject}
    />
  );
}
