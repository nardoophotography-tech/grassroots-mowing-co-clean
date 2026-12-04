import { describe, expect, it } from 'vitest';
import { BOOKING_CONTACT, mowingTextHref } from '../src/utils/bookingContact';

describe('manual GrassRoots contact', () => {
  it('uses the approved phone and keyword for direct calls and texts', () => {
    expect(BOOKING_CONTACT.displayPhone).toBe('0404 231 448');
    expect(BOOKING_CONTACT.keyword).toBe('MOW');
    expect(BOOKING_CONTACT.textHref).toBe('sms:+61404231448');
    expect(BOOKING_CONTACT.callHref).toBe('tel:+61404231448');
  });
  it('prefills MOW on Android without changing the approved recipient', () => {
    expect(mowingTextHref('Mozilla/5.0 (Linux; Android 15; SAMSUNG)')).toBe('sms:+61404231448?body=MOW');
  });
  it('uses the recipient-only link on Apple devices and desktop', () => {
    expect(mowingTextHref('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe(BOOKING_CONTACT.textHref);
    expect(mowingTextHref('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe(BOOKING_CONTACT.textHref);
  });
});
