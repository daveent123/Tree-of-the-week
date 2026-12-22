// Checks a "Sign in with Google" token. Nothing here depends on Netlify.
import { createRemoteJWKSet, jwtVerify } from 'jose';

// Public, not a secret. Saving with Google is off until it is set.
export const googleId = () => (process.env.GOOGLE_CLIENT_ID || '').trim();

const keys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

// Gives back Google's permanent number for the person, or '' if the token isn't genuine and
// meant for this app. Their name and email are in the token too, and are ignored on purpose.
export async function googlePerson(token) {
  const audience = googleId();
  if (!audience || typeof token !== 'string') return '';
  try {
    const { payload } = await jwtVerify(token, keys, {
      audience, issuer: ['https://accounts.google.com', 'accounts.google.com'], algorithms: ['RS256'], requiredClaims: ['exp', 'sub']
    });
    return payload.sub;
  } catch (e) {
    // Not being able to reach Google is our problem, not a bad token
    if (e.code === 'ERR_JWKS_TIMEOUT' || !String(e.code).startsWith('ERR_J')) throw e;
    return '';
  }
}
