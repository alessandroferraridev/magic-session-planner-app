import { AuthGate } from '@/features/auth/AuthScreens';

export default function IndexRoute() {
  return <AuthGate />;
}
