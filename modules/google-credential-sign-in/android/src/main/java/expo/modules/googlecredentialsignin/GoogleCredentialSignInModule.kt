package expo.modules.googlecredentialsignin

import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * "Sign in with Google" through Android Credential Manager. Returns only the
 * OpenID Connect ID token; the API verifies it (audience = server client ID,
 * nonce = the API's sign-in transaction nonce). No profile data is returned.
 */
class GoogleCredentialSignInModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("GoogleCredentialSignIn")

    AsyncFunction("signIn") Coroutine { serverClientId: String, nonce: String ->
      val activity = appContext.currentActivity
        ?: throw CodedException("ERR_NO_ACTIVITY", "No foreground activity", null)
      val option = GetSignInWithGoogleOption.Builder(serverClientId)
        .setNonce(nonce)
        .build()
      val request = GetCredentialRequest.Builder()
        .addCredentialOption(option)
        .build()
      val credential = try {
        withContext(Dispatchers.Main) {
          CredentialManager.create(activity).getCredential(activity, request).credential
        }
      } catch (e: GetCredentialCancellationException) {
        throw CodedException("ERR_CANCELLED", "Sign-in was cancelled", e)
      } catch (e: NoCredentialException) {
        throw CodedException("ERR_NO_CREDENTIAL", "No Google account is available", e)
      } catch (e: GetCredentialException) {
        throw CodedException("ERR_SIGN_IN_FAILED", e.type, e)
      }
      if (credential !is CustomCredential ||
        credential.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
      ) {
        throw CodedException("ERR_UNEXPECTED_CREDENTIAL", "Unexpected credential type", null)
      }
      try {
        mapOf("idToken" to GoogleIdTokenCredential.createFrom(credential.data).idToken)
      } catch (e: GoogleIdTokenParsingException) {
        throw CodedException("ERR_UNEXPECTED_CREDENTIAL", "Invalid Google credential", e)
      }
    }

    /** Forgets the selected account so the next sign-in shows the chooser. */
    AsyncFunction("signOut") Coroutine { ->
      val context = appContext.reactContext
        ?: throw CodedException("ERR_NO_CONTEXT", "No React context", null)
      CredentialManager.create(context).clearCredentialState(ClearCredentialStateRequest())
      null
    }
  }
}
