import { useLocalSearchParams } from 'expo-router';
import { SessionScreen } from '@/features/hosting/HostingScreens';

export default function SessionRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SessionScreen id={id} />;
}
