/**
 * Compact blocklist of the most common passwords / password stems (lower-case).
 * Candidates are normalised (lower-cased, leetspeak undone, trailing digits/symbols stripped)
 * before lookup, so "P@ssw0rd2024!" matches "password".
 */
export const COMMON_PASSWORDS: ReadonlySet<string> = new Set([
  '123456', '123456789', '12345678', '1234567890', '12345', '1234567', '111111', '000000',
  '123123', '654321', '666666', '121212', '112233', '987654321', '123321', '7777777',
  'password', 'passw0rd', 'passwort', 'passphrase', 'pass', 'password1', 'mypassword', 'secret',
  'qwerty', 'qwertyuiop', 'qwerty123', 'qwertz', 'azerty', 'asdf', 'asdfgh', 'asdfghjkl',
  'zxcvbn', 'zxcvbnm', '1q2w3e4r', '1qaz2wsx', 'qazwsx', 'qweasd', 'q1w2e3r4', 'abc', 'abcd',
  'abcdef', 'abcdefg', 'abcdefgh', 'abc123', 'letmein', 'welcome', 'welcomehome', 'login',
  'admin', 'administrator', 'root', 'toor', 'user', 'guest', 'test', 'tester', 'testing',
  'changeme', 'default', 'master', 'iloveyou', 'loveyou', 'lovely', 'love', 'princess',
  'sunshine', 'shadow', 'monkey', 'dragon', 'football', 'baseball', 'basketball', 'soccer',
  'hockey', 'superman', 'batman', 'spiderman', 'starwars', 'pokemon', 'naruto', 'trustno',
  'trustnoone', 'whatever', 'freedom', 'hello', 'helloworld', 'charlie', 'michael', 'jennifer',
  'jordan', 'hunter', 'buster', 'tigger', 'ginger', 'pepper', 'cheese', 'cookie', 'chocolate',
  'flower', 'summer', 'winter', 'spring', 'autumn', 'january', 'december', 'computer',
  'internet', 'samsung', 'apple', 'google', 'microsoft', 'facebook', 'linkedin', 'twitter',
  'instagram', 'youtube', 'netflix', 'wavenexa', 'wavenexaai', 'company', 'office',
  'access', 'mustang', 'ferrari', 'porsche', 'harley', 'corvette', 'matrix', 'killer',
  'ninja', 'pussy', 'fuckyou', 'asshole', 'qwer', 'zaq1', 'zaq12wsx', 'passpass', 'aa',
  'aaaaaa', 'aaaaaaaa', 'abcabc', 'iloveu', 'babygirl', 'angel', 'family', 'blessed',
  'secure', 'security', 'letmein1', 'welcome1', 'p', 'pw', 'pwd', 'temp', 'temporary',
  'india', 'mumbai', 'london', 'newyork', 'canada', 'america', 'germany', 'france',
]);

const LEET: Record<string, string> = {
  '@': 'a', '4': 'a', '8': 'b', '(': 'c', '3': 'e', '6': 'g', '1': 'i', '!': 'i', '|': 'l',
  '0': 'o', '$': 's', '5': 's', '7': 't', '+': 't', '2': 'z',
};

function deLeet(value: string): string {
  return [...value].map((c) => LEET[c] ?? c).join('');
}

/** True when the password is (a trivial variation of) a common password. */
export function isCommonPassword(password: string): boolean {
  const lower = password.toLowerCase().trim();
  if (COMMON_PASSWORDS.has(lower)) return true;

  // Strip decoration (digits / punctuation) from both ends first, then undo leetspeak:
  // "!!P@ssw0rd2024!" -> "p@ssw0rd" -> "password".
  const trimmed = lower.replace(/[^a-z@$|(]+$/g, '').replace(/^[^a-z@$|(]+/g, '');
  const candidates = new Set([
    trimmed,
    deLeet(trimmed),
    deLeet(lower),
    deLeet(lower).replace(/[^a-z]+$/g, ''),
    lower.replace(/[^a-z0-9]/g, ''),
  ]);
  for (const c of candidates) {
    if (c.length >= 3 && COMMON_PASSWORDS.has(c)) return true;
    // Repeated stems, e.g. "passwordpassword"
    const half = c.slice(0, c.length / 2);
    if (c.length % 2 === 0 && half.length >= 3 && half + half === c && COMMON_PASSWORDS.has(half)) return true;
  }
  return false;
}
