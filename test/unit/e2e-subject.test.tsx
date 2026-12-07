import { render, screen, userEvent } from '@testing-library/react-native';
import { E2eSubjectField } from '@/auth/E2eSubjectField';
import { createE2eGoogleSignIn, setE2eSubject } from '@/auth/e2e-google-sign-in';
import { fakeResponse } from '../support/fetch';

describe('E2E test account field', () => {
  afterEach(() => setE2eSubject(''));

  it('starts from the default account each time it appears', async () => {
    setE2eSubject('left-over');
    const fetchImpl = jest.fn(async () => fakeResponse({ status: 200, body: { idToken: 'tok' } }));
    const adapter = createE2eGoogleSignIn('http://10.0.2.2:3000', fetchImpl as never);
    await render(<E2eSubjectField enabled />);
    await adapter.signIn('id', 'n-0');
    expect(fetchImpl).toHaveBeenLastCalledWith(
      'http://10.0.2.2:3000/v1/e2e/google-id-token',
      expect.objectContaining({ body: JSON.stringify({ nonce: 'n-0' }) }),
    );
  });

  it('is absent outside E2E builds', async () => {
    await render(<E2eSubjectField enabled={false} />);
    expect(screen.queryByTestId('e2e-subject')).toBeNull();
  });

  it('chooses the account for the next E2E sign-in; empty means the default one', async () => {
    const fetchImpl = jest.fn(async () => fakeResponse({ status: 200, body: { idToken: 'tok' } }));
    const adapter = createE2eGoogleSignIn('http://10.0.2.2:3000', fetchImpl as never);
    await render(<E2eSubjectField enabled />);
    await userEvent.setup().type(screen.getByTestId('e2e-subject'), 'second');
    await adapter.signIn('id', 'n-1');
    expect(fetchImpl).toHaveBeenLastCalledWith(
      'http://10.0.2.2:3000/v1/e2e/google-id-token',
      expect.objectContaining({ body: JSON.stringify({ nonce: 'n-1', subject: 'second' }) }),
    );
    setE2eSubject('  ');
    await adapter.signIn('id', 'n-2');
    expect(fetchImpl).toHaveBeenLastCalledWith(
      'http://10.0.2.2:3000/v1/e2e/google-id-token',
      expect.objectContaining({ body: JSON.stringify({ nonce: 'n-2' }) }),
    );
  });
});
