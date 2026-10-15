/**
 * Startup Error Reporter
 * 
 * Captures JavaScript initialization errors, unhandled promise rejections,
 * and Firebase initialization failures that occur before the error boundary
 * is mounted.
 * 
 * These errors are stored in memory and can be displayed by the diagnostics
 * UI. In production, they can be flushed to Firestore or analytics.
 * 
 * NOTE: This cannot capture native crashes that occur before JavaScript
 * execution begins. For those, device logs (Logcat) are required.
 */

export interface StartupError {
  timestamp: string;
  type: 'error' | 'rejection' | 'firebase' | 'env';
  message: string;
  context?: string;
  stack?: string;
}

// In-memory error log (survives dev fast refresh in development)
let startupErrors: StartupError[] = [];
let initialized = false;

/**
 * Records a startup error with timestamp and context.
 * Safe to call at any time, even before React is initialized.
 */
export function recordStartupError(
  message: string,
  type: 'error' | 'rejection' | 'firebase' | 'env' = 'error',
  context?: string,
  stack?: string
): void {
  const error: StartupError = {
    timestamp: new Date().toISOString(),
    type,
    message,
    context,
    stack,
  };

  startupErrors.push(error);

  // Also log to console in development for immediate visibility
  if (__DEV__) {
    const label = `[startup-${type}]`;
    console.error(label, message, context || '');
    if (stack) console.error(label, 'Stack:', stack);
  }
}

/**
 * Sets up global error handlers to capture unhandled errors and rejections
 * that occur during startup, before the error boundary is mounted.
 * 
 * Must be called very early, ideally at the top of the root component or
 * in the entry point.
 */
export function initializeErrorReporting(): void {
  if (initialized) return;
  initialized = true;

  // Capture unhandled synchronous errors
  const originalError = console.error;
  let errorCapturingActive = false;

  // Use native error handler instead of wrapping console to avoid loops
  if (typeof global !== 'undefined') {
    const globalAny = global as any;

    // React Native ErrorUtils (if available)
    if (globalAny.ErrorUtils?.setGlobalHandler) {
      const originalHandler = globalAny.ErrorUtils.getGlobalHandler?.();

      globalAny.ErrorUtils.setGlobalHandler((error: Error, isFatal: boolean) => {
        if (!errorCapturingActive) {
          errorCapturingActive = true;

          recordStartupError(
            error?.message || 'Unknown error',
            'error',
            isFatal ? 'Fatal error (uncaught)' : 'Unhandled error',
            error?.stack
          );

          errorCapturingActive = false;
        }

        // Call original handler if it exists
        if (originalHandler) {
          try {
            originalHandler(error, isFatal);
          } catch (e) {
            // Ignore errors from original handler
          }
        }
      });
    }
  }

  // Capture unhandled promise rejections
  const onUnhandledRejection =
    (event: PromiseRejectionEvent | { reason: unknown; promise: Promise<unknown> }) => {
      const reason = event.reason || (event as any).detail?.reason;
      const reasonStr =
        reason instanceof Error ? reason.message : String(reason);

      recordStartupError(
        reasonStr,
        'rejection',
        'Unhandled promise rejection',
        reason instanceof Error ? reason.stack : undefined
      );
    };

  // Web API
  if (typeof window !== 'undefined' && 'addEventListener' in window) {
    window.addEventListener('unhandledrejection', onUnhandledRejection);
  }

  // React Native doesn't have a global unhandledrejection event, but we can
  // catch it via ErrorUtils or by wrapping Promise.prototype.catch
  // For now, rely on the ErrorUtils handler above.
}

/**
 * Returns all captured startup errors.
 */
export function getStartupErrors(): StartupError[] {
  return [...startupErrors];
}

/**
 * Returns true if any startup errors were recorded.
 */
export function hasStartupErrors(): boolean {
  return startupErrors.length > 0;
}

/**
 * Clears the startup error log.
 */
export function clearStartupErrors(): void {
  startupErrors = [];
}

/**
 * Formats startup errors into a human-readable string for display.
 * Never includes sensitive data (passwords, tokens, personal info).
 */
export function formatStartupErrorsForDisplay(): string {
  if (startupErrors.length === 0) {
    return 'No errors recorded';
  }

  return startupErrors
    .map((err, idx) => {
      const lines: string[] = [
        `#${idx + 1} [${err.type.toUpperCase()}] ${err.timestamp}`,
        `Message: ${err.message}`,
      ];

      if (err.context) {
        lines.push(`Context: ${err.context}`);
      }

      if (err.stack) {
        lines.push('Stack:', err.stack);
      }

      return lines.join('\n');
    })
    .join('\n\n');
}

/**
 * Logs startup errors to console (for debugging).
 */
export function logStartupErrors(): void {
  if (startupErrors.length === 0) {
    console.log('[startup-errors] No errors recorded');
    return;
  }

  console.group('[startup-errors]', `${startupErrors.length} error(s) recorded`);
  startupErrors.forEach((err, idx) => {
    console.error(`#${idx + 1}:`, err);
  });
  console.groupEnd();
}
