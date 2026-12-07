import { useTranslation } from 'react-i18next';
import { ListRow } from '@/components/ui';
import { useUnreadCount } from './InboxScreen';

/** Entry to the inbox with the unread count. */
export function InboxLink() {
  const { t } = useTranslation();
  const unread = useUnreadCount();
  const subtitle = t('inbox.unread', { count: unread });
  return (
    <ListRow
      href="/inbox"
      testID="inbox-link"
      icon={unread > 0 ? 'bell-badge-outline' : 'bell-outline'}
      tone={unread > 0 ? 'primary' : 'neutral'}
      title={t('inbox.title')}
      subtitle={subtitle}
      accessibilityLabel={`${t('inbox.title')} · ${subtitle}`}
    />
  );
}
