export interface PushSubscriptionRecord {
  endpoint: string;
  expirationTime?: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface VapidKeyBundle {
  publicKey: string;
  privateJwk: JsonWebKey;
  createdAt: string;
}

export interface WebPushPayload {
  title: string;
  body: string;
  tag: string;
  category?: string;
  data?: {
    view?: string;
    roomId?: string;
    deviceId?: string;
    url?: string;
  };
}

const textEncoder = new TextEncoder();

export function base64UrlEncode(data: Uint8Array | ArrayBuffer): string {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlDecode(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export async function generateVapidKeys(): Promise<VapidKeyBundle> {
  const kp = (await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  )) as CryptoKeyPair;

  const rawPub = await crypto.subtle.exportKey('raw', kp.publicKey);
  if (!(rawPub instanceof ArrayBuffer)) {
    throw new Error('Expected raw VAPID public key ArrayBuffer');
  }
  const privateJwk = (await crypto.subtle.exportKey('jwk', kp.privateKey)) as JsonWebKey;

  return {
    publicKey: base64UrlEncode(rawPub),
    privateJwk,
    createdAt: new Date().toISOString(),
  };
}

export async function buildVapidJwt(
  audience: string,
  subject: string,
  privateJwk: JsonWebKey,
  ttlSeconds = 12 * 3600
): Promise<string> {
  const headerB64 = base64UrlEncode(textEncoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payloadB64 = base64UrlEncode(
    textEncoder.encode(JSON.stringify({ aud: audience, exp, sub: subject }))
  );
  const unsigned = `${headerB64}.${payloadB64}`;

  const signingKey = await crypto.subtle.importKey(
    'jwk',
    privateJwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    signingKey,
    textEncoder.encode(unsigned)
  );

  return `${unsigned}.${base64UrlEncode(signature)}`;
}

/**
 * Encrypt a Web Push payload following RFC 8291 (`aes128gcm`) using pure Web Crypto.
 * Optional overrides allow deterministic verification against RFC 8291 test vectors.
 */
export async function encryptWebPushPayload(
  uaPublicB64: string,
  authSecretB64: string,
  plaintext: Uint8Array,
  deterministicOverrides?: {
    salt?: Uint8Array;
    ephemeralKeyPair?: CryptoKeyPair;
  }
): Promise<Uint8Array> {
  const uaPublicBytes = base64UrlDecode(uaPublicB64);
  const authSecretBytes = base64UrlDecode(authSecretB64);

  const uaCryptoKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(uaPublicBytes),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const asKeyPair =
    deterministicOverrides?.ephemeralKeyPair ??
    ((await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveBits']
    )) as CryptoKeyPair);

  const asPubExport = await crypto.subtle.exportKey('raw', asKeyPair.publicKey);
  if (!(asPubExport instanceof ArrayBuffer)) {
    throw new Error('Expected raw ECDH ephemeral public key ArrayBuffer');
  }
  const asPublicBytes = new Uint8Array(asPubExport);

  const ecdhAlg: SubtleCryptoDeriveKeyAlgorithm & { public: CryptoKey } = {
    name: 'ECDH',
    public: uaCryptoKey,
  };
  const sharedSecretBits = await crypto.subtle.deriveBits(
    ecdhAlg,
    asKeyPair.privateKey,
    256
  );

  const sharedSecretHkdfKey = await crypto.subtle.importKey(
    'raw',
    sharedSecretBits,
    'HKDF',
    false,
    ['deriveBits']
  );

  const keyInfo = concatBytes(
    textEncoder.encode('WebPush: info\0'),
    uaPublicBytes,
    asPublicBytes
  );

  const ikmBits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: toArrayBuffer(authSecretBytes),
      info: toArrayBuffer(keyInfo),
    },
    sharedSecretHkdfKey,
    256
  );

  const ikmHkdfKey = await crypto.subtle.importKey('raw', ikmBits, 'HKDF', false, ['deriveBits']);
  const salt = deterministicOverrides?.salt ?? crypto.getRandomValues(new Uint8Array(16));

  const cekBits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: toArrayBuffer(salt),
      info: toArrayBuffer(textEncoder.encode('Content-Encoding: aes128gcm\0')),
    },
    ikmHkdfKey,
    128
  );

  const nonceBits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: toArrayBuffer(salt),
      info: toArrayBuffer(textEncoder.encode('Content-Encoding: nonce\0')),
    },
    ikmHkdfKey,
    96
  );

  const cek = await crypto.subtle.importKey('raw', cekBits, { name: 'AES-GCM' }, false, ['encrypt']);

  // Append final record delimiter 0x02 per RFC 8188 / RFC 8291
  const paddedPlaintext = concatBytes(plaintext, new Uint8Array([2]));

  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonceBits, tagLength: 128 },
      cek,
      toArrayBuffer(paddedPlaintext)
    )
  );

  const rsBytes = new Uint8Array(4);
  new DataView(rsBytes.buffer).setUint32(0, 4096, false);
  const idLenBytes = new Uint8Array([asPublicBytes.length]);

  return concatBytes(salt, rsBytes, idLenBytes, asPublicBytes, ciphertext);
}

export interface PushSendResult {
  ok: boolean;
  status: number;
  gone: boolean;
  error?: string;
}

export async function sendEncryptedWebPush(
  sub: PushSubscriptionRecord,
  payload: WebPushPayload,
  vapid: VapidKeyBundle,
  subject: string
): Promise<PushSendResult> {
  try {
    const endpointUrl = new URL(sub.endpoint);
    const jwt = await buildVapidJwt(endpointUrl.origin, subject, vapid.privateJwk);
    const bodyBytes = await encryptWebPushPayload(
      sub.keys.p256dh,
      sub.keys.auth,
      textEncoder.encode(JSON.stringify(payload))
    );

    const res = await fetch(sub.endpoint, {
      method: 'POST',
      headers: {
        Authorization: `vapid t=${jwt}, k=${vapid.publicKey}`,
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: '86400',
        Urgency: 'high',
      },
      body: toArrayBuffer(bodyBytes),
    });

    const gone = res.status === 404 || res.status === 410;
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return { ok: false, status: res.status, gone, error: errText.slice(0, 200) };
    }
    return { ok: true, status: res.status, gone: false };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      gone: false,
      error: err instanceof Error ? err.message : 'Push network failure',
    };
  }
}
