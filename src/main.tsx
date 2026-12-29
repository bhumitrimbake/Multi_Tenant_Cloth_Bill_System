import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import './index.css';

if (!globalThis.crypto?.randomUUID) {
  const cryptoObject = globalThis.crypto as Crypto | undefined;
  const randomUUID = (): `${string}-${string}-${string}-${string}-${string}` => {
    const bytes = new Uint8Array(16);
    if (cryptoObject?.getRandomValues) {
      cryptoObject.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0'));
    return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10).join('')}` as `${string}-${string}-${string}-${string}-${string}`;
  };

  if (cryptoObject) {
    Object.defineProperty(cryptoObject, 'randomUUID', {
      configurable: true,
      value: randomUUID
    });
  } else {
    Object.defineProperty(globalThis, 'crypto', {
      configurable: true,
      value: { randomUUID }
    });
  }
}

void import('./App.tsx').then(({ default: App }) => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
