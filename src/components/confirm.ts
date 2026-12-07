import { Alert } from 'react-native';

export interface ConfirmOptions {
  title: string;
  message: string;
  cancel: string;
  confirm: string;
  destructive?: boolean;
  onConfirm: () => void;
}

/** System confirmation dialog; the web build uses confirm.web.ts. */
export function confirmAction(o: ConfirmOptions): void {
  Alert.alert(o.title, o.message, [
    { text: o.cancel, style: 'cancel' },
    { text: o.confirm, style: o.destructive ? 'destructive' : 'default', onPress: o.onConfirm },
  ]);
}
