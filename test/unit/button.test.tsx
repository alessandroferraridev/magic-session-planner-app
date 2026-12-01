import { render, screen, userEvent } from '@testing-library/react-native';
import { Button } from '@/components/Button';
import { createQueryClient } from '@/query/query-client';

describe('Button', () => {
  it('exposes an accessible button that triggers its action', async () => {
    const onPress = jest.fn();
    await render(<Button label="Try again" onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'Try again' });
    expect(button).toBeEnabled();
    await userEvent.setup().press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('announces busy state and ignores presses while busy', async () => {
    const onPress = jest.fn();
    await render(<Button label="Check again" onPress={onPress} busy />);
    const button = screen.getByRole('button', { name: 'Check again' });
    expect(button).toBeBusy();
    expect(button).toBeDisabled();
    await userEvent.setup().press(button);
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe('query client defaults', () => {
  it('never polls, retries or refetches on focus/reconnect', () => {
    const queries = createQueryClient().getDefaultOptions().queries;
    expect(queries).toMatchObject({
      retry: false,
      refetchInterval: false,
      refetchIntervalInBackground: false,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    });
  });
});
