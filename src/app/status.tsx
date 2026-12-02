import { apiBaseUrl } from '@/config/env';
import { ApiStatusScreen } from '@/features/system-status/ApiStatusScreen';

export default function StatusRoute() {
  return <ApiStatusScreen apiBaseUrl={apiBaseUrl} />;
}
