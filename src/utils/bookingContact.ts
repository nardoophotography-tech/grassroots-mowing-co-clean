// Owner-approved public contact for manual GrassRoots booking enquiries.
export const BOOKING_CONTACT = {
  displayPhone: '0404 231 448',
  keyword: 'MOW',
  textHref: 'sms:+61404231448',
  callHref: 'tel:+61404231448',
} as const;


// Keep the recipient-only link on Apple devices; their documented SMS URL
// format doesn't allow a message body. Android supports the SMS body query.
export function mowingTextHref(userAgent: string): string {
  const { textHref, keyword } = BOOKING_CONTACT;
  return /Android/i.test(userAgent) ? textHref + '?body=' + encodeURIComponent(keyword) : textHref;
}
