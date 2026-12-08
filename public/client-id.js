// getRandomValues is also available when opening the app over local Wi-Fi HTTP.
export function clientId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
}
