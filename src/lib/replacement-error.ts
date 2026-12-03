/** Keep validation actionable without displaying arbitrary server diagnostics. */
export function replacementErrorMessage(
  status: number,
  detail?: string,
): string {
  if (status === 422) {
    return "Please check the required fields, address format, quantity and version, and provide a reason of at least 10 characters. Correct the input and try again.";
  }
  if (status >= 500)
    return "The server could not complete the request. Please try again later.";
  return detail || "Replacement request failed.";
}
