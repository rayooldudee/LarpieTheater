// Advisory identity binding for writes from a possibly stale browser tab.
// The authenticated session remains the authority; this is not authentication.
export function matchesExpectedUser(expected, authenticatedUser) {
  return expected == null || expected === (authenticatedUser || '-');
}
export const accountChanged = 'Your signed-in account changed in another tab. Reload before continuing.';
