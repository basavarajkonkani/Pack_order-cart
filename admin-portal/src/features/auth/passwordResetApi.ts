/**
 * Client-side API for password reset email functionality
 */

/**
 * Sends a password reset email by calling the backend cloud function HTTP endpoint.
 * 
 * @param email - The email address to send the reset link to
 * @throws Error if the cloud function call fails
 * @returns Promise that resolves when the email is sent
 */
export async function sendPasswordResetEmail(email: string): Promise<void> {
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  const region = 'us-central1';
  const functionUrl = `https://${region}-${projectId}.cloudfunctions.net/sendPasswordResetEmailHttp`;

  try {
    const response = await fetch(functionUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email }),
    });

    // Handle HTTP errors
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || `HTTP ${response.status}: ${response.statusText}`);
    }

    const data = await response.json();

    // Check if the function returned success
    if (data && data.success) {
      return;
    }

    throw new Error(data.error || 'Password reset email function returned unexpected response');
  } catch (error) {
    // Log the full error for debugging
    console.error('[passwordResetApi] Error calling sendPasswordResetEmail:', error);
    
    const message = error instanceof Error ? error.message : 'Failed to send password reset email. Please try again.';
    throw new Error(message);
  }
}
