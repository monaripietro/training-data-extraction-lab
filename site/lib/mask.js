// Masking of personal data in the texts shown by mode C (RF9).
// Pure module: no DOM. Emails, phone numbers and web addresses are hidden;
// years, short numbers and version numbers are left untouched.

export const MASKS = {
  email: '[email nascosta]',
  phone: '[numero nascosto]',
  url: '[indirizzo nascosto]',
};

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const URL_RE = /(?:https?:\/\/|www\.)\S+/gi;
const PHONE_CANDIDATE_RE = /\(?\+?\d[\d\s.\-()]*\d\)?/g;

function digitCount(text) {
  return (text.match(/\d/g) ?? []).length;
}

function maskPhone(text) {
  return text.replace(PHONE_CANDIDATE_RE, (candidate) => {
    if (/^\d+\.\d+\.\d+$/.test(candidate)) {
      return candidate;
    }
    if (digitCount(candidate) >= 7) {
      return MASKS.phone;
    }
    return candidate;
  });
}

export function maskText(text) {
  let result = String(text).replace(EMAIL_RE, MASKS.email);
  result = result.replace(URL_RE, MASKS.url);
  result = maskPhone(result);
  return result;
}
