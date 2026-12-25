/**
 * Safely parse a fetch Response as JSON, giving a clear human-readable error
 * if an upstream proxy or server returns an HTML error page instead of JSON.
 */
export async function safeParseJsonResponse<T>(
  res: Response,
  fallbackLabel = 'request'
): Promise<T> {
  const rawText = await res.text();
  if (!rawText) {
    if (!res.ok) {
      throw new Error(`Server returned an empty error response (HTTP ${res.status}).`);
    }
    return {} as T;
  }

  try {
    return JSON.parse(rawText) as T;
  } catch {
    if (res.status === 413) {
      throw new Error(
        `The file for ${fallbackLabel} is too large to upload. Try a smaller PDF or image.`
      );
    }
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      throw new Error(
        `The server timed out or was restarting while reading ${fallbackLabel}. Please wait a moment and try again.`
      );
    }
    throw new Error(
      `The server returned an unexpected response (HTTP ${res.status}) while reading ${fallbackLabel}. Please refresh and try again.`
    );
  }
}
